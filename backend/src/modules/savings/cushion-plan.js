"use strict";
const {
  financialSummary,
  categoryCatalog,
} = require("../../../../lib/categories");
const round = (n) => Math.round(n * 100) / 100;
function monthsBefore(date, count) {
  const d = new Date(date.slice(0, 7) + "-01T12:00:00Z"),
    out = [];
  for (let i = 0; i < count; i++) {
    d.setUTCMonth(d.getUTCMonth() - 1);
    out.unshift(d.toISOString().slice(0, 7));
  }
  return out;
}
const suggested = new Set([
  "Groceries",
  "Rent",
  "Utilities",
  "Insurance",
  "Healthcare",
  "Medical",
  "Phone",
  "Student Loans",
  "Auto Payment",
  "Loan Repayment",
  "Public Transit",
  "Gas",
  "Auto Insurance",
  "Internet & Streaming",
  "Parking",
  "Home Insurance",
]);
function analyse(db, settings, date, owner) {
  const count = [3, 6, 12].includes(Number(settings.lookback))
      ? Number(settings.lookback)
      : 6,
    window = monthsBefore(date, count),
    confirmed = window.filter((m) =>
      (settings.confirmedMonths || []).includes(m),
    ),
    used = confirmed.length ? confirmed : window,
    essential = new Set(
      (settings.essentialCategories || []).map(
        (name) =>
          (db.categories || []).find((c) => c.previousNames?.includes(name))
            ?.name || name,
      ),
    ),
    eligible = db.transactions.filter((t) => used.includes(t.date.slice(0, 7))),
    summary = financialSummary(eligible, db.categories),
    byCat = new Map(
      summary.byCategory.map((c) => [
        c.label,
        Math.max(0, c.total) / used.length,
      ]),
    ),
    floors = new Map();
  const add = (category, n) =>
    floors.set(category, (floors.get(category) || 0) + n);
  for (const b of db.bills)
    if (require("../bills/schedule").active(b, date)) {
      const factor =
        {
          weekly: 52 / 12,
          biweekly: 26 / 12,
          monthly: 1,
          quarterly: 1 / 3,
          semiannual: 1 / 6,
          yearly: 1 / 12,
          "one-time": 0,
        }[b.frequency || "monthly"] ?? 0;
      const total = require("../bills/cost")(b),
        base = Number(b.amount || 0);
      add(
        b.category || "Uncategorized",
        (essential.has("Financial Fees") ? base : total) * factor,
      );
      if (essential.has("Financial Fees"))
        add("Financial Fees", (total - base) * factor);
    }
  for (const l of db.loans.filter(
    (l) =>
      Number(l.balance) > 0 &&
      (settings.source !== "planned" ||
        !require("../bills/schedule").loanIsScheduled(db, l.id, date)),
  ))
    add(
      /student/i.test(l.type || l.name)
        ? "Student Loans"
        : /auto|car|hyundai/i.test(l.type || l.name)
          ? "Auto Payment"
          : "Loan Repayment",
      Number(l.monthlyPayment || 0),
    );
  const planned = settings.source === "planned",
    budgetAmounts = new Map();
  for (const b of db.budgets || []) {
    if (
      (b.targetType && b.targetType !== "category") ||
      b.budgetType === "income"
    )
      continue;
    const allocation = require("../../../../lib/budget-workspace").setting(
      b,
      date.slice(0, 7),
    );
    if (allocation.active)
      budgetAmounts.set(
        b.category,
        (budgetAmounts.get(b.category) || 0) + allocation.amount,
      );
  }
  if (planned && !settings.essentialCategories)
    for (const name of suggested) {
      if (
        (floors.get(name) || 0) > 0 ||
        (budgetAmounts.get(name) || 0) > 0 ||
        (byCat.get(name) || 0) > 0
      )
        essential.add(name);
    }
  const monthlyFor = (name) => {
    const schedule = floors.get(name) || 0,
      budget = budgetAmounts.get(name) || 0,
      history = byCat.get(name) || 0;
    if (!planned) return Math.max(schedule, history);
    return Math.max(schedule, budget) || history;
  };
  const categories = categoryCatalog(db)
    .filter((c) => c.type === "expense")
    .map((c) => ({
      name: c.name,
      group: c.group,
      icon: c.icon,
      suggested: suggested.has(c.name),
      historicalMonthly: round(byCat.get(c.name) || 0),
      scheduledMonthly: round(floors.get(c.name) || 0),
      monthly: round(monthlyFor(c.name)),
      budgetMonthly: round(budgetAmounts.get(c.name) || 0),
      essential: essential.has(c.name),
    }));
  const essentialMonthly = round(
      categories.filter((c) => c.essential).reduce((s, c) => s + c.monthly, 0) +
        Number(settings.extraMonthly || 0),
    ),
    saved = Number(settings.reserved || 0),
    targetMonths = Number(settings.targetMonths) || 3,
    target = round(essentialMonthly * targetMonths),
    gap = round(Math.max(0, target - saved)),
    buildMonths = Number(settings.buildMonths) || 12,
    needed = round(gap / buildMonths),
    pay = require("../../../../lib/payroll-forecast").predict(
      db,
      owner,
      settings.employer || "",
      date,
      date,
    ),
    monthlyPay = pay.amount
      ? pay.amount *
        ({ weekly: 52 / 12, biweekly: 26 / 12, monthly: 1 }[pay.frequency] || 0)
      : summary.income / used.length,
    observedMonthly = summary.spending / used.length;
  return {
    window: window.map((month) => ({
      month,
      count: db.transactions.filter((t) => t.date.startsWith(month)).length,
      confirmed: confirmed.includes(month),
    })),
    usedMonths: used,
    ready: (planned || confirmed.length > 0) && essentialMonthly > 0,
    historyVerified: false,
    categories,
    essentialMonthly,
    threeMonths: round(essentialMonthly * 3),
    sixMonths: round(essentialMonthly * 6),
    target,
    targetMonths,
    reserved: saved,
    gap,
    monthlyToTarget: needed,
    buildMonths,
    coverageMonths: essentialMonthly ? saved / essentialMonthly : 0,
    incomeKnown: !!pay.amount || summary.income > 0,
    monthlyIncome: round(monthlyPay),
    incomeSource: pay.amount
      ? "Payroll estimate for " + owner
      : "Observed imported income",
    payrollWarning: pay.warning || "",
    historicalMonthlySpending: round(observedMonthly),
    afterEssentials: round(monthlyPay - essentialMonthly),
    afterObservedSpending: round(monthlyPay - observedMonthly),
    savingsFitsObserved: needed <= monthlyPay - observedMonthly,
    notes: [
      planned
        ? "Uses current bill and budget amounts for essentials. Where neither exists, uses available transaction history."
        : "Only months you confirm are used for a final target. Import completeness cannot be verified automatically.",
      planned
        ? "Each category uses the larger of its scheduled bills and budget allocation."
        : "Each category uses the larger of historical average and current scheduled bills/loan minimums.",
      "Transfers and credit-card payments are excluded from spending; original purchases count.",
      "Category choices need your review. Shared ownership and recorded transaction splits apply; do not assume partner repayments continue during an emergency.",
    ],
  };
}
module.exports = { analyse, monthsBefore };
