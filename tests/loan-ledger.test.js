const {test}=require('node:test'),assert=require('node:assert/strict'),{sync}=require('../backend/src/modules/loans/loan-ledger');
function fixture(apr=0){return {loans:[{id:'l',person:'Timothy',balance:10000,balanceAsOf:'2026-11-16',apr,monthlyPayment:300,nextDueDate:'2026-11-30',paymentEndOfMonth:true}],accounts:[],bills:[{id:'b',person:'Timothy',linkedLoanId:'l',amount:300,processingFeePercent:1.75,paymentMethod:'chexy',providerDueDate:'2026-11-30',providerScheduleAnchorDate:'2026-11-30',providerEndOfMonth:true,frequency:'monthly',chargeLeadBusinessDays:3}],transactions:[{id:'t',date:'2026-11-25',amount:-305.25}],billPayments:[{billId:'b',transactionId:'t',dueDate:'2026-11-25'}],balanceHistory:[]};}
test('Chexy loan charge waits for provider date and reduces principal once, excluding fees',()=>{const db=fixture();sync(db,'2026-11-25');assert.equal(db.loans[0].balance,10000);sync(db,'2026-11-30');assert.equal(db.loans[0].balance,9700);assert.equal(db.loans[0].nextDueDate,'2026-12-31');assert.equal(db.loans[0].detectedPayments[0].fee,5.25);const snapshot=JSON.stringify(db);sync(db,'2026-11-30');assert.equal(JSON.stringify(db),snapshot);assert.equal(db.balanceHistory[0].balanceCents,970000);});
test('car interest is separate from principal and a removed/pending payment rebuilds safely',()=>{const db=fixture(3.16);sync(db,'2026-11-30');assert.equal(db.loans[0].detectedPayments[0].interest,26.33);assert.equal(db.loans[0].balance,9726.33);db.transactions[0].pending=true;sync(db,'2026-11-30');assert.equal(db.loans[0].balance,10000);assert.equal(db.balanceHistory.length,0);assert.equal(db.loans[0].nextDueDate,'2026-11-30');});
test('new reported balance anchors again and older payments are not deducted twice',()=>{const db=fixture();sync(db,'2026-11-30');db.loans[0].balance=9690;db.loans[0].balanceAsOf='2026-12-01';sync(db,'2026-12-01');assert.equal(db.loans[0].balance,9690);assert.equal(db.loans[0].detectedPayments.length,0);});
test('a new observation preserves the earlier payment and its original dated balance',()=>{
 const db=fixture(3.16);sync(db,'2026-11-30');
 const loan=db.loans[0],payment=structuredClone(loan.detectedPayments[0]),point=structuredClone(db.balanceHistory[0]);
 loan.balance=9690;loan.balanceAsOf='2026-12-01';delete loan.paymentBalanceAnchor;
 sync(db,'2026-12-01');
 assert.deepEqual(loan.priorPayments,[payment]);
 assert.deepEqual(db.balanceHistory,[{...point,source:'loan-payment-history',originalSource:'loan-payment-ledger'}]);
 assert.equal(sync(db,'2026-12-01'),false);
 assert.equal(loan.balance,9690);
});
test('ambiguous installments, missing transactions, wrong owners and pending charges are not applied',()=>{for(const change of [db=>db.billPayments.push({...db.billPayments[0]}),db=>db.transactions=[],db=>db.bills[0].person='Rebekah',db=>db.transactions[0].pending=true]){const db=fixture();change(db);sync(db,'2026-11-30');assert.equal(db.loans[0].balance,10000);}});
test('early Chexy delivery covers the same month lender installment',()=>{const db=fixture();Object.assign(db.bills[0],{providerDueDate:'2026-11-24',providerScheduleAnchorDate:'2026-11-24',providerEndOfMonth:false});db.transactions[0].date='2026-11-19';db.billPayments[0].dueDate='2026-11-19';sync(db,'2026-11-24');assert.equal(db.loans[0].balance,9700);assert.equal(db.loans[0].nextDueDate,'2026-12-31');});
