const assert = require("node:assert/strict");
const test = require("node:test");
const {
  monthlyIncome,
} = require("../backend/src/modules/dashboard/budget-income");
const {
  reportingTrend,
} = require("../backend/src/modules/dashboard/reporting-trend");
const { sync } = require("../lib/account-ledger");

test("reporting range boundaries and financial totals hold across grouping changes", () => {
  const period = { start: "2026-12-28", end: "2027-01-05" };
  const entries = [
    { date: "2026-12-27", category: "Groceries", amount: -90 },
    { date: "2026-12-28", category: "Groceries", amount: -24.15 },
    { date: "2026-12-30", category: "Groceries", amount: 24.15 },
    { date: "2027-01-02", category: "Groceries", amount: -5, pending: true },
    { date: "2027-01-03", category: "Groceries", amount: -10, hidden: true },
    { date: "2027-01-05", category: "Paychecks", amount: 425.13 },
    { date: "2027-01-06", category: "Groceries", amount: -20 },
  ];
  const { trend: daily } = reportingTrend(entries, [], period);
  assert.equal(daily.length, 9);
  assert.equal(daily[1].hasRecords, false);
  assert.equal(daily[2].hasRecords, true);
  for (const group of ["weekly", "monthly", "yearly"]) {
    const { trend } = reportingTrend(entries, [], period, group);
    assert.equal(trend[0].start, period.start);
    assert.equal(trend.at(-1).end, period.end);
    assert.equal(trend.at(-1).partial, true);
    assert.equal(
      trend.reduce((sum, row) => sum + row.spending, 0),
      0,
    );
    assert.equal(
      trend.reduce((sum, row) => sum + row.income, 0),
      425.13,
    );
  }
  assert.equal(
    reportingTrend([], [], { start: "2025-07-01", end: "2026-12-31" })
      .trendGrouping,
    "quarterly",
  );
  assert.equal(
    reportingTrend([], [], { start: "2022-01-01", end: "2026-12-31" }, "daily")
      .trendGrouping,
    "yearly",
  );
});

test("the monthly plan uses recorded receipts and unfilled payroll while preserving skipped occurrences", () => {
  const viewer = { id: "viewer", name: "Avery" };
  const funding = {
    id: "cash",
    name: "Demo bank",
    type: "checking",
    balance: 100,
    balanceAsOf: "2026-11-28",
  };
  const settings = {
    id: "setup",
    userId: viewer.id,
    scope: viewer.name,
    accountId: funding.id,
    incomeSource: "manual",
    incomeAmount: 1500,
    incomeDate: "2026-12-04",
    incomeFrequency: "biweekly",
    skippedOccurrences: ["payroll:2027-01-01"],
  };
  const db = {
    accounts: [funding],
    bills: [],
    loans: [],
    users: [viewer],
    categories: [],
    fundsSetups: [settings],
    transactions: [
      {
        id: "first",
        date: "2026-12-04",
        account: funding.name,
        amount: 1512.5,
        category: "Paychecks",
      },
      {
        id: "irregular",
        date: "2026-12-05",
        account: funding.name,
        amount: 75,
        category: "Other Income",
      },
      {
        id: "transfer",
        date: "2026-12-05",
        account: funding.name,
        amount: 5000,
        category: "Transfer",
      },
    ],
  };
  const plan = (month, today) =>
    monthlyIncome(db, db, month, today, viewer.name, viewer, {
      actual: 500,
      planned: 1600,
    });
  assert.deepEqual(plan("2026-12", "2026-12-09"), {
    actual: 1587.5,
    expected: 3087.5,
    remaining: 1500,
    plannedSurplus: 1487.5,
    actualNet: 1087.5,
  });
  assert.equal(plan("2027-01", "2027-01-02").remaining, 3000);
  assert.equal(plan("2026-12", "2027-01-02").expected, null);
});

test("observing the same balance on the displayed date can replace an older ledger anchor", () => {
  const account = {
    id: "cash",
    type: "checking",
    balance: 500,
    balanceAsOf: "2026-12-08",
    transactionBalanceAnchor: {
      asOf: "2026-11-10",
      reportedAsOf: "2026-12-08",
      balanceCents: 50000,
      computedCents: 50000,
      balanceImportId: "",
    },
  };
  const db = { accounts: [account], transactions: [] };
  sync(db, "2026-12-08");
  assert.equal(account.transactionBalanceAnchor.asOf, "2026-11-10");
  sync(db, "2026-12-08", "cash");
  assert.equal(account.transactionBalanceAnchor.asOf, "2026-12-08");
  assert.equal(account.balance, 500);
});
