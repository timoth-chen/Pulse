const assert = require("node:assert/strict");
const {
  createVerificationDirectory,
  removeVerificationDirectory,
} = require("../backend/src/database/verification-storage");
const test = require("node:test");
const {
  alertUpdate,
  dashboardAttention,
} = require("../backend/src/modules/dashboard/attention");
const { addDays } = require("../backend/src/modules/forecast/dates");
const { scopedDb } = require("../backend/src/app/owner-scope");
const { emptyDb, Store } = require("../backend/src/database/storage");

const today = "2026-12-08";
const report = (data, states = new Map(), date = today) =>
  dashboardAttention(data, date, addDays, () => false, states);

function fixture() {
  return {
    ...emptyDb(),
    accounts: [
      {
        id: "cash",
        name: "Chequing",
        person: "Avery",
        balanceAsOf: "2026-11-01",
      },
    ],
    transactions: [
      ...[1, 2, 3, 4].map((day) => ({
        id: `prior-${day}`,
        date: `2026-09-0${day}`,
        amount: -30,
        category: "Groceries",
        person: "Avery",
      })),
      {
        id: "expense",
        date: "2026-12-04",
        merchant: "Market",
        amount: -125,
        category: "Groceries",
        person: "Avery",
      },
      {
        id: "flagged",
        date: "2026-12-04",
        amount: -20,
        category: "Uncategorized",
        reviewAssignee: "Avery",
        person: "Avery",
      },
    ],
    bills: [
      {
        id: "bill",
        name: "Hydro",
        kind: "variable",
        frequency: "monthly",
        nextDueDate: "2026-12-16",
        statementDate: "2026-12-01",
        amount: 125,
        person: "Avery",
      },
    ],
  };
}

test("Action Centre acknowledgment and snooze persist independently of financial records", (t) => {
  const directory = createVerificationDirectory("action-test");
  t.after(() => removeVerificationDirectory(directory));
  const data = fixture();
  let store = new Store(directory);
  store.save(data);
  const financialRecords = store.load();
  const original = report(data);
  const [expense] = original.unusual;
  const [balance] = original.staleAccounts;
  for (const [row, action] of [
    [expense, "acknowledge"],
    [balance, "snooze"],
  ]) {
    const { key, condition } = row.state;
    const update = alertUpdate(
      original,
      { key, condition, action },
      today,
      addDays,
    );
    store.setDashboardAlertState("profile-a", "", key, condition, update);
  }
  store.close();
  store = new Store(directory);
  try {
    assert.deepEqual(store.load(), financialRecords);
    const states = store.dashboardAlertStates("profile-a", "");
    const restored = report(data, states);
    assert.equal(restored.unusual[0].state.status, "reviewed");
    assert.equal(restored.staleAccounts[0].state.status, "snoozed");
    assert.equal(restored.staleAccounts[0].state.until, "2026-12-15");
    assert.equal(
      report(data, states, "2026-12-15").staleAccounts[0].state.status,
      "active",
    );
    assert.equal(restored.reviewTransactions, 1);
    assert.deepEqual(restored.statementReviews, original.statementReviews);
    assert.equal(original.statementReviews.length, 1);
    assert.equal(store.dashboardAlertStates("profile-b", "").size, 0);
    assert.equal(store.dashboardAlertStates("profile-a", "avery").size, 0);
    const repeated = alertUpdate(
      restored,
      { ...balance.state, action: "snooze" },
      "2026-12-09",
      addDays,
    );
    assert.equal(repeated.until, "2026-12-15");
    const { key, condition } = expense.state;
    store.setDashboardAlertState("profile-a", "", key, condition, null);
    const fresh = store.dashboardAlertStates("profile-a", "");
    assert.equal(report(data, fresh).unusual[0].state.status, "active");
  } finally {
    store.close();
  }
});

test("Action Centre reopens materially changed alerts and derives resolution from records", () => {
  const data = fixture();
  const original = report(data);
  const { state } = original.unusual[0];
  const saved = new Map([
    [state.key, { condition: state.condition, status: "reviewed" }],
  ]);
  const expense = data.transactions.find((row) => row.id === "expense");
  expense.merchant = "Market - corrected name";
  assert.equal(report(data, saved).unusual[0].state.status, "reviewed");
  expense.amount = -250;
  const changed = report(data, saved);
  assert.equal(changed.unusual[0].state.status, "active");
  assert.equal(
    alertUpdate(changed, { ...state, action: "acknowledge" }, today, addDays),
    undefined,
  );
  assert.equal(
    alertUpdate(
      changed,
      { ...changed.unusual[0].state, action: "snooze" },
      today,
      addDays,
    ),
    undefined,
  );
  const unrelated = report(scopedDb(data, "Morgan"), saved);
  assert.equal(unrelated.unusual.length, 0);
  assert.equal(unrelated.staleAccounts.length, 0);
  assert.equal(
    alertUpdate(unrelated, { ...state, action: "acknowledge" }, today, addDays),
    undefined,
  );
  data.bills[0].amountReviewedStatementDate = "2026-12-01";
  data.transactions.find((row) => row.id === "flagged").reviewed = true;
  data.accounts[0].balanceAsOf = today;
  expense.amount = -39;
  const resolved = report(data, saved);
  assert.equal(resolved.unusual.length, 0);
  assert.equal(resolved.staleAccounts.length, 0);
  assert.equal(resolved.statementReviews.length, 0);
  assert.equal(resolved.reviewTransactions, 0);
});

test("Action Centre avoids duplicate reviews and exact scheduled payments while retaining variable outliers", () => {
  const data = fixture();
  const expense = data.transactions.find((row) => row.id === "expense");
  data.bills[0].kind = "fixed";
  data.billPayments = [
    {
      id: "verified-payment",
      billId: "bill",
      source: "transaction-match",
      transactionId: expense.id,
      amount: 125,
      date: expense.date,
      dueDate: expense.date,
    },
  ];
  assert.equal(report(data).unusual.length, 0);
  data.bills[0].kind = "variable";
  assert.equal(report(data).unusual[0].id, expense.id);
  expense.reviewRequired = true;
  assert.equal(report(data).reviewTransactions, 2);
  assert.equal(report(data).unusual.length, 0);
  expense.reviewed = true;
  assert.equal(report(data).unusual[0].id, expense.id);
  data.bills[0].occurrenceAmounts = { [expense.date]: 125 };
  assert.equal(report(data).unusual.length, 0);
  data.billPayments.length = 0;
  assert.equal(report(data).unusual[0].id, expense.id);
});
