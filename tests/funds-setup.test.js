'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{validate,prepare}=require('../backend/src/modules/forecast/funds-setup'),{project}=require('../backend/src/modules/forecast/cash-plan');
const db=()=>({accounts:[{id:'a',name:'Chequing',type:'checking',balance:2000,balanceAsOf:'2026-11-08'},{id:'cc',name:'Visa',type:'credit',balance:1000,balanceAsOf:'2026-11-08',statementCloseDate:'2026-10-31',paymentDueDate:'2026-11-20',statementBalance:500,payFromAccountId:'a'}],transactions:[],bills:[],loans:[],billPayments:[]});
const setup=()=>({accountId:'a',cardId:'cc',payWith:'credit',buffer:100,days:90,dailySpend:0,incomeAmount:2400,incomeDate:'2026-11-13',incomeFrequency:'biweekly',extra:[{label:'Rent from partner',date:'2026-11-15',amount:900,kind:'incoming',frequency:'monthly'},{label:'Japan trip transfer',date:'2026-11-11',amount:-2300,frequency:'once'}],charges:[{cardId:'cc',label:'Rent via Chexy',date:'2026-11-10',amount:1800,feePercent:1.75,frequency:'monthly'}]});
test('scheduled e-transfers and direct bills survive rollover and posted imports replace estimates',()=>{
 const data=db();
 data.scheduledTransfers=[
  {id:'bell',label:'Home internet',amount:65,date:'2026-11-29',frequency:'monthly',fromPerson:'Example Partner',toAccountId:'a'},
  {id:'couch',label:'Furniture reimbursement',amount:157.26,date:'2026-11-30',frequency:'monthly',toAccountId:'a',paidDates:['2026-11-30']},
  {id:'parking',label:'Parking',amount:87.50,date:'2026-12-01',frequency:'monthly',toAccountId:'a'},
  {id:'old',label:'Already in balance',amount:20,date:'2026-11-07',frequency:'once',toAccountId:'a'}
 ];
 data.bills=[{id:'utility',name:'Utility Company',amount:45,payFromAccountId:'a',nextDueDate:'2026-11-30',frequency:'once'}];
 const run=()=>{
  const p=prepare(data,{accountId:'a',incomeSource:'none',days:30},'2026-12-01');
  return {forecast:project(data,p.account,p.input),confirmed:p.confirmed};
 };
 let result=run();
 assert.equal(result.forecast.estimatedIncome,222.26);
 assert.equal(result.forecast.estimatedExpenses,45);
 assert.equal(result.forecast.startingBalance,2177.26);
 assert.equal(result.forecast.timeline[0].events.find(event=>event.label==='Parking').amount,87.5);
 data.transactions.push(
  {id:'internet',accountId:'a',date:'2026-11-30',amount:65,merchant:'Example Partner',originalStatement:'INTERAC E-TRANSFER Example Partner'},
  {id:'utility-charge',accountId:'a',date:'2026-11-30',amount:-45,merchant:'Utility Company'}
 );
 require('../backend/src/modules/bills/matching').sync(data,'2026-12-01');
 result=run();
 assert.equal(result.forecast.startingBalance,2177.26);
 assert.equal(result.forecast.estimatedIncome,157.26);
 assert.equal(result.forecast.estimatedExpenses,0);
 assert.equal(result.confirmed.find(row=>row.label==='Home internet').transactionId,'internet');
 assert.equal(data.billPayments[0].transactionId,'utility-charge');
});
test('purchase impacts preserve two card IDs at the same institution and enforce the owner view',()=>{
 const data=db();
 const card=data.accounts[1];
 Object.assign(card,{institution:'North Coast',person:'Alex'});
 data.accounts.push({...card,id:'cc2',name:'North Coast Travel',person:'Sam',statementCloseDate:'2026-11-05',paymentDueDate:'2026-11-26'});
 data.accounts[0].owners=['Alex','Sam'];
 data.fundsSetups=['','Alex'].map(scope=>({userId:'u',scope,accountId:'a',days:60,incomeSource:'none'}));
 let check;
 require('../backend/src/modules/forecast/funds-setup-routes')({get(){},put(){},post(path,auth,handler){check=handler;}},{
  getDb:()=>data,readDb:req=>require('../backend/src/app/owner-scope').scopedDb({...data,transfers:[]},req.query.scopeOwner)
 });
 const run=scopeOwner=>{
  let result,status=200;
  check({user:{id:'u'},query:{scopeOwner},body:{date:'2026-11-08',amount:500,purchaseAccountId:'cc',purchases:[{amount:250,date:'2026-11-08',purchaseAccountId:'cc2'}]}},
   {status(code){status=code;return this;},json(value){result=value;}});
  return {status,result};
 };
 const {status,result}=run('');
 assert.equal(status,200);
 assert.deepEqual(result.purchaseImpacts.map(row=>[row.accountId,row.account,row.amount,row.accountType]),[
  ['cc','Visa',500,'credit'],['cc2','North Coast Travel',250,'credit']
 ]);
 assert.deepEqual(result.purchaseImpacts.map(row=>[row.statementClose,row.dueDate,row.date]),[
  ['2026-11-30','2026-12-20','2026-12-20'],['2026-12-05','2026-12-26','2026-12-26']
 ]);
 assert.equal(run('Alex').status,400);
 delete data.accounts[2].paymentDueDate;
 const unknown=run('').result.purchaseImpacts.find(row=>row.accountId==='cc2');
 assert.equal(unknown.date,null);
 assert.equal(unknown.cashAmount,null);
});
test('a missed recurring expense after the snapshot is estimated until a matching posted row replaces it',()=>{
 const data=db();
 const settings={accountId:'a',incomeSource:'none',days:30,extra:[{label:'Insurance',date:'2026-11-10',amount:-120,frequency:'monthly'}]};
 const run=()=>{const result=prepare(data,settings,'2026-11-12');return project(data,result.account,result.input);};
 const estimate=run();
 assert.equal(estimate.estimatedExpenses,120);
 assert.equal(estimate.startingBalance,1880);
 data.transactions.push({id:'posted',accountId:'a',account:'Old chequing name',date:'2026-11-10',merchant:'Insurance',amount:-120});
 const posted=run();
 assert.equal(posted.estimatedExpenses,0);
 assert.equal(posted.startingBalance,1880);
});
test('dashboard purchase date preserves the Toronto forecast start and baseline horizon', () => {
 const data = db();
 const today = new Intl.DateTimeFormat('en-CA', {timeZone:'America/Toronto'}).format(new Date());
 const purchaseDate = new Date(Date.parse(today) + 21 * 86400000).toISOString().slice(0, 10);
 data.accounts = [{id:'a', name:'Chequing', type:'checking', balance:2000, balanceAsOf:today}];
 data.fundsSetups = [{userId:'u', scope:'', accountId:'a', incomeSource:'none', days:30}];
 let check;
 const app = {get(){}, put(){}, post(path, auth, handler){ check = handler; }};
 require('../backend/src/modules/forecast/funds-setup-routes')(app, {getDb:() => data, readDb:() => data});
 const req = {user:{id:'u'}, query:{}, body:{forecastFromToday:true, purchaseDate, amount:50}};
 let result;
 check(req, {json(value){ result = value; }, status(code){ assert.fail('Unexpected status '+code); }});
 assert.equal(result.start, today);
 assert.deepEqual(result.timeline.map(row => row.date), result.baseline.timeline.map(row => row.date));
 assert.equal(result.events.find(event => event.id === 'purchase').date, purchaseDate);
 assert.equal(result.timeline[20].balance, 2000);
 assert.equal(result.timeline[21].balance, 1950);
});
test('saved setup rolls pay and transfers forward, charges Chexy plus fee to the card and warns before payday',()=>{const d=db(),s=validate(setup(),d),before=JSON.stringify(d),p=prepare(d,s,'2026-11-08'),r=project(d,p.account,{...p.input,amount:500});assert.equal(r.purchasePaymentDate,'2026-12-20');assert.ok(r.events.some(e=>e.label==='Japan trip transfer'&&e.amount===-2300));assert.equal(r.events.filter(e=>e.label==='Expected take-home pay').length,7);assert.ok(r.events.find(e=>e.kind==='Card payment'&&e.date==='2026-12-20').parts.some(p=>p.label==='Rent via Chexy'&&p.amount===1831.5));assert.ok(r.firstNegative);assert.equal(r.firstNegative.date,'2026-11-11');assert.equal(JSON.stringify(d),before);});
test('already received pay is in cash once, same-size expectations cannot consume the same actual row twice',()=>{const d=db();d.accounts[0].balanceAsOf='2026-11-07';d.transactions=[{id:'pay',account:'Chequing',date:'2026-11-08',merchant:'Employer Deposit',amount:2400}];const s=validate({...setup(),incomeDate:'2026-11-08',extra:[{label:'Partner repayment',date:'2026-11-08',amount:2400,kind:'incoming'}],charges:[]},d),p=prepare(d,s,'2026-11-08'),r=project(d,p.account,{...p.input,amount:0});assert.equal(p.confirmed.length,1);assert.equal(r.startingBalance,4400);assert.equal(p.input.extra.filter(e=>e.date==='2026-11-08').length,1);});
test('pay after the last balance remains estimated until a matching import verifies it',()=>{const d=db();d.accounts[0].balanceAsOf='2026-11-13';const s=validate({...setup(),incomeDate:'2026-11-06',extra:[],charges:[]},d);let p=prepare(d,s,'2026-11-23'),r=project(d,p.account,{...p.input,amount:0}),pending=p.input.extra.find(e=>e.awaitingImport);assert.equal(pending.expectedDate,'2026-11-20');assert.equal(pending.date,'2026-11-23');assert.match(pending.label,/awaiting import/);assert.equal(r.recordedCash,2000);assert.equal(r.estimatedIncome,2400);assert.equal(r.startingBalance,4400);assert.equal(r.timeline[0].balance,3900);d.transactions=[{id:'pay',account:'Chequing',date:'2026-11-20',merchant:'Employer Deposit',amount:2400}];p=prepare(d,s,'2026-11-23');r=project(d,p.account,{...p.input,amount:0});assert.equal(p.input.extra.some(e=>e.awaitingImport),false);assert.equal(p.confirmed.some(e=>e.label==='Paycheque'&&e.date==='2026-11-20'),true);assert.equal(r.startingBalance,4400);assert.equal(r.timeline[0].balance,3900);});
test('same-day recorded Chexy charge is not charged again; unrelated equal spending stays separate',()=>{const d=db();d.transactions=[{id:'rent',account:'Visa',date:'2026-11-08',merchant:'Rent via Chexy',amount:-1831.5}];const s=validate({...setup(),charges:[{cardId:'cc',label:'Rent via Chexy',date:'2026-11-08',amount:1800,feePercent:1.75,frequency:'once'}]},d);let p=prepare(d,s,'2026-11-08');assert.equal(p.input.plannedCharges.length,0);d.transactions[0].merchant='Other purchase';p=prepare(d,s,'2026-11-08');assert.equal(p.input.plannedCharges.length,1);});
test('old one-time transfers expire, anchors roll to latest statement conservatively, fresh CSV balances win',()=>{const d=db(),s=validate(setup(),d);d.accounts[1].balance=2200;d.accounts[1].balanceAsOf='2026-12-04';const p=prepare(d,s,'2026-12-05');assert.ok(!p.input.extra.some(e=>e.label==='Japan trip transfer'));assert.equal(p.input.cards[0].statementCloseDate,'2026-11-30');assert.equal(p.input.cards[0].statementBalance,null);const r=project(d,p.account,{...p.input,amount:0});assert.equal(r.cardPayments[0].balance,2200);assert.equal(r.cardPayments[0].estimated,true);});
test('rolling a card cycle also rolls its statement issue date',()=>{const d=db(),s=validate(setup(),d),card=d.accounts[1];card.statementCloseDate='2026-10-20';card.statementIssueDate='2026-11-03';card.paymentDueDate='2026-11-12';const p=prepare(d,s,'2026-11-23');assert.deepEqual(p.input.cards[0],{id:'cc',statementCloseDate:'2026-11-20',statementIssueDate:'2026-12-03',paymentDueDate:'2026-12-12',statementBalance:null,cycleEstimated:true});assert.doesNotThrow(()=>project(d,p.account,{...p.input,amount:0}));});
test('a loan payment before expected pay reports the first negative date and cause',()=>{const d=db();d.loans=[{id:'loan',name:'Car payment',balance:5000,monthlyPayment:2500,nextDueDate:'2026-11-10',payFromAccountId:'a'}];const s=validate({...setup(),extra:[],charges:[]},d),p=prepare(d,s,'2026-11-08'),r=project(d,p.account,{...p.input,amount:0});assert.equal(r.firstNegative.date,'2026-11-10');assert.equal(r.firstNegative.label,'Car payment');assert.equal(r.firstNegative.balance,-500);assert.equal(r.canAfford,false);});
test('invalid setup, fees and foreign cards are rejected',()=>{const d=db();assert.throws(()=>validate({...setup(),days:5},d),/30/);assert.throws(()=>validate({...setup(),charges:[{...setup().charges[0],feePercent:101}]},d),/fee/);assert.throws(()=>validate({...setup(),cardId:'foreign'},d),/Select a card/);});
test('combined and partial partner deposits do not count both the receipt and the entire expected repayment',()=>{const d=db();d.accounts[0].balanceAsOf='2026-11-07';d.transactions=[{id:'combined',account:'Chequing',date:'2026-11-08',merchant:'Partner e-transfer',amount:950}];const s=validate({...setup(),incomeAmount:0,extra:[{label:'Partner e-transfer rent half',date:'2026-11-08',amount:900,kind:'incoming'},{label:'Partner e-transfer utilities half',date:'2026-11-08',amount:100,kind:'incoming'}],charges:[]},d);let p=prepare(d,s,'2026-11-08');assert.equal(p.input.extra.reduce((n,r)=>n+r.amount,0),50);assert.equal(project(d,p.account,{...p.input,amount:0}).startingBalance,2950);d.transactions[0].amount=1000;p=prepare(d,s,'2026-11-08');assert.equal(p.input.extra.length,0);});

test('an unrelated deposit does not cancel expected salary',()=>{
 const data=db();
 data.accounts[0].balanceAsOf='2026-11-13';
 data.transactions.push({id:'refund',account:'Chequing',date:'2026-11-20',merchant:'Store refund',amount:2400});
 const saved=validate({...setup(),incomeDate:'2026-11-06',extra:[],charges:[]},data);
 const {input,confirmed}=prepare(data,saved,'2026-11-21');
 assert.equal(confirmed.length,0);
 assert.equal(input.extra.find(row=>row.awaitingImport).amount,2400);
});

test('Funds Check applies an imported partial statement payment exactly once',()=>{
 const data=db();
 const card=data.accounts.find(account=>account.type==='credit');
 card.balance=2000;
 card.statementBalance=1000;
 card.statementBalanceAsOf='2026-10-31';
 data.transactions.push({
  id:'partial',account:card.name,date:'2026-11-06',amount:200,category:'Credit Card Payment'
 });
 const saved=validate({...setup(),extra:[],charges:[]},data);
 const {account,input}=prepare(data,saved,'2026-11-08');
 const result=project(data,account,{...input,amount:0});
 assert.equal(result.cardPayments[0].statementRemaining,800);
});

test('prior payday contributes to opening cash before a same-day card payment',()=>{
 const data=db();
 data.accounts[0].balance=909.22;
 data.accounts[0].balanceAsOf='2026-11-13';
 const saved=validate({...setup(),incomeDate:'2026-11-06',extra:[],charges:[]},data);
 const before=JSON.stringify(data);
 const {account,input}=prepare(data,saved,'2026-11-23');
 const result=project(data,account,{...input,amount:0});
 assert.equal(result.recordedCash,909.22);
 assert.equal(result.estimatedIncome,2400);
 assert.equal(result.startingBalance,3309.22);
 assert.equal(result.minimum,2809.22);
 assert.equal(result.timeline[0].balance,2809.22);
 assert.equal(input.extra.find(row=>row.awaitingImport).expectedDate,'2026-11-20');
 assert.equal(JSON.stringify(data),before);
});

test('a newer balance snapshot does not add the prior scheduled salary again',()=>{
 const data=db();
 data.accounts[0].balance=3309.22;
 data.accounts[0].balanceAsOf='2026-11-21';
 const saved=validate({...setup(),incomeDate:'2026-11-06',extra:[],charges:[]},data);
 const {account,input}=prepare(data,saved,'2026-11-23');
 const result=project(data,account,{...input,amount:0});
 assert.equal(input.extra.some(row=>row.awaitingImport),false);
 assert.equal(result.startingBalance,3309.22);
});

test('a payday after today cannot be treated as available opening cash for a later simulation',()=>{
 const data=db();
 data.accounts[0].balance=409.22;
 data.accounts[0].balanceAsOf='2026-11-13';
 const saved=validate({...setup(),incomeDate:'2026-11-06',extra:[],charges:[]},data);
 const {account,input}=prepare(data,saved,'2026-11-24');
 const result=project(data,account,{...input,estimateAsOf:'2026-11-19',amount:0});
 assert.equal(result.startingBalance,409.22);
 assert.equal(result.estimatedIncome,0);
});
