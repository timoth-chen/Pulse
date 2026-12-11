'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { emptyDb } = require('../lib/storage');
const { validate, revision } = require('../backend/src/modules/transactions/split-validation');
const { claimRemaining, validateLinks } = require('../backend/src/modules/transactions/settlements');
const { occurrence, splitPayments } = require('../backend/src/modules/bills/settlements');
const { financialSummary } = require('../lib/categories');
const { project } = require('../backend/src/modules/forecast/cash-plan');
const { prepare } = require('../backend/src/modules/forecast/funds-setup');
const { scopedDb } = require('../lib/owner-scope');

const rent = { id: 'rent', name: 'Rent reimbursement', category: 'Rent', amount: 1000, direction: 'incoming', frequency: 'monthly', nextDueDate: '2026-12-15', person: 'Avery', payFromAccountId: 'bank' };
const internet = { ...rent, id: 'internet', name: 'Internet repayment', category: 'Internet & Streaming', amount: 50 };
const travel = { id: 'travel', creditor: 'Morgan', debtor: 'Avery', amount: 300, date: '2026-12-01', merchant: 'Travel' };
const dining = { ...travel, id: 'dining', merchant: 'Dining', amount: 50 };
const payment = { id: 'incoming', amount: 700, category: 'Transfer', date: '2026-12-11', person: 'Avery', account: 'Chequing', accountId: 'bank' };
const parts = [
  { amount: 1000, category: 'Rent', merchant: 'December rent', tags: 'December', settlement: { type: 'bill', billId: 'rent', dueDate: '2026-12-15' } },
  { amount: 50, category: 'Internet & Streaming', settlement: { type: 'bill', billId: 'internet', dueDate: '2026-12-15' } },
  { amount: -300, category: 'Travel & Vacation', settlement: { type: 'claim', claimId: 'travel' } },
  { amount: -50, category: 'Restaurants & Eating out', settlement: { type: 'claim', claimId: 'dining' } },
];
function fixture() {
  const db = emptyDb();
  db.users = [{ name: 'Avery' }, { name: 'Morgan' }];
  const account = { id: 'bank', name: 'Chequing', person: 'Avery', type: 'checking', balance: 500, balanceAsOf: '2026-12-10' };
  db.accounts = [account];
  db.transactions = [{ ...payment }];
  db.bills = [rent, internet];
  db.reimbursements = [travel, dining];
  return { db, account, tx: db.transactions[0] };
}
function apply(db, tx, input) {
  let next = 0;
  const parts = validate(tx, input, key => key, { id: () => tx.id + '-' + ++next });
  validateLinks(db, db, tx, parts);
  tx.splits = parts;
  return parts;
}

test('a signed net settlement closes four obligations while only $700 reaches cash', () => {
  const { db, account, tx } = fixture();
  const before = project(db, account, { opening: 500, asOf: '2026-12-10', start: '2026-12-10', end: '2026-12-31' });
  assert.equal(before.endBalance, 2250);
  const initialRevision = revision(tx);
  const saved = apply(db, tx, parts);
  assert.notEqual(revision(tx), initialRevision);
  assert.equal(saved[0].merchant, 'December rent');
  assert.equal(saved[0].tags, 'December');
  assert.equal(saved[0].amount, 1000);
  const recorded = splitPayments(db, '2026-12-11');
  assert.equal(recorded[0].timing, 'early');
  assert.equal(occurrence(rent, '2026-12-15', recorded).status, 'paid');
  assert.equal(occurrence(rent, '2027-01-15', recorded).remaining, 1000);
  assert.equal(claimRemaining(db, travel), 0);
  assert.equal(claimRemaining(db, dining), 0);
  const totals = financialSummary(db.transactions, db.categories);
  assert.equal(totals.income, 0);
  assert.equal(totals.spending, 0);
  const { input } = prepare(db, { accountId: account.id, days: 18, incomeSource: 'none' }, '2026-12-11', 'Avery');
  const after = project(db, account, input);
  assert.equal(after.recordedCash, 1200);
  assert.equal(after.endBalance, 1200);
  assert.equal(after.unscheduledObligations.length, 0);
  const other = scopedDb(db, 'Morgan');
  assert.equal(other.transactions.length, 0);
  db.transactions = [];
  assert.equal(claimRemaining(db, travel), 300);
  assert.equal(occurrence(rent, '2026-12-15', splitPayments(db)).remaining, 1000);
});

test('partial amounts reconcile independently and reject duplicate, cross-scope and excess allocations', () => {
  const { db, account, tx } = fixture();
  tx.amount = 400;
  const first = apply(db, tx, [{ ...parts[0], amount: 400 }]);
  assert.equal(occurrence(rent, '2026-12-15', splitPayments(db)).remaining, 600);
  const next = { ...tx, id: 'next', amount: 601, date: '2026-12-17', splits: [] };
  db.transactions.push(next);
  assert.throws(() => apply(db, next, [{ ...parts[0], amount: 601 }]), /outstanding bill/);
  assert.equal(next.splits.length, 0);
  assert.throws(() => validate(tx, [first[0], { ...first[0], amount: -1 }]), /duplicated/);
  assert.throws(() => validate(tx, [{ ...parts[0], amount: 400.01 }]), /signed transaction total/);
  assert.throws(() => validateLinks(db, scopedDb(db, 'Morgan'), tx, first), /visible posted/);
  const { input } = prepare(db, { accountId: account.id, days: 18, incomeSource: 'none' }, '2026-12-11', 'Avery');
  const forecast = project(db, account, input);
  assert.equal(forecast.events.find(row => row.id === 'bill:rent:2026-12-15').amount, 600);
  assert.equal(forecast.reservedForLater, 350);
  next.amount = 600;
  apply(db, next, [{ ...parts[0], amount: 600 }]);
  assert.deepEqual(splitPayments(db).map(row => row.timing), ['early', 'late']);
  assert.equal(occurrence(rent, '2026-12-15', splitPayments(db)).settled, 1000);
});
