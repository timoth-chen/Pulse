const assert = require("node:assert/strict");
const test = require("node:test");
const {
  dashboardHome,
  torontoDay,
} = require("../backend/src/modules/dashboard/report");

test("dashboard home projects the newest eight items and includes only visible investment balances", () => {
  const view = {
    accounts: [
      {
        id: "a",
        name: "Demo investment",
        type: "investment",
        balance: 1050.34,
        balanceAsOf: "2026-12-10",
      },
      { id: "b", type: "investment", balance: 999, includeInOverview: false },
      { id: "c", type: "investment", balance: 100, archived: true },
    ],
    holdings: [
      { accountId: "a", currentValue: 240.1, costBasis: 210.03 },
      { accountId: "b", currentValue: 999, costBasis: 10 },
    ],
    buckets: [
      { id: "s", name: "Savings", currentAmount: 2.02, targetAmount: 20 },
    ],
    transactions: Array.from({ length: 10 }, (_, index) => ({
      id: String(index),
      date: `2026-12-${String(index + 1).padStart(2, "0")}`,
      merchant: "Original",
      displayName: "Reviewed",
      category: "Groceries",
      amount: -1.11,
      pending: index === 9,
      notes: "Full records stay in the transactions endpoint",
    })),
    loans: [],
    bills: [],
    billPayments: [],
  };
  const home = dashboardHome(view, "2026-12-12");
  assert.deepEqual(home.investments, {
    value: 1050.34,
    gain: 30.07,
    accounts: [
      {
        id: "a",
        name: "Demo investment",
        value: 1050.34,
        valuedAsOf: "2026-12-10",
      },
    ],
  });
  assert.equal(home.accountCount, 2);
  assert.equal(home.recent.length, 8);
  assert.deepEqual(home.recent[0], {
    id: "9",
    date: "2026-12-10",
    merchant: "Reviewed",
    category: "Groceries",
    amount: -1.11,
    pending: true,
  });
  assert.equal(home.goals[0].currentAmount, 2.02);
  assert.deepEqual(home.upcoming, []);
  view.holdings[0].costBasis = null;
  assert.equal(dashboardHome(view, "2026-12-12").investments.gain, null);
});

test("Dashboard today follows Toronto at UTC year and daylight-saving boundaries", () => {
  assert.equal(
    torontoDay.format(new Date("2027-01-01T03:30:00Z")),
    "2026-12-31",
  );
  assert.equal(
    torontoDay.format(new Date("2026-03-08T04:30:00Z")),
    "2026-03-07",
  );
  assert.equal(
    torontoDay.format(new Date("2026-03-09T04:30:00Z")),
    "2026-03-09",
  );
});

test("Dashboard budget uses configured planning groups and counts a transaction once", () => {
  const {
    dashboardBudget,
  } = require("../backend/src/modules/dashboard/budget-summary");
  const month = "2026-11";
  const data = {
    users: [{ name: "Avery Demo" }],
    categories: [],
    accounts: [],
    loans: [],
    bills: [],
    payrollRecords: [],
    budgets: [
      {
        id: "a",
        category: "Groceries",
        group: "Fixed",
        monthlyLimit: 100,
        startMonth: month,
        person: "Avery Demo",
      },
      {
        id: "b",
        category: "Coffee Shops",
        group: "Flexible",
        monthlyLimit: 50,
        startMonth: month,
        person: "Avery Demo",
      },
      {
        id: "c",
        category: "Electronics",
        group: "Non-monthly",
        monthlyLimit: 70,
        startMonth: month,
        person: "Avery Demo",
      },
    ],
    transactions: [
      {
        id: "a",
        date: "2026-11-03",
        person: "Avery Demo",
        category: "Groceries",
        amount: -125,
      },
      {
        id: "b",
        date: "2026-11-03",
        person: "Avery Demo",
        category: "Coffee Shops",
        amount: -40,
      },
      {
        id: "c",
        date: "2026-11-03",
        person: "Avery Demo",
        category: "Electronics",
        amount: -20,
      },
      {
        id: "d",
        date: "2026-11-03",
        person: "Avery Demo",
        category: "Rent",
        amount: -15,
      },
    ],
  };
  const result = dashboardBudget(data, month, "2026-11-08");
  assert.deepEqual(result.overall, {
    planned: 220,
    available: 220,
    actual: 200,
    remaining: 20,
  });
  assert.deepEqual(result.fixed, {
    kind: "Fixed",
    planned: 100,
    available: 100,
    actual: 125,
    remaining: -25,
  });
  assert.deepEqual(result.nonFixed, {
    planned: 120,
    available: 120,
    actual: 75,
    remaining: 45,
  });
  assert.equal(result.unallocatedSpending, 15);
  const food = result.categories.filter((item) =>
    item.children.some((row) =>
      ["Groceries", "Coffee Shops"].includes(row.name),
    ),
  );
  assert.deepEqual(
    food.map((row) => row.kind),
    ["Fixed", "Flexible"],
  );
  assert.equal(food[0].name, food[1].name);
  data.budgets.push({
    id: "pool",
    category: "Flexible",
    group: "Flexible",
    targetType: "pool",
    monthlyLimit: 140,
    startMonth: month,
    person: "Avery Demo",
  });
  const pooled = dashboardBudget(data, month, "2026-11-08");
  assert.equal(pooled.overall.planned, 310);
  assert.equal(pooled.overall.actual, 200);
  assert.equal(pooled.unallocatedSpending, 0);
});

test("observing a new account changes recorded net worth coverage", () => {
  const { overview } = require("../backend/src/modules/accounts/overview");
  const db = {
    accounts: [
      { id: "cash", name: "Kept Cash", balance: 1005, type: "checking" },
      {
        id: "added",
        name: "Newly recorded",
        balance: 1100,
        type: "investment",
      },
    ],
    loans: [],
    transactions: [],
    balanceHistory: [
      {
        key: "account:cash",
        group: "cash",
        balanceCents: 100000,
        at: "2026-11-01T00:00:00Z",
      },
      {
        key: "account:cash",
        group: "cash",
        balanceCents: 100500,
        at: "2026-11-06T00:00:00Z",
      },
      {
        key: "account:added",
        group: "investments",
        balanceCents: 110000,
        at: "2026-11-06T00:00:00Z",
      },
    ],
  };
  const result = overview(db, { today: "2026-11-08" });
  assert.equal(result.change, 1105);
  assert.deepEqual(result.accountCoverage, { added: 1, removed: 0 });
});

test("Dashboard separates scheduled bill contributions from configured allocations and covered estimates", () => {
  const {
    dashboardBudget,
  } = require("../backend/src/modules/dashboard/budget-summary");
  const month = "2026-11";
  const data = {
    accounts: [],
    loans: [],
    payrollRecords: [],
    users: [{ name: "Avery Demo" }],
    categories: [],
    transactions: [],
    budgets: [
      {
        id: "food",
        category: "Groceries",
        group: "Flexible",
        person: "Avery Demo",
        monthlyLimit: 500,
        startMonth: month,
      },
    ],
    bills: [
      {
        id: "hydro",
        name: "Hydro",
        kind: "variable",
        category: "Utilities",
        person: "Avery Demo",
        nextDueDate: "2026-11-15",
        frequency: "monthly",
        amount: 160.25,
      },
    ],
  };
  const estimated = dashboardBudget(data, month, "2026-11-08");
  assert.equal(estimated.configuredAllocation, 500);
  assert.equal(estimated.scheduledBillAllocation, 160.25);
  assert.equal(estimated.overall.planned, 660.25);
  data.budgets.push({
    id: "flex",
    category: "Flexible",
    group: "Flexible",
    targetType: "pool",
    person: "Avery Demo",
    monthlyLimit: 800,
    startMonth: month,
  });
  const covered = dashboardBudget(data, month, "2026-11-08");
  assert.equal(covered.configuredAllocation, 800);
  assert.equal(covered.scheduledBillAllocation, 160.25);
  assert.equal(covered.fixed.planned, 160.25);
  assert.equal(covered.overall.planned, 960.25);
});
