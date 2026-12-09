const { financialSummary } = require("../../../../lib/categories");
const { prepare } = require("../forecast/funds-setup");

const cents = (amount) => Math.round(amount * 100);

function monthlyIncome(db, view, month, today, owner, viewer, spending) {
  const actual = financialSummary(
    view.transactions.filter(
      (row) => row.date.startsWith(month) && row.date <= today,
    ),
    db.categories,
  ).income;
  const setup = (db.fundsSetups || []).find(
    (item) => item.userId === viewer.id && item.scope === owner,
  );
  const configured =
    month === today.slice(0, 7) &&
    (setup?.incomeSource === "payroll" ||
      ((setup?.incomeSource || "manual") === "manual" &&
        setup?.incomeAmount > 0)) &&
    view.accounts.some(
      (account) =>
        account.id === setup.accountId &&
        account.type === "checking" &&
        !account.archived,
    );
  const incomplete = {
    actual,
    expected: null,
    remaining: null,
    plannedSurplus: null,
    actualNet: (cents(actual) - cents(spending.actual)) / 100,
  };
  if (!configured) return incomplete;
  let forecast;
  try {
    forecast = prepare(db, { ...setup, days: 31 }, today, viewer.name);
  } catch {
    return incomplete;
  }
  if (forecast.payrollPrediction && !forecast.payrollPrediction.amount)
    return incomplete;
  const outstanding = forecast.payrollOccurrences.filter(
    (row) =>
      row.date.startsWith(month) &&
      ["estimated", "scheduled"].includes(row.status),
  );
  const payrollAmbiguous = forecast.warnings.some((warning) =>
    warning.startsWith("Paycheque on "),
  );
  if (payrollAmbiguous) return incomplete;
  const remaining = outstanding.reduce(
    (sum, row) => sum + cents(row.amount),
    0,
  );
  const expected = cents(actual) + remaining;
  return {
    ...incomplete,
    remaining: remaining / 100,
    expected: expected / 100,
    plannedSurplus: (expected - cents(spending.planned)) / 100,
  };
}

module.exports = { monthlyIncome };
