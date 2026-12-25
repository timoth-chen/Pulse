const { addDays, day } = require("../forecast/dates");
const { financialSummary } = require("../categories/categories");

const groupings = ["daily", "weekly", "monthly", "quarterly", "yearly"];
const dayMs = 86_400_000;
const iso = (date) => date.toISOString().slice(0, 10);

function bucketStart(date, group) {
  if (group === "daily") return date;
  if (group === "weekly")
    return addDays(date, -((day(date).getUTCDay() + 6) % 7));
  if (group === "monthly") return `${date.slice(0, 7)}-01`;
  if (group === "quarterly") {
    const month = Math.floor((Number(date.slice(5, 7)) - 1) / 3) * 3 + 1;
    return `${date.slice(0, 4)}-${String(month).padStart(2, "0")}-01`;
  }
  return `${date.slice(0, 4)}-01-01`;
}

function nextBucket(date, group) {
  if (group === "daily" || group === "weekly")
    return addDays(date, group === "daily" ? 1 : 7);
  const next = day(date);
  next.setUTCMonth(
    next.getUTCMonth() + { monthly: 1, quarterly: 3, yearly: 12 }[group],
  );
  return iso(next);
}

function reportingTrend(
  transactions,
  categories,
  { start, end },
  requested = "auto",
  through = end,
) {
  const days = Math.round((day(end) - day(start)) / dayMs) + 1;
  const year = day(start);
  year.setUTCFullYear(year.getUTCFullYear() + 1);
  const threeYears = day(start);
  threeYears.setUTCFullYear(threeYears.getUTCFullYear() + 3);
  const auto =
    days <= 7
      ? "daily"
      : days <= 93
        ? "weekly"
        : day(end) < year || days <= 366
          ? "monthly"
          : day(end) < threeYears
            ? "quarterly"
            : "yearly";
  const allowed = groupings.filter((group) =>
    group === "daily"
      ? days <= 90
      : group === "weekly"
        ? days <= 420
        : group === "monthly"
          ? days <= 366 * 8
          : true,
  );
  const grouping = allowed.includes(requested) ? requested : auto;
  // biome-ignore lint/complexity/useMathMinMax: Dates are ISO calendar strings.
  const cutoff = through < end ? through : end;
  const grouped = new Map();
  for (const row of transactions) {
    if (row.date < start || row.date > cutoff || row.pending || row.hidden)
      continue;
    const key = bucketStart(row.date, grouping);
    const entries = grouped.get(key);
    if (entries) entries.push(row);
    else grouped.set(key, [row]);
  }
  const trend = [];
  for (let from = bucketStart(start, grouping); from <= cutoff; ) {
    const next = nextBucket(from, grouping);
    const last = addDays(next, -1);
    const entries = grouped.get(from) || [];
    const { income, spending, expenseRefunds } = financialSummary(
      entries,
      categories,
    );
    // biome-ignore lint/complexity/useMathMinMax: Dates are ISO calendar strings.
    const actualStart = from < start ? start : from;
    // biome-ignore lint/complexity/useMathMinMax: Dates are ISO calendar strings.
    const actualEnd = last > cutoff ? cutoff : last;
    trend.push({
      label: actualStart,
      start: actualStart,
      end: actualEnd,
      partial: actualStart !== from || actualEnd !== last,
      income,
      spending,
      expenseRefunds,
      hasRecords: entries.length > 0,
    });
    from = next;
  }
  return {
    trend,
    trendGrouping: grouping,
    trendGroupings: ["auto", ...allowed],
  };
}

module.exports = { reportingTrend };
