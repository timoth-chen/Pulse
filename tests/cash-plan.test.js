'use strict';const test=require('node:test'),assert=require('node:assert/strict'),{project,recurring}=require('../backend/src/modules/forecast/cash-plan');
const db=()=>({transactions:[],bills:[],loans:[],accounts:[],billPayments:[]}),account={id:'a',name:'Chequing'},base=()=>({start:'2026-11-01',end:'2026-11-30',asOf:'2026-11-01',opening:1000,buffer:100,amount:500,purchaseDate:'2026-11-20',priceIncludesTax:true});
test('purchase scenario shows dated low balance, month end, tax and extra income without changing financial data',()=>{const d=db();d.bills=[{id:'rent',payFromAccountId:'a',name:'Rent',amount:800,nextDueDate:'2026-11-05',frequency:'monthly'}];const before=JSON.stringify(d),result=project(d,account,{...base(),incomeAmount:2000,incomeDate:'2026-11-10',incomeFrequency:'once'});assert.equal(result.minimum,200);assert.equal(result.endBalance,1700);assert.equal(result.baseline.endBalance,2200);assert.equal(result.canAfford,true);assert.equal(JSON.stringify(d),before);assert.equal(project(db(),account,{...base(),amount:100,priceIncludesTax:false,taxRate:13}).purchaseTotal,113);});
test('same-day outflows are tested before pay, and card purchases outside the horizon remain reserved',()=>{const r=project(db(),account,{...base(),opening:100,amount:200,purchaseDate:'2026-11-01',incomeAmount:1000,incomeDate:'2026-11-01',incomeFrequency:'once'});assert.equal(r.minimum,-100);assert.equal(r.canAfford,false);const deferred=project(db(),account,{...base(),payWith:'credit',paymentDate:'2026-12-15'});assert.equal(deferred.endBalance,1000);assert.equal(deferred.reservedForLater,500);assert.equal(deferred.spendableAtEnd,400);});
test('bank-snapshot bridge counts a captured/confirmed expense once and recurring dates keep month-end anchors',()=>{const d=db();d.transactions=[{account:'Chequing',date:'2026-10-30',amount:-25,entrySource:'manual-capture'}];const r=project(d,account,{...base(),amount:0,asOf:'2026-10-29'});assert.equal(r.startingBalance,975);assert.deepEqual(recurring('2026-01-31','monthly','2026-02-01','2026-04-30'),['2026-02-28','2026-03-31','2026-04-30']);assert.throws(()=>project(d,account,{...base(),asOf:'2026-12-01'}),/dates/);});

test('a purchase outside the horizon is rejected rather than omitted',()=>{assert.throws(()=>project(db(),account,{...base(),purchaseDate:'2026-12-01'}),/within the forecast/);});

const cardDb=()=>({...db(),accounts:[{id:'cc',name:'Visa',type:'credit',balance:3000,balanceAsOf:'2026-11-01',payFromAccountId:'a',statementBalance:1000,statementCloseDate:'2026-10-31',paymentDueDate:'2026-11-21'}]});
const cardInput=()=>({...base(),start:'2026-11-08',asOf:'2026-11-08',end:'2027-01-31',opening:5000,payWith:'credit',cardId:'cc',purchaseDate:'2026-11-10'});
test('multiple purchases share one scenario and land on their own cash and card payment dates', () => {
 const result=project(cardDb(),account,{...cardInput(),purchases:[
  {amount:75,date:'2026-11-12',cardId:''},
  {amount:200,date:'2026-12-01',cardId:'cc'}
 ]});
 assert.equal(result.purchaseTotal,775);
 assert.equal(result.baseline.endBalance-result.endBalance,775);
 assert.equal(result.timeline.find(row=>row.date==='2026-11-12').events[0].amount,-75);
 assert.deepEqual(result.purchaseImpacts.map(({purchaseDate,date,statementClose,cashAmount,accountId})=>[purchaseDate,date,statementClose,cashAmount,accountId]),[
  ['2026-11-12','2026-11-12',undefined,75,'a'],
  ['2026-11-10','2026-12-21','2026-11-30',500,'cc'],
  ['2026-12-01','2027-01-21','2026-12-31',200,'cc']
 ]);
 assert.equal(result.baseline.timeline.find(row=>row.date==='2027-01-21').events.length,0);
});
test('January 14 reference example reconciles the $2,000 difference and $2,015.99 total payment',()=>{
 const data=cardDb();
 Object.assign(data.accounts[0],{statementCloseDate:'2026-11-25',paymentDueDate:'2026-12-14',
  balanceAsOf:'2026-11-30',statementBalance:0,statementBalanceAsOf:'2026-11-30',balance:15.99});
 const result=project(data,account,{...cardInput(),start:'2026-11-30',asOf:'2026-11-30',purchaseDate:'2026-11-30',opening:3689.88,amount:2000});
 const [impact]=result.purchaseImpacts;
 assert.equal(impact.date,'2027-01-14');
 assert.equal(impact.statementClose,'2026-12-25');
 assert.deepEqual(impact.cashFlows,[{date:'2027-01-14',amount:2000}]);
 const scenario=result.timeline.find(row=>row.date===impact.date);
 assert.equal(scenario.events[0].amount,-2015.99);
 assert.equal(scenario.balance,1673.89);
 assert.equal(result.baseline.timeline.find(row=>row.date===impact.date).balance,3673.89);
 assert.equal(result.minimum,1673.89);
 assert.equal(result.endBalance,1673.89);
});
test('a card credit can defer part of the simulated purchase to a later cash payment',()=>{
 const data=cardDb();
 data.transactions=[{accountId:'cc',date:'2026-11-30',amount:2400},{accountId:'cc',date:'2026-12-03',amount:-300}];
 const result=project(data,account,cardInput());
 const [impact]=result.purchaseImpacts;
 assert.equal(impact.dueDate,'2026-12-21');
 assert.deepEqual(impact.cashFlows,[{date:'2026-12-21',amount:100},{date:'2027-01-21',amount:300}]);
 assert.equal(impact.cashAmount,400);
 assert.equal(result.baseline.endBalance-result.endBalance,400);
});
test('a paid statement drops out while pending charges and a proposed purchase affect the next payment', () => {
 const d=cardDb();
 d.accounts[0].statementBalanceAsOf='2026-11-01';
 d.transactions=[
  {accountId:'cc',date:'2026-11-04',amount:1000},
  {accountId:'cc',date:'2026-11-05',amount:-75,pending:true},
  {accountId:'cc',date:'2026-11-06',amount:25,pending:true}
 ];
 const result=project(d,account,cardInput());
 const payments=plan=>plan.events.filter(e=>e.kind==='Card payment').map(e=>[e.date,e.amount]);
 assert.deepEqual(payments(result.baseline),[['2026-12-21',-2075]]);
 assert.deepEqual(payments(result),[['2026-12-21',-2575]]);
 assert.equal(result.purchasePaymentDate,'2026-12-21');
});
test('full current statement and unbilled card balance are paid separately; new purchase enters next statement',()=>{const d=cardDb(),before=JSON.stringify(d);d.transactions=[{account:'Visa',date:'2026-11-05',amount:-100}];const result=project(d,account,cardInput());assert.equal(result.purchasePaymentDate,'2026-12-21');assert.deepEqual(result.events.filter(e=>e.kind==='Card payment').map(e=>[e.date,e.amount]),[['2026-11-21',-1000],['2026-12-21',-2600]]);assert.equal(result.endBalance,1400);assert.equal(result.baseline.endBalance,1900);assert.equal(d.accounts[0].balance,3000);assert.equal(result.complete,true);});
test('closing day belongs to that statement and later purchases move to the following cycle',()=>{const d=cardDb();assert.equal(project(d,account,{...cardInput(),purchaseDate:'2026-11-30'}).purchasePaymentDate,'2026-12-21');assert.equal(project(d,account,{...cardInput(),purchaseDate:'2026-12-01'}).purchasePaymentDate,'2027-01-21');});
test('missing statement total reserves entire raw balance, and missing dates prevent a safe verdict',()=>{const d=cardDb();delete d.accounts[0].statementBalance;let r=project(d,account,cardInput());assert.equal(r.events[0].amount,-3000);assert.equal(r.cardPayments[0].estimated,true);delete d.accounts[0].paymentDueDate;r=project(d,account,cardInput());assert.equal(r.canAfford,null);assert.equal(r.complete,false);assert.equal(r.unscheduledCards.length,1);});
test('after-horizon card liabilities are reserved; refunds cannot produce fake cash deposits',()=>{const d=cardDb(),r=project(d,account,{...cardInput(),end:'2026-11-30'});assert.equal(r.endBalance,4000);assert.equal(r.reservedForLater,2500);assert.equal(r.spendableAtEnd,1400);d.transactions=[{account:'Visa',date:'2026-12-05',amount:4000}];const refund=project(d,account,cardInput());assert.ok(refund.events.every(e=>e.kind!=='Card payment'||e.amount<=0));assert.equal(refund.events.filter(e=>e.kind==='Card payment').length,2);});
test('expected rent e-transfers recur and do not become actual transactions',()=>{const d=db(),r=project(d,account,{...base(),end:'2027-01-31',extra:[{date:'2026-11-10',label:'Rent from partner',amount:900,kind:'incoming',frequency:'monthly'}]});assert.equal(r.events.filter(e=>e.kind==='Expected incoming payment').length,3);assert.equal(r.endBalance,3200);assert.equal(d.transactions.length,0);assert.throws(()=>project(d,account,{...base(),extra:[{date:'2026-11-10',kind:'incoming',amount:-1}]}),/positive/);});
test('recurring bills charged to a card affect its statement, not immediate chequing',()=>{const d=cardDb();d.bills=[{id:'sub',name:'Subscription',payFromAccountId:'cc',amount:20,nextDueDate:'2026-11-15',frequency:'monthly'}];const r=project(d,account,cardInput());assert.equal(r.events.find(e=>e.kind==='Card payment'&&e.date==='2026-12-21').amount,-2520);assert.ok(!r.events.some(e=>e.kind==='Bill'));assert.equal(r.afterHorizon.find(e=>e.date==='2027-02-21').amount,-20);});

test('a reconciled current chequing balance does not replay payments already included in its ledger anchor',()=>{
 const data=db();
 const checking={...account,balance:409.22,balanceAsOf:'2026-11-13',
  transactionBalanceAnchor:{computedCents:40922,through:'2026-11-16'}};
 data.transactions=[{account:'Chequing',date:'2026-11-16',amount:-163.02}];
 const input={...base(),start:'2026-11-18',asOf:'2026-11-13',opening:409.22,amount:0};
 assert.equal(project(data,checking,input).startingBalance,409.22);
 assert.equal(project(data,checking,{...input,opening:572.24}).startingBalance,409.22);
});
