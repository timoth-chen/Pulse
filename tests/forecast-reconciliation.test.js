'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { sync } = require('../backend/src/modules/accounts/account-ledger');
const { prepare } = require('../backend/src/modules/forecast/funds-setup');
const { project } = require('../backend/src/modules/forecast/cash-plan');
const capture = require('../backend/src/modules/imports/capture-reconcile');
const { prepareCsv } = require('../backend/src/modules/transactions/workflow');

function fixture(balance = 409) {
  return {
    accounts: [{ id: 'cash', name: 'Demo Cash', type: 'checking', balance, balanceAsOf: '2026-11-13' }],
    bills: [], billPayments: [], loans: [], transactions: [], users: [],
    categories: [], transactionRules: [], importPreferences: {},
  };
}

const plan = {
  accountId: 'cash', days: 7, incomeSource: 'manual', incomeAmount: 2400,
  incomeDate: '2026-11-20', incomeFrequency: 'biweekly',
};

test('unassigned forecast bills show only plausible funding gaps and undated transfers stay off the cash timeline', () => {
  const db = fixture(500);
  const account = db.accounts[0];
  account.person = 'Avery';
  const fixed = { name: 'Internet', amount: 30, person: 'Avery', nextDueDate: '2026-11-25', frequency: 'monthly' };
  db.bills = [
    { ...fixed, id: 'own' },
    { ...fixed, id: 'other', person: 'Morgan', budgetShares: { Avery: 50, Morgan: 50 } },
    { ...fixed, id: 'prepaid', settlementOccurrences: { '2026-11-25': {
      ownerConfirmation: { asOf: '2026-11-22' },
    } } },
  ];
  db.scheduledTransfers = [
    { id: 'to-pay', label: 'Signing share', fromPerson: 'Avery', fromAccountId: account.id, toPerson: 'Morgan', frequency: 'once', amount: 70 },
    { id: 'to-receive', label: 'Undated income', toPerson: 'Avery', toAccountId: account.id, contact: 'Tenant', frequency: 'once', amount: 80 },
  ];
  const prepared = prepare(db, { ...plan, incomeSource: 'none' }, '2026-11-23', 'Avery');
  const missing = project(db, account, prepared.input);
  assert.deepEqual(missing.unassignedBillDetails, [{
    id: 'own', name: 'Internet', owner: 'Avery', paymentMethod: 'Direct',
    upcoming: [{ date: '2026-11-25', amount: 30 }],
  }]);
  assert.equal(missing.canAfford, null);
  assert.equal(missing.reservedForLater, 70);
  assert.equal(missing.endBalance, 500);
  assert.equal(missing.unscheduledObligations.length, 2);
  db.bills[0].payFromAccountId = account.id;
  const assigned = project(db, account, prepared.input);
  assert.equal(assigned.complete, true);
  assert.deepEqual(assigned.events.map(({ date, amount, kind }) => [date, amount, kind]), [['2026-11-25', -30, 'Bill']]);
  assert.equal(assigned.endBalance, 470);
});

test('daily ledger reconciles two statement payments and isolates the later purchase effect', () => {
  const db = fixture(2364.68);
  db.accounts[0].balanceAsOf = '2027-01-14';
  for (const [id, balance] of [['demo-one', 310.28], ['demo-two', 197.21]]) {
    db.accounts.push({
      id, name: id, type: 'credit', balance, balanceAsOf: '2027-01-14',
      payFromAccountId: 'cash', statementCloseDate: '2026-12-20',
      paymentDueDate: '2027-01-14', statementBalance: balance, statementBalanceAsOf: '2026-12-20',
    });
  }
  const result = project(db, db.accounts[0], {
    start: '2027-01-14', end: '2027-01-16', opening: 2364.68,
    purchases: [{ date: '2027-01-15', amount: 125 }],
  });
  const [paymentDay, purchaseDay, dayAfter] = result.timeline;
  assert.equal(paymentDay.openingBalance, 2364.68);
  assert.deepEqual(paymentDay.events.map((row) => row.amount), [-310.28, -197.21]);
  assert.equal(paymentDay.incoming, 0);
  assert.equal(paymentDay.outgoing, 507.49);
  assert.equal(paymentDay.netChange, -507.49);
  assert.equal(paymentDay.balance, 1857.19);
  assert.equal(paymentDay.sameDayPurchaseEffect, 0);
  assert.equal(purchaseDay.sameDayPurchaseEffect, -125);
  assert.equal(dayAfter.openingBalance, 1732.19);
  assert.equal(dayAfter.balance, 1732.19);
  assert.equal(dayAfter.sameDayPurchaseEffect, 0);
  assert.equal(result.baseline.timeline[2].balance, 1857.19);
});

function run(db, start = '2026-11-23', overrides = {}, purchases = []) {
  const { account, input, confirmed, warnings } = prepare(db, { ...plan, ...overrides }, start);
  return { ...project(db, account, { ...input, purchases }), confirmed, warnings };
}

function row(id, date, amount, merchant = id, accountId = 'cash', account = 'Demo Cash') {
  return { id, date, amount, merchant, accountId, account, source: 'manual' };
}

test('a later unrelated posted expense cannot erase missing pay; actual pay replaces its estimate at the actual amount', () => {
  const db = fixture();
  assert.equal(run(db).startingBalance, 2809);
  db.transactions.push(row('parking', '2026-11-22', -200));
  sync(db, '2026-11-23');
  const missingPay = run(db);
  assert.equal(missingPay.verifiedCutoff, '2026-11-13');
  assert.equal(missingPay.includedThrough, '2026-11-22');
  assert.equal(missingPay.recordedBalance, 409);
  assert.equal(missingPay.activitySinceBalance, -200);
  assert.equal(missingPay.estimatedIncome, 2400);
  assert.equal(missingPay.startingBalance, 2609);
  const salary = row('salary', '2026-11-23', 2400, 'Demo payroll');
  db.transactions.push(salary);
  sync(db, '2026-11-23');
  assert.equal(run(db).startingBalance, 2609);
  salary.amount = 2350;
  sync(db, '2026-11-23');
  const updated = run(db);
  assert.equal(updated.startingBalance, 2559);
  assert.equal(updated.estimatedIncome, 0);
  assert.equal(updated.confirmed[0].actualAmount, 2350);
  assert.equal(updated.confirmed[0].transactionId, 'salary');
  assert.ok(updated.timeline.every(day => day.balance === 2559));
});

test('a cancellation removes only that occurrence; ambiguous pay is flagged without deleting either receipt', () => {
  const db = fixture();
  assert.equal(run(db, '2026-11-23', { skippedOccurrences: ['payroll:2026-11-20'] }).startingBalance, 409);
  db.transactions.push(row('alpha', '2026-11-21', 1300, 'Payroll A'), row('beta', '2026-11-21', 1000, 'Payroll B'));
  sync(db, '2026-11-23');
  const ambiguous = run(db);
  assert.equal(ambiguous.recordedCash, 2709);
  assert.equal(ambiguous.confirmed.length, 0);
  assert.match(ambiguous.warnings[0], /multiple possible matches/);
});

test('manual income and a backdated expense recompute after edit and delete; a newer balance anchors without guessing a transaction', () => {
  const db = fixture(3000);
  const settings = { incomeSource: 'none' };
  const expense = row('manual-expense', '2026-11-17', -200);
  db.transactions.push(expense);
  sync(db, '2026-11-23');
  assert.equal(run(db, undefined, settings).endBalance, 2800);
  expense.amount = -250;
  db.transactions.push(row('manual-income', '2026-11-20', 75));
  sync(db, '2026-11-23');
  assert.equal(run(db, undefined, settings).minimum, 2825);
  db.transactions.shift();
  sync(db, '2026-11-23');
  assert.equal(run(db, undefined, settings).minimum, 3075);
  Object.assign(db.accounts[0], { balance: 2650, balanceAsOf: '2026-11-23' });
  sync(db, '2026-11-23');
  const anchored = run(db, undefined, settings);
  assert.equal(anchored.snapshotDifference, -425);
  assert.equal(anchored.activitySinceBalance, 0);
  assert.equal(anchored.startingBalance, 2650);
  assert.equal(anchored.minimumDate, '2026-11-23');
  assert.equal(db.transactions.length, 1);
});

test('a partial delayed bill is split into recorded payment and remaining estimate', () => {
  const db = fixture(1000);
  db.bills.push({ id: 'power', name: 'Demo Utility', amount: 120, payFromAccountId: 'cash',
    nextDueDate: '2026-11-16', frequency: 'once' });
  db.transactions.push(row('part', '2026-11-20', -45, 'Demo Utility'));
  sync(db, '2026-11-23');
  const result = run(db, undefined, { incomeSource: 'none' });
  assert.equal(result.recordedCash, 955);
  assert.equal(result.estimatedExpenses, 75);
  assert.equal(result.startingBalance, 880);
  assert.equal(result.openingEstimates[0].id, 'bill:power:2026-11-16');
  assert.equal(result.confirmed[0].transactionId, 'part');
});

test('rolling today removes the earlier projected low and puts missing payroll in estimated opening cash', () => {
  const db = fixture();
  const before = run(db, '2026-11-19');
  assert.equal(before.minimum, 409);
  assert.equal(before.minimumDate, '2026-11-19');
  const after = run(db, '2026-11-21');
  assert.equal(after.minimum, 2809);
  assert.equal(after.minimumDate, '2026-11-21');
  assert.equal(after.timeline[0].date, '2026-11-21');
});

test('confirming imported manual income preserves its ID and does not add cash a second time', () => {
  const db = fixture(1000);
  db.transactions.push(row('manual', '2026-11-20', 75, 'Demo deposit'));
  const stage = prepareCsv(db, 'Date,Merchant,Amount,Account\n2026-11-21,Demo deposit,75,Demo Cash', 'synthetic.csv');
  capture.annotate(db, stage);
  const candidate = stage.rows[0];
  assert.equal(candidate.captureCandidates[0].id, 'manual');
  assert.equal(candidate.include, false);
  capture.choose(db, stage, candidate.id, 'manual', false);
  capture.apply(capture.plan(db, stage), stage, '2026-11-23T12:00:00Z');
  sync(db, '2026-11-23');
  assert.equal(db.transactions.length, 1);
  assert.equal(run(db, undefined, { incomeSource: 'none' }).startingBalance, 1075);
});

test('card payments follow each card cycle, scenario changes preserve the baseline and records', () => {
  const db = fixture(4000);
  db.accounts.push(
    { id: 'blue', name: 'Blue Demo', type: 'credit', balance: 0, balanceAsOf: '2026-11-13',
      statementBalance: 0, statementBalanceAsOf: '2026-10-20', statementCloseDate: '2026-10-20',
      paymentDueDate: '2026-11-09', payFromAccountId: 'cash' },
    { id: 'green', name: 'Green Demo', type: 'credit', balance: 0, balanceAsOf: '2026-11-13',
      statementBalance: 0, statementBalanceAsOf: '2026-11-05', statementCloseDate: '2026-11-05',
      paymentDueDate: '2026-11-25', payFromAccountId: 'cash' },
  );
  db.transactions.push(
    row('blue-store', '2026-11-19', -120, 'Blue store purchase', 'blue', 'Blue Demo'),
    row('blue-cafe', '2026-11-21', -25, 'Blue cafe purchase', 'blue', 'Blue Demo'),
    row('payment-out', '2026-11-22', -30, 'Blue posted payment'),
    row('payment-in', '2026-11-22', 30, 'Blue posted payment', 'blue', 'Blue Demo'),
  );
  sync(db, '2026-11-23');
  const purchases = [
    { date: '2026-11-24', amount: 200, cardId: '' },
    { date: '2026-11-24', amount: 80, cardId: 'blue' },
    { date: '2026-11-24', amount: 70, cardId: 'green' },
  ];
  const before = JSON.stringify(db);
  const result = run(db, undefined, { incomeSource: 'none', days: 60 }, purchases);
  assert.equal(result.recordedCash, 3970);
  assert.deepEqual(result.baseline.events.map(event => [event.cardId, event.date, event.amount]), [
    ['blue', '2026-12-09', -90], ['blue', '2027-01-09', -25],
  ]);
  assert.deepEqual(result.purchaseImpacts.map(row => [row.accountId, row.date, row.cashAmount]), [
    ['cash', '2026-11-24', 200], ['blue', '2027-01-09', 80], ['green', '2026-12-25', 70],
  ]);
  assert.equal(result.baseline.endBalance, 3855);
  assert.equal(result.endBalance, 3505);
  assert.equal(JSON.stringify(db), before);
  db.transactions.push(row('actual', '2026-11-23', -50));
  sync(db, '2026-11-23');
  const after = run(db, undefined, { incomeSource: 'none', days: 60 }, purchases);
  assert.equal(after.baseline.endBalance, 3805);
  assert.equal(after.endBalance, 3455);
});

test('distinct partial payments on separate days leave only the outstanding remainder', () => {
  const db = fixture(1000);
  db.bills.push({ id: 'utility', name: 'Demo Utility', amount: 120, payFromAccountId: 'cash',
    nextDueDate: '2026-11-16', frequency: 'once' });
  db.transactions.push(row('first', '2026-11-17', -45, 'Demo Utility'),
    row('second', '2026-11-20', -30, 'Demo Utility'));
  sync(db, '2026-11-23');
  const result = run(db, undefined, { incomeSource: 'none' });
  assert.equal(result.recordedCash, 925);
  assert.equal(result.estimatedExpenses, 45);
  assert.equal(result.startingBalance, 880);
  assert.deepEqual(result.confirmed.map(item => item.transactionId), ['first', 'second']);
});

test('a hypothetical purchase can move the future minimum to another date', () => {
  const db = fixture(1000);
  db.accounts[0].balanceAsOf = '2026-11-23';
  db.bills.push({ id: 'utility', name: 'Demo Utility', amount: 50,
    payFromAccountId: 'cash', nextDueDate: '2026-11-28', frequency: 'one-time' });
  const result = run(db, '2026-11-23', {
    incomeSource: 'none',
    extra: [{ id: 'reimbursement', date: '2026-11-26', amount: 100,
      label: 'Demo reimbursement', frequency: 'once' }],
  }, [{ date: '2026-11-25', amount: 175, accountId: 'cash' }]);
  assert.equal(result.startingBalance, 1000);
  assert.deepEqual([result.baseline.minimum, result.baseline.minimumDate], [1000, '2026-11-23']);
  assert.deepEqual([result.minimum, result.minimumDate], [825, '2026-11-25']);
  assert.deepEqual(result.baseline.timeline.map(day => day.balance), [1000, 1000, 1000, 1100, 1100, 1050, 1050, 1050]);
  assert.deepEqual(result.timeline.map(day => day.balance), [1000, 1000, 825, 925, 925, 875, 875, 875]);
});

test('dated older unpaid card statement is still due after the next closing date', () => {
  const db = fixture(1000);
  db.accounts.push({
    id: 'demo-card', type: 'credit', name: 'Demo Card', balance: 450, balanceAsOf: '2026-11-21',
    statementBalance: 350, statementBalanceAsOf: '2026-10-20', statementCloseDate: '2026-10-20',
    paymentDueDate: '2026-11-25', payFromAccountId: 'cash',
  });
  sync(db, '2026-11-23');
  const result = run(db, undefined, { incomeSource: 'none', days: 60 });
  assert.deepEqual(result.events.map(item => [item.date, item.amount]), [
    ['2026-11-25', -350], ['2026-12-25', -100],
  ]);
  assert.equal(result.endBalance, 550);
});

test('a posted card payment reserves missing chequing cash until its debit posts, then counts it once', () => {
  const db = fixture(1000);
  db.accounts.push({
    id: 'td', name: 'TD Demo', type: 'credit', payFromAccountId: 'cash',
    balance: 120.25, balanceAsOf: '2026-11-13', statementBalance: 120.25,
    statementBalanceAsOf: '2026-11-13', statementCloseDate: '2026-11-10',
    paymentDueDate: '2026-12-01',
  });
  const made = row('card-payment', '2026-11-20', 120.25, 'TD credit card payment', 'td', 'TD Demo');
  const debit = row('bank-debit', '2026-11-22', -120.25, 'Credit card payment');
  for (const entry of [made, debit]) entry.category = 'Credit Card Payment';
  db.transactions.push(made);
  sync(db, '2026-11-23');
  const waiting = run(db, '2026-11-23', { incomeSource: 'none' });
  assert.equal(waiting.recordedCash, 1000);
  assert.equal(waiting.estimatedExpenses, 120.25);
  assert.equal(waiting.startingBalance, 879.75);
  assert.equal(waiting.cardPayments[0].statementRemaining, 0);
  assert.equal(waiting.openingEstimates[0].date, '2026-11-20');
  assert.match(waiting.openingEstimates[0].label, /payment awaiting chequing debit/);
  assert.ok(waiting.timeline.every(({ balance }) => balance === 879.75));
  // A different amount and a pending exact match cannot settle the posted credit.
  const pending = { ...debit, pending: true };
  db.transactions.push(pending);
  assert.equal(run(db, '2026-11-23', { incomeSource: 'none' }).estimatedExpenses, 120.25);
  pending.pending = false;
  sync(db, '2026-11-23');
  const settled = run(db, '2026-11-23', { incomeSource: 'none' });
  assert.equal(settled.recordedCash, 879.75);
  assert.equal(settled.estimatedExpenses, 0);
  assert.equal(settled.startingBalance, waiting.startingBalance);
  assert.equal(settled.endBalance, waiting.endBalance);
});

test('an ambiguous same-amount card match is exposed without adding a second debit', () => {
  const db = fixture(1000);
  for (const [id, name] of [['red', 'TD Demo'], ['blue', 'Scotia Demo']]) {
    db.accounts.push({ id, name, type: 'credit', payFromAccountId: 'cash',
      balance: 55, balanceAsOf: '2026-11-13', statementCloseDate: '2026-11-10',
      paymentDueDate: '2026-12-01' });
    db.transactions.push({
      ...row(id, '2026-11-20', 55, 'Payment received', id, name),
      category: 'Credit Card Payment',
    });
  }
  db.transactions.push({
    ...row('debit', '2026-11-22', -55, 'Credit card payment'),
    category: 'Credit Card Payment',
  });
  sync(db, '2026-11-23');
  const result = run(db, '2026-11-23', { incomeSource: 'none' });
  assert.equal(result.startingBalance, 945);
  assert.equal(result.estimatedExpenses, 0);
  assert.equal(result.warnings.length, 2);
  assert.ok(result.warnings.every(message => /ambiguous chequing match/.test(message)));
});
