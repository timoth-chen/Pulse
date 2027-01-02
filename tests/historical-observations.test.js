'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { emptyDb } = require('../backend/src/database/storage');
const { overview } = require('../backend/src/modules/accounts/overview');
const { editableObservations, correctObservation } = require('../backend/src/modules/accounts/historical-observations');
const { applyEstimatedPrincipalHistory } = require('../backend/src/modules/loans/lender-payment-history');

test('correct a prior observed balance with provenance while preserving the current financial record', () => {
  const db = emptyDb();
  const record = { id: 'synthetic-cash', name: 'Synthetic cash', person: 'Avery Demo', type: 'checking', balance: 200, balanceAsOf: '2026-12-10',
    transactionBalanceAnchor: { asOf: '2026-12-10', balanceCents: 20000, computedCents: 20000 } };
  db.accounts.push(record);
  db.balanceHistory.push(
    { id: 'historical', key: 'account:synthetic-cash', at: '2026-11-27T00:00:00Z', person: 'Avery Demo', group: 'cash', balanceCents: 10000, source: 'balance-csv', importId: 'source-csv' },
    { id: 'current', key: 'account:synthetic-cash', at: '2026-12-10T00:00:00Z', person: 'Avery Demo', group: 'cash', balanceCents: 20000, source: 'balance-csv' },
  );
  const date = '2026-12-17';
  assert.deepEqual(editableObservations(db, record, 'account', 'Avery Demo', date).map(point => point.id), ['historical']);
  const input = { id: 'historical', at: db.balanceHistory[0].at, expectedBalanceCents: 10000, revision: 0, balance: 125.5, balanceAsOf: '2026-11-27', confirmBalance: true };
  assert.throws(() => correctObservation(db, record, 'account', 'Morgan Demo', date, input, 'Avery Demo'), /unavailable/);
  assert.throws(() => correctObservation(db, record, 'account', 'Avery Demo', date, { ...input, balance: 125.501 }, 'Avery Demo'), /valid observed/);
  const corrected = correctObservation(db, record, 'account', 'Avery Demo', date, input, 'Avery Demo');
  assert.equal(corrected.balanceCents, 12550);
  assert.equal(db.balanceHistory[0].corrections[0].previousBalanceCents, 10000);
  assert.equal(db.balanceHistory[0].importId, 'source-csv');
  assert.equal(record.balance, 200);
  assert.equal(record.transactionBalanceAnchor.balanceCents, 20000);
  assert.equal(db.transactions.length, 0);
  const chart = overview(db, { account: 'account:synthetic-cash', period: 'all', today: date });
  assert.equal(chart.history.find(point => point.date === '2026-11-27').value, 125.5);
  assert.equal(chart.history.at(-1).value, 200);
  assert.throws(() => correctObservation(db, record, 'account', 'Avery Demo', date, input, 'Avery Demo'), /changed/);
});

test('estimated historical principal supersedes only legacy carry-forwards and preserves lender anchors', () => {
  const db = emptyDb();
  const loan = {
    id: 'vehicle-loan', name: 'Synthetic finance', person: 'Avery Demo', originalAmount: 1000, apr: 0,
    startDate: '2025-11-18', balance: 797, balanceAsOf: '2026-02-01',
    paymentBalanceAnchor: { asOf: '2026-02-01', balanceCents: 79700 },
    reviewedPaymentHistory: {
      source: { filename: 'synthetic-payments.csv' }, method: 'Daily simple interest',
      payments: [{ date: '2025-12-18', amount: 100 }, { date: '2026-01-18', amount: 100 }],
    },
  };
  const point = (date, balanceCents, source = 'balance-csv') => ({
    id: date, key: 'loan:vehicle-loan', group: 'loans', person: 'Avery Demo', at: date + 'T00:00:00.000Z',
    balanceCents, source,
  });
  db.loans.push(loan);
  db.balanceHistory.push(point('2025-12-30', 100000), point('2025-12-31', 100000),
    point('2026-01-01', 100000), point('2026-01-18', 100000),
    point('2026-01-22', 79900, 'loan-document-update'), point('2026-02-01', 79700, 'loan-document-update'));
  const input = { from: '2025-12-31', before: '2026-01-22', today: '2026-02-02', actor: 'Avery Demo' };
  assert.equal(applyEstimatedPrincipalHistory(db, loan, { ...input, actor: 'Morgan Demo' }), 0);
  assert.equal(applyEstimatedPrincipalHistory(db, loan, input), 3);
  assert.equal(applyEstimatedPrincipalHistory(db, loan, input), 0);
  assert.deepEqual(db.balanceHistory.map(row => row.balanceCents), [100000, 90000, 90000, 80000, 79900, 79700]);
  assert.equal(db.balanceHistory[1].corrections[0].previousBalanceCents, 100000);
  assert.equal(db.balanceHistory[1].estimatedPrincipalEvidence.originalSource, 'balance-csv');
  assert.equal(db.balanceHistory[1].source, 'Estimated loan amortization');
  assert.equal(loan.balance, 797);
  assert.equal(loan.paymentBalanceAnchor.balanceCents, 79700);
  assert.equal(db.transactions.length, 0);
});
