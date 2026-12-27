'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { emptyDb } = require('../backend/src/database/storage');
const { scopedDb } = require('../backend/src/app/owner-scope');
const { agenda } = require('../backend/src/modules/bills/schedule');
const { priority, comparePriority } = require('../backend/src/modules/bills/priority');
const { occurrence } = require('../backend/src/modules/bills/settlements');
const { prepare } = require('../backend/src/modules/forecast/funds-setup');
const { project } = require('../backend/src/modules/forecast/cash-plan');
const calendar = require('../backend/src/modules/bills/scheduled-transfers');

const today = '2026-12-13';
const first = '2026-12-15';
const next = '2027-01-15';
const after = '2027-02-15';
const routeContext = db => {
  const handlers = new Map();
  const app = Object.fromEntries(['get', 'post', 'put'].map(method =>
    [method, (path, auth, handler) => handlers.set(`${method} ${path}`, handler)]));
  const deps = { getDb: () => db, readDb: req => scopedDb(db, req.query.scopeOwner),
    requireAuth() {}, saveDb() {}, id: () => 'confirmation', crud() {},
    todayStr: () => today, round: value => Math.round(value * 100) / 100,
    addDays: require('../backend/src/modules/forecast/dates').addDays, steps: {} };
  require('../backend/src/modules/bills/routes')(app, deps);
  require('../backend/src/modules/bills/calendar-routes').install(app, deps);
  return (route, body, query={}) => {
    let status = 200;
    let payload;
    const response = { status(code) { status = code; return this; }, json(value) { payload = value; } };
    handlers.get(route)({ params: { id: 'hydro' }, user: { name: 'Avery' }, query, body }, response);
    return { status, payload };
  };
};

test('owner confirmation closes an occurrence without a payment date and preserves the next cycle', () => {
  const { confirmOwnerSettlement } = require('../backend/src/modules/bills/confirmation');
  const db = emptyDb();
  db.users = [{ name: 'Avery' }, { name: 'Morgan' }];
  db.accounts = [{ id: 'bank', name: 'Cash', person: 'Avery', type: 'checking',
    balance: 1000, balanceAsOf: '2026-12-01' }];
  const dueDate = '2026-12-10';
  const bill = { id: 'hydro', name: 'Hydro', category: 'Utilities', amount: 80,
    nextDueDate: dueDate, frequency: 'monthly', person: 'Avery', payFromAccountId: 'bank' };
  db.bills = [bill];
  db.scheduledTransfers = [
    { id: 'transfer', amount: 45, fromPerson: 'Avery', toPerson: 'Morgan',
      fromAccountId: 'bank', date: dueDate, frequency: 'monthly', label: 'Shared cost' },
    { id: 'undated', date: null, frequency: 'once', contact: 'Outside', amount: 50,
      label: 'Insurance', fromPerson: 'Avery', fromAccountId: 'bank' },
  ];
  const review = { owner: 'Avery', asOf: today };
  assert.throws(() => confirmOwnerSettlement(db, { ...review, billId: bill.id, dueDate: next }));
  assert.throws(() => confirmOwnerSettlement(db, { ...review, owner: 'Morgan', billId: bill.id, dueDate }));
  confirmOwnerSettlement(db, { ...review, billId: bill.id, dueDate });
  confirmOwnerSettlement(db, { ...review, transferId: 'transfer', dueDate });
  confirmOwnerSettlement(db, { ...review, transferId: 'undated' });
  assert.deepEqual(db.transactions, []);
  assert.deepEqual(db.billPayments, []);
  assert.equal(occurrence(bill, dueDate, [], [], '2026-12-12').status, 'unpaid');
  const state = agenda(db, today, 60);
  assert.equal(state.needsConfirmation.length, 0);
  assert.equal(state.paid[0].ownerConfirmedAsOf, today);
  assert.equal(state.paid[0].transactionId, undefined);
  assert.equal(state.upcoming[0].date, '2027-01-10');
  const run = routeContext(db);
  const events = run('get /api/cash-calendar', {}, { month: '2026-12', today, scopeOwner: 'Avery' }).payload;
  assert.equal(events.unscheduled.length, 0);
  assert.equal(events.events.find(row => row.billId === bill.id).ownerConfirmedAsOf, today);
  for (const owner of ['Avery', 'Morgan']) {
    const entries = calendar.transferEntries(db, scopedDb(db, owner), dueDate, next, owner, owner, today);
    assert.equal(entries[0].remaining, 0);
    assert.equal(entries[0].recorded, false);
    assert.equal(entries[1].remaining, 45);
  }
  const forecast = prepare(db, { accountId: 'bank', days: 60, incomeSource: 'none' }, today, 'Avery');
  assert.equal(forecast.input.extra.some(row => row.expectedDate === dueDate), false);
  assert.equal(forecast.input.extra.some(row => row.date === '2027-01-10' && row.amount === -45), true);
  db.transactions.push({ id: 'posted', date: dueDate, amount: -80, merchant: 'Hydro',
    account: 'Cash', person: 'Avery', category: 'Utilities' });
  require('../backend/src/modules/bills/matching').sync(db, today);
  assert.equal(agenda(db, today, 60).paid[0].transactionId, 'posted');
});

test('one-date and forward bill amounts flow into Bills, Calendar and the same conservative cash plan', () => {
  const db = emptyDb();
  db.accounts = [{ id: 'cash', name: 'Synthetic Cash', type: 'checking', person: 'Avery', balance: 1000, balanceAsOf: today }];
  const bill = { id: 'hydro', name: 'Synthetic Hydro', category: 'Utilities', kind: 'variable',
    amount: 80, processingFeePercent: 2.5, person: 'Avery', payFromAccountId: 'cash',
    frequency: 'monthly', nextDueDate: first, scheduleAnchorDate: first };
  db.bills.push(bill);
  const run = routeContext(db);
  const write = (dueDate, amount, applyTo, scopeOwner = 'Avery') =>
    run('put /api/bills/:id/occurrence-amount', { dueDate, amount, applyTo }, { scopeOwner });
  assert.equal(write(first, 100, 'occurrence', 'Morgan').status, 404);
  assert.equal(write('2026-12-16', 100, 'occurrence').status, 400);
  assert.equal(write(first, 100.123, 'occurrence').status, 400);
  assert.equal(write(first, 100, 'occurrence').payload.amount, 102.50);
  assert.deepEqual(agenda(db, today, 60).upcoming.map(row => [row.amount, row.estimate]), [[102.5, false], [82, true]]);
  const calendarQuery = { month: '2026-12', today, scopeOwner: 'Avery' };
  assert.equal(run('get /api/cash-calendar', {}, calendarQuery).payload.events.find(row=>row.billId==='hydro').amount, 102.5);
  assert.deepEqual(run('get /api/cash-calendar', {}, calendarQuery).payload.events.find(row=>row.billId==='hydro').priority,
    agenda(db, today, 60).prioritized[0].priority);
  let forecast = prepare(db, { accountId: 'cash', days: 30, incomeSource: 'none' }, today);
  assert.equal(project(db, forecast.account, forecast.input).timeline.find(row=>row.date===first).events.find(e=>e.kind==='Bill').amount, -102.5);

  db.billPayments.push({ id: 'future-paid', billId: bill.id, date: today, dueDate: after, amount: 82 });
  assert.equal(write(after, 120, 'occurrence').status, 409);
  assert.equal(write(next, 120, 'future').payload.amount, 123);
  assert.equal(occurrence(bill, first, [], db.billPayments).expected, 102.5);
  assert.equal(occurrence(bill, next, [], db.billPayments).expected, 123);
  assert.equal(occurrence(bill, after, [], db.billPayments).expected, 82);
  assert.equal(bill.amount, 80);
  assert.equal(run('post /api/bills/:id/pay', { dueDate: first, amount: 50 }).status, 400);
  assert.equal(run('post /api/bills/:id/pay', { dueDate: first }).status, 200);
  assert.equal(db.transactions.length, 0);
  assert.equal(db.billPayments.at(-1).amount, 102.5);
  assert.equal(db.billPayments.at(-1).timing, 'early');
  assert.equal(agenda(db, '2026-12-16', 60).prioritized.find(row => row.dueDate === first)?.priority.state, 'awaiting-bank-match');
  assert.equal(run('post /api/bills/:id/pay', { dueDate: first }).status, 400);
  forecast = prepare(db, { accountId: 'cash', days: 30, incomeSource: 'none' }, today);
  assert.equal(project(db, forecast.account, forecast.input).timeline.find(row=>row.date===first).events.some(e=>e.kind==='Bill'), false);
});

test('bill urgency follows the outstanding obligation and sorts by deadline within its priority', () => {
  const row = (id, dueDate, extra = {}) => {
    const bill = { id, name: id, date: today, dueDate, amount: 50, ...extra };
    return { ...bill, priority: priority(bill, today) };
  };
  const rows = [
    row('expensive', '2026-12-27', { amount: 9_000 }),
    row('due', today),
    row('posted', '2026-12-10', { settlementStatus: 'paid' }),
    row('partial', '2026-12-12', { settlementStatus: 'partial', amount: 1 }),
    row('skipped', '2026-12-09', { status: 'skipped' }),
    row('statement', '2026-12-21', { statement: { needsReview: true } }),
    row('asserted', '2026-12-08', { manualConfirmation: true, type: 'paid' }),
    row('overdue', '2026-12-11', { outstandingVerified: true }),
    row('unknown', '2026-12-10', { settlementStatus: 'unpaid' }),
    row('next week', '2026-12-20'),
  ];
  assert.deepEqual(rows.sort(comparePriority).map(bill => bill.id),
    ['overdue', 'unknown', 'partial', 'statement', 'due', 'next week', 'expensive', 'asserted', 'skipped', 'posted']);
  assert.equal(rows.find(bill => bill.id === 'unknown').priority.label, 'Needs confirmation');
  assert.equal(rows.find(bill => bill.id === 'overdue').priority.label, 'Overdue');
  assert.equal(rows.find(bill => bill.id === 'next week').priority.label, 'Due soon');
  assert.notEqual(row('incoming', '2026-12-10', { direction: 'incoming' }).priority.state, 'overdue');
  assert.notEqual(row('settled to zero', '2026-12-10', { amount: 0 }).priority.state, 'overdue');
});

test('linked transfer views and the cash plan reserve only the outstanding shared amount', () => {
  const db = emptyDb();
  db.accounts = [{ id: 'bank', name: 'Synthetic Bank', type: 'checking', person: 'Avery', balance: 1000, balanceAsOf: today }];
  db.reimbursements = [{ id: 'shared', debtor: 'Avery', creditor: 'Morgan', date: '2026-12-01', amount: 100, merchant: 'Synthetic groceries' }];
  db.scheduledTransfers = [
    { id: 'later', date: next, amount: 30, label: 'Other transfer', frequency: 'once', fromPerson: 'Morgan', toPerson: 'Avery', toAccountId: 'bank' },
    { id: 'linked', date: first, amount: 100, label: 'Shared groceries', frequency: 'once', fromPerson: 'Avery', toPerson: 'Morgan', fromAccountId: 'bank', obligationId: 'claim:shared' },
  ];
  db.transactions = [{ id: 'bank-debit', date: today, amount: -25, accountId: 'bank', person: 'Avery',
    splits: [{ allocationId: 'partial', amount: -25, person: 'Avery', settlement: { type: 'claim', claimId: 'shared' } }] }];
  const owner = scopedDb(db, 'Avery');
  const result = calendar.transferEntries(db, owner, today, next, 'Avery', 'Avery', today);
  assert.deepEqual(result.map(row=>[row.id,row.direction]), [['linked','out'],['later','in']]);
  assert.equal(result[0].remaining, 75);
  assert.equal(result[0].transactionId, 'bank-debit');
  assert.equal(result[0].paid, false);
  assert.equal(calendar.transferEntries(db, db, today, next, '', 'Avery', today)[0].direction, 'shared');
  const plan = () => prepare(db, { accountId: 'bank', days: 45, incomeSource: 'none' }, today, 'Avery').input;
  assert.equal(plan().extra.find(row=>row.id===`linked:${first}`).amount, -75);
  assert.equal(plan().unscheduledReserve, 0);
  db.scheduledTransfers[1].cancelledOn = today;
  assert.equal(plan().extra.some(row=>row.id===`linked:${first}`), false);
  assert.equal(plan().unscheduledReserve, 75);
});

test('a past card payment requires post-due statement evidence to show as overdue', () => {
  const db = emptyDb();
  const card = {
    id: 'card', name: 'Synthetic Card', type: 'credit', person: 'Avery',
    balance: 80, balanceAsOf: today, statementBalance: 80,
    statementCloseDate: '2026-12-01', paymentDueDate: '2026-12-10',
    statementBalanceAsOf: '2026-12-01',
  };
  db.accounts = [card];
  const cardRow = () => agenda(db, today).prioritized.find(row => row.id === card.id);
  assert.equal(cardRow().priority.state, 'confirmation');
  assert.equal(cardRow().amount, 80);
  card.statementBalanceAsOf = '2026-12-12';
  assert.equal(cardRow().priority.state, 'overdue');
  assert.equal(cardRow().amount, 80);
  const response = routeContext(db)('get /api/cash-calendar', {}, {
    month: '2026-12', today, scopeOwner: 'Avery',
  });
  assert.deepEqual(response.payload.events.find(row => row.label === card.name).priority, cardRow().priority);
});
