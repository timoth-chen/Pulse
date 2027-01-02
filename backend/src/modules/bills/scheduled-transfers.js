'use strict';
const {ownerMatches}=require('../../app/owner-scope');
const {recurring,addDays}=require('../forecast/dates');
const cashTypes=['checking','savings','cash'];
const canSeeTransfer=(row,viewer)=>!row.contact||viewer===(row.fromPerson||row.toPerson);
const visible=(row,owner,viewer)=>canSeeTransfer(row,viewer)&&(!owner||ownerMatches(row.fromPerson,owner)||ownerMatches(row.toPerson,owner));
const billSettlements=require('./settlements');
const claims=require('../transactions/settlements');

function linkedObligation(db,row,today){
 const reference=row.obligationId;
 if(!reference)return null;
 if(reference.startsWith('claim:')){
  const claim=(db.reimbursements||[]).find(item=>'claim:'+item.id===reference&&item.debtor===row.fromPerson&&item.creditor===row.toPerson);
  return claim&&{id:reference,label:claim.merchant,outstanding:claims.claimRemaining(db,claim,undefined,today),
   transactions:(claims.indexClaimPayments(db,{claimId:claim.id}).get(claim.id)||[]).filter(item=>item.date<=today).map(item=>item.transactionId)};
 }
 const match=/^bill:([^:]+):(\d{4}-\d{2}-\d{2})$/.exec(reference);
 if(!match)return null;
 const [,id,due]=match,bill=db.bills.find(item=>item.id===id);
 if(!bill||!bill.settlementCounterparty||!billSettlements.isOccurrence(bill,due))return null;
 const incoming=bill.direction==='incoming';
 if(row.fromPerson!==(incoming?bill.settlementCounterparty:bill.person)||row.toPerson!==(incoming?bill.person:bill.settlementCounterparty))return null;
 const state=billSettlements.occurrence(bill,due,billSettlements.splitPayments(db,today),db.billPayments,today);
 return {id:reference,label:bill.name,outstanding:state.remaining,transactions:state.payments.map(item=>item.transactionId),bill};
}

function availableObligations(db,owner,today){
 const ordinary=(db.reimbursements||[]).filter(claim=>!claim.billId).map(claim=>({
  id:'claim:'+claim.id,name:claim.merchant,from:claim.debtor,to:claim.creditor,
  remaining:claims.claimRemaining(db,claim,undefined,today),
 }));
 const planned=billSettlements.sharedOccurrences(db,today,owner,new Set(),{through:addDays(today,90)}).map(item=>({
  id:'bill:'+item.billId+':'+item.date,name:item.merchant+' · '+item.date,from:item.debtor,to:item.creditor,
  remaining:item.outstanding,
 }));
 return ordinary.concat(planned).filter(item=>item.remaining>0&&(!owner||ownerMatches(item.from,owner)||ownerMatches(item.to,owner)));
}

function occurrences(db,from,to,owner='',viewer=''){
 return (db.scheduledTransfers||[]).filter(row=>row.date&&visible(row,owner,viewer)).flatMap(row=>
  recurring(row.date,row.frequency,from,row.endDate&&row.endDate<to?row.endDate:to).map(date=>({row,date,paid:(row.paidDates||[]).includes(date)})));
}
function allocated(db, today, omitId) {
 const index = new Map();
 for (const tx of db.transactions) {
  if (tx.pending || tx.hidden || tx.id === omitId || (tx.bankPostedDate || tx.date) > today) continue;
  for (const part of tx.splits || []) {
   const link = part.settlement;
   if (link?.type !== 'scheduled') continue;
   const key = link.transferId + ':' + link.dueDate;
   const payment = index.get(key) || { cents: 0, ids: [] };
   payment.cents += Math.abs(Math.round(part.amount * 100));
   payment.ids.push(tx.id);
   index.set(key, payment);
  }
 }
 return index;
}

function ownerConfirmedAsOf(row, date, today) {
 const evidence = row.ownerConfirmations?.[date || 'undated'];
 return evidence?.asOf && evidence.asOf <= today ? evidence.asOf : null;
}

// An undated series has a reporting month, but no cash date or overdue day.
function undatedOccurrences(db, owner, viewer, today) {
 return (db.scheduledTransfers || []).filter(row => (!row.date || row.undatedHistory) && visible(row, owner, viewer)).flatMap(row => {
  if (row.frequency === 'once') return [{row, date:null, period:'undated', paid:false}];
  const terms = row.undatedHistory || row;
  if (!terms.startDate) return [];
  const start = terms.startDate.slice(0,7);
  const end = [terms.endDate || '9999-12-31', today < terms.startDate ? terms.startDate : today].sort()[0];
  return recurring(start+'-01','monthly',start+'-01',end).map(month =>
   ({row, date:null, period:month.slice(0,7), paid:false}));
 });
}

function settlementOptions(db, view, transaction, today) {
 const origin = view.accounts.find(a => require('../accounts/account-ledger').belongsToAccount(transaction, a));
 if (!origin || origin.person !== transaction.person || origin.owners?.length > 1) return [];
 const posted = allocated(db, today, transaction.id);
 const day = transaction.bankPostedDate || transaction.date;
 const dated = occurrences(db, addDays(day,-45), addDays(day,45), origin.person, origin.person);
 const undated = undatedOccurrences(db, origin.person, origin.person, today)
   .filter(({row,period}) => !row.ownerConfirmations?.undated && (!row.startDate || day >= row.startDate) &&
     (period === 'undated' || period <= day.slice(0,7)));
 return dated.concat(undated).flatMap(({row,date,period,paid}) => {
   if (row.obligationId || row.cancelledOn || paid) return [];
   const dueDate = date || period;
  const incoming = row.toPerson === origin.person;
  const account = incoming ? row.toAccountId : row.chargeAccountId || row.fromAccountId;
  if (account && account !== origin.id) return [];
  if (origin.type === 'credit' && row.chargeAccountId !== origin.id) return [];
  const remaining = Math.round(row.amount*100) - (posted.get(row.id+':'+dueDate)?.cents || 0);
  if (remaining <= 0) return [];
  return [{transferId:row.id, dueDate, direction:incoming ? 1 : -1, remaining:remaining/100,
   name:row.label, category:row.expenseShare && !incoming ? row.category : 'Transfer',
   expenseShare:!!row.expenseShare && !incoming, purposeCategory:row.category, counterparty:row.contact || (incoming ? row.fromPerson : row.toPerson)}];
 });
}
function transferEntries(db,view,from,to,owner,viewer,today,{includeUndated=false}={}){
 const {matchOccurrence,consumeOccurrence}=require('../forecast/forecast-reconciliation');
 const used=new Set(db.transactions.filter(item=>item.splits?.some(part=>part.settlement)).map(item=>item.id));
 const dated=occurrences(db,from,to,owner,viewer);
 const allocations=allocated(db,today);
 const undated=includeUndated ? undatedOccurrences(db,owner,viewer,today) : [];
 return dated.concat(undated).sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999')||a.row.label.localeCompare(b.row.label)).map(({row,date,period,paid})=>{
  const selected=owner||(row.contact?viewer:'');
  const direction=selected&&ownerMatches(row.fromPerson,selected)?'out':selected&&ownerMatches(row.toPerson,selected)?'in':'shared';
  const obligation=linkedObligation(db,row,today);
  const accountIds=direction==='out'?[row.fromAccountId]:direction==='in'?[row.toAccountId]:[row.fromAccountId,row.toAccountId];
  let remaining=obligation?Math.min(row.amount,obligation.outstanding):row.amount;
  const scopedIds=obligation?.transactions.length?new Set(view.transactions.map(item=>item.id)):null;
  const posted=obligation?.transactions.filter(id=>scopedIds.has(id))||[];
  const allocation=allocations.get(row.id+':'+(date || period));
  if(allocation) {
   remaining=Math.max(0,Math.round(row.amount*100)-allocation.cents)/100;
   posted.push(...allocation.ids.filter(id=>view.transactions.some(tx=>tx.id===id)));
  }
  if(date&&!row.obligationId&&!row.cancelledOn&&!allocation){
   for(const accountId of accountIds){
    const account=view.accounts.find(item=>item.id===accountId);
    if(!account)continue;
    const incoming=accountId===row.toAccountId;
    const expected={amount:(incoming?1:-1)*row.amount,label:row.label,counterparty:row.contact||(incoming?row.fromPerson:row.toPerson)};
    const match=matchOccurrence(view,account,date,expected,today,used,{partial:true});
    if(!match.transaction&&!match.transactions)continue;
    remaining=Math.min(remaining,Math.abs(consumeOccurrence(match,expected,used)));
    posted.push(...(match.transactions||[match.transaction]).map(item=>item.id));
   }
  }
  const counterpartPending = direction === 'shared' && !row.contact && !obligation &&
    !!row.fromAccountId && !!row.toAccountId && posted.length > 0 &&
    !posted.some(id => db.transactions.find(tx => tx.id === id)?.transferLinkId) &&
    new Set(posted.map(id => db.transactions.find(tx => tx.id === id)?.accountId)).size < 2;
  const confirmedAsOf=ownerConfirmedAsOf(row,date,today);
  const recorded=remaining===0&&posted.length>0;
  if(confirmedAsOf||paid)remaining=0;
  const settled=remaining===0;
  const processingFee = row.chargeAccountId ? require('./cost').amounts(row).processingFee : 0;
  return {id:row.id,date, ...(processingFee && {processingFee}), ...(period && period !== 'undated' && {period}), label:row.label, amount:row.amount, remaining, paid:paid||settled,
   settled,recorded,counterpartPending,...(confirmedAsOf&&!recorded&&{ownerConfirmedAsOf:confirmedAsOf}),
   cancelled:!!row.cancelledOn&&!paid&&!settled,partial:remaining>0&&remaining<row.amount,
   transactionId:posted[0]||null, category:row.category||'', frequency:row.frequency, direction,
   fromPerson:row.fromPerson||row.contact,toPerson:row.toPerson||row.contact,
   kind:row.contact?'Outside e-transfer':'Household e-transfer',obligation:obligation?.label,
   estimated:!!date&&date<=today&&!recorded,transfer:row};
 });
}

function fundingEvents(db,accountId,from,to,viewer,today=from){
 const allocations=allocated(db,today);
 return occurrences(db,from,to,'',viewer).filter(({row,date,paid})=>(!paid||date<=today)&&
   (!row.cancelledOn||paid)&&(row.fromAccountId===accountId||row.toAccountId===accountId))
  .flatMap(({row,date})=>{
   if(ownerConfirmedAsOf(row,date,today))return [];
   const incoming=row.toAccountId===accountId;
   const obligation=linkedObligation(db,row,today);
   if(row.obligationId&&!obligation||obligation?.bill?.payFromAccountId===accountId)return [];
   const allocation=allocations.get(row.id+':'+date);
   const amount=allocation?Math.max(0,Math.round(row.amount*100)-allocation.cents)/100:
    obligation?Math.min(row.amount,obligation.outstanding):row.amount;
   return amount?[{id:row.id+':'+date,date,frequency:'once',label:row.label,kind:incoming?'incoming':'custom',
    amount:(incoming?1:-1)*amount,scheduledTransfer:true,obligationId:row.obligationId,explicitAllocation:!!allocation,
    counterparty:row.contact||(incoming?row.fromPerson:row.toPerson)}]:[];
  });
}

function undatedFunding(db, accountId, viewer, today) {
 const allocations = allocated(db, today);
 return (db.scheduledTransfers || []).flatMap(row => {
  if (row.date || row.frequency !== 'once' || row.cancelledOn || !canSeeTransfer(row, viewer) ||
      row.startDate > today || (row.endDate && row.endDate < today) || row.obligationId ||
      ownerConfirmedAsOf(row, null, today)) return [];
  const incoming = row.toAccountId === accountId;
  if (!incoming && row.fromAccountId !== accountId) return [];
  const amount = Math.round(row.amount * 100) - (allocations.get(row.id + ':undated')?.cents || 0);
  return amount > 0 ? [{ id: 'undated-transfer:' + row.id, label: row.label, amount: (incoming ? amount : -amount) / 100 }] : [];
 });
}

module.exports={cashTypes,canSeeTransfer,visible,linkedObligation,availableObligations,occurrences,transferEntries,fundingEvents,undatedFunding,allocated,settlementOptions,ownerConfirmedAsOf};
