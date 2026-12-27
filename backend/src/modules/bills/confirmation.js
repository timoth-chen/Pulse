'use strict';
function transactionConfirmed(db,p,today){if(p.source==='split-settlement')return require('./settlements').splitPayments(db,today).some(row=>row.id===p.id);
return !!p.transactionId&&(db.transactions||[]).some(t=>t.id===p.transactionId&&!t.pending&&!t.hidden&&Number(t.amount)<0&&t.date<=today);}
function reviewOccurrences(db,today){const schedule=require('./schedule'),out=[],history=[],seen=new Set(),settlements=require('./settlements'),explicit=settlements.splitPayments(db,today);
 const add=r=>{const key=r.billId+':'+(r.dueDate||r.date);if(!seen.has(key)){seen.add(key);out.push(r);}};
 for(const p of db.billPayments||[]){if((p.dueDate||p.date)>=today||transactionConfirmed(db,p,today))continue;const b=(db.bills||[]).find(b=>b.id===p.billId);add({...p,id:p.billId,billId:p.billId,type:'paid',date:p.dueDate||p.date,kind:b?.kind||'fixed',group:b?.billGroup||'personal',status:'unconfirmed',manualConfirmation:true});}
 for(const b of db.bills||[]){if(['paused','cancelled'].includes(b.status))continue;const from=b.startDate||b.scheduleAnchorDate||b.nextDueDate;const reopened=require('./payment-corrections').reopenedDates(b).filter(date=>date<today);if((!from||from>=today)&&!reopened.length)continue;for(const on of new Set([...(from&&from<today?schedule.dates({...b,nextDueDate:from},from,today):[]),...reopened])){if(on>today||!schedule.active(b,on)||on===today&&!b.settlementOccurrences?.[on]?.ownerConfirmation)continue;const payments=(db.billPayments||[]).filter(p=>p.billId===b.id&&p.dueDate===on);const state=settlements.occurrence(b,on,explicit,payments,today), {baseAmount,processingFee,amountConfirmed}=require('./cost').amounts(b,on);if(state.status==='paid')continue;
 if(state.ownerConfirmedAsOf){
  history.push({id:b.id,billId:b.id,type:'paid',name:b.name,date:on,dueDate:on,amount:state.remaining,
   direction:b.direction||'outgoing',accountId:b.payFromAccountId||'',manualConfirmation:true,
   settlementStatus:'asserted',ownerConfirmedAsOf:state.ownerConfirmedAsOf,category:b.category,
   kind:b.kind||'fixed',group:b.billGroup||'personal',paymentMethod:b.paymentMethod||''});
  continue;
 }
 add({id:b.id,billId:b.id,type:'bill',name:b.name,date:on,dueDate:on,amount:state.remaining,direction:b.direction||'outgoing',settlementStatus:state.status,settled:state.settled,offset:state.offset,baseAmount,processingFee,amountConfirmed,category:b.category,kind:b.kind||'fixed',group:b.billGroup||'personal',accountId:b.payFromAccountId||'',paymentMethod:b.paymentMethod||'',providerDueDate:b.paymentMethod==='chexy'?require('./charge-dates').providerDate(b,on):'',outstandingVerified:state.status==='partial',status:'unconfirmed'});}}
 return {needsConfirmation:out.sort((a,b)=>a.date.localeCompare(b.date)||String(a.name).localeCompare(String(b.name))),history};
}
function needsConfirmation(db,today){return reviewOccurrences(db,today).needsConfirmation;}
// A confirmation dates the owner's statement, never the underlying payment.
function confirmOwnerSettlement(db, {owner, asOf, billId, transferId, dueDate}) {
 const {validDate}=require('../payroll/payroll');
 if(!validDate(asOf)||!db.users.some(user=>user.name===owner)||
   Boolean(billId)===Boolean(transferId)||(dueDate&&(!validDate(dueDate)||dueDate>asOf)))
  throw Error('Confirm a specific existing obligation through the review date.');
 const evidence={actor:owner,asOf};
 if(billId){
  const bill=db.bills.find(item=>item.id===billId&&item.person===owner);
  const {isOccurrence,occurrence,splitPayments}=require('./settlements');
  if(!bill||bill.direction==='incoming'||!isOccurrence(bill,dueDate))
   throw Error('Choose a due outgoing bill owned by this person.');
  const state=occurrence(bill,dueDate,splitPayments(db,asOf),db.billPayments,asOf);
  if(state.status==='paid'||state.ownerConfirmedAsOf)return;
  const history=bill.settlementOccurrences||={};
  const record=history[dueDate]||={};
  record.ownerConfirmation=evidence;
  return;
 }
 const transfer=db.scheduledTransfers.find(item=>item.id===transferId&&!item.cancelledOn&&
  (item.fromPerson===owner||item.toPerson===owner));
 if(!transfer||transfer.obligationId||(!transfer.date&&transfer.frequency!=='once')||
    (transfer.date?!dueDate||!require('./scheduled-transfers').occurrences(db,dueDate,dueDate,owner,owner).some(
     item=>item.row.id===transfer.id):!!dueDate))
  throw Error('Choose a specific transfer in this owner view.');
 const history=transfer.ownerConfirmations||={};
 history[dueDate||'undated']||=evidence;
}
module.exports={transactionConfirmed,needsConfirmation,reviewOccurrences,confirmOwnerSettlement};
