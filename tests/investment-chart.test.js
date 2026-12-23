'use strict';const test=require('node:test'),assert=require('node:assert/strict'),chart=require('../frontend/src/features/investments/history-model.mts'),{reconstruct,classify}=require('../backend/src/modules/investments/investment-review');
test('independent chart windows carry known opening value without fabricating earlier history',()=>{const rows=[{date:'2025-01-01',valueCAD:100},{date:'2026-01-01',valueCAD:80}];assert.equal(chart.range(rows,'30')[0].carriedFrom,'2025-01-01');assert.equal(chart.range(rows,'all').length,2);assert.equal(chart.summary(rows).change,-20);assert.equal(chart.summary([{date:'2026-01-01',valueCAD:0}]).percent,null);assert.equal(chart.range([{date:'2026-01-01',valueCAD:10}],'365').length,1);});
test('reconstruction uses signed trades and excludes share transfers and ACB-only entries from cash',()=>{const rows=[{date:'2026-01-01',currency:'CAD',activityType:'MoneyMovement',subType:'EFT',netCashAmount:1000,raw:{}},{date:'2026-01-02',currency:'CAD',activityType:'Trade',netCashAmount:-500,raw:{symbol:'ABC',quantity:'5'}},{date:'2026-01-03',currency:'CAD',activityType:'Trade',netCashAmount:240,raw:{symbol:'ABC',quantity:'-2'}},{date:'2026-01-04',currency:'USD',activityType:'SecurityTransfer',netCashAmount:-200,raw:{symbol:'ABC',quantity:'-2'}},{date:'2026-01-05',currency:'CAD',activityType:'ReturnOfCapital',netCashAmount:-.5,raw:{description:'Adjusted Cost Base Entry Only'}}];const r=reconstruct(rows);assert.equal(r.cashMovementCAD,740);assert.equal(r.positions[0].quantity,1);assert.equal(r.unsupported,0);assert.equal(classify(rows[0]),'external');assert.equal(classify({activityType:'MoneyMovement',subType:'TRANSFER'}),'review');});
test('Wealthsimple accepts non-cash USD security transfers and blank corporate-action cash without treating them as CAD',()=>{const {prepare}=require('../backend/src/modules/imports/wealthsimple-csv'),text='effective_date,account_id,account_type,activity_type,activity_sub_type,description,symbol,currency,quantity,net_cash_amount\n2026-01-01,S,TFSA,SecurityTransfer,-,Shares out,AAPL,USD,-2,-200\n2026-01-02,S,TFSA,LegacyCorporateAction,SPLIT,Split,AAPL,,2,\n2026-01-03,S,TFSA,ReturnOfCapital,-,Adjusted Cost Base Entry Only,AAPL,CAD,,-0.05',accounts=[{id:'a',name:'TFSA',type:'investment'}],r=prepare({accounts},text,{accountMap:{S:'a'}});assert.equal(r.meta.length,3);assert.ok(r.meta.every(m=>m.nonCash));assert.equal(r.meta[0].raw.net_cash_amount,'-200');});
test('portfolio retains older history and identifies missing accounts instead of inventing zero balances',()=>{const accounts=[{id:'a',name:'Older'},{id:'b',name:'Newer'}],runs=[{accountId:'a',points:[{date:'2020-01-01',valueCAD:100},{date:'2024-01-01',valueCAD:150}]},{accountId:'b',points:[{date:'2024-01-01',valueCAD:200}]}],rows=chart.portfolio(accounts,[],runs);assert.equal(rows[0].date,'2020-01-01');assert.equal(rows[0].valueCAD,100);assert.equal(rows[0].partial,true);assert.deepEqual(rows[0].missingAccounts,['Newer']);assert.equal(rows.at(-1).valueCAD,350);assert.equal(rows.at(-1).partial,false);assert.equal(rows.at(-1).breakBefore,true);assert.equal(chart.range(rows,'1095')[0].accountCount,1);});
test('portfolio uses last recorded reconstructed values, source precedence and current-only accounts',()=>{const accounts=[{id:'a',name:'A'},{id:'b',name:'B',balance:50,balanceAsOf:'2026-02-01'}],snapshots=[{kind:'account',accountId:'a',date:'2026-01-01',valueCAD:999}],runs=[{accountId:'a',points:[{date:'2026-01-01',valueCAD:100},{date:'2026-01-15',valueCAD:120}]}],rows=chart.portfolio(accounts,snapshots,runs);assert.equal(rows[0].valueCAD,100);assert.equal(rows.at(-1).valueCAD,170);assert.equal(rows.at(-1).accountCount,2);assert.match(rows.at(-1).source,/last recorded/);assert.equal(accounts.length,2);assert.deepEqual(chart.portfolio([],[],[]),[]);});
test('portfolio separates known contribution coverage from the full portfolio total',()=>{const accounts=[{id:'a',name:'A',balance:300,balanceAsOf:'2026-02-01'},{id:'b',name:'B',balance:200,balanceAsOf:'2026-02-01'}],runs=[{accountId:'a',points:[{date:'2026-01-01',valueCAD:250,netFundingCAD:100}]}];const rows=chart.portfolio(accounts,[],runs),last=rows.at(-1);assert.equal(last.valueCAD,500);assert.equal(last.knownNetFundingCAD,100);assert.equal(last.fundingAccountCount,1);assert.equal(last.netFundingCAD,undefined);assert.equal(last.compareFunding,undefined);const complete=chart.portfolio(accounts,[],[...runs,{accountId:'b',points:[{date:'2026-01-01',valueCAD:200,netFundingCAD:150}]}]).at(-1);assert.equal(complete.netFundingCAD,250);assert.equal(complete.compareFunding,true);});

test('the portfolio leaves missing prices and unknown funding as gaps', () => {
 const accounts = [{id:'a',name:'CAD holdings'},{id:'b',name:'Other account'}];
 const runs = [{accountId:'a',points:[
  {date:'2026-01-01',valueCAD:100,netFundingCAD:80},
  {date:'2026-02-15',valueCAD:140,netFundingCAD:null,breakBefore:true},
 ]},{accountId:'b',points:[
  {date:'2026-01-01',valueCAD:50,netFundingCAD:50},
  {date:'2026-01-20',valueCAD:52,netFundingCAD:50},
 ]}];
 const rows = chart.portfolio(accounts,[],runs);
 assert.equal(rows[0].gainCAD,20);
 assert.equal(rows[1].valueCAD,52);
 assert.deepEqual(rows[1].missingAccounts,['CAD holdings']);
 assert.equal(rows[2].valueCAD,192);
 assert.equal(rows[2].fundingAccountCount,1);
 assert.equal(rows[2].gainCAD,undefined);
 assert.equal(rows[2].breakBefore,true);
 const oneAccount=chart.portfolio(accounts.slice(0,1),[],runs);
 assert.equal(oneAccount[1].breakBefore,true);
 assert.equal(chart.range(oneAccount,'30').length,1);
 assert.equal(chart.performance(oneAccount),null);
});
