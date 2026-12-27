'use strict';
const {flowKind}=require('../categories/categories');
const crypto=require('node:crypto');
const cents=n=>Math.round(Number(n)*100),money=n=>Math.round(n)/100;
const validDate=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'')&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
function balanceChanges(from,to,amount){const n=cents(amount);if(!Number.isSafeInteger(n)||n<=0||!from||!to||from.id===to.id)throw Error('Choose two existing, different accounts and a positive amount.');return {from:money(from.type==='credit'?n:-n),to:money(to.type==='credit'?-n:n)};}
const { belongsToAccount, postedDate } = require('../accounts/account-ledger');
const { bank, isCardPaymentDebit } = require('./payment-names');
const { ownerKey, recordOwners } = require('../../app/owner-scope');
const accountFor = (db, row) => db.accounts.find(account => belongsToAccount(row, account));
const hasSettlement = row => row.splits?.some(part => part.settlement && part.settlement.type !== 'unallocated');
function matchingAccounts(db, from, to) {
  if (!from || !to || from.pending || to.pending || from.hidden || to.hidden ||
      from.transferLinkId || to.transferLinkId || from.repaymentOriginal || to.repaymentOriginal ||
      from.amount >= 0 || to.amount <= 0 || cents(from.amount) !== -cents(to.amount)) return null;
  const fromAccount = accountFor(db, from);
  const toAccount = accountFor(db, to);
  if (!fromAccount || !toAccount || fromAccount.id === toAccount.id) return null;
  const settlementSource = [from, to].find(hasSettlement);
  if ([from, to].some(row => row.splits?.length && row !== settlementSource)) return null;
  if (!settlementSource && toAccount.type === 'credit' &&
      [from, to].every(row => row.source !== 'manual-transfer') &&
      [from, to].some(row => row.category === 'Credit Card Payment')) {
    const fromOwners = recordOwners(from, db).map(ownerKey);
    const toOwners = recordOwners(to, db).map(ownerKey);
    if (!fromOwners.some(owner => owner !== '__unassigned__' && toOwners.includes(owner))) return null;
    const statement = from.originalStatement || from.merchant || '';
    const destination = bank([toAccount.name, toAccount.institution].join(' '));
    if (destination && isCardPaymentDebit(statement, from.amount) && bank(statement) !== destination) return null;
  }
  if (settlementSource) {
    const owners = [fromAccount, toAccount].map(account => recordOwners(account, db).map(ownerKey));
    const fromOwner = owners[0][0];
    const toOwner = owners[1][0];
    const personal = names => names.length === 1 && names[0] !== '__joint__' && names[0] !== '__unassigned__';
    if (!owners.every(personal) || fromOwner === toOwner ||
        ![fromOwner, toOwner].every(owner => db.users.some(user => ownerKey(user.name) === owner))) return null;
    const claims = settlementSource.splits.filter(part => part.settlement?.type === 'claim')
      .map(part => db.reimbursements.find(claim => claim.id === part.settlement.claimId));
    if (claims.some(claim => !claim || ![claim.creditor, claim.debtor].map(ownerKey).every(name => [fromOwner, toOwner].includes(name)))) return null;
    const transfers = settlementSource.splits.filter(part => part.settlement?.type === 'scheduled')
      .map(part => db.scheduledTransfers.find(row => row.id === part.settlement.transferId));
    if (transfers.some(row => !row || ![row.fromPerson, row.toPerson].map(ownerKey).every(name => [fromOwner, toOwner].includes(name)))) return null;
  }
  return { fromAccount, toAccount, settlementSource };
}
function transferCandidates(db, transaction) {
  if (!Number.isFinite(transaction.amount) || !transaction.amount) return [];
  const distance = row => Math.abs(Date.parse(row.date) - Date.parse(transaction.date));
  return db.transactions.filter(row => row.id !== transaction.id && distance(row) <= 7 * 86400000 &&
    matchingAccounts(db, ...(transaction.amount < 0 ? [transaction, row] : [row, transaction])))
    .sort((a, b) => distance(a) - distance(b))
    .map(row => ({ id: row.id, date: row.date, account: row.account, displayName: row.displayName || row.merchant, amount: row.amount }));
}

// Only a unique match on both sides may be linked during an approved import.
// A generic merchant name or coincidental amount is insufficient evidence.
function linkImportedCardPayments(db, imported, actor) {
  const changed = new Set(imported.map(row => row.id));
  const payments = db.transactions.filter(row =>
    row.category === 'Credit Card Payment' && !row.pending && !row.hidden &&
    !row.transferLinkId && !row.splits?.length && !row.goalId && !row.sharedClaimId &&
    row.manualTransfer !== false && (row.bankPostedDate || row.sourceHasPending) &&
    validDate(postedDate(row)) && row.amount &&
    !db.reimbursements?.some(claim => claim.transactionId === row.id) &&
    !db.repaymentAllocations?.some(payment => payment.transactionId === row.id));
  const credits = new Map();
  for (const row of payments) {
    if (row.amount < 0) continue;
    const amount = cents(row.amount);
    if (!credits.has(amount)) credits.set(amount, []);
    credits.get(amount).push(row);
  }
  const candidates = [];
  const uses = new Map();
  for (const debit of payments) {
    if (debit.amount >= 0) continue;
    const issuer = bank(debit.originalStatement || debit.originalName);
    if (!issuer) continue;
    for (const credit of credits.get(-cents(debit.amount)) || []) {
      if (Math.abs(Date.parse(postedDate(debit)) - Date.parse(postedDate(credit))) > 7 * 86400000) continue;
      const pair = matchingAccounts(db, debit, credit);
      if (!pair || !['checking', 'savings', 'cash'].includes(pair.fromAccount.type) ||
          pair.toAccount.type !== 'credit' || pair.fromAccount.archived || pair.toAccount.archived ||
          issuer !== bank([pair.toAccount.name, pair.toAccount.institution].join(' '))) continue;
      const owners = [debit, credit, pair.fromAccount, pair.toAccount].map(row => recordOwners(row, db).map(ownerKey));
      if (!owners.every(names => names.length === 1 && names[0] === owners[0][0]) ||
          !db.users.some(user => ownerKey(user.name) === owners[0][0])) continue;
      candidates.push([debit, credit]);
      for (const row of [debit, credit]) uses.set(row.id, (uses.get(row.id) || 0) + 1);
    }
  }
  const links = [];
  for (const [debit, credit] of candidates) {
    if (!changed.has(debit.id) && !changed.has(credit.id)) continue;
    if (uses.get(debit.id) !== 1 || uses.get(credit.id) !== 1) continue;
    links.push(linkTransfer(db, debit.id, credit.id, actor));
  }
  return links;
}

function linkTransfer(db, fromId, toId, actor) {
  const from = db.transactions.find(row => row.id === fromId);
  const to = db.transactions.find(row => row.id === toId);
  const accounts = matchingAccounts(db, from, to);
  if (!accounts) throw Error('Select two eligible posted rows with opposite amounts in different accounts. Only one side can allocate a household settlement.');
  const { fromAccount, toAccount, settlementSource } = accounts;
  const kind = settlementSource ? 'household-settlement' : toAccount.type === 'credit' ? 'card-payment' : 'account-transfer';
  const link = {
    id: crypto.randomUUID(), fromTransactionId: from.id, toTransactionId: to.id,
    fromAccountId: fromAccount.id, toAccountId: toAccount.id, amount: to.amount,
    date: to.date, kind, actor, createdAt: new Date().toISOString(),
    prior: [from, to].map(row => ({ id: row.id, category: row.category, manualTransfer: row.manualTransfer ?? null })),
    ...(settlementSource && { settlementTransactionId: settlementSource.id }),
  };
  for (const row of [from, to]) {
    row.transferLinkId = link.id;
    if (row === settlementSource) continue;
    row.manualTransfer = true;
    row.category = kind === 'card-payment' ? 'Credit Card Payment' : 'Transfer';
  }
  db.transferLinks.push(link);
  return link;
}
function claimBalance(db,claim){return require('../transactions/settlements').claimRemaining(db,claim);}
function createClaim(db, { transactionId, creditor, debtor, amount }, actor) {
  const transaction = db.transactions.find(row => row.id === transactionId);
  if (!transaction || transaction.pending || transaction.hidden || transaction.transferLinkId)
    throw Error('Choose an eligible posted expense.');
  const { decimalCents } = require('../transactions/split-validation');
  const { expand } = require('../categories/categories');
  const parts = expand([transaction]).filter(row => flowKind(row, db.categories) === 'expense');
  const originalCents = -parts.reduce((total, row) => total + cents(row.amount), 0);
  const proposedCents = Number(decimalCents(amount));
  if (proposedCents <= 0 || proposedCents > originalCents)
    throw Error('Choose a posted expense and an owed portion within its total.');
  const account = accountFor(db, transaction);
  const owners = account?.owners?.length ? account.owners : [account?.person || transaction.person];
  if (!owners.includes(creditor) && account?.person !== 'Household / Joint')
    throw Error('The payer must own the charged account or match its recorded transaction owner.');
  if (creditor === debtor || ![creditor, debtor].every(name => db.users.some(user => user.name === name)))
    throw Error('Choose two different household people.');
  if (db.reimbursements.some(claim => claim.transactionId === transaction.id && claim.creditor === creditor && claim.debtor === debtor))
    throw Error('This shared purchase is already tracked.');
  const originalSplits = structuredClone(transaction.splits || []);
  if (originalSplits.length) {
    const assigned = -parts.filter(part => part.person === debtor).reduce((total, row) => total + cents(row.amount), 0);
    if (assigned !== proposedCents) throw Error('For an existing split, assign the other person’s exact net expense in Split first.');
  } else {
    const retained = originalCents - proposedCents;
    transaction.splits = [
      ...(retained ? [{ category: transaction.category, person: creditor, amount: -retained / 100 }] : []),
      { category: transaction.category, person: debtor, amount: -proposedCents / 100 },
    ];
  }
  const claim = { id: crypto.randomUUID(), transactionId, creditor, debtor, amount: proposedCents / 100,
    date: transaction.date, merchant: transaction.displayName || transaction.merchant, category: transaction.category,
    tags: transaction.tags || '', originalAmount: originalCents / 100, originalSplits,
    createdSplits: structuredClone(transaction.splits), actor, createdAt: new Date().toISOString() };
  db.reimbursements.push(claim);
  return claim;
}
function recordOutsideExpense(db, input, actor) {
  const { creditor, debtor, date } = input;
  const { decimalCents } = require('../transactions/split-validation');
  const amount = decimalCents(input.amount);
  const originalAmount = decimalCents(input.originalAmount);
  const merchant = String(input.merchant || '').trim().slice(0, 200);
  const category = String(input.category || '').trim();
  if (!merchant || !validDate(date) || date > torontoToday() || creditor === debtor ||
      ![creditor, debtor].every(name => db.users.some(user => user.name === name)) ||
      !require('../categories/categories').categoryCatalog(db).some(item => item.name === category && item.type === 'expense') || amount <= 0n || amount > originalAmount) {
    throw Error('Enter a past expense, an existing category, two household people and an owed portion within the expense total.');
  }
  const tags = Array.isArray(input.tags) ? [...new Set(input.tags.map(tag => String(tag).trim().slice(0, 80)).filter(Boolean))].slice(0, 20).join(', ') : '';
  const claim = { id: crypto.randomUUID(), source: 'outside-account', creditor, debtor, date, merchant, category, tags,
    originalAmount: Number(originalAmount) / 100, amount: Number(amount) / 100, actor, createdAt: new Date().toISOString() };
  db.reimbursements.push(claim);
  return claim;
}
const torontoToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date());
function adjustClaim(db, claim, input, actor) {
  const { decimalCents } = require('../transactions/split-validation');
  const amount = decimalCents(input.amount);
  const reason = String(input.reason || '').trim().slice(0, 500);
  if (actor !== claim.creditor || !['credit', 'waiver'].includes(input.kind) || !reason || amount <= 0n || amount > BigInt(cents(claimBalance(db, claim)))) {
    throw Error('The creditor can record a credit or waiver up to the outstanding amount with a reason.');
  }
  const adjustment = { id: crypto.randomUUID(), kind: input.kind, amount: Number(amount) / 100, reason, actor, date: torontoToday(), at: new Date().toISOString() };
  (claim.adjustments ||= []).push(adjustment);
  return adjustment;
}
function rebuildRepayment(db,t){const allocations=db.repaymentAllocations.filter(a=>a.transactionId===t.id),original=t.repaymentOriginal;if(!original)return;if(!allocations.length){t.category=original.category;t.manualTransfer=original.manualTransfer;t.splits=original.splits;delete t.repaymentOriginal;delete t.isReimbursement;return;}const used=allocations.reduce((n,a)=>n+cents(a.amount),0),rest=cents(t.amount)-used;t.splits=allocations.map(a=>({category:'Reimbursement',person:a.creditor,amount:a.amount,claimId:a.claimId}));if(rest>0)t.splits.push({category:original.category,person:original.person||t.person,amount:rest/100});t.category=rest>0?original.category:'Reimbursement';delete t.manualTransfer;t.isReimbursement=true;}
function allocateRepayment(db,{claimId,transactionId,amount},actor){const claim=db.reimbursements.find(c=>c.id===claimId),t=db.transactions.find(t=>t.id===transactionId),n=cents(amount);if(!claim||!t||t.pending||t.amount<=0||!Number.isSafeInteger(n)||n<=0||n>cents(claimBalance(db,claim)))throw Error('Choose an incoming posted payment and an amount within the outstanding balance.');if(t.splits?.length&&!t.repaymentOriginal)throw Error('Use an unsplit incoming payment to link a repayment.');const account=db.accounts.find(a=>a.name===t.account),owners=account?.owners?.length?account.owners:[account?.person||t.person];if(!owners.includes(claim.creditor)&&account?.person!=='Household / Joint')throw Error('The incoming account must belong to the person who is owed money.');if(t.transferLinkId){const link=db.transferLinks.find(l=>l.id===t.transferLinkId),origin=db.accounts.find(a=>a.id===link?.fromAccountId),sourceOwners=origin?.owners?.length?origin.owners:[origin?.person];if(!sourceOwners.includes(claim.debtor)&&origin?.person!=='Household / Joint')throw Error('This linked transfer comes from your own account, not the debtor’s account.');}const allocated=db.repaymentAllocations.filter(a=>a.transactionId===t.id).reduce((n,a)=>n+cents(a.amount),0);if(allocated+n>cents(t.amount))throw Error('Allocations exceed the incoming payment.');if(!t.repaymentOriginal)t.repaymentOriginal={category:t.category,person:t.person,manualTransfer:t.manualTransfer,splits:structuredClone(t.splits||[])};const allocation={id:crypto.randomUUID(),claimId,transactionId,amount:n/100,creditor:claim.creditor,debtor:claim.debtor,actor,at:new Date().toISOString()};db.repaymentAllocations.push(allocation);rebuildRepayment(db,t);return allocation;}
module.exports={balanceChanges,transferCandidates,linkTransfer,linkImportedCardPayments,claimBalance,createClaim,recordOutsideExpense,adjustClaim,allocateRepayment,rebuildRepayment,validDate};
