'use strict';

const { belongsToAccount } = require('../accounts/account-ledger');
const { recordOwners, ownerMatches } = require('../../app/owner-scope');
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

function indexClaimPayments(db, { omitId, claimId } = {}) {
  const index = new Map();
  const transactions = new Map(db.transactions.map(transaction => [transaction.id, transaction]));
  function add(row) {
    const payments = index.get(row.claimId) || [];
    payments.push(row);
    index.set(row.claimId, payments);
  }
  for (const row of db.repaymentAllocations || []) {
    if (row.transactionId === omitId || (claimId && row.claimId !== claimId)) continue;
    const transaction = transactions.get(row.transactionId);
    if (transaction?.pending || transaction?.hidden) continue;
    add({ ...row, date: transaction ? bills.settlementDate(transaction) : row.at?.slice(0, 10) });
  }
  for (const row of claimPayments(db, claimId, omitId)) add(row);
  return index;
}

function remainingCents(claim, payments, asOf) {
  if (asOf && claim.date > asOf) return 0;
  return Math.max(0, bills.cents(claim.amount) - [...payments, ...(claim.adjustments || [])]
    .filter(row => !asOf || row.date && row.date <= asOf)
    .reduce((total, row) => total + bills.cents(row.amount), 0));
}

function claimRemaining(db, claim, omitId, asOf, payments = indexClaimPayments(db, { omitId, claimId: claim.id })) {
  return remainingCents(claim, payments.get(claim.id) || [], asOf) / 100;
}

function personalClaimPositions(db, owner, dates) {
  const personal = (creditor, debtor) => owner && ownerMatches(creditor, owner) !== ownerMatches(debtor, owner);
  const claims = (db.reimbursements || []).filter(claim =>
    personal(claim.creditor, claim.debtor));
  const payments = claims.length ? indexClaimPayments(db) : new Map();
  return dates.map(date => {
    if (!date) return null;
    let receivables = 0;
    let payables = 0;
    for (const claim of claims) {
      if (!claim.date) continue;
      const remaining = remainingCents(claim, payments.get(claim.id) || [], date);
      if (ownerMatches(claim.creditor, owner)) receivables += remaining;
      else payables += remaining;
    }
    if (owner) for (const claim of bills.sharedOccurrences(db, date, owner, new Set(), { historical: true })) {
      if (!personal(claim.creditor, claim.debtor)) continue;
      if (ownerMatches(claim.creditor, owner)) receivables += bills.cents(claim.outstanding);
      else payables += bills.cents(claim.outstanding);
    }
    return { receivables: receivables / 100, payables: payables / 100, net: (receivables - payables) / 100 };
  });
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
  const scheduledTotals = new Map();
  const rounding = linked.filter(part => part.settlement.type === 'rounding');
  if (rounding.length && (rounding.length !== 1 ||
      !linked.some(part => part.settlement.type === 'scheduled') ||
      rounding[0].person !== transaction.person || rounding[0].category !== 'Transfer' ||
      Math.abs(bills.cents(rounding[0].amount)) >= 100))
    throw Error('Use one rounding difference under $1 with a scheduled household transfer.');
  const transfers = linked.some(part => part.settlement.type === 'scheduled')
    ? require('../bills/scheduled-transfers').settlementOptions(db, visible, transaction, new Date().toISOString().slice(0,10)) : [];
  const counterparties = new Set();
  for (const part of linked) {
    if (part.settlement.type === 'unallocated' || part.settlement.type === 'rounding') continue;
    if (part.settlement.type === 'scheduled') {
      const { transferId, dueDate } = part.settlement;
      const target = transfers.find(row => row.transferId === transferId && row.dueDate === dueDate &&
        row.direction === Math.sign(part.amount));
      if (part.settlement.recognizeExpense && !transaction.splits?.some(p => p.allocationId === part.allocationId && p.settlement?.type === 'scheduled') &&
          !db.scheduledTransfers.find(row => row.id === transferId && row.expenseShare))
        throw Error('Confirm the external expense share before recognizing this settlement.');
      if (!target || part.person !== transaction.person)
        throw Error('Choose a scheduled household transfer in this account and direction.');
      if (part.settlement.recognizeExpense) {
        if (part.category !== target.purposeCategory ||
            require('../categories/categories').categoryInfo(part.category,db.categories).type !== 'expense')
          throw Error('Use the expense category of the original obligation.');
      } else if (part.category !== 'Transfer' && part.category !== target.purposeCategory) {
        throw Error('Choose Transfer or the category of the linked scheduled payment.');
      }
      counterparties.add(target.counterparty);
      if (counterparties.size > 1) throw Error('Use a separate transaction for each counterparty.');
      const key = transferId + ':' + dueDate;
      const used = (scheduledTotals.get(key) || 0) + Math.abs(bills.cents(part.amount));
      if (used > bills.cents(target.remaining)) throw Error('This allocation exceeds the scheduled transfer.');
      scheduledTotals.set(key, used);
      continue;
    }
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
  const payments = indexClaimPayments(db, { omitId: transaction.id });
  const claims = visible.reimbursements.filter(claim => claim.transactionId !== transaction.id).flatMap(claim => {
    const remaining = claimRemaining(db, claim, transaction.id, undefined, payments);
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
  return { occurrences, claims, transfers: require('../bills/scheduled-transfers').settlementOptions(db, visible, transaction, today) };
}

module.exports = { claimPayments, claimRemaining, indexClaimPayments, personalClaimPositions, validateLinks, options };
