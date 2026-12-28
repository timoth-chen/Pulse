const { overview: accountOverview } = require("../accounts/overview");
const { agenda } = require("../bills/schedule");
const { view: budgetView } = require("../budget/budget-shares");
const { dashboardAttention } = require("./attention");
const { spendingOutlook } = require("./spending-outlook");
const { dashboardBudget } = require("./budget-summary");
const { monthlyIncome } = require("./budget-income");
const { reportingTrend } = require("./reporting-trend");
const { categoryInfo, parentIdentity } = require("../categories/categories");

const torontoDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
});

function previousGrowth(db, wealth, options, addDays) {
  const { openingDate, closingDate } = wealth.attribution;
  if (
    !wealth.attribution.growth ||
    !openingDate ||
    !closingDate ||
    options.period === "all"
  )
    return null;
  const firstDay = addDays(openingDate, 1);
  const elapsed =
    (Date.parse(closingDate) - Date.parse(openingDate)) / 86400000;
  let start = addDays(firstDay, -elapsed);
  let end = openingDate;
  if (options.range?.range === "month") {
    start = `${openingDate.slice(0, 7)}-01`;
    end = [openingDate, addDays(start, elapsed - 1)].sort()[0];
  }
  if (!wealth.historyStart || wealth.historyStart > addDays(start, -1))
    return null;
  const prior = accountOverview(db, {
    ...options,
    range: { start, end },
  }).attribution;
  if (!prior.growth || prior.openingDate !== addDays(start, -1)) return null;
  return { start, end, change: prior.change, growth: prior.growth };
}

function dashboardReport({
  db,
  view,
  owner,
  range,
  period: p,
  today,
  shiftAnchor,
  summarise,
  round,
  addDays,
  addMonths,
  isTransferTx,
  partnerBalances,
  alertStates,
  viewer = {},
  grouping,
  budgetMonth,
  worthPeriod = "1m",
  worthAccount = "",
}) {
  const { categories } = db;
  const inPeriod = view.transactions.filter(
    (t) => t.date >= p.start && t.date <= p.end && t.date <= today,
  );
  const s = summarise(inPeriod);
  const expenseGroups = new Map();
  for (const category of s.byCategory) {
    const group =
      categoryInfo(category.label, categories).group || "Uncategorized";
    expenseGroups.set(
      group,
      (expenseGroups.get(group) || 0) + Math.round(category.total * 100),
    );
  }
  const spendingGroups = [...expenseGroups]
    .map(([label, cents]) => ({
      label,
      total: cents / 100,
      ...parentIdentity(label, categories),
    }))
    .sort((a, b) => b.total - a.total);
  // Sankey: sources (income by person) -> Household -> destinations (categories + savings, or + deficit source)
  const totalIn = s.income,
    totalOutCats = s.spending;
  const deficit = Math.max(0, round(totalOutCats - totalIn));
  const savings = Math.max(0, round(totalIn - totalOutCats));
  const sankey = {
    sources: [
      ...s.incomeByPerson.filter((p) => p.total > 0),
      ...s.byCategory
        .filter((c) => c.total < 0)
        .map((c) => ({ label: `Net refunds · ${c.label}`, total: -c.total })),
    ],
    deficit,
    destinations: [
      ...s.byCategory
        .filter((c) => c.total > 0)
        .map((c) => ({
          label: c.label,
          total: c.total,
          color: categoryInfo(c.label, categories).identityColor,
        })),
      ...s.incomeByPerson
        .filter((p) => p.total < 0)
        .map((p) => ({
          label: `Income reversal · ${p.label}`,
          total: -p.total,
        })),
      ...(savings > 0 ? [{ label: "Saved / left over", total: savings }] : []),
    ],
    total: round(
      s.incomeByPerson
        .filter((p) => p.total > 0)
        .reduce((n, p) => n + p.total, 0) +
        s.byCategory
          .filter((c) => c.total < 0)
          .reduce((n, c) => n - c.total, 0) +
        deficit,
    ),
  };
  const trend = reportingTrend(inPeriod, categories, p, grouping, today);
  const monthKey = budgetMonth || today.slice(0, 7);
  const budgetData = budgetView(db, owner, today);
  const { legacy: budgets, ...budgetSummary } = dashboardBudget(
    budgetData,
    monthKey,
    today,
  );
  const { movementBreakdown } = require("../reporting/movement-breakdown");
  const movements = movementBreakdown(inPeriod, categories);
  movements.advances = round(
    (budgetData.budgetContributions || [])
      .filter(
        (row) => row.date >= p.start && row.date <= p.end && row.date <= today,
      )
      .reduce((sum, row) => sum + row.amount, 0),
  );
  const currentBudget =
    monthKey === today.slice(0, 7)
      ? budgetSummary
      : dashboardBudget(budgetData, today.slice(0, 7), today);
  const monthlyOutlook = spendingOutlook(
    view.transactions,
    categories,
    Math.max(0, currentBudget.overall.available),
    today,
    addDays,
    addMonths,
    round,
  );
  const attention = dashboardAttention(
    view,
    today,
    addDays,
    isTransferTx,
    alertStates,
  );
  const { owns } = require("../investments/ibkr-flex-import");
  const reviewAccounts = new Set(
    view.accounts
      .filter((account) => owns(account, viewer))
      .map(({ id }) => id),
  );
  attention.flexReports = (db.investmentImports || []).filter(
    (row) =>
      row.connected &&
      row.status === "review" &&
      row.userId === viewer.id &&
      reviewAccounts.has(row.accountId),
  ).length;
  const transfersInPeriod = view.transfers.filter(
    (t) => t.date >= p.start && t.date <= p.end,
  );
  const customDays =
    Math.round((Date.parse(p.end) - Date.parse(p.start)) / 86400000) + 1;
  const worthOptions = {
    owner,
    period: worthPeriod,
    range: worthPeriod === "reporting" ? p : undefined,
    account: worthAccount,
    today,
    includeAttribution: true,
  };
  const wealth = accountOverview(db, worthOptions);
  const previous = previousGrowth(db, wealth, worthOptions, addDays);
  const balanceDates = wealth.groups
    .flatMap(({ items }) => items)
    .filter((item) => worthAccount || item.includeInOverview !== false)
    .map(
      (item) => item.transactionBalanceAnchor?.asOf || item.balanceAsOf || "",
    );
  const latestValuation = balanceDates.filter(Boolean).sort().at(-1) || null;
  const netWorthSummary = {
    previous,
    value: wealth.netWorth,
    assets: wealth.totalAssets,
    liabilities: wealth.totalLiabilities,
    period: worthPeriod,
    account: worthAccount,
    accountOptions: wealth.accountOptions,
    attribution: wealth.attribution,
    latestValuation,
    staleCount: balanceDates.filter(
      (date) => date && date < addDays(today, -14),
    ).length,
    undatedCount: balanceDates.filter((date) => !date).length,
    change: wealth.change,
    accountCoverage: wealth.accountCoverage,
    history: wealth.history.map(({ date, value }) => ({ date, value })),
  };
  return {
    period: p,
    prevAnchor:
      range === "custom"
        ? addDays(p.start, -customDays)
        : shiftAnchor(range, p.start, -1),
    nextAnchor:
      range === "custom" ? addDays(p.end, 1) : shiftAnchor(range, p.start, 1),
    ...s,
    largest:
      s.largest?.map((row) => ({
        ...row,
        categoryIdentity: categoryInfo(
          row.category || "Uncategorized",
          categories,
        ),
      })) || [],
    spendingGroups,
    spendingMonth: p,
    sankey,
    ...trend,
    movements,
    budgets,
    budgetSummary,
    budgetMonth: monthKey,
    budgetIncome: monthlyIncome(
      db,
      view,
      monthKey,
      today,
      owner,
      viewer,
      budgetSummary.overall,
    ),
    statementReviews: attention.statementReviews,
    monthlyOutlook,
    attention,
    netWorthSummary,
    transfersMoved: round(
      transfersInPeriod.reduce((x, t) => x + (Number(t.amount) || 0), 0),
    ),
    partnerBalances: partnerBalances(view.transfers),
  };
}

function dashboardHome(view, today) {
  const recent = [...view.transactions]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 8)
    .map(({ id, date, merchant, displayName, category, amount, pending }) => ({
      id,
      date,
      merchant: displayName || merchant,
      category,
      amount,
      pending: Boolean(pending),
    }));
  const billCategories = new Map(
    view.bills.map(({ id, category }) => [id, category]),
  );
  const upcoming = agenda(view, today, 30)
    .prioritized.filter(
      ({ priority }) => priority.state !== "awaiting-bank-match",
    )
    .slice(0, 8)
    .map(
      ({
        id,
        date,
        name,
        amount,
        type,
        direction,
        paymentMethod,
        estimate,
        priority,
      }) => ({
        id,
        date,
        name,
        amount,
        type,
        direction,
        categoryIdentity: categoryInfo(
          billCategories.get(id) ||
            (type === "credit-card" ? "Credit Card Payment" : "Uncategorized"),
          view.categories || [],
        ),
        paymentMethod,
        estimate: Boolean(estimate),
        priority,
      }),
    );
  const accounts = view.accounts.filter((account) => !account.archived);
  const investmentAccounts = accounts.filter(
    (account) =>
      account.type === "investment" && account.includeInOverview !== false,
  );
  const invested = investmentAccounts.reduce(
    (cents, account) =>
      cents + Math.round((Number(account.balance) || 0) * 100),
    0,
  );
  const holdings = view.holdings.filter((row) =>
    investmentAccounts.some((account) =>
      row.accountId
        ? account.id === row.accountId
        : account.name === row.account,
    ),
  );
  const gain =
    holdings.length > 0 &&
    holdings.every(
      (holding) => holding.costBasis != null && holding.costBasis !== "",
    )
      ? holdings.reduce(
          (cents, holding) =>
            cents +
            Math.round((Number(holding.currentValue) || 0) * 100) -
            Math.round((Number(holding.costBasis) || 0) * 100),
          0,
        ) / 100
      : null;
  return {
    recent,
    recentCategoryIdentity: Object.fromEntries(
      [...new Set(recent.map((row) => row.category || "Uncategorized"))].map(
        (name) => [name, categoryInfo(name, view.categories || [])],
      ),
    ),
    upcoming,
    accountCount: accounts.length,
    investments: {
      value: invested / 100,
      gain,
      accounts: investmentAccounts
        .map(({ id, name, balance, balanceAsOf }) => ({
          id,
          name,
          value: Number(balance) || 0,
          valuedAsOf: balanceAsOf || null,
        }))
        .sort((a, b) => b.value - a.value),
    },
    goals: view.buckets.map(({ id, name, currentAmount, targetAmount }) => ({
      id,
      name,
      currentAmount,
      targetAmount,
    })),
  };
}

module.exports = { dashboardReport, dashboardHome, torontoDay, previousGrowth };
