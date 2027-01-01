'use strict';
function active(b,date){return !['paused','cancelled'].includes(b.status)&&(!b.startDate||date>=b.startDate)&&(!b.endDate||date<=b.endDate);}
function dates(b,from,to){
 if (b.endDate && b.endDate < to) to=b.endDate;
 const scheduled=b.paymentMethod==='chexy'
  ?require('./charge-dates').occurrences(b,from,to).filter(r=>!b.nextDueDate||r.date>=b.nextDueDate).map(r=>r.date)
  :require('../forecast/dates').recurring(b.scheduleAnchorDate||b.nextDueDate,b.frequency||'monthly',b.nextDueDate&&b.nextDueDate>from?b.nextDueDate:from,to);
 const reopened=require('./payment-corrections').reopenedDates(b).filter(date=>date>=from&&date<=to);
 return reopened.length?[...new Set([...scheduled,...reopened])].sort():scheduled;
}
function unscheduledBills(db,date){
 return db.bills.filter(b=>!b.nextDueDate&&b.paymentMethod!=='chexy'&&
  !['paused','cancelled'].includes(b.status)&&(!b.endDate||b.endDate>=date));
}
function loanIsScheduled(db,id,date){
 const loan=db.loans?.find(row=>row.id===id);
 if(loan?.maturityDate && date>loan.maturityDate) return true;
 return (db.linkedBillSchedules||db.bills).some(b=>b.linkedLoanId===id&&active(b,date));
}
function agenda(db,date,days=30,historyDays=30){const {recurring}=require('../forecast/dates'),cost=require('./cost');const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days-1);const end=d.toISOString().slice(0,10),upcoming=[],inactive=[];
 const settlements=require('./settlements'),explicit=settlements.splitPayments(db,date);
 const paymentState=(bill,on)=>settlements.occurrence(bill,on,explicit,db.billPayments,date);
 for(const b of db.bills){if(!active(b,date)&&(!b.startDate||b.startDate>end)||['paused','cancelled'].includes(b.status)||b.endDate&&b.endDate<date){inactive.push({...b,state:b.endDate&&b.endDate<date?'Ended':b.status||'Not started'});continue;}const before=upcoming.length;for(const on of dates(b,date,end)){const payment=paymentState(b,on);if(!active(b,on)||['paid','asserted'].includes(payment.status))continue;upcoming.push({id:b.id,type:'bill',name:b.name,date:on,amount:payment.remaining,settlementStatus:payment.status,settled:payment.settled,offset:payment.offset,direction:b.direction||'outgoing',estimate:b.kind==='variable',kind:b.kind||'fixed',group:b.billGroup||'personal',accountId:b.payFromAccountId||'',status:'upcoming',endDate:b.endDate||'',providerDueDate:b.paymentMethod==='chexy'?require('./charge-dates').providerDate(b,on):on===b.nextDueDate?b.providerDueDate||'':'',paymentMethod:b.paymentMethod||'',note:b.note||''});}if(b.nextDueDate&&b.nextDueDate<date&&active(b,b.nextDueDate)&&!['paid','asserted'].includes(paymentState(b,b.nextDueDate).status)){const payment=paymentState(b,b.nextDueDate);upcoming.push({id:b.id,type:'bill',name:b.name,date:b.nextDueDate,amount:payment.remaining,settlementStatus:payment.status,settled:payment.settled,offset:payment.offset,direction:b.direction||'outgoing',estimate:b.kind==='variable',kind:b.kind||'fixed',group:b.billGroup||'personal',accountId:b.payFromAccountId||'',status:'unconfirmed',endDate:b.endDate||'',providerDueDate:b.paymentMethod==='chexy'?require('./charge-dates').providerDate(b,b.nextDueDate):b.providerDueDate||'',paymentMethod:b.paymentMethod||'',note:b.note||''});}if(upcoming.length===before)inactive.push({...b,state:'Outside this window'});}
 for(const l of db.loans.filter(l=>Number(l.balance)>0))for(const on of recurring(l.nextDueDate,'monthly',date,end))if(!loanIsScheduled(db,l.id,on))upcoming.push({id:l.id,type:'loan',name:l.name,date:on,amount:Number(l.monthlyPayment||0),kind:'fixed',group:'personal',accountId:l.payFromAccountId||'',status:'upcoming'});
 const pastStart=new Date(date+'T12:00:00Z');pastStart.setUTCDate(pastStart.getUTCDate()-(historyDays||30));const historyFrom=historyDays===null?"0001-01-01":pastStart.toISOString().slice(0,10),unscheduledCards=[];
 for(const card of db.accounts.filter(a=>a.type==='credit'&&!a.archived)){
  const statement=require('./card-statement').estimate(db,card,date);
  if(!statement){unscheduledCards.push({id:card.id,name:card.name});continue;}
  const addCard=(due,amount,estimated,statementCloseDate)=>{if(amount<=0||due>end)return;upcoming.push({id:card.id,type:'credit-card',name:card.name,date:due,amount,estimate:estimated,kind:estimated?'variable':'fixed',group:'personal',accountId:card.payFromAccountId||'',status:due<date?'unconfirmed':'upcoming',statementCloseDate,
    outstandingVerified:!estimated&&card.statementBalanceAsOf>due&&card.statementBalanceAsOf<=date});};
  addCard(statement.paymentDueDate,statement.statementRemaining,statement.estimated,statement.statementCloseDate);
  if(statement.nextPaymentDueDate<=end)addCard(statement.nextPaymentDueDate,statement.unbilled,true,statement.nextCloseDate);
 }
 const cardPayments=(db.transactions||[]).filter(t=>!t.pending&&!t.hidden&&t.category==='Credit Card Payment'&&Number(t.amount)>0&&t.date>=historyFrom&&t.date<=date).flatMap(t=>{const card=db.accounts.find(a=>a.type==='credit'&&(a.id===t.accountId||require('../accounts/account-names').matches(a,t.account)));return card?[{id:'card-payment:'+t.id,name:card.name,date:t.date,amount:Number(t.amount),accountId:card.id,transactionId:t.id,source:'transaction-match',paymentType:'credit-card'}]:[];});
 for(const row of upcoming){
  const b=db.bills.find(b=>b.id===row.id);
  if(!b)continue;
  const {baseAmount,processingFee,amountConfirmed}=cost.amounts(b,row.date);
  Object.assign(row,{baseAmount,processingFee,amountConfirmed,category:b.category,
   ...(b.providerMethod && {providerMethod:b.providerMethod}),
   ...(b.kind==='variable'&&{estimatedBase:cost.amounts({...b,occurrenceAmounts:undefined},row.date).baseAmount}),
   estimate:b.kind==='variable'&&!amountConfirmed,statement:require('./statements').forCharge(b,row.date,date)});
 }
 const lastChargeAccounts={};
 const accounts=new Map(db.accounts.filter(account=>account.type==='credit').map(account=>[account.id,account]));
 for(const match of [...(db.billPayments||[])].sort((a,b)=>b.date.localeCompare(a.date))){
  if(match.source!=='transaction-match'||lastChargeAccounts[match.billId]||match.date>date)continue;
  const account=accounts.get(match.accountId);
  if(account)lastChargeAccounts[match.billId]=account.name;
 }
 const offsets = db.bills.flatMap(bill => Object.entries(bill.settlementOccurrences || {}).flatMap(([dueDate, record]) =>
  (record.adjustments || []).filter(item => item.date >= historyFrom && item.date <= date).map(item => ({
   id:item.id, billId:bill.id, name:bill.name, dueDate, date:item.date, amount:Math.abs(item.amount),
   direction:bill.direction || 'outgoing', status:item.kind === 'offset-reversal' ? 'Offset reversed' : 'No-cash offset',
  }))));
 const {priority,comparePriority}=require('./priority');
 const {needsConfirmation,history}=require('./confirmation').reviewOccurrences(db,date);
 const ownerHistory=history.filter(row=>row.dueDate>=historyFrom);
 for(const row of [...upcoming,...needsConfirmation])row.priority=priority(row,date);
 const occurrenceKey=row=>`${row.type==='credit-card'?'card':'bill'}:${row.billId||row.id}:${row.dueDate||row.date}`;
 const activeRows=new Map(upcoming.map(row=>[occurrenceKey(row),row]));
 for(const row of needsConfirmation){
  const key=occurrenceKey(row);
  activeRows.set(key,{...activeRows.get(key),...row});
 }
 const prioritized=[...activeRows.values()].filter(row=>row.priority.state!=='resolved').sort(comparePriority);
 const corrections=db.bills.flatMap(bill=>(bill.paymentCorrections||[]).filter(row=>row.date>=historyFrom&&row.date<=date).map(row=>({
  id:row.id,name:row.name,billId:bill.id,amount:row.amount,date:row.date,dueDate:row.dueDate,
  direction:bill.direction||'outgoing',status:row.transactionId?'Payment link removed':'Confirmation undone',correction:true,
 })));
 return {date,end,unscheduledBills:unscheduledBills(db,date),historyFrom,offsets,corrections,lastChargeAccounts,unscheduledCards,needsConfirmation,prioritized,upcoming:upcoming.sort((a,b)=>a.date.localeCompare(b.date)||a.name.localeCompare(b.name)),inactive,paid:[...(db.billPayments||[]).filter(p=>p.date>=historyFrom&&p.date<=date).map(p=>p.providerBase!=null?{...p,kind:'variable',baseAmount:p.providerBase,amountConfirmed:true,settlementStatus:'paid',estimatedBase:cost.amounts(db.bills.find(b=>b.id===p.billId)||{},p.dueDate).baseAmount}:p.partialMatch&&db.bills.some(b=>b.id===p.billId)?{...p,settlementStatus:paymentState(db.bills.find(b=>b.id===p.billId),p.dueDate).status}:p),...explicit.filter(p=>p.date>=historyFrom&&db.bills.some(b=>b.id===p.billId)).map(p=>({...p,settlementStatus:paymentState(db.bills.find(b=>b.id===p.billId),p.dueDate).status})),...cardPayments,...ownerHistory].sort((a,b)=>b.date.localeCompare(a.date)),accounts:db.accounts.map(a=>({id:a.id,name:a.name,type:a.type,archived:!!a.archived}))};}
module.exports={unscheduledBills,active,agenda,dates,loanIsScheduled};
