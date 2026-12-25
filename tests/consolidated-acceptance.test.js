"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { emptyDb } = require("../backend/src/database/storage");
const { markContributions } = require("../backend/src/modules/budget/budget-repayments");
const { movementBreakdown } = require("../backend/src/modules/reporting/movement-breakdown");
const { reportingTrend } = require("../backend/src/modules/dashboard/reporting-trend");
const { financialSummary } = require("../backend/src/modules/categories/categories");
const { overview } = require("../backend/src/modules/accounts/overview");
const { importFeedback, sync } = require("../backend/src/modules/bills/matching");
const { occurrence } = require("../backend/src/modules/bills/settlements");

const today = "2026-12-25";
const period = { start: "2026-12-01", end: "2026-12-31" };
const entry = (id, category, amount, extra = {}) => ({
  id, category, amount, person: "Avery", accountId: "cash", date: "2026-12-08", ...extra,
});

test("a parking advance preserves cash but cannot inflate refunds or reduce household spending", () => {
  const db = emptyDb();
  db.users = [{ name: "Avery" }, { name: "Morgan" }];
  db.transactions = [
    entry("parking", "Parking & Tolls", -175),
    entry("refund", "Parking & Tolls", 20, { creditKind: "merchant-refund" }),
    entry("advance", "Parking & Tolls", 87.50),
  ];
  db.bills = [{
    id: "parking", category: "Parking & Tolls",
    budgetRepayments: [{ transactionId: "advance", person: "Morgan", month: "2026-12" }],
  }];
  const { transactions } = markContributions(db);
  assert.equal(transactions[2].amount, 87.50);
  assert.equal(transactions[2].sharedContribution, true);
  const amounts = movementBreakdown(transactions, []);
  assert.deepEqual([amounts.grossSpending, amounts.refunds, amounts.sharedReceived], [175, 20, 87.50]);
  assert.equal(financialSummary(transactions).spending, 155);
  assert.equal(financialSummary(transactions).expenseRefunds, 20);
});

test("calendar intervals preserve signed spending, exclude future entries and distinguish expense recoveries", () => {
  const transactions = [
    entry("pay", "Paychecks", 2000),
    entry("purchase", "Groceries", -175),
    entry("refund", "Groceries", 20, { creditKind: "merchant-refund" }),
    entry("credit", "Healthcare", 140, { date: "2026-12-17", creditKind: "insurance" }),
    entry("in", "Transfer", 500),
    entry("out", "Transfer", -500),
    entry("advance", "Parking & Tolls", 87.50, { sharedContribution: true }),
    entry("pending", "Paychecks", 300, { pending: true }),
    entry("future", "Paychecks", 1000, { date: "2026-12-27" }),
  ];
  const amounts = movementBreakdown(transactions.slice(0, -1), []);
  assert.deepEqual([amounts.incoming, amounts.outgoing, amounts.grossSpending, amounts.refunds,
    amounts.insurance, amounts.sharedReceived, amounts.internalIn, amounts.internalOut],
    [2747.50, 675, 175, 20, 140, 87.50, 500, 500]);
  for (const group of ["auto", "daily", "weekly", "monthly", "quarterly", "yearly"]) {
    const { trend, trendGrouping } = reportingTrend(transactions, [], period, group, today);
    assert.equal(trendGrouping, group === "auto" ? "weekly" : group);
    assert.equal(trend.at(-1).end, today);
    assert.equal(trend.reduce((sum, row) => sum + row.income, 0), 2000);
    assert.equal(trend.reduce((sum, row) => sum + row.spending, 0), 15);
    assert.equal(trend.reduce((sum, row) => sum + row.expenseRefunds, 0), 160);
    if (group === "weekly") assert.equal(trend.find(row => row.start === "2026-12-14").spending, -140);
  }
  for (const [end, group] of [["2026-12-07", "daily"], ["2027-02-28", "weekly"],
    ["2027-05-31", "monthly"], ["2027-11-30", "monthly"], ["2028-11-30", "quarterly"], ["2030-11-30", "yearly"]]) {
    assert.equal(reportingTrend([], [], { start: period.start, end }).trendGrouping, group);
  }
});

test("account-level attribution reconciles cash separately from investment gaps", () => {
  const db = emptyDb();
  db.accounts = [
    { id: "cash", name: "Demo cash", type: "checking", person: "Avery", balance: 1875 },
    { id: "fund", name: "Demo fund", type: "investment", person: "Avery", balance: 725 },
  ];
  db.balanceHistory = db.accounts.flatMap(account => [
    { key: "account:" + account.id, at: "2026-11-24T12:00:00Z", balanceCents: account.id === "cash" ? 100000 : 50000,
      group: account.id === "cash" ? "cash" : "investments", person: "Avery" },
    { key: "account:" + account.id, at: today + "T12:00:00Z", balanceCents: account.balance * 100,
      group: account.id === "cash" ? "cash" : "investments", person: "Avery" },
  ]);
  db.transactions = [
    entry("pay", "Paychecks", 1200), entry("purchase", "Groceries", -175),
    entry("credit", "Healthcare", 50, { creditKind: "insurance" }),
    entry("deposit", "Transfer", -200, { transferLinkId: "link" }),
    entry("fund", "Transfer", 200, { accountId: "fund", transferLinkId: "link" }),
  ];
  db.transferLinks = [{ id: "link", fromAccountId: "cash", toAccountId: "fund", kind: "account-transfer" }];
  const result = overview(db, { owner: "Avery", today, period: "1m", includeAttribution: true }).attribution;
  assert.deepEqual([result.opening, result.closing, result.change, result.explained, result.unexplained],
    [1500, 2600, 1100, 1075, 25]);
  assert.equal(result.savings.grossSpending, 175);
  assert.equal(result.savings.insurance, 50);
  assert.deepEqual(result.accounts.map(row => [row.key, row.change, row.supported, row.unexplained]).sort(),
    [["account:cash", 875, 875, 0], ["account:fund", 225, 200, 25]]);
  assert.equal(result.complete, false);
});

test("ambiguous, excess and unposted partial payments never silently close an obligation", () => {
  const db = emptyDb();
  db.accounts = [{ id: "cash", name: "Demo cash", person: "Avery", type: "checking" }];
  const bill = { id: "bill", name: "Demo Hydro", person: "Avery", category: "Utilities", amount: 100,
    payFromAccountId: "cash", frequency: "one-time", nextDueDate: today };
  db.bills = [bill];
  const debit = (id, amount, extra) => entry(id, "Utilities", amount, {
    merchant: bill.name, date: today, importId: "posted", ...extra,
  });
  db.transactions = [debit("a", -60), debit("b", -60)];
  assert.equal(importFeedback(db, db.transactions, today).review, 2);
  assert.equal(db.billPayments.length, 0);
  db.transactions = [debit("a", -60, { pending: true }), debit("b", -40, { person: "Morgan" })];
  sync(db, today);
  assert.equal(db.billPayments.length, 0);
  db.transactions = [debit("a", -60), debit("b", -40)];
  assert.equal(importFeedback(db, db.transactions, today).paid, 1);
  sync(db, today);
  assert.equal(db.billPayments.length, 2);
  assert.equal(occurrence(bill, today, [], db.billPayments, today).remaining, 0);
  db.transactions.pop();
  sync(db, today);
  assert.equal(occurrence(bill, today, [], db.billPayments, today).remaining, 40);
});
