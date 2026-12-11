'use strict';

const { belongsToAccount, postedDate } = require('../../../../lib/account-ledger');
const { activities, stale } = require('../../../../lib/investment-history');
const { expand, flowKind } = require('../../../../lib/categories');
const { scopedDb } = require('../../../../lib/owner-scope');

const cents = value => Math.round(Number(value) * 100);
const dollars = value => value === null ? null : value / 100;
const trades = new Set(['Trade', 'Buy', 'Sell']);
const unsupportedBasis = new Set(['SecurityTransfer', 'LegacyCorporateAction', 'OptionExpiry', 'ReturnOfCapital', 'NonCashDistribution']);
const contributions = new Set(['MoneyMovement', 'Deposit', 'Withdrawal', 'CashDeposit', 'CashWithdrawal', 'Contribution']);
const cashIncome = { Dividend: 'dividends', Distribution: 'dividends', Interest: 'interest', Fee: 'fees', Tax: 'expenses', WithholdingTax: 'expenses' };
const labels = { employment: 'Employment income', otherIncome: 'Other income', expenses: 'Expenses', realized: 'Realized investment gains and losses', unrealized: 'Change in unrealized gains and losses', dividends: 'Dividends and distributions', interest: 'Interest', cashback: 'Cashback', fees: 'Fees', fx: 'Currency translation', boundary: 'Transfers across the selected accounts' };

function getRate(series, currency, date) {
  if (currency === 'CAD') return 1;
  if (currency !== 'USD') return null;
  let low = 0;
  let high = series.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (series[middle].date <= date) low = middle + 1;
    else high = middle;
  }
  const quote = series[low - 1];
  return quote && Date.parse(date) - Date.parse(quote.date) <= 7 * 86400000 ? quote.close : null;
}

function averageCost(db, account, opening, closing, add, warnings, importedLedgerIds) {
  const name = account.name;
  const rows = activities(db, account.id).filter(row => row.date <= closing);
  const run = (db.investmentHistoryRuns || []).find(item => item.accountId === account.id);
  const validatedHistory = run && !run.errors?.length && !stale(db, account, run);
  const series = (db.historicalSeries || []).find(item => item.id === 'FXUSDCAD')?.points || [];
  const holdings = new Map();
  const realized = [];
  let baseline = !!account.investmentActivityBaseline && !!rows.length && rows[0].date <= opening;
  let usdCash = 0;
  let openingCash = 0;
  let usdFlows = 0;
  let cashKnown = baseline;
  function valuation(date) {
    let total = 0;
    for (const [symbol, { shares, cost }] of holdings) {
      if (!shares) continue;
      const evidence = validatedHistory && (run.holdingHistory[symbol] || []).find(point => point.date === date);
      if (!evidence || Math.abs(evidence.shares - shares) > 0.000001) return null;
      total += cents(evidence.valueCAD) - cost;
    }
    return total;
  }
  function process(row, withinPeriod) {
    const { activityType: type, currency, raw = {} } = row;
    if (unsupportedBasis.has(type)) baseline = false;
    const rate = getRate(series, currency, row.date);
    const amount = Number.isFinite(row.netCashAmount) && rate ? cents(row.netCashAmount * rate) : null;
    if (currency === 'USD') {
      usdCash += row.netCashAmount || 0;
      if (withinPeriod) usdFlows += amount ?? 0;
      if (amount === null) cashKnown = false;
    }
    const source = { account: 'account:' + account.id, date: row.date, activityId: row.id, name: raw.symbol || type };
    const isInLedger = importedLedgerIds.has(row.id) || (row.providerKey && importedLedgerIds.has(row.providerKey));
    if (withinPeriod && !isInLedger && (cashIncome[type] || contributions.has(type))) {
      if (amount === null) warnings.add(name + ' has activity without a verified currency conversion.');
      else add(cashIncome[type] || 'boundary', amount, source, cashIncome[type] === 'expenses' ? 'Investment taxes' : undefined);
    }
    if (!trades.has(type)) return;
    const shares = Number(raw.quantity);
    const symbol = String(raw.symbol || '');
    const held = holdings.get(symbol) || { shares: 0, cost: 0 };
    if (!symbol || !Number.isFinite(shares) || !shares || amount === null || shares * amount > 0 || held.shares + shares < -0.000001) {
      baseline = false;
      return;
    }
    if (shares > 0) {
      held.shares += shares;
      held.cost -= amount;
    } else {
      const sold = Math.min(Math.abs(shares), held.shares);
      const basis = sold === held.shares ? held.cost : Math.round(held.cost * sold / held.shares);
      held.cost -= basis;
      held.shares -= sold;
      if (withinPeriod) realized.push([amount - basis, source]);
    }
    holdings.set(symbol, held);
  }
  for (const row of rows.filter(row => row.date <= opening)) process(row, false);
  const start = baseline ? valuation(opening) : null;
  openingCash = usdCash;
  for (const row of rows.filter(row => row.date > opening)) process(row, true);
  if (baseline) for (const [amount, source] of realized) add('realized', amount, source);
  else warnings.add(name + ' has incomplete or unsupported average-cost evidence.');
  const end = baseline ? valuation(closing) : null;
  if (start !== null && end !== null) {
    add('unrealized', end - start, { account: 'account:' + account.id, date: closing, name: 'Verified holdings and CAD valuations' });
  } else warnings.add(name + ' is missing one or more boundary valuations for unrealized change.');
  if (cashKnown && (openingCash || usdCash || usdFlows)) {
    const openingRate = openingCash ? getRate(series, 'USD', opening) : 1;
    const closingRate = usdCash ? getRate(series, 'USD', closing) : 1;
    if (openingRate && closingRate) add('fx', cents(usdCash * closingRate) - cents(openingCash * openingRate) - usdFlows,
      { account: 'account:' + account.id, date: closing, name: 'Verified USD cash and historical CAD rates' });
    else warnings.add(name + ' is missing historical cash FX evidence.');
  }
  return { realized: baseline, unrealized: start !== null && end !== null };
}

function attribution(db, { owner, records, opening, closing, openingDate, closingDate, coverage }) {
  const position = { opening, closing, openingDate, closingDate,
    change: opening === null || closing === null ? null : dollars(cents(closing) - cents(opening)),
    changePercent: opening > 0 ? Math.round((closing - opening) / opening * 1000) / 10 : null };
  const warnings = new Set();
  if (opening === null || closing === null) {
    return { ...position, rows: [], unexplained: null, complete: false, warnings: ['Two recorded position dates are required to attribute changes.'] };
  }
  if (coverage.added || coverage.removed) warnings.add('Selected balance coverage changed during this period.');
  const view = scopedDb(db, owner);
  if (owner && view.reimbursements?.length) warnings.add('Recorded balances exclude shared receivables and payables. Their cash settlement can affect the unexplained change.');
  const rows = new Map();
  function add(key, amount, source, category) {
    const id = category ? `${key}:${category}` : key;
    if (!rows.has(id)) rows.set(id, { id, kind: key, label: category || labels[key], cents: 0, sources: [], sourceCount: 0 });
    const row = rows.get(id);
    row.cents += amount;
    row.sourceCount++;
    if (row.sources.length < 15) row.sources.push({ ...source, id: `${id}:${row.sourceCount}` });
  }
  const included = new Set(records.map(row => row.key));
  const linked = new Map((db.transferLinks || []).map(link => [link.id, link]));
  const loans = new Map((db.loans || []).flatMap(loan => (loan.detectedPayments || [])
    .map(payment => [payment.transactionId, { loan, payment }])));
  const selectedAccounts = records.filter(row => row.kind === 'account');
  const byId = new Map(selectedAccounts.map(account => [account.id, account]));
  const importedLedgerIds = new Set();
  for (const transaction of view.transactions) {
    const date = postedDate(transaction);
    if (transaction.hidden || transaction.pending || date <= openingDate || date > closingDate) continue;
    const account = transaction.accountId ? byId.get(transaction.accountId) : selectedAccounts.find(account => belongsToAccount(transaction, account));
    const loanMovement = loans.get(transaction.id);
    const loanIncluded = loanMovement && included.has('loan:' + loanMovement.loan.id);
    const source = { date, transactionId: transaction.id, name: transaction.displayName || transaction.merchant };
    if (!account && !loanIncluded) continue;
    for (const key of [transaction.investmentActivityId, transaction.providerKey].filter(Boolean)) importedLedgerIds.add(key);
    if (loanMovement) {
      const { payment } = loanMovement;
      if (account && loanIncluded) {
        if (payment.interest) add('expenses', -cents(payment.interest), source, 'Loan interest');
        if (payment.fee) add('fees', -cents(payment.fee), source);
      } else if (account) add('boundary', cents(transaction.bankAmount ?? transaction.amount), source);
      else add('boundary', cents(payment.principal), source);
      continue;
    }
    const link = linked.get(transaction.transferLinkId);
    if (link) {
      if (included.has('account:' + link.fromAccountId) && included.has('account:' + link.toAccountId)) {
        if (link.kind !== 'household-settlement' || transaction.id !== link.settlementTransactionId) continue;
        if (transaction.splits?.some(part => part.settlement?.recognizeExpense)) warnings.add('A verified household settlement also includes expense allocations. The cash counterpart is an internal transfer.');
      } else {
        add('boundary', cents(transaction.bankAmount ?? transaction.amount), source);
        continue;
      }
    }
    for (const part of expand([transaction])) {
      const kind = flowKind(part, db.categories);
      const category = part.category || 'Uncategorized';
      const name = part.displayName || part.merchant || source.name;
      const value = cents(part.amount);
      if (kind === 'transfer') continue;
      if (category === 'Cashback') add('cashback', value, { ...source, name });
      else if (category === 'Interest' && kind === 'income') add('interest', value, { ...source, name });
      else if (category === 'Financial Fees') add('fees', value, { ...source, name });
      else if (kind === 'income') add(['Paychecks', 'Salary'].includes(category) ? 'employment' : 'otherIncome', value, { ...source, name });
      else add('expenses', value, { ...source, name }, category);
    }
  }
  const investments = selectedAccounts.filter(account => account.type === 'investment');
  const investmentCoverage = investments.map(account => averageCost(db, account, openingDate, closingDate, add, warnings, importedLedgerIds));
  const lines = [...rows.values()].sort((a, b) => Object.keys(labels).indexOf(a.kind) - Object.keys(labels).indexOf(b.kind) || a.label.localeCompare(b.label));
  const explained = lines.reduce((sum, row) => sum + row.cents, 0);
  const unexplained = cents(position.change) - explained;
  return { ...position, explained: dollars(explained), unexplained: dollars(unexplained), complete: !warnings.size && unexplained === 0,
    rows: lines.map(({ cents: amount, ...row }) => ({ ...row, amount: dollars(amount) })), warnings: [...warnings],
    investmentCoverage: { accounts: investments.length, realized: investmentCoverage.filter(item => item.realized).length,
      unrealized: investmentCoverage.filter(item => item.unrealized).length } };
}

module.exports = { attribution };
