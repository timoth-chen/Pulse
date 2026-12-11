'use strict';

const { belongsToAccount } = require('../../../../lib/account-ledger');
const { recordOwners, ownerMatches } = require('../../../../lib/owner-scope');
const bills = require('../bills/settlements');

function claimPayments(db, claimId, omitId) {
  const result = [];
  for (const transaction of db.transactions || []) {
    if (transaction.id === omitId || transaction.pending || transaction.hidden) continue;
    for (const part of transaction.splits || []) {
      if (part.settlement?.type !== 'claim' || (claimId && part.settlement.claimId !== claimId)) continue;
      result.push({
        id: part.allocationId,
        claimId: part.settlement.claimId,
        transactionId: transaction.id,
        amount: Math.abs(part.amount),
        date: bills.settlementDate(transaction),
        source: 'split-settlement',
      });
    }
  }
  return result;
}

function claimRemaining(db, claim, omitId, asOf) {
  const old = (db.repaymentAllocations || []).filter(row => row.claimId === claim.id && row.transactionId !== omitId).map(row => {
    const transaction = db.transactions.find(item => item.id === row.transactionId);
    return { ...row, date: transaction ? bills.settlementDate(transaction) : row.at?.slice(0, 10) };
  });
  if (asOf && claim.date > asOf) return 0;
  return Math.max(0, bills.cents(claim.amount) - [...old, ...claimPayments(db, claim.id, omitId), ...(claim.adjustments || [])]
    .filter(row => !asOf || row.date && row.date <= asOf)
    .reduce((total, row) => total + bills.cents(row.amount), 0)) / 100;
}

function accountOwners(db, account) {
  return account ? recordOwners(account, db) : [];
}

function eligibleClaim(db, transaction, claim, amount) {
  const account = db.accounts.find(a => belongsToAccount(transaction, a));
  const who = amount > 0 ? claim.creditor : claim.debtor;
  const owners = accountOwners(db, account);
  return ownerMatches(owners, who) || (owners.length > 0 && (transaction.person === who && ownerMatches(owners, '__joint__')));
}

function validateLinks(db, visible, transaction, parts) {
  const linked = parts.filter(part => part.settlement);
  if (!linked.length) return;
  const origin = visible.accounts.find(account => belongsToAccount(transaction, account));
  if (!origin || transaction.pending || transaction.hidden || transaction.transferLinkId || transaction.repaymentOriginal)
    throw Error('Use a visible posted transaction without an existing transfer or repayment link.');
  const explicit = bills.splitPayments(db, undefined, transaction.id);
  const billTotals = new Map();
  const claimTotals = new Map();
  for (const part of linked) {
    if (part.settlement.type === 'unallocated') continue;
    if (part.settlement.type === 'bill') {
      bills.validateBillAllocation(db, visible, transaction, part, billTotals, explicit);
      continue;
    }
    const claim = visible.reimbursements.find(item => item.id === part.settlement.claimId);
    if (!claim || claim.transactionId === transaction.id || !eligibleClaim(db, transaction, claim, part.amount))
      throw Error('Choose an obligation in this owner view that matches the account and direction.');
    const used = (claimTotals.get(claim.id) || 0) + Math.abs(bills.cents(part.amount));
    if (used > bills.cents(claimRemaining(db, claim, transaction.id)))
      throw Error('This allocation exceeds the outstanding amount owed.');
    claimTotals.set(claim.id, used);
  }
}

function options(db, visible, transaction, today) {
  const occurrences = bills.options(db, visible, transaction, today);
  const claims = visible.reimbursements.filter(claim => claim.transactionId !== transaction.id).flatMap(claim => {
    const remaining = claimRemaining(db, claim, transaction.id);
    if (!remaining) return [];
    return [1, -1].filter(sign => eligibleClaim(db, transaction, claim, sign)).map(direction => ({
      claimId: claim.id,
      name: claim.merchant,
      dueDate: claim.date,
      category: db.transactions.find(row => row.id === claim.transactionId)?.category || claim.category || '',
      creditor: claim.creditor,
      debtor: claim.debtor,
      remaining,
      direction,
    }));
  });
  return { occurrences, claims };
}

module.exports = { claimPayments, claimRemaining, validateLinks, options };
