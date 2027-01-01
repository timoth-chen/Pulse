'use strict';

const { allocate } = require('../../../../shared/budget-share-cents.mjs');
const { expand, flowKind } = require('../categories/categories');
const { ownerMatches } = require('../../app/owner-scope');
const cents = amount => Math.round(amount * 100);
const key = (id, date) => JSON.stringify([id, date.slice(0,7)]);

// Only established bill payments authorize a personal share without a separate
// contribution link. Keep the full external charge in the household ledger.
function project(db, owner, asOf = '9999-12-31') {
  const bills = new Map(db.bills.filter(bill => Object.keys(bill.budgetShares || {}).length)
    .map(bill => [bill.id, bill]));
  const charges = new Map();
  const allocations = new Map();
  const transfers = new Map((db.scheduledTransfers || []).map(row => [row.id, row]));
  const received = new Map();
  const external = new Map((db.reimbursements||[]).filter(claim=>claim.source==='outside-account'&&
    !claim.transactionId&&claim.date<=asOf).map(claim=>[claim.id,claim]));
  const recognized = new Set();
  const entries = expand(db.transactions).map(entry=>{
    const payment = db.billPayments?.find(p=>p.transactionId===entry.id && p.source==='transaction-match');
    const covered = payment && db.bills.find(b=>b.id===payment.billId && b.reimbursementId);
    if(covered && entry.category===covered.category && entry.amount<0){
      const base = require('../bills/cost').coveredBase(covered,payment.dueDate,db.scheduledTransfers);
      if(base && cents(-entry.amount)===cents(base))return {...entry,sharedContribution:true};
      if(base && cents(-entry.amount)===cents(require('../bills/cost')(covered,payment.dueDate)))
        return {...entry,category:'Financial Fees',amount:(cents(entry.amount)+cents(base))/100,sourceAmount:entry.amount};
    }
    if(entry.pending||entry.hidden||entry.settlement?.type!=='claim'||entry.amount>=0)return entry;
    const claim=external.get(entry.settlement.claimId);
    if(!claim||claim.debtor!==entry.person||!claim.category)return entry;
    // A documented outside purchase supplies the category and date. The bank
    // payment is still a transfer and its original signed amount stays intact.
    recognized.add(claim.id);
    return {...entry,category:claim.category,merchant:claim.merchant,displayName:claim.merchant,
      tags:entry.tags||claim.tags,budgetSourceDate:entry.date,date:claim.date,
      sourceAmount:entry.amount, outsideExpense:true,manualTransfer:false,
      settlement:{...entry.settlement,recognizeExpense:true}};
  });
  for (const entry of entries) {
    if (entry.pending || entry.hidden || entry.date > asOf) continue;
    const bill = bills.get(entry.budgetBillId);
    if (!bill || !entry.verifiedBill || entry.amount >= 0 || entry.category !== bill.category ||
        entry.person !== bill.person || flowKind(entry,db.categories) !== 'expense') continue;
    const month = key(bill.id,entry.date);
    const shares = allocate(-entry.amount,bill.budgetShares,entry.person);
    const group = charges.get(month) || { bill, month:entry.date.slice(0,7), charged:0, portions:new Map() };
    group.charged += cents(-entry.amount);
    for (const share of shares) {
      group.portions.set(share.person,(group.portions.get(share.person)||0)+cents(share.amount));
    }
    charges.set(month, group);
    allocations.set(entry, shares);
  }
  if (!charges.size && !recognized.size) return db;
  const transactions = [];
  const matched = new Set();
  const { transferEntries } = require('../bills/scheduled-transfers');
  const scheduled = new Map();
  for(const group of charges.values()){
    const {bill,month}=group;
    const start=month+'-01';
    const last=new Date(start+'T12:00:00Z');
    last.setUTCMonth(last.getUTCMonth()+1,0);
    if(!scheduled.has(month))scheduled.set(month,transferEntries(db,db,start,last.toISOString().slice(0,10),'',bill.person,asOf));
    const candidates=scheduled.get(month).filter(row=>row.recorded && row.toPerson===bill.person && row.category===bill.category &&
        bill.budgetShares[row.fromPerson]>0 && row.transactionId && !row.transfer.contact);
    for(const row of candidates){
      const payment=db.transactions.find(tx=>tx.id===row.transactionId);
      if(!payment || payment.splits?.length || payment.amount!==row.amount ||
        payment.person!==bill.person || payment.category!==bill.category || matched.has(payment.id))continue;
      const sameBill=[...bills.values()].filter(b=>b.category===bill.category&&b.person===bill.person);
      if(sameBill.length!==1) continue;
      const twins=db.transactions.filter(tx=>!tx.pending&&!tx.hidden&&!tx.splits?.length&&
        tx.date===payment.date&&tx.amount===-payment.amount&&tx.category===payment.category&&
        tx.person===row.fromPerson);
      if(twins.length>1 || twins.some(tx=>matched.has(tx.id)))continue;
      matched.add(payment.id);
      for(const twin of twins)matched.add(twin.id);
      const id=key(bill.id,row.date);
      received.set(id,(received.get(id)||0)+cents(payment.amount));
    }
  }
  for (const entry of entries) {
    if(matched.has(entry.id))continue;
    const shares = allocations.get(entry);
    if (shares && owner) {
      for (const share of shares) {
        if (!ownerMatches(share.person, owner)) continue;
        transactions.push({...entry, person:share.person, owners:[share.person],
          amount:-share.amount, budgetShare:true, sourceAmount:entry.amount, fundedBy:entry.person});
      }
      continue;
    }
    if (entry.budgetRepayment && charges.has(key(entry.budgetBillId,entry.date))) {
      if (entry.amount>0) received.set(key(entry.budgetBillId,entry.date),
        (received.get(key(entry.budgetBillId,entry.date))||0)+cents(entry.amount));
      continue;
    }
    if (!entry.hidden && !entry.pending && entry.date<=asOf && entry.settlement?.type==='scheduled' && entry.amount>0) {
      const transfer = transfers.get(entry.settlement.transferId);
      const candidates = [...bills.values()].filter(bill=>bill.name===transfer?.label &&
        bill.category===transfer.category && bill.person===transfer.toPerson &&
        bill.budgetShares[transfer.fromPerson]>0);
      if (candidates.length===1) {
        const month = key(candidates[0].id,entry.settlement.dueDate);
        received.set(month,(received.get(month)||0)+cents(entry.amount));
      }
    }
    transactions.push(entry);
  }
  const confirmed = new Set((db.billPayments || []).filter(row=>row.source==='transaction-match' &&
    row.providerBase!=null && row.date<=asOf).map(row=>key(row.billId,row.dueDate)));
  const shares = [...charges].map(([id,group])=>{
    const { bill, month, charged, portions } = group;
    const own = portions.get(bill.person)||0;
    const contribution = Math.min(charged-own,received.get(id)||0);
    return {billId:bill.id, month, charged:charged/100, payer:bill.person,
      ...(confirmed.has(id)&&{verifiedProviderCharge:true}),
      shares:Object.fromEntries([...portions].map(([name,value])=>[name,value/100])),
      received:contribution/100, outstanding:(charged-own-contribution)/100};
  });
  return {...db, transactions, postedShares:shares};
}

module.exports = {project};
