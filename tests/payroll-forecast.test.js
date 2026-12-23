'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{predict}=require('../backend/src/modules/payroll/payroll-forecast'),{prepare,validate}=require('../backend/src/modules/forecast/funds-setup'),migrate=require('../backend/src/modules/bills/funds-bills-migration'),{project}=require('../backend/src/modules/forecast/cash-plan');
const stub=(id,date,net=2400,person='Timothy',employer='Employer')=>({id,person,employer,payDate:date,frequency:26,current:{net}});
test('predicts biweekly pay from the newest saved statement, not stale manual values or another profile',()=>{const db={users:[{id:'u',name:'Timothy'}],accounts:[{id:'a',type:'checking',name:'Chequing',balance:5000,balanceAsOf:'2026-11-08'}],transactions:[],bills:[],loans:[],payrollRecords:[stub('1','2026-10-16'),stub('2','2026-10-30',2450),stub('gf','2026-11-06',8000,'Rebekah')]};const setup=validate({accountId:'a',payWith:'checking',incomeSource:'payroll',payrollOwner:'Timothy',incomeAmount:9999},db),p=prepare(db,setup,'2026-11-08');assert.equal(p.payrollPrediction.amount,2450);assert.equal(p.payrollPrediction.nextDate,'2026-11-13');assert.ok(p.input.extra.filter(e=>e.label==='Expected take-home pay').every(e=>e.amount===2450));db.payrollRecords.push(stub('3','2026-11-06',2500));assert.equal(prepare(db,setup,'2026-11-08').payrollPrediction.amount,2500);});
test('does not silently mix employers or invent pay without statements; old pay is flagged',()=>{const db={payrollRecords:[stub('1','2026-01-02'),stub('2','2026-01-09',100,'Timothy','Second employer')]};assert.match(predict(db,'Timothy','','2026-11-08','2027-02-01').warning,/Choose an employer/);assert.match(predict(db,'Timothy','Employer','2026-11-08','2027-02-01').warning,/days old/);assert.match(predict(db,'Rebekah','','2026-11-08','2027-02-01').warning,/No saved/);});
test('can infer stable biweekly intervals, but does not guess semimonthly schedules',()=>{const rows=[stub('1','2026-10-02'),stub('2','2026-10-16'),stub('3','2026-10-30')].map(r=>({...r,frequency:0}));assert.equal(predict({payrollRecords:rows},'Timothy','','2026-11-08','2026-12-31').frequency,'biweekly');assert.match(predict({payrollRecords:[{...rows[0],frequency:24}]},'Timothy','','2026-11-08','2026-12-31').warning,/frequency needs review/);});
test('moves legacy card charges to Bills once, with fee and payment card preserved',()=>{let i=0;const db={users:[{id:'u',name:'Timothy'}],accounts:[{id:'a',name:'Chequing',type:'checking'},{id:'c',name:'Visa',type:'credit',balance:0,balanceAsOf:'2026-11-08',statementBalance:0,statementCloseDate:'2026-10-31',paymentDueDate:'2026-11-20',payFromAccountId:'a'}],transactions:[],loans:[],billPayments:[],bills:[],fundsSetups:[{id:'s',userId:'u',scope:'Timothy',charges:[{id:'rent',label:'Rent via Chexy',amount:1800,feePercent:1.75,cardId:'c',date:'2026-11-10',frequency:'monthly'}]}]};assert.equal(migrate(db,()=>String(++i)),true);assert.equal(db.bills.length,1);assert.equal(db.bills[0].processingFeePercent,1.75);assert.equal(migrate(db,()=>String(++i)),false);const r=project(db,db.accounts[0],{start:'2026-11-08',end:'2026-12-31',opening:5000,asOf:'2026-11-08',purchaseDate:'2026-11-08',amount:0});assert.equal(r.events.find(e=>e.kind==='Card payment').amount,-1831.5);assert.equal(db.fundsSetups[0].charges.length,0);});
test('schedule continues after the newest verified pay and refreshes its amount from a new stub',()=>{
 const db={accounts:[],transactions:[],payrollRecords:[{...stub('1','2026-11-06',2498.82),hourlyRate:51.097}]};const first=predict(db,'Timothy','','2026-11-17','2027-01-05');assert.deepEqual(first.dates.slice(0,3),['2026-11-20','2026-12-04','2026-12-18']);assert.equal(first.hourlyRate,51.097);assert.ok(first.nonBusinessDates.includes('2027-01-01'));
 assert.ok(!predict(db,'Timothy','','2026-11-06','2026-11-30').dates.includes('2026-11-06'));
 db.payrollRecords.push(stub('2','2026-11-20',2500));assert.equal(predict(db,'Timothy','','2026-11-21','2026-12-31').amount,2500);
});
test('monthly payroll plans use exact known pays and the correct number of future paydays',()=>{
 const {monthlyPlans}=require('../backend/src/modules/payroll/payroll-forecast');const d={payrollRecords:[stub('1','2026-10-23',2052.32),stub('2','2026-11-06',2498.82)]};assert.equal(monthlyPlans(d,'2026-11','2026-11-17')[0].amount,4997.64);assert.equal(monthlyPlans(d,'2027-01','2026-11-17')[0].amount,7496.46);
});

test('the cash forecast averages three same-employer deposits while preserving posted cash and the verified schedule',()=>{
 const account={id:'cash',type:'checking',name:'Chequing',person:'Timothy',balance:1000,balanceAsOf:'2026-11-10'};
 const deposit=(id,date,amount,overrides={})=>({
  id,date,amount,accountId:account.id,account:account.name,person:'Timothy',category:'Paychecks',originalStatement:'Employer Payroll',...overrides,
 });
 const db={accounts:[account],bills:[],loans:[],payrollRecords:[stub('verified','2026-11-06',2100.01)],transactions:[
  deposit('older','2026-10-22',1999),deposit('first','2026-11-05',2100.01),
  deposit('second','2026-11-19',2300.01),deposit('third','2026-12-02',2600.01,{bankPostedDate:'2026-12-03'}),
 ]};
 const setup={accountId:account.id,days:30,incomeSource:'payroll',payrollOwner:'Timothy',payrollEmployer:'Employer'};
 const prepared=prepare(db,setup,'2026-12-08','Timothy');
 assert.equal(prepared.payrollPrediction.amount,2333.34);
 assert.equal(prepared.payrollPrediction.nextDate,'2026-12-18');
 assert.equal(prepared.payrollPrediction.basis,'Average of the last 3 posted paycheques');
 assert.deepEqual(prepared.confirmed.map(row=>[row.transactionId,row.actualAmount]),[['second',2300.01],['third',2600.01]]);
 const result=project(db,account,{...prepared.input,amount:0});
 assert.equal(result.recordedCash,5900.02);
 assert.equal(result.startingBalance,5900.02);
 assert.deepEqual(result.events.map(row=>[row.date,row.amount]),[
  ['2026-12-18',2333.34],['2027-01-01',2333.34],
 ]);
 assert.equal(result.timeline.find(day=>day.date==='2026-12-18').balance,8233.36);
 assert.equal(result.endBalance,10566.70);

 const estimate=()=>predict(db,'Timothy','Employer','2026-12-08','2027-01-07',{fundingAccount:account});
 db.transactions.push(
  deposit('different-owner','2026-12-05',9000,{person:'Rebekah'}),
  deposit('different-account','2026-12-05',9000,{accountId:'other'}),
  deposit('different-employer','2026-12-05',9000,{originalStatement:'Unrelated Payroll'}),
  deposit('pending','2026-12-05',9000,{pending:true}),
  deposit('transfer','2026-12-05',9000,{manualTransfer:true}),
  deposit('future','2026-12-07',9000,{bankPostedDate:'2026-12-09'}),
 );
 assert.equal(estimate().amount,2333.34);
 db.transactions.push(deposit('ambiguous','2026-11-05',500));
 assert.equal(estimate().amount,2100.01);
 assert.equal(estimate().basis,'Latest verified net pay');
});
