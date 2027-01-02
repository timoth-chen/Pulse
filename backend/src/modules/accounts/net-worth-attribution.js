'use strict';

const { belongsToAccount, postedDate } = require('./account-ledger');
const { activities, holdingPrice, stale } = require('../investments/investment-history');
const { categoryInfo, expand, flowKind } = require('../categories/categories');
const { ownerMatches, scopedDb } = require('../../app/owner-scope');
const { identityAt, reportingCents, reportingMatch } = require('./asset-ownership.cts');
const { personalClaimPositions } = require('../transactions/settlements');

const cents = value => Math.round(Number(value) * 100);
const dollars = value => value === null ? null : value === 0 ? 0 : value / 100;
const trades = new Set(['Trade', 'Buy', 'Sell']);
const unsupportedBasis = new Map([
  ['SecurityTransfer', 'a transfer of securities'],
  ['LegacyCorporateAction', 'a broker corporate action'],
  ['OptionExpiry', 'an option expiration'],
  ['ReturnOfCapital', 'a return of capital'],
  ['NonCashDistribution', 'a non-cash distribution'],
]);
const contributions = new Set(['MoneyMovement', 'Deposit', 'Withdrawal', 'CashDeposit', 'CashWithdrawal', 'Contribution']);
const cashIncome = { Dividend: 'dividends', Distribution: 'dividends', Interest: 'interest', Fee: 'fees', Tax: 'expenses', WithholdingTax: 'expenses' };
const knownActivity = new Set([...trades, ...contributions, ...Object.keys(cashIncome), 'AdministrativePayment']);
const labels = { employment: 'Employment income', otherIncome: 'Other income', expenses: 'Expenses', realized: 'Realized investment gains and losses', unrealized: 'Change in unrealized gains and losses', dividends: 'Dividends and distributions', interest: 'Interest', cashback: 'Cashback', fees: 'Fees', fx: 'Currency translation', boundary: 'Transfers across the selected accounts', revaluation: 'Asset revaluation', balanceAdjustment: 'Recorded balance adjustments', sharedFunding: 'Shared purchases paid from recorded accounts', sharedSettlement: 'Shared payments received or sent', coverage: 'Change in account coverage' };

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

// The spot feed records values separately from the account balance history.
// Require both dated values to match the account observations before attributing a change.
function spotChanges(db, records, observations, revaluations, transactions, openingDate, closingDate) {
  const changes = [];
  for (const asset of db.otherInvestments || []) {
    if (asset.kind !== "silver" || !asset.accountId ||
        db.otherInvestments.some(other => other !== asset && other.accountId === asset.accountId)) continue;
    const key = "account:" + asset.accountId;
    const account = records.find(row => row.key === key && row.type === "other");
    const [start, end] = observations.get(key) || [];
    if (!account || !start || !end || start.date >= end.date ||
        revaluations.some(row => row.key === key) ||
        transactions.some(row => belongsToAccount(row, account) && postedDate(row) > openingDate &&
          postedDate(row) <= closingDate && !row.pending && !row.hidden)) continue;
    const matches = (point, date = point.date) => {
      const rows = (asset.valuations || []).filter(row => row.date === date);
      return rows.length === 1 && rows[0].source === "Kitco · CAD silver spot bid" &&
        Number.isFinite(rows[0].valueCAD) && cents(rows[0].valueCAD) === cents(point.amount);
    };
    // The nightly capture can run just after Toronto midnight. The latest
    // quote and the capture must independently identify the same valuation.
    const quote = asset.spotQuote;
    const quoteDate = account.balanceAsOf;
    const recordedNextDay = quoteDate && quoteDate > openingDate &&
      Date.parse(end.date) - Date.parse(quoteDate) === 86400000 &&
      account.source === "other-investment" && asset.valuationDate === quoteDate &&
      asset.spotCheckedDate === end.date && quote?.source === "Kitco · CAD silver spot bid" &&
      Number.isFinite(Date.parse(quote.quotedAt)) &&
      new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(new Date(quote.quotedAt)) === quoteDate &&
      cents(asset.quantity * asset.weightTroyOzPerUnit * quote.priceCADPerOz) === cents(end.amount) &&
      cents(asset.marketValueCAD) === cents(end.amount) && cents(account.balance) === cents(end.amount) &&
      !(asset.valuations || []).some(row => row.date === end.date) && matches(end, quoteDate);
    const historical = (asset.spotCaptures || []).filter(capture => capture.checkedDate === end.date);
    const prior = historical.length === 1 && account.source === 'other-investment' &&
      require('../investments/silver-market').matchesCapture(asset, historical[0], end);
    const acquisition = asset.purchaseEvidence;
    const purchase = acquisition && transactions.find(row => row.id === acquisition.transactionId);
    const bought = start.amount === 0 && purchase && !purchase.pending && !purchase.hidden &&
      purchase.person === asset.person && purchase.date === asset.purchaseDate &&
      asset.purchaseDate > openingDate && asset.purchaseDate <= end.date &&
      cents(-purchase.amount) === cents(asset.purchaseAllocation?.purchaseTotalCAD) &&
      Number.isFinite(asset.costBasisCAD) && asset.costBasisCAD > 0 && asset.costBasisCAD <= -purchase.amount;
    const unpricedAcquisition = bought ? cents(asset.costBasisCAD) : 0;
    const supportedMark = matches(end) || recordedNextDay || prior;
    if (unpricedAcquisition) changes.push({
      key, date: asset.purchaseDate, cents: unpricedAcquisition,
      name: account.name + ' · Recorded acquisition cost', kind: 'boundary',
    });
    if ((matches(start) || unpricedAcquisition) && supportedMark) {
      changes.push({ key, date: recordedNextDay ? quoteDate : prior ? historical[0].valuationDate : end.date, cents: cents(end.amount) - cents(start.amount) - unpricedAcquisition,
        name: account.name + " · Recorded silver spot valuations" });
    }
  }
  return changes;
}

function unchangedPositionMovement(run, account, boundaries, rows, opening, closing) {
  const [first, last] = boundaries || [];
  if (!first || !last || first.date > opening || last.date > closing || opening >= last.date ||
      !account.investmentActivityBaseline || rows.some(row => row.date > first.date &&
        (!cashIncome[row.activityType] || row.currency !== "CAD" || row.date > last.date || row.date <= opening))) return;
  if (first.date !== opening) {
    const carried = run.points?.find(point => point.date === opening);
    if (!carried || cents(carried.valueCAD) !== cents(first.amount)) return;
  }
  const lastDate = last.date > run.end && account.balanceAsOf === run.end &&
    cents(account.balance) === cents(last.amount) ? run.end : last.date;
  const endpoints = [first.date, lastDate].map(date => run.points?.find(row => row.date === date));
  if (endpoints.some((point, index) => !point || cents(point.valueCAD) !== cents(boundaries[index].amount) ||
      !Number.isFinite(point.netFundingCAD)) || endpoints[0].netFundingCAD !== endpoints[1].netFundingCAD) return;
  const holdingValues = new Map();
  const current = (account.investmentCheckpoint?.prices || {});
  for (const [symbol, series] of Object.entries(run.holdingHistory || {})) {
    const before = series.find(point => point.date === first.date);
    const after = series.find(point => point.date === lastDate);
    if (!before && !after) continue;
    if (!before || !after || before.shares !== after.shares || before.shares <= 0 ||
        !Number.isFinite(before.valueCAD) || !Number.isFinite(after.valueCAD) ||
        !Number.isFinite(before.priceCAD) || !Number.isFinite(after.priceCAD) ||
        cents(before.shares * before.priceCAD) !== cents(before.valueCAD) ||
        cents(after.shares * after.priceCAD) !== cents(after.valueCAD)) return;
    holdingValues.set(symbol, cents(after.valueCAD) - cents(before.valueCAD));
  }
  if (!holdingValues.size || !Object.keys(current).every(symbol => holdingValues.has(symbol))) return;
  const cash = rows.filter(row => row.date > opening).reduce((sum, row) => sum + cents(row.netCashAmount), 0);
  const change = [...holdingValues.values()].reduce((sum, value) => sum + value, 0);
  if (change + cash !== cents(last.amount) - cents(first.amount)) return;
  return holdingValues;
}

function averageCost(db, account, opening, closing, add, warnings, importedLedgerIds, marketSeries, boundaries) {
  const name = account.name;
  const rows = activities(db, account.id).filter(row => row.date <= closing);
  const run = (db.investmentHistoryRuns || []).find(item => item.accountId === account.id);
  const historyStale = Boolean(run && stale(db, account, run));
  const validatedHistory = run && !run.errors?.length && !historyStale;
  const series = marketSeries.get('FXUSDCAD')?.points || [];
  const mappings = account.investmentHistorySettings?.mappings || run?.mappings || [];
  const price = holdingPrice(marketSeries, mappings, account.investmentCheckpoint);
  const holdings = new Map();
  const realized = [];
  let baseline = !!account.investmentActivityBaseline && !!rows.length;
  const historyIssues = [];
  const evidenceIssues = [];
  const note = (message, date, security) => {
    if (evidenceIssues.length >= 20 || evidenceIssues.some(row => row.message === message && row.date === date && row.security === security)) return;
    evidenceIssues.push({ message, date, security });
  };
  if (!account.investmentActivityBaseline) note('Confirmed opening holdings and cost basis are missing.', opening);
  if (!rows.length) note('No signed investment activity is available through this period.', closing);
  let usdCash = 0;
  let openingCash = 0;
  let usdFlows = 0;
  let cashKnown = baseline;
  let yieldKnown = baseline;
  let fxKnown = true;
  function valuation(date) {
    let total = 0;
    let missing = false;
    for (const [symbol, { shares, cost }] of holdings) {
      if (!shares) continue;
      const evidence = validatedHistory && (run.holdingHistory?.[symbol] || []).find(point => point.date === date);
      const recorded = evidence && Number.isFinite(evidence.valueCAD) && Math.abs(evidence.shares - shares) <= 0.000001;
      const cached = recorded ? undefined : price(symbol, date);
      const value = recorded ? evidence.valueCAD : cached.price * shares;
      if (!Number.isFinite(value)) {
        note(cached.error || 'No verified holding price.', date, symbol);
        missing = true;
        continue;
      }
      total += cents(value) - cost;
    }
    return missing ? null : total;
  }
  function process(row, withinPeriod) {
    const { activityType: type, currency, raw = {} } = row;
    const basisEntry = /Adjusted Cost Base Entry Only/i.test(raw.description || row.merchant || '');
    const unsupported = unsupportedBasis.get(type);
    if (unsupported || !knownActivity.has(type) || basisEntry) {
      baseline = false;
      const reason = unsupported || (basisEntry ? 'a broker cost-basis adjustment' : 'an unrecognized activity');
      note(`Review the cost basis after ${reason}.`, row.date, raw.symbol);
    }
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
      if (amount === null && ['Dividend', 'Distribution', 'Interest'].includes(type)) yieldKnown = false;
      if (amount === null) warnings.add(name + ' has activity without a verified currency conversion.');
      else add(cashIncome[type] || 'boundary', amount, source, cashIncome[type] === 'expenses' ? 'Investment taxes' : undefined);
    }
    if (!trades.has(type)) return;
    const shares = Number(raw.quantity);
    const symbol = String(raw.symbol || '');
    const held = holdings.get(symbol) || { shares: 0, cost: 0 };
    if (!symbol || !Number.isFinite(shares) || !shares || amount === null || shares * amount > 0 || held.shares + shares < -0.000001) {
      baseline = false;
      if (!rate) note(`A historical ${currency || 'source currency'} conversion is missing.`, row.date, symbol);
      else if (held.shares + shares < -0.000001) note('Sale quantity exceeds the positions supported by the imported activity.', row.date, symbol);
      else note('A trade is missing a valid signed quantity or cash amount.', row.date, symbol);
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
  else {
    historyIssues.push(rows.length && account.investmentActivityBaseline ? 'basis' : 'activity');
    warnings.add(name + ' has incomplete or unsupported average-cost evidence.');
  }
  const end = baseline ? valuation(closing) : null;
  const unchanged = !baseline && validatedHistory && unchangedPositionMovement(run, account, boundaries, rows, opening, closing);
  if (start !== null && end !== null) {
    add('unrealized', end - start, { account: 'account:' + account.id, date: closing, name: 'Verified holdings and CAD valuations' });
  } else if (unchanged) {
    for (const [symbol, change] of unchanged) add('unrealized', change, {
      account: 'account:' + account.id, date: boundaries[1].date, name: symbol + ' · Unchanged shares and dated closing prices',
    });
  } else {
    if (baseline) historyIssues.push(historyStale ? 'stale' : run?.errors?.length ? 'history' : 'valuations');
    warnings.add(name + ' is missing one or more boundary valuations for unrealized change.');
  }
  if (cashKnown && (openingCash || usdCash || usdFlows)) {
    const openingRate = openingCash ? getRate(series, 'USD', opening) : 1;
    const closingRate = usdCash ? getRate(series, 'USD', closing) : 1;
    if (openingRate && closingRate) add('fx', cents(usdCash * closingRate) - cents(openingCash * openingRate) - usdFlows,
      { account: 'account:' + account.id, date: closing, name: 'Verified USD cash and historical CAD rates' });
    else {
      fxKnown = false;
      warnings.add(name + ' is missing historical cash FX evidence.');
    }
  }
  return {
    account: 'account:' + account.id,
    name,
    realized: baseline,
    yieldKnown,
    fxKnown: fxKnown && baseline && (!usdCash && !openingCash && !usdFlows || cashKnown),
    unrealized: !!unchanged || start !== null && end !== null,
    unchangedPositions: !!unchanged,
    missingOpening: !unchanged && start === null,
    missingClosing: !unchanged && end === null,
    lastActivity: rows.at(-1)?.date || null,
    reconstructionThrough: run?.end || null,
    historyIssues,
    evidenceIssues,
    tradeCount: rows.filter(row => trades.has(row.activityType)).length,
    movementCount: rows.filter(row => contributions.has(row.activityType)).length,
    currencies: [...new Set(rows.map(row => row.currency).filter(Boolean))],
    mappedPrices: mappings.filter(mapping => marketSeries.has(mapping.providerSymbol + '|' + mapping.currency)).length,
  };
}

function attribution(db, { owner, records, opening, closing, openingDate, closingDate, observations, coverageEntries, revaluations, allocationChanges = [], includeShared }) {
  const position = { opening, closing, openingDate, closingDate,
    change: opening === null || closing === null ? null : dollars(cents(closing) - cents(opening)),
    changePercent: opening > 0 && closing !== null ? Math.round((closing - opening) / opening * 1000) / 10 : null };
  const [sharedOpening, sharedClosing] = includeShared
    ? personalClaimPositions(db, owner, [openingDate, closingDate]) : [];
  const adjustedOpening = opening !== null && sharedOpening ? dollars(cents(opening) + cents(sharedOpening.net)) : null;
  const adjustedClosing = closing !== null && sharedClosing ? dollars(cents(closing) + cents(sharedClosing.net)) : null;
  const shared = sharedClosing ? { opening: sharedOpening, closing: sharedClosing, adjustedOpening, adjustedClosing,
    change: adjustedOpening !== null && adjustedClosing !== null ? dollars(cents(adjustedClosing) - cents(adjustedOpening)) : null,
    movement: sharedOpening ? dollars(cents(sharedClosing.net) - cents(sharedOpening.net)) : null } : null;
  const warnings = new Set();
  if (opening === null || closing === null) {
    return { ...position, shared, rows: [], unexplained: null, complete: false, warnings: ['Two recorded position dates are required to attribute changes.'] };
  }
  if (coverageEntries.length) warnings.add('Selected balance coverage changed during this period.');
  const view = scopedDb(require("../budget/budget-repayments").markContributions(db), owner);
  const byAccount = new Map();
  const cashByAccount = new Map();
  const savings = { grossSpending: 0, refunds: 0, insurance: 0, otherCredits: 0, sharedReceived: 0, sharedSent: 0 };
  function allocate(key, kind, amount) {
    if (!key) return;
    const totals = byAccount.get(key) || {};
    totals[kind] = (totals[kind] || 0) + amount;
    byAccount.set(key, totals);
  }
  const rows = new Map();
  let excludedLoans = 0;
  let earlierExpenses = 0;
  function add(key, amount, source, category) {
    if (key === 'boundary' && source.loanId) excludedLoans += amount;
    if (key === 'sharedSettlement' && source.earlierExpense) earlierExpenses += amount;
    allocate(source.account, key, amount);
    if (key === "expenses" || key === "fees") {
      if (amount < 0) savings.grossSpending -= amount;
      else if (source.creditKind === "insurance") savings.insurance += amount;
      else if (source.creditKind === "merchant-refund") savings.refunds += amount;
      else savings.otherCredits += amount;
    }
    const id = category ? `${key}:${category}` : key;
    if (!rows.has(id)) rows.set(id, { id, kind: key, label: category || labels[key], cents: 0, sources: [], sourceCount: 0 });
    const row = rows.get(id);
    row.cents += amount;
    row.sourceCount++;
    if (row.sources.length < 15 || ['boundary','sharedSettlement','sharedFunding','revaluation','balanceAdjustment'].includes(key))
      row.sources.push({ ...source, amount: dollars(amount), id: `${id}:${row.sourceCount}` });
  }
  const included = new Set(records.map(row => row.key));
  const linked = new Map((db.transferLinks || []).map(link => [link.id, link]));
  const loans = new Map((db.loans || []).flatMap(loan => [...(loan.priorPayments || []), ...(loan.detectedPayments || [])]
    .map(payment => [payment.transactionId, { loan, payment }])));
  for (const loan of db.loans || []) {
    const key = 'loan:' + loan.id;
    const [first, last] = observations.get(key) || [];
    if (!included.has(key) || !first || !last || !loan.reviewedPaymentHistory?.source) continue;
    const recognizedDates = new Set([...(loan.priorPayments || []), ...(loan.detectedPayments || [])].map(row => row.date));
    for (const payment of loan.reviewedPaymentHistory.payments || []) {
      if (recognizedDates.has(payment.date) || payment.date <= openingDate || payment.date > last.date ||
          payment.estimated !== true || !Number.isFinite(payment.principal) || payment.principal <= 0) continue;
      add('boundary', cents(payment.principal), {
        account: key, date: payment.date, name: loan.name + ' · Lender payment, estimated principal',
      }, 'Loan payments with recorded lender amounts');
    }
  }
  const recordNames = new Map(records.map(record => [record.key, record.name]));
  const selectedAccounts = records.filter(row => row.kind === 'account');
  const byId = new Map(selectedAccounts.map(account => [account.id, account]));
  const claims = new Map();
  if (owner) for (const claim of view.reimbursements || []) {
    if (!claim.transactionId || !ownerMatches(claim.creditor, owner)) continue;
    claims.set(claim.transactionId, (claims.get(claim.transactionId) || 0) + cents(claim.amount));
  }
  for (const entry of coverageEntries) add('coverage', entry.cents, { date: entry.date, account: entry.key, name: entry.name });
  for (const row of allocationChanges) add('balanceAdjustment',row.cents,{
    date:row.date,account:row.key,name:recordNames.get(row.key)||'Recorded balance'
  },row.principalCorrection ? 'Confirmed principal vs. estimated payment' : 'Ownership allocation changes');
  const spots = spotChanges(db, records, observations, revaluations, view.transactions, openingDate, closingDate);
  for (const row of [...revaluations, ...spots]) add(row.kind || 'revaluation', row.cents, {
    date: row.date, account: row.key, name: row.name || recordNames.get(row.key) || 'Recorded asset valuation',
  });
  // A payment can post on different days. Only cancel its two sides when both
  // are visible in the same account selection and posted reporting interval.
  const periodRows = [];
  const postedSides = new Map();
  for (const transaction of view.transactions) {
    const date = postedDate(transaction);
    if (transaction.hidden || transaction.pending || date <= openingDate || date > closingDate) continue;
    const account = transaction.accountId ? byId.get(transaction.accountId) : selectedAccounts.find(account => belongsToAccount(transaction, account));
    periodRows.push({ transaction, date, account });
    const link = linked.get(transaction.transferLinkId);
    if (!link || !account) continue;
    const sides = postedSides.get(link.id) || new Set();
    if (account.id === link.fromAccountId && (!link.fromTransactionId || transaction.id === link.fromTransactionId)) sides.add('from');
    if (account.id === link.toAccountId && (!link.toTransactionId || transaction.id === link.toTransactionId)) sides.add('to');
    postedSides.set(link.id, sides);
  }
  const importedLedgerIds = new Set();
  for (const { transaction, date, account } of periodRows) {
    const loanMovement = loans.get(transaction.id);
    const loanIncluded = loanMovement && included.has('loan:' + loanMovement.loan.id);
    const source = { date, account: account?.key, transactionId: transaction.id, name: transaction.displayName || transaction.merchant };
    if (!account && !loanIncluded) continue;
    if (account) {
      const cash = cashByAccount.get(account.key) || { incoming: 0, outgoing: 0 };
      const amount = cents(transaction.bankAmount ?? transaction.amount);
      if (amount > 0) cash.incoming += amount;
      else cash.outgoing -= amount;
      cashByAccount.set(account.key, cash);
    }
    for (const key of [transaction.investmentActivityId, transaction.providerKey].filter(Boolean)) importedLedgerIds.add(key);
    if (loanMovement) {
      const { payment,loan } = loanMovement;
      const identity=identityAt(db.balanceHistory||[],loan,'loan:'+loan.id,payment.date+'T23:59:59.999Z');
      if (owner && owner !== '__joint__' && Object.keys(identity.reportingShares||{}).length) {
        if (account) {
          if(payment.interest)add('expenses',-cents(payment.interest),source,'Loan interest');
          if(payment.fee)add('fees',-cents(payment.fee),source);
          add('boundary',cents(transaction.bankAmount??transaction.amount)+cents(payment.interest)+cents(payment.fee),source);
        }
        continue;
      }
      if (account && loanIncluded) {
        allocate(account.key, "principal", -cents(payment.principal));
        allocate("loan:" + loan.id, "principal", cents(payment.principal));
        if (payment.interest) add('expenses', -cents(payment.interest), source, 'Loan interest');
        if (payment.fee) add('fees', -cents(payment.fee), source);
      } else if (account) add('boundary', cents(transaction.bankAmount ?? transaction.amount), {
        ...source, name: source.name + ' · loan outside selected accounts',
        loanId: loan.id, principal: payment.principal, fee: payment.fee, interest: payment.interest
      });
      else add('boundary', cents(payment.principal), { ...source, account: 'loan:' + loan.id });
      continue;
    }
    const link = linked.get(transaction.transferLinkId);
    if (link) {
      if (postedSides.get(link.id)?.size === 2) {
        if (link.kind !== 'household-settlement' || transaction.id !== link.settlementTransactionId) {
          allocate(account?.key, "internal", cents(transaction.bankAmount ?? transaction.amount));
          continue;
        }
        if (transaction.splits?.some(part => part.settlement?.recognizeExpense)) warnings.add('A verified household settlement also includes expense allocations. The cash counterpart is an internal transfer.');
      } else {
        add('boundary', cents(transaction.bankAmount ?? transaction.amount), source);
        continue;
      }
    }
    const funded = claims.get(transaction.id);
    const parts = expand([transaction]);
    if (funded && transaction.scopePartial) {
      const visibleCents = transaction.scopeReimbursement ? 0 : parts.reduce((sum, part) => sum + cents(part.amount), 0);
      const missing = cents(transaction.bankAmount) - visibleCents;
      if (missing < 0) add('sharedFunding', -Math.min(funded, -missing), source);
      if (transaction.scopeReimbursement) continue;
    }
    for (const part of parts) {
      // Prior-month reimbursements move cash now. Their expense belongs to the
      // earlier Budget period, and the bank date remains authoritative here.
      const priorExpense = part.settlement?.expenseMonth && part.settlement.expenseMonth < openingDate.slice(0,7);
      const kind = priorExpense ? 'transfer' : flowKind(part, db.categories);
      const category = part.category || 'Uncategorized';
      const name = part.displayName || part.merchant || source.name;
      const value = cents(part.amount);
      if (kind === 'transfer') {
        if (part.sharedContribution && owner) add('sharedSettlement', value, { ...source, name });
        const householdTransfer = part.settlement?.type === 'scheduled' || part.settlement?.type === 'rounding';
        if (part.sharedContribution || householdTransfer || part.settlement?.type === 'claim' || part.settlement?.type === 'bill') {
          if (value > 0) savings.sharedReceived += value;
          else savings.sharedSent -= value;
        }
        if (!transaction.splits?.length && transaction.source === 'manual' && category === 'Balance Adjustments') {
          add('balanceAdjustment', value, { ...source, name });
          continue;
        }
        const outside = part.settlement?.type === 'scheduled' &&
          db.scheduledTransfers?.find(row => row.id === part.settlement.transferId && row.contact);
        if (outside) add('boundary', value, { ...source, name: outside.label });
        else if (owner && (householdTransfer || part.settlement?.type === 'claim' || part.claimId ||
          part.settlement?.type === 'bill' && db.bills.some(bill => bill.id === part.settlement.billId && bill.settlementCounterparty))) {
          add('sharedSettlement', value, { ...source, earlierExpense: !!priorExpense, name: part.settlement?.expenseMonth
            ? category + ' · ' + part.settlement.expenseMonth : name });
        } else if (!part.settlement && !part.sharedContribution && !part.claimId) {
          // A posted transfer explains movement in this account even while the
          // matching bank side or counterparty is unknown.
          add('boundary', value, { ...source, name }, 'Unmatched transfers and card payments');
        }
        continue;
      }
      if (category === 'Cashback') add('cashback', value, { ...source, name });
      else if (category === 'Interest' && kind === 'income') add('interest', value, { ...source, name });
      else if (category === 'Dividends' || category === 'Dividend') add('dividends', value, { ...source, name });
      else if (category === 'Financial Fees') add('fees', value, { ...source, name });
      else if (kind === 'income') add(['Paychecks', 'Salary'].includes(category) ? 'employment' : 'otherIncome', value, { ...source, name });
      else add('expenses', value, { ...source, name, creditKind: part.creditKind }, category);
    }
  }
  if(owner && owner !== '__joint__')for(const {loan,payment} of loans.values()){
    const key='loan:'+loan.id;
    if(!included.has(key)||payment.date<=openingDate||payment.date>closingDate)continue;
    const identity=identityAt(db.balanceHistory||[],loan,key,payment.date+'T23:59:59.999Z');
    if(!Object.keys(identity.reportingShares||{}).length||!reportingMatch(identity,owner))continue;
    const principal=reportingCents(identity,cents(payment.balance)+cents(payment.principal),owner)-reportingCents(identity,cents(payment.balance),owner);
    add('boundary',principal,{date:payment.date,transactionId:payment.transactionId,name:loan.name,account:key});
  }
  const investments = selectedAccounts.filter(account => account.type === 'investment');
  const marketSeries = new Map((db.historicalSeries || []).map(item => [item.id, item]));
  const investmentCoverage = investments.map(account => {
    const key = 'account:' + account.id;
    const reviewed = require('../investments/reviewed-investment-basis').reviewedInterval(
      db, account, observations.get(key), openingDate, closingDate, importedLedgerIds,
    );
    if (reviewed) {
      for (const {kind,value,source,label} of reviewed) if (value) add(kind, value, { ...source, account: key }, label);
      return { account: key, name: account.name, realized: true, unrealized: true, yieldKnown: true,
        fxKnown: true, historyIssues: [], evidenceIssues: [], missingOpening: false, missingClosing: false };
    }
    const brokerStatements = require('../investments/broker-statement');
    const boundaries = observations.get(key);
    const broker = brokerStatements.interval(db, account, boundaries, openingDate, closingDate) ||
      brokerStatements.flexNavInterval(db, account, boundaries, openingDate, closingDate);
    if (!broker) return averageCost(db, account, openingDate, closingDate, add, warnings, importedLedgerIds, marketSeries, observations.get(key));
    const source = { account: key, date: broker.through, name: broker.source || 'IBKR Activity Statement' };
    const { stockMark, dividends, withholding, accrualChange, fx } = broker.components;
    const entries = [
      ['unrealized', stockMark, broker.annual ? 'Broker mark-to-market including trading' : 'Broker stock valuation change'],
      ['boundary', broker.components.flows, 'Broker deposits and withdrawals'],
      ['fees', broker.components.fees, 'Broker commissions and fees'],
      ['dividends', dividends],
      ['expenses', withholding, 'Investment taxes'],
      ['revaluation', accrualChange, 'Change in dividend accruals'],
      ['fx', fx, 'Broker currency movement'],
    ];
    for (const [kind, value, label] of entries) if (value) add(kind, cents(value), source, label);
    if (broker.rounding) add('balanceAdjustment', broker.rounding, source, 'Statement component rounding');
    if (broker.closingFx) warnings.add(account.name + ' uses the closing exchange rate for dividends and withholding since the prior statement.');
    if (broker.through < closingDate) warnings.add(account.name + ' carries the last verified statement through the reporting date.');
    // The statement covers marked positions, but cannot establish lifetime sale basis.
    return { account: key, name: account.name, realized: false, unrealized: !broker.annual, yieldKnown: true, fxKnown: true, historyIssues: broker.annual ? ['basis'] : [],
      brokerThrough: broker.through, brokerOpening: broker.from, evidenceIssues: [], missingOpening: false, missingClosing: false };
  });
  const details = investmentCoverage.map(item => {
    const boundaries = observations.get(item.account) || [];
    const history = db.investmentHistoryRuns?.find(run => 'account:' + run.accountId === item.account);
    const estimates = boundaries.map((point, index) => {
      const valuationDate = (index === 0 ? item.brokerOpening : item.brokerThrough) || point?.date;
      const estimate = history?.points?.find(row => row.date === valuationDate);
      if (!estimate || !Number.isFinite(estimate.valueCAD)) return null;
      return { value: estimate.valueCAD, difference: dollars(cents(point.amount) - cents(estimate.valueCAD)) };
    });
    const [first, last] = boundaries;
    const account = investments.find(row => item.account === 'account:' + row.id);
    if (!item.brokerThrough && first && last && account?.brokerAccountId && estimates[0]?.difference) {
      const previous = new Date(Date.parse(first.date) - 86400000).toISOString().slice(0, 10);
      const prior = require('../investments/broker-statement').interval(db, account,
        [{ ...first, date: previous }, last], previous, closingDate);
      if (prior) {
        item.evidenceIssues.unshift({
          date: first.date,
          message: `The recorded opening repeats the ${previous} broker close. The reconstructed value differs. Check the daily statement for ${first.date} and the activity statement from that date through ${prior.through}.`,
        });
      }
    }
    return { ...item, observations: boundaries, estimates };
  });
  for (const { key, name } of coverageEntries.filter(entry => entry.investment)) {
    details.push({ account: key, name, historyIssues: ['coverage'], observations: observations.get(key) });
  }
  const lines = [...rows.values()].sort((a, b) => Object.keys(labels).indexOf(a.kind) - Object.keys(labels).indexOf(b.kind) || a.label.localeCompare(b.label));
  const explained = lines.reduce((sum, row) => sum + row.cents, 0);
  const unexplained = cents(position.change) - explained;
  const coverageChange = coverageEntries.reduce((sum, row) => sum + row.cents, 0);
  const accounts = [...records, ...coverageEntries].map(record => {
    const [opening, closing] = observations.get(record.key) || [null, null];
    const components = byAccount.get(record.key) || {};
    const supported = Object.values(components).reduce((sum, amount) => sum + amount, 0);
    const change = opening && closing ? cents(closing.amount) - cents(opening.amount) : null;
    return {
      key: record.key, name: record.name, opening, closing, change: dollars(change),
      incoming: dollars(cashByAccount.get(record.key)?.incoming || 0),
      outgoing: dollars(cashByAccount.get(record.key)?.outgoing || 0),
      supported: dollars(supported), unexplained: change === null ? null : dollars(change - supported),
      components: Object.fromEntries(Object.entries(components).map(([kind, value]) => [kind, dollars(value)])),
    };
  });
  const growth = growthSummary(lines, investmentCoverage, coverageEntries, unexplained, warnings);
  return { ...position, shared, accounts, growth,
    ...(excludedLoans || earlierExpenses ? {movementDetails:{
      excludedLoans:dollars(excludedLoans),earlierExpenses:dollars(earlierExpenses)
    }} : {}),
    savings: Object.fromEntries(Object.entries(savings).map(([kind, amount]) => [kind, dollars(amount)])),
    coverageChange: dollars(coverageChange), comparableChange: dollars(cents(position.change) - coverageChange),
    explained: dollars(explained), unexplained: dollars(unexplained), complete: !warnings.size && unexplained === 0,
    rows: lines.map(({ cents: amount, ...row }) => ({ ...row, amount: dollars(amount),
      ...(row.kind === 'expenses' && { categoryIdentity: categoryInfo(row.label, db.categories) }) })), warnings: [...warnings],
    investmentCoverage: { accounts: investments.length, realized: investmentCoverage.filter(item => item.realized).length,
      unrealized: investmentCoverage.filter(item => item.unrealized).length,
      issues: [...new Set(investmentCoverage.flatMap(item => item.historyIssues))],
      details } };
}

function growthSummary(lines, investments, coverageEntries, unexplained, warnings) {
  const total = (...kinds) => lines.reduce((sum, line) => kinds.includes(line.kind) ? sum + line.cents : sum, 0);
  const income = total('employment', 'otherIncome', 'cashback');
  const expenses = -total('expenses', 'fees');
  const savings = income - expenses;
  const realized = total('realized');
  const unrealized = total('unrealized');
  const yieldAmount = total('dividends', 'interest');
  const fx = total('fx');
  const investment = realized + unrealized + yieldAmount + fx;
  const other = lines.reduce((sum, row) => sum + row.cents, 0) - savings - investment;
  const missing = coverageEntries.some(entry => entry.investment);
  const supported = (key, amount) => !investments.length && !missing ||
    investments.some(item => item[key]) || amount !== 0;
  // Zero income alone cannot establish a zero return on unpriced or unsupported holdings.
  const hasReturnEvidence = supported('realized', realized) || supported('unrealized', unrealized) ||
    yieldAmount !== 0 || fx !== 0;
  const partial = missing || investments.some(item => !item.realized || !item.unrealized ||
    !item.yieldKnown || !item.fxKnown) || warnings.size > 0 || unexplained !== 0;
  return {
    income: dollars(income), expenses: dollars(expenses), savings: dollars(savings),
    rate: income > 0 ? Math.round(savings / income * 1000) / 10 : null,
    realized: supported('realized', realized) ? dollars(realized) : null,
    unrealized: supported('unrealized', unrealized) ? dollars(unrealized) : null,
    yield: supported('yieldKnown', yieldAmount) ? dollars(yieldAmount) : null,
    fx: supported('fxKnown', fx) ? dollars(fx) : null,
    investment: hasReturnEvidence ? dollars(investment) : null,
    partial, other: dollars(other),
  };
}

module.exports = { attribution };
