'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { reviewedInterval } = require('../backend/src/modules/investments/reviewed-investment-basis');
const { estimatePrincipalHistory } = require('../backend/src/modules/loans/lender-payment-history');

const account = { id: 'account', person: 'Avery' };
const open = '2025-12-31';
const close = '2026-12-31';

function snapshot(date, cashCAD, positions = [], valueCAD = cashCAD + positions.reduce((sum, holding) => sum + holding.valueCAD, 0)) {
  return {
    kind: 'account', accountId: account.id, person: 'Avery', date, valueCAD,
    reviewedBasis: { cashCAD, positions, source: 'Reviewed synthetic broker evidence' },
  };
}

function activity(date, activityType, netCashAmount, symbol, quantity) {
  return { id: date + activityType, date, accountId: account.id, currency: 'CAD', activityType,
    netCashAmount, raw: { symbol, quantity } };
}

function report(db) {
  return reviewedInterval(db, account, db.investmentSnapshots.map(point => ({
    date: point.date, amount: point.valueCAD,
  })), open, close, new Set());
}

test('reviewed holdings tie the signed cash, realized book cost and closing mark independently', () => {
  const db = {
    investmentSnapshots: [
      snapshot(open, 10, [{ symbol: 'DEMO', shares: 10, costCAD: 90, valueCAD: 100 }]),
      snapshot(close, 74, [{ symbol: 'DEMO', shares: 5, costCAD: 45, valueCAD: 65 }]),
    ],
    investmentActivities: [
      activity('2026-04-02', 'Trade', 60, 'DEMO', -5),
      activity('2026-08-01', 'Dividend', 4),
      activity('2026-08-03', 'AdministrativePayment', 0, 'DEMO', 100),
    ],
  };
  db.investmentActivities[2].subType = 'LOAN';
  assert.deepEqual(report(db).map(({kind,value}) => [kind,value]), [
    ['realized', 1500], ['dividends', 400], ['unrealized', 1000],
  ]);
  db.investmentActivities[1].netCashAmount = 5;
  assert.equal(report(db), null);
});

test('an option expiration needs explicit proceeds and keeps a zero closing balance', () => {
  const expiry = activity('2026-08-21', 'OptionExpiry', null, 'DEMO OPTION', -1);
  const db = {
    investmentSnapshots: [snapshot(open, 0), snapshot(close, 0)],
    investmentActivities: [
      activity('2026-08-14', 'MoneyMovement', 60),
      activity('2026-08-15', 'Trade', -40, 'DEMO OPTION', 1),
      expiry,
      activity('2026-09-02', 'MoneyMovement', -20),
    ],
  };
  assert.equal(report(db), null);
  expiry.reviewedExpiry = { source: 'Reviewed synthetic statement', currency: 'CAD', proceedsCAD: 0, feesCAD: 0 };
  assert.deepEqual(report(db).map(({kind,value}) => [kind,value]), [
    ['boundary', 6000], ['realized', -4000], ['boundary', -2000], ['unrealized', 0],
  ]);
});

test('lender amount and date remain fixed while principal uses the declared daily model', () => {
  const [first, second] = estimatePrincipalHistory(
    { originalAmount: 1000, apr: 3.65, startDate: '2026-01-01' },
    [{ date: '2026-02-01', amount: 100 }, { date: '2026-02-28', amount: 100 }],
  );
  assert.deepEqual(first, { date: '2026-02-01', amount: 100, interest: 3.1, principal: 96.9, balance: 903.1, estimated: true });
  assert.deepEqual(second, { date: '2026-02-28', amount: 100, interest: 2.44, principal: 97.56, balance: 805.54, estimated: true });
});
