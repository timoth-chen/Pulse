const { financialSummary } = require("../../../../lib/categories");

function spendingOutlook(
  transactions,
  categories,
  budgetTarget,
  today,
  addDays,
  addMonths,
  round,
) {
  const month = today.slice(0, 7);
  const monthStart = `${month}-01`;
  const monthEnd = addDays(addMonths(monthStart, 1), -1);
  const daysInMonth = Number(monthEnd.slice(8));
  const elapsedDays = Number(today.slice(8));
  const byDay = new Map();
  for (const transaction of transactions) {
    if (transaction.date < monthStart || transaction.date > today) continue;
    const rows = byDay.get(transaction.date);
    if (rows) rows.push(transaction);
    else byDay.set(transaction.date, [transaction]);
  }
  let incomeCents = 0;
  let spendingCents = 0;
  const spendingPace = Array.from({ length: daysInMonth }, (_, index) => {
    const day = index + 1;
    const date = addDays(monthStart, index);
    const entries = byDay.get(date);
    if (entries) {
      const { income, spending } = financialSummary(entries, categories);
      incomeCents += Math.round(income * 100);
      spendingCents += Math.round(spending * 100);
    }
    return {
      date,
      actual: day <= elapsedDays ? spendingCents / 100 : null,
      target:
        budgetTarget > 0 ? round((budgetTarget * day) / daysInMonth) : null,
      projected:
        day >= elapsedDays
          ? Math.round((spendingCents * day) / elapsedDays) / 100
          : null,
    };
  });
  const projectedIncome =
    Math.round((incomeCents * daysInMonth) / elapsedDays) / 100;
  const projectedSpending = spendingPace.at(-1).projected;
  return {
    month,
    asOf: today,
    elapsedDays,
    daysInMonth,
    actualSpending: spendingCents / 100,
    actualIncome: incomeCents / 100,
    budgetTarget,
    hasRecords: [...byDay.values()].some((rows) =>
      rows.some((row) => !row.pending && !row.hidden),
    ),
    projectedSpending,
    projectedIncome,
    projectedSurplus: round(projectedIncome - projectedSpending),
    method: "Recorded month-to-date amounts extended at the current daily pace",
    spendingPace,
  };
}

module.exports = { spendingOutlook };
