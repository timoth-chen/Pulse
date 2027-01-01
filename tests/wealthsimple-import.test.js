 'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),ws=require('../backend/src/modules/imports/wealthsimple-csv'),reconcile=require('../backend/src/modules/imports/reconcile'),{prepareCsv}=require('../backend/src/modules/transactions/workflow');
const credit='transaction_date,transaction_type,status,merchant,amount,currency,notes,category\n2026-11-10,Purchase,Completed,Chexy,-101.75,CAD,,Rent\n2026-11-09,Payment,Completed,,100,CAD,,Uncategorized';
function db(){return {accounts:[{id:'card',name:'Card',type:'credit',person:'Timothy'},{id:'cash',name:'Cash',type:'checking',person:'Timothy'},{id:'inv',name:'TFSA',type:'investment',person:'Timothy'}],transactions:[],investmentActivities:[],transactionRules:[],categories:[],users:[{name:'Timothy'}]};}
function staged(d,text=credit,account='Card'){const input=ws.prepare(d,text,{account}),s=prepareCsv(d,input.csvText,'bank.csv');reconcile.annotate(d,s,input);return {s,input};}
test('Wealthsimple bank columns and blank payment merchants are recognized, CAD signs preserved and card payments excluded from spending',()=>{const d=db(),{s}=staged(d);assert.equal(s.rows.length,2);assert.equal(s.rows[0].transaction.amount,-101.75);assert.equal(s.rows[1].transaction.merchant,'Credit card payment');assert.equal(s.rows[1].transaction.category,'Credit Card Payment');assert.equal(s.rows[1].transaction.pending,false);assert.ok(s.rows[1].providerSource.key.startsWith('wealthsimple:credit:'));});
test('Wealthsimple category aliases reuse Pulse labels before rules run and retain the original source label',()=>{
 const d=db(),file='transaction_date,transaction_type,status,merchant,amount,currency,category\n2026-11-10,Purchase,Completed,Sample Bistro,-42,CAD,Restaurants\n2026-11-10,Purchase,Completed,Transit,-3,CAD,Public transit\n2026-11-10,Purchase,Completed,Cafe,-5,CAD,Coffee\n2026-11-10,Purchase,Completed,Cinema,-15,CAD,Entertainment';
 d.transactionRules.push({id:'meal',match:{category:'Restaurants & Eating out'},set:{tags:'Meals'}});
 const {s,input}=staged(d,file);
 assert.deepEqual(s.rows.map(row=>row.transaction.category),['Restaurants & Eating out','Public Transit','Coffee Shops','Entertainment & Recreation']);
 assert.deepEqual(s.rows[0].matchedRules,['meal']);
 assert.equal(input.meta[0].raw.category,'Restaurants');
 d.categories.push({name:'Dining',previousNames:['Restaurants & Eating out']});
 assert.equal(staged(d,file).s.rows[0].transaction.category,'Dining');
 d.categories.push({name:'Restaurants',type:'expense'});
 assert.equal(staged(d,file).s.rows[0].transaction.category,'Restaurants');
});
test('source fingerprints survive account display renames and row order changes',()=>{const d=db(),first=staged(d).input;require('../backend/src/modules/accounts/account-names').rename(d,d.accounts[0],'Renamed card');const lines=credit.split('\n'),again=staged(d,[lines[0],lines[2],lines[1]].join('\n'),'Renamed card').input;assert.deepEqual(first.meta.map(m=>m.key).sort(),again.meta.map(m=>m.key).sort());});
test('cross-source matches are held for confirmation and bind identity without overwriting cleaned fields or splits',()=>{const d=db();d.transactions.push({id:'old',date:'2026-11-10',account:'Card',merchant:'Clean name',category:'Travel & Vacation',amount:-101.75,tags:'Japan',notes:'Keep',splits:[{category:'Rent',amount:-100},{category:'Financial Fees',amount:-1.75}],dedupeKey:'monarch-key'});const before=JSON.stringify(d.transactions[0]),{s}=staged(d);assert.equal(s.rows[0].include,false);assert.equal(s.rows[0].existingReviewRequired,true);assert.throws(()=>reconcile.plan(d,s),/Review possible/);reconcile.choose(d,s,[{rowId:s.rows[0].id,choice:'match',candidateIndex:0}]);const bindings=reconcile.plan(d,s);assert.equal(JSON.stringify(d.transactions[0]),before);reconcile.apply(d,s,bindings);const after={...d.transactions[0]};delete after.importSources;assert.equal(JSON.stringify(after),before);const repeat=staged(d);assert.equal(repeat.s.rows[0].duplicate,true);});
test('a separate legitimate purchase can be imported and one saved transaction cannot absorb two source rows',()=>{const d=db();d.transactions.push({id:'old',date:'2026-11-10',account:'Card',merchant:'Chexy',amount:-101.75});const lines=credit.split('\n'),{s}=staged(d,[lines[0],lines[1],lines[1]].join('\n'));assert.notEqual(s.rows[0].providerSource.key,s.rows[1].providerSource.key);assert.throws(()=>reconcile.choose(d,s,s.rows.map(r=>({rowId:r.id,choice:'match',candidateIndex:0}))),/more than one/);reconcile.choose(d,s,[{rowId:s.rows[0].id,choice:'match',candidateIndex:0},{rowId:s.rows[1].id,choice:'new'}]);assert.equal(s.rows[1].include,true);assert.equal(reconcile.plan(d,s).length,1);});
test('existing split child entries can jointly match a gross Chexy charge without merging or duplicating them',()=>{const d=db();d.transactions.push({id:'base',date:'2026-11-10',account:'Card',merchant:'Rent through Chexy',category:'Rent',amount:-100},{id:'fee',date:'2026-11-10',account:'Card',merchant:'Chexy fee',category:'Financial Fees',amount:-1.75});const {s}=staged(d);assert.equal(s.rows[0].existingCandidates[0].ids.length,2);reconcile.choose(d,s,[{rowId:s.rows[0].id,choice:'match',candidateIndex:0}]);assert.equal(reconcile.plan(d,s).length,2);assert.equal(d.transactions.length,2);});
test('new matches or changed financial identities after preview require fresh review',()=>{const d=db(),{s}=staged(d);d.transactions.push({id:'new',date:'2026-11-10',account:'Card',merchant:'Chexy',amount:-101.75});assert.throws(()=>reconcile.plan(d,s),/new possible/);const again=staged(d).s;reconcile.choose(d,again,[{rowId:again.rows[0].id,choice:'match',candidateIndex:0}]);d.transactions[0].amount=-20;assert.throws(()=>reconcile.plan(d,again),/changed/);});
test('investment activity requires explicit source-account mapping and non-cash expiry never invents money or holdings',()=>{const d=db(),file='effective_date,account_id,account_type,activity_type,activity_sub_type,description,currency,quantity,net_cash_amount\n2026-11-10,SOURCE,TFSA,Trade,BUY,Buy ETF,CAD,10,-100\n2026-11-11,SOURCE,TFSA,OptionExpiry,-,Expired option,,-1,';assert.throws(()=>ws.prepare(d,file),/Map each/);const input=ws.prepare(d,file,{accountMap:{SOURCE:'inv'}}),s=prepareCsv(d,input.csvText,'activity.csv');reconcile.annotate(d,s,input);assert.equal(s.rows[1].providerSource.nonCash,true);assert.equal(s.rows[1].providerSource.currency,null);assert.equal(s.providerKind,'investment');assert.equal(d.transactions.length,0);assert.equal(d.investmentActivities.length,0);assert.equal(input.mappings[0].accountId,'inv');});
test('USD cash activity, mismatched account types and source-account remaps are rejected',()=>{const d=db();assert.throws(()=>ws.prepare(d,credit.replaceAll('CAD','USD'),{account:'Card'}),/CAD/);assert.throws(()=>ws.prepare(d,credit,{account:'TFSA'}),/account type/);d.accounts[0].sourceIdentifiers=[{provider:'wealthsimple',source:'source',kind:'chequing'}];const cheq='transaction_date,transaction_type,status,payee,amount,currency,account_number\n2026-11-10,Deposit,Completed,Pay,100,CAD,source';assert.throws(()=>ws.prepare(d,cheq,{accountMap:{source:'cash'}}),/already mapped/);});

test('raw Wealthsimple camel-case transaction types identify card payments, transfers, and reviewable e-transfers',()=>{const d=db(),file='transaction_date,transaction_type,transaction_sub_type,status,payee,amount,currency,account_number\n2026-11-10,CreditCardPayment,,Completed,,-100,CAD,SOURCE\n2026-11-10,InternalTransfer,,Completed,,100,CAD,SOURCE\n2026-11-10,P2PPayment,ETransfer,Completed,,-10,CAD,SOURCE';const {s}=staged(d,file,'Cash');assert.equal(s.rows[0].transaction.category,'Credit Card Payment');assert.equal(s.rows[1].transaction.category,'Transfer');assert.equal(s.rows[2].transaction.merchant,'E-transfer');assert.equal(s.rows[2].transaction.reviewRequired,true);});

test('suggests only an unambiguous source-bound or institution-matched account',()=>{const accounts=[{id:'ws',name:'Visa',institution:'Wealthsimple',type:'credit'},{id:'rbc',name:'RBC Visa',institution:'RBC',type:'credit'}];assert.equal(ws.suggestAccount(accounts,'credit').id,'ws');assert.equal(ws.suggestAccount([...accounts,{id:'ws2',name:'Wealthsimple card 2',type:'credit'}],'credit'),null);assert.equal(ws.suggestAccount([accounts[1]],'credit'),null);});
test('auto-selected card inherits its account owner, allows override, and keeps shared ownership inherited',()=>{const d=db();d.accounts[0].institution='Wealthsimple';d.accounts[0].owners=['Rebekah'];let input=ws.prepare(d,credit);let s=prepareCsv(d,input.csvText,'file.csv');assert.equal(s.rows[0].transaction.person,'Rebekah');input=ws.prepare(d,credit,{owner:'Timothy'});s=prepareCsv(d,input.csvText,'file.csv');assert.equal(s.rows[0].transaction.person,'Timothy');d.accounts[0].owners=['Timothy','Rebekah'];input=ws.prepare(d,credit);s=prepareCsv(d,input.csvText,'file.csv');assert.equal(s.rows[0].transaction.person,'');});

test('Wealthsimple cash statements with amount-derived fingerprints require review across file subsets',()=>{
 const d=db();
 const text='transaction_date,transaction_type,status,merchant,amount,currency\n2026-11-10,Purchase,Pending,CAFE HOLD,-25,CAD';
 const prepare=(csv,filename)=>{
  const input=ws.prepare(d,csv,{account:'Card'});
  const stage=prepareCsv(d,input.csvText,filename);
  reconcile.annotate(d,stage,reconcile.wealthsimpleStatementInput(d,stage,input));
  return stage;
 };
 const pending=prepare(text,'authorization.csv').rows[0];
 const saved={...pending.transaction,id:'saved',importSources:[{key:pending.providerSource.key}]};
 d.transactions.push(saved);
 const confirmed=text.replace('Pending,CAFE HOLD,-25','Completed,CAFE CHARGE,-31');
 const stage=prepare(confirmed,'posted.csv');
 assert.equal(stage.rows[0].existingCandidates[0].replacement,true);
 assert.deepEqual(reconcile.bulkDecisions(stage,'match'),[]);
 reconcile.choose(d,stage,[{rowId:stage.rows[0].id,choice:'match',candidateIndex:0}]);
 assert.equal(reconcile.apply(d,stage,reconcile.plan(d,stage)),1);
 assert.equal(saved.amount,-31);
 assert.equal(saved.pendingAuthorization.amount,-25);
 assert.equal(prepare(confirmed,'posted.csv').rows[0].duplicate,true);
 const overlap=prepare(confirmed,'overlap.csv').rows[0];
 assert.equal(overlap.existingReviewRequired,true);
 assert.equal(overlap.duplicate,false);
});

test('An overlapping statement cannot duplicate an owner-funded purchase allocated to someone else',()=>{
 const d=db();
 const input=ws.prepare(d,credit,{account:'Card'});
 const before=prepareCsv(d,input.csvText,'first.csv');
 reconcile.annotate(d,before,reconcile.wealthsimpleStatementInput(d,before,input));
 const parent={...before.rows[0].transaction,id:'shared',splits:[{amount:-101.75,person:'Other',category:'Rent'}]};
 d.transactions.push(parent);
 const shorter=ws.prepare(d,credit.split('\n').slice(0,2).join('\n'),{account:'Card'});
 const stage=prepareCsv(d,shorter.csvText,'second.csv');
 reconcile.annotate(d,stage,reconcile.wealthsimpleStatementInput(d,stage,shorter),[]);
 assert.equal(stage.rows[0].include,false);
 assert.equal(stage.rows[0].excluded,true);
 assert.match(stage.rows[0].error,/Everyone/);
 assert.equal(stage.rows[0].existingCandidates,undefined);
 const everyone=prepareCsv(d,shorter.csvText,'second.csv');
 reconcile.annotate(d,everyone,reconcile.wealthsimpleStatementInput(d,everyone,shorter));
 assert.equal(everyone.rows[0].existingCandidates[0].ids[0],parent.id);
 assert.equal(parent.splits[0].person,'Other');
});
