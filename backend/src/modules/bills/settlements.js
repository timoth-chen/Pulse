'use strict';

const { belongsToAccount, postedDate } = require('../../../../lib/account-ledger');
const { ownerMatches, recordOwners } = require('../../../../lib/owner-scope');
const cost = require('./cost');

const cents = value => Math.round(Number(value) * 100);
const direction = bill => bill.direction === 'incoming' ? 1 : -1;
const settlementDate = transaction => postedDate(transaction) || transaction.date;

function isOccurrence(bill, date) {
  if (typeof date !== 'string' || !require('../../../../lib/payroll').validDate(date)) return false;
  const schedule = require('./schedule');
  const anchor = bill.scheduleAnchorDate || bill.startDate || bill.nextDueDate;
  return !!anchor && date >= anchor && schedule.active(bill, date) &&
    schedule.dates({ ...bill, nextDueDate: anchor }, date, date).includes(date);
}

function splitPayments(db, asOf, omitId) {
  const result = [];
  for (const transaction of db.transactions || []) {
    if (transaction.id === omitId || transaction.pending || transaction.hidden) continue;
    const date = settlementDate(transaction);
    if (asOf && date > asOf) continue;
    for (const part of transaction.splits || []) {
      const link = part.settlement;
      if (link?.type !== 'bill') continue;
      result.push({
        id: part.allocationId,
        billId: link.billId,
        dueDate: link.dueDate,
        date,
        amount: Math.abs(part.amount),
        expected: link.expected,
        transactionId: transaction.id,
        name: part.merchant || part.category,
        person: part.person || transaction.person,
        accountId: transaction.accountId,
        source: 'split-settlement',
        timing: date < link.dueDate ? 'early' : date > link.dueDate ? 'late' : 'on-time',
      });
    }
  }
  return result;
}

function occurrence(bill, dueDate, explicit, payments = []) {
  const links = explicit.filter(p => p.billId === bill.id && p.dueDate === dueDate);
  const inherited = payments.filter(p => p.billId === bill.id && p.dueDate === dueDate &&
    !links.some(link => link.transactionId === p.transactionId));
  const actual = [...links, ...inherited.filter(p => p.source === 'transaction-match')];
  const asserted = inherited.some(p => p.source !== 'transaction-match');
  const documented = links.find(payment => Number.isFinite(payment.expected));
  const expectedCents = cents(documented?.expected ?? cost(bill));
  const recordedCents = actual.reduce((total, p) => total + cents(p.amount), 0);
  const remainingCents = Math.max(0, expectedCents - recordedCents);
  const legacyMatch = actual.some(p => p.source === 'transaction-match');
  const status = legacyMatch || remainingCents === 0 ? 'paid' : recordedCents > 0 ? 'partial' : asserted ? 'asserted' : 'unpaid';
  return {
    expected: expectedCents / 100,
    settled: recordedCents / 100,
    remaining: legacyMatch ? 0 : remainingCents / 100,
    status,
    payments: actual,
  };
}

function remainingScheduled(db, bill, dueDate, explicit) {
  const state = occurrence(bill, dueDate, explicit, db.billPayments);
  return state.status === 'asserted' ? 0 : state.remaining;
}

function validateBillAllocation(db, visible, transaction, part, allocated, explicit) {
  const { billId, dueDate } = part.settlement;
  const bill = visible.bills.find(item => item.id === billId);
  const fund = visible.accounts.find(item => item.id === bill?.payFromAccountId);
  const owners = recordOwners(bill || {}, db);
  const person = part.person || transaction.person;
  if (!bill || !fund || !belongsToAccount(transaction, fund) ||
      !ownerMatches(owners, person) && !ownerMatches(owners, '__joint__') ||
      Math.sign(part.amount) !== direction(bill) || part.category !== bill.category ||
      !isOccurrence(bill, dueDate)) {
    throw Error('Choose an occurrence with the same account, owner, category and direction.');
  }
  const key = JSON.stringify([billId, dueDate]);
  const prior = (transaction.splits || []).find(({ settlement }) => settlement?.type === 'bill' &&
    settlement.billId === billId && settlement.dueDate === dueDate && Number.isFinite(settlement.expected));
  const documented = prior ? [...explicit, { billId, dueDate, amount: 0, expected: prior.settlement.expected }] : explicit;
  const existing = occurrence(bill, dueDate, documented, (db.billPayments || []).filter(p => p.transactionId !== transaction.id));
  const total = (allocated.get(key) || 0) + Math.abs(cents(part.amount));
  if (total > cents(existing.remaining)) throw Error('This allocation exceeds the outstanding bill amount. Leave the excess unallocated.');
  allocated.set(key, total);
  part.settlement.expected = existing.expected;
  if (direction(bill) < 0 && !bill.settlementCounterparty) part.settlement.recognizeExpense = true;
}

function options(db, view, transaction, today) {
  const { addDays } = require('../forecast/dates');
  const start = addDays(today, -365);
  const end = addDays(today, 370);
  const explicit = splitPayments(db, undefined, transaction.id);
  const payments = (db.billPayments || []).filter(p => p.transactionId !== transaction.id);
  return view.bills.flatMap(bill => {
    const account = view.accounts.find(a => a.id === bill.payFromAccountId);
    if (!account || !belongsToAccount(transaction, account)) return [];
    const anchor = bill.scheduleAnchorDate || bill.startDate || bill.nextDueDate;
    if (!anchor) return [];
    return require('./schedule').dates({ ...bill, nextDueDate: anchor }, start, end)
      .filter(date => isOccurrence(bill, date))
      .map(date => ({ billId: bill.id, dueDate: date, name: bill.name, category: bill.category,
        direction: direction(bill), remaining: occurrence(bill, date, explicit, payments).remaining }))
      .filter(item => item.remaining > 0);
  }).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.name.localeCompare(b.name));
}

function sharedOccurrences(db, today, owner, visibleTransactions, { historical = false } = {}) {
  const { active, dates } = require('./schedule');
  const { addDays } = require('../forecast/dates');
  const explicit = splitPayments(db, today);
  const end = historical ? today : addDays(today, 60);
  const payments = historical
    ? (db.billPayments || []).filter(payment => payment.date && payment.date <= today)
    : db.billPayments;
  const result = [];
  for (const bill of db.bills) {
    if (!bill.settlementCounterparty || !ownerMatches([bill.person, bill.settlementCounterparty], owner)) continue;
    const from = bill.scheduleAnchorDate || bill.startDate || bill.nextDueDate;
    const incoming = direction(bill) > 0;
    const creditor = incoming ? bill.person : bill.settlementCounterparty;
    const debtor = incoming ? bill.settlementCounterparty : bill.person;
    if (!from) continue;
    for (const date of dates({ ...bill, nextDueDate: from }, from, end)) {
      if (!active(bill, date)) continue;
      const state = occurrence(bill, date, explicit, payments);
      if (!historical && state.status === 'paid' && date < addDays(today, -60)) continue;
      result.push({ id: bill.id + ':' + date, billId: bill.id, date, creditor, debtor,
        merchant: bill.name, category: bill.category, amount: state.expected, outstanding: state.remaining,
        source: 'bill-occurrence', asserted: state.status === 'asserted',
        allocations: state.payments.map(({ id, date, amount, transactionId, timing }) => ({
          id, date, amount, timing, source: 'split-settlement', ...(visibleTransactions.has(transactionId) && { transactionId }),
        })),
      });
    }
  }
  return result;
}

module.exports = { cents, direction, isOccurrence, settlementDate, splitPayments, occurrence, remainingScheduled, validateBillAllocation, options, sharedOccurrences };
