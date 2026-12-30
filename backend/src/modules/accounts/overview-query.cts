const periods = ["1m", "3m", "6m", "ytd", "1y", "all"];
const frequencies = ["monthly", "quarterly", "yearly"];

function accountPeriod(value: unknown) {
  return typeof value === "string" && periods.includes(value)
    ? value
    : undefined;
}

function accountOverviewQuery(query: Record<string, unknown>) {
  const days = Number(query.days);
  const frequency = typeof query.frequency === "string" ? query.frequency : "";
  const { from, to } = query;
  const validDate = require("../payroll/payroll").validDate;
  const range =
    query.period === "reporting" &&
    typeof from === "string" &&
    typeof to === "string" &&
    validDate(from) &&
    validDate(to) &&
    from <= to
      ? { start: from, end: to }
      : undefined;
  return {
    range,
    days: [30, 90, 180, 365].includes(days) ? days : 30,
    period: accountPeriod(query.period),
    frequency: frequencies.includes(frequency) ? frequency : "monthly",
    includeAttribution: true,
    owner: String(query.scopeOwner || query.owner || ""),
    group: String(query.group || ""),
    account: String(query.account || ""),
    query: String(query.q || ""),
    minAmount: query.minAmount,
    maxAmount: query.maxAmount,
  };
}

module.exports = { accountOverviewQuery, accountPeriod };
