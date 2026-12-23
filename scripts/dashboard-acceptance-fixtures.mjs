import storage from "../backend/src/database/storage.js";
import dates from "../backend/src/modules/forecast/dates.js";

const { addDays } = dates;
const { emptyDb, Store } = storage;

export function seedAcceptance(directory, today, stress) {
  const db = emptyDb();
  const avery = "Avery Demo";
  const morgan = stress
    ? "Morgan Elizabeth Juniper Household Review"
    : "Morgan Demo";
  const joint = "Household / Joint";
  const month = today.slice(0, 7);
  const start = `${month}-01`;
  const day = (offset) => addDays(today, offset);
  const withName = (normal, long) => (stress ? long : normal);
  db.users = [
    { id: "avery-demo", name: avery, preferences: { defaultView: "everyone" } },
    {
      id: "morgan-demo",
      name: morgan,
      preferences: { defaultView: "everyone" },
    },
  ];
  const account = (
    id,
    name,
    type,
    person,
    balance,
    balanceAsOf,
    details = {},
  ) => ({
    id,
    name,
    type,
    person,
    balance,
    balanceAsOf,
    institution: "Demo Bank",
    ...details,
  });
  const card = (id, name, person, balance, close) =>
    account(id, name, "credit", person, balance, day(0), {
      payFromAccountId: "cash",
      statementCloseDate: day(close),
      statementIssueDate: day(close),
      paymentDueDate: day(close + 21),
    });
  db.accounts = [
    account("cash", "Harbour Chequing", "checking", joint, 7842.65, day(-7)),
    account(
      "avery-cash",
      "Juniper Chequing",
      "checking",
      avery,
      1842.19,
      day(-23),
    ),
    account(
      "morgan-cash",
      withName(
        "Home Reserve",
        "Northern Shore House and Fixed Expense Settlement Account and Monthly Reconciliation Reserve",
      ),
      "savings",
      morgan,
      5300.66,
      day(-2),
    ),
    card(
      "visa",
      withName(
        "Harbour Visa",
        "Harbour Rewards Visa for Household Groceries and Spring Travel",
      ),
      avery,
      512.18,
      10,
    ),
    card(
      "mastercard",
      withName(
        "Maple Mastercard",
        "Maple World Elite Mastercard for Regional Travel and Household Car Rental",
      ),
      morgan,
      316.9,
      4,
    ),
    account(
      "broker",
      "Index Fund Account",
      "investment",
      avery,
      stress ? 98765432.1 : 43815.54,
      day(0),
    ),
  ];
  if (stress) {
    for (let index = 1; index <= 5; index++) {
      db.accounts.push(
        account(
          `reserve-${index}`,
          `Long Harbour Household Contribution and Reconciliation Savings Account ${index}`,
          "savings",
          morgan,
          1020 + index,
          day(-22),
        ),
      );
    }
  }
  db.balanceHistory = db.accounts.map(({ id, balance, type, person }) => ({
    id: `history-${id}`,
    key: `account:${id}`,
    group:
      type === "credit"
        ? "credit"
        : type === "investment"
          ? "investments"
          : "cash",
    balanceCents: Math.round((balance - 100) * 100),
    at: `${day(-27)}T12:00:00Z`,
    person,
  }));
  const tx = (
    id,
    merchant,
    amount,
    category,
    person,
    accountId,
    date = start,
    rest = {},
  ) => ({
    id,
    merchant,
    amount,
    category,
    person,
    date,
    accountId,
    account: db.accounts.find((row) => row.id === accountId).name,
    source: "manual",
    ...rest,
  });
  const unusualName = withName(
    "Juniper Market",
    "UnusuallyLongMerchantNameWithoutSpacesForFinancialStatementMatching",
  );
  db.transactions = [
    tx("pay-a", "Harbour Payroll", 3150, "Paychecks", avery, "cash"),
    tx("pay-b", "Cedar Payroll", 2400, "Paychecks", morgan, "cash"),
    tx("rent", "Maple Court rent", -1650, "Rent", joint, "cash"),
    ...[
      "North Market",
      "Daybreak Bakery",
      "Harbour Grocer",
      "Cedar Market",
    ].map((name, index) =>
      tx(`groceries-${index}`, name, -80, "Groceries", avery, "visa"),
    ),
    tx("expense", unusualName, -215, "Groceries", avery, "visa", today),
    tx(
      "dining",
      "Stone Oven and Grill",
      -188,
      "Dining Out",
      morgan,
      "mastercard",
    ),
    tx("repair", "Device repair", -125, "Electronics", avery, "visa"),
    tx(
      "flagged",
      "Local counter payment",
      -44,
      "Uncategorized",
      morgan,
      "cash",
      today,
      { reviewRequired: true },
    ),
    ...[55, 71, 97, 126].map((offset, index) =>
      tx(
        `prior-${index}`,
        "Market",
        -42 - index,
        "Groceries",
        avery,
        "visa",
        day(-offset),
      ),
    ),
  ];
  if (stress) {
    db.transactions.push(
      tx(
        "stress-expense",
        "Regional Cooperative Electrical, Plumbing and Building Maintenance Annual Statement",
        -12345678.91,
        "Home Improvement",
        morgan,
        "cash",
        today,
      ),
    );
  }
  const budget = (id, category, group, monthlyLimit, person) => ({
    id,
    category,
    group,
    monthlyLimit,
    person,
    startMonth: month,
  });
  db.budgets = [
    budget("rent", "Rent", "Fixed", 1700, joint),
    budget("groceries", "Groceries", "Flexible", 560, avery),
    budget("dining", "Dining Out", "Flexible", 160, morgan),
    budget("repair", "Electronics", "Non-monthly", 250, avery),
  ];
  const bill = (id, name, amount, category, offset, details = {}) => ({
    id,
    name,
    amount,
    category,
    kind: "fixed",
    nextDueDate: day(offset),
    frequency: "monthly",
    person: joint,
    payFromAccountId: "cash",
    ...details,
  });
  db.bills = [
    bill(
      "hydro",
      withName(
        "Harbour Hydro",
        "Household Works and Home Utility Supply Variable Invoice",
      ),
      142.78,
      "Utilities",
      5,
      { kind: "variable", statementDate: day(-1) },
    ),
    bill("internet", "Juniper Internet", 85, "Utilities", 9),
    bill("future-rent", "Maple Court rent", 1650, "Rent", 21),
  ];
  if (stress) {
    db.bills.push(
      bill(
        "cooperative",
        "Regional Cooperative Equipment, Insurance and Property Maintenance Annual Statement",
        123456.78,
        "Utilities",
        7,
        { kind: "variable", statementDate: day(-2) },
      ),
    );
  }
  db.buckets = [
    {
      id: "emergency",
      name: "Emergency reserve",
      currentAmount: stress ? 8350050 : 8350,
      targetAmount: stress ? 15000000 : 15000,
      accountId: "morgan-cash",
      person: morgan,
    },
    {
      id: "trip",
      name: "Summer rail trip",
      currentAmount: 1475,
      targetAmount: 3200,
      accountId: "morgan-cash",
      person: morgan,
    },
  ];
  db.holdings = [
    {
      id: "holding",
      name: "Broad Market ETF",
      account: "Index Fund Account",
      person: avery,
      symbol: "DEMO",
      currentValue: 18000,
      costBasis: 15500,
    },
  ];
  for (const [userId, scope, accountId] of [
    ["avery-demo", "", "cash"],
    ["avery-demo", avery, "avery-cash"],
    ["morgan-demo", "", "cash"],
  ]) {
    db.fundsSetups.push({
      id: `${userId}-${scope}`,
      userId,
      scope,
      accountId,
      days: 60,
      buffer: 500,
      incomeSource: "manual",
      incomeAmount: 2850,
      incomeDate: day(-1),
      incomeFrequency: "biweekly",
      extra: [],
      charges: [],
      updatedAt: `${today}T00:00:00Z`,
    });
  }
  const store = new Store(directory);
  try {
    store.save(db);
  } finally {
    store.close();
  }
  return { avery, morgan, unusualName, day };
}

export async function chooseSelect(page, trigger, value) {
  if ((await trigger.getAttribute("data-selected-value")) === value) return;
  await trigger.click();
  await page
    .getByRole("option")
    .and(page.locator(`[data-option-value=${JSON.stringify(value)}]`))
    .click();
}
