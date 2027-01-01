'use strict';

const { activities } = require('./investment-history');
const { validDate } = require('../payroll/payroll');

const cents = amount => Math.round(amount * 100);
const income = {
  Dividend: 'dividends', Distribution: 'dividends', Interest: 'interest',
  Fee: 'fees', Tax: 'expenses', WithholdingTax: 'expenses',
};
const funding = new Set(['MoneyMovement', 'Deposit', 'Withdrawal', 'CashDeposit', 'CashWithdrawal', 'Contribution']);
const trades = new Set(['Trade', 'Buy', 'Sell']);

function boundary(db, account, point) {
  const matches = (db.investmentSnapshots || []).filter(snapshot =>
    snapshot.kind === 'account' && snapshot.accountId === account.id &&
    snapshot.person === account.person && snapshot.date === point.date &&
    snapshot.reviewedBasis?.source && cents(snapshot.valueCAD) === cents(point.amount));
  if (matches.length !== 1) return null;
  const { reviewedBasis: basis } = matches[0];
  if (!Number.isFinite(basis.cashCAD) || basis.cashCAD < 0 || !Array.isArray(basis.positions)) return null;
  const positions = new Map();
  let securities = 0;
  for (const position of basis.positions) {
    if (!position.symbol || positions.has(position.symbol) ||
        !Number.isFinite(position.shares) || position.shares <= 0 ||
        ![position.costCAD, position.valueCAD].every(value => Number.isFinite(value) && value >= 0)) return null;
    securities += cents(position.valueCAD);
    positions.set(position.symbol, { units: position.shares, cost: cents(position.costCAD), value: cents(position.valueCAD) });
  }
  const cash = cents(basis.cashCAD);
  const rounding = cents(point.amount) - cash - securities;
  if (Math.abs(rounding) > 1) return null;
  const appreciation = [...positions.values()].reduce((total, holding) => total + holding.value - holding.cost, 0);
  return { positions, cash, appreciation, rounding, source: basis.source };
}

function reviewedInterval(db, account, observations, opening, closing, importedLedgerIds) {
  const [first, last] = observations || [];
  if (!first || !last || first.date !== opening || last.date > closing || last.date <= opening) return null;
  const start = boundary(db, account, first);
  const end = boundary(db, account, last);
  if (!start || !end) return null;
  const rows = activities(db, account.id).filter(row => row.date > opening && row.date <= closing);
  const entries = [];
  let cash = start.cash;
  for (const row of rows) {
    const expiry = row.activityType === 'OptionExpiry' && row.reviewedExpiry;
    if (row.date > last.date) return null;
    const currency = expiry ? expiry.currency : row.currency;
    const amount = expiry ? expiry.proceedsCAD - expiry.feesCAD : row.netCashAmount;
    if (/^(?:LOAN|RECALL)$/i.test(row.subType || '') && (amount === 0 || amount == null)) continue;
    if (currency !== 'CAD' || !Number.isFinite(amount) ||
        (expiry && (!expiry.source || !validDate(row.date) ||
          ![expiry.proceedsCAD, expiry.feesCAD].every(value => Number.isFinite(value) && value >= 0)))) return null;
    const net = cents(amount);
    cash += net;
    const source = { date: row.date, activityId: row.id, name: row.raw?.symbol || row.activityType };
    const kind = income[row.activityType] || (funding.has(row.activityType) ? 'boundary' : null);
    if (kind) {
      if (!importedLedgerIds.has(row.id) && !importedLedgerIds.has(row.providerKey))
        entries.push({ kind, value: net, source, label: kind === 'expenses' ? 'Investment taxes' : undefined });
      continue;
    }
    if (!expiry && !trades.has(row.activityType)) return null;
    const symbol = row.raw?.symbol;
    const units = Number(row.raw?.quantity);
    const held = start.positions.get(symbol) || { units: 0, cost: 0 };
    if (!symbol || !Number.isFinite(units) || !units ||
        held.units + units < -0.000001 || units * net > 0 || (expiry && units >= 0)) return null;
    if (units > 0) held.cost -= net;
    else {
      const evidence = row.reviewedSaleBasis;
      const sold = Math.abs(units);
      const closesPosition = Math.abs(held.units - sold) < 0.000001;
      const cost = evidence?.source && Number.isFinite(evidence.costCAD)
        ? cents(evidence.costCAD)
        : closesPosition ? held.cost : Math.round(held.cost * sold / held.units);
      if (!Number.isSafeInteger(cost) || cost < 0 || cost > held.cost) return null;
      held.cost -= cost;
      entries.push({ kind: 'realized', value: net - cost, source });
    }
    held.units += units;
    if (Math.abs(held.units) < 0.000001 && held.cost === 0) start.positions.delete(symbol);
    else start.positions.set(symbol, held);
  }
  if (cash !== end.cash || start.positions.size !== end.positions.size ||
      [...end.positions].some(([symbol, after]) => {
        const rolled = start.positions.get(symbol);
        return !rolled || Math.abs(rolled.units - after.units) > 0.000001 || rolled.cost !== after.cost;
      })) return null;
  entries.push({
    kind: 'unrealized', value: end.appreciation - start.appreciation,
    source: { date: last.date, name: end.source },
    label: 'Reviewed holdings and book costs',
  });
  const rounding = end.rounding - start.rounding;
  if (rounding) entries.push({
    kind: 'balanceAdjustment', value: rounding, source: { date: last.date, name: end.source },
    label: 'Statement component rounding',
  });
  return entries;
}

module.exports = { reviewedInterval };
