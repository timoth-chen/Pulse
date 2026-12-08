'use strict';

const {belongsToAccount,postedDate}=require('../../../../lib/account-ledger');
const cents=amount=>Math.round(Number(amount)*100);
const normalize=value=>String(value||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const distance=(date,other)=>Math.abs(Date.parse(date)-Date.parse(other))/86400000;

function identifies(transaction,row,{payroll,employer}){
 const descriptions=[transaction.displayName,transaction.merchant,transaction.originalStatement,
  transaction.originalName,transaction.bankOriginalStatement,transaction.notes];
 if(payroll){
  if(transaction.manualTransfer||transaction.isTransfer||transaction.transferLinkId)return false;
  const source=normalize(employer);
  return [...descriptions,transaction.category].some(text=>/\b(payroll|paycheques?|paychecks?|salary|employer deposit)\b/i.test(text))||
   source.length>=4&&descriptions.some(text=>normalize(text).includes(source));
 }
 const target=normalize(row.label),person=normalize(row.counterparty);
 const named=target.length>=4&&descriptions.some(text=>{
  const name=normalize(text);
  return name.length>=4&&(name.includes(target)||target.includes(name));
 });
 const transfer=person.length>=6&&
  (transaction.transferLinkId||transaction.isTransfer||transaction.manualTransfer||
   /interac|e[- ]?transfer/i.test([...descriptions,transaction.transactionType].join(' ')))&&
  descriptions.some(text=>normalize(text).includes(person));
 return named||transfer;
}

function matchOccurrence(db,account,date,row,today,used,options={}){
 const wanted=cents(row.amount);
 const window=options.window??(options.interval==='weekly'?3:5);
 const candidates=db.transactions.filter(transaction=>{
  const posted=postedDate(transaction),actual=cents(transaction.amount);
  return !transaction.pending&&!transaction.hidden&&!used.has(transaction.id)&&
   belongsToAccount(transaction,account)&&posted<=today&&distance(posted,date)<=window&&
   wanted*actual>0&&(wanted===actual||options.payroll||options.partial&&Math.abs(actual)<Math.abs(wanted))&&
   identifies(transaction,row,options);
 }).map(transaction=>({transaction,days:distance(postedDate(transaction),date)}));
 const partials=candidates.map(item=>item.transaction);
 if(options.partial&&partials.length>1&&
    new Set(partials.map(postedDate)).size===partials.length&&
    partials.reduce((total,transaction)=>total+Math.abs(cents(transaction.amount)),0)<=Math.abs(wanted)){
  return {transactions:partials};
 }
 // A unique closest source match can reconcile a changed amount. Equal evidence stays visible.
 candidates.sort((a,b)=>a.days-b.days);
 if(candidates.length>1&&candidates[0].days===candidates[1].days)return {ambiguous:true};
 return {transaction:candidates[0]?.transaction,payroll:options.payroll};
}

function consumeOccurrence(match,row,used){
 const transactions=match.transactions||[match.transaction];
 for(const transaction of transactions)used.add(transaction.id);
 return match.payroll?0:(cents(row.amount)-transactions.reduce((total,t)=>total+cents(t.amount),0))/100;
}

// Calendar uses this exact-amount matcher to link a scheduled transfer to its posted entry.
function matches(db,account,date,amount,label,today,incoming=false,used=new Set(),counterparty=''){
 const row={amount,label,counterparty};
 const match=matchOccurrence(db,account,date,row,today,used,{window:2});
 if(!match.transaction)return false;
 consumeOccurrence(match,row,used);
 return match.transaction;
}

module.exports={matchOccurrence,consumeOccurrence,matches};
