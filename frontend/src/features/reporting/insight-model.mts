export type Grain = "daily" | "weekly" | "monthly" | "quarterly" | "yearly";
export type InsightPoint = { key: string; spending: number; income: number };
const iso = (date: Date) => date.toISOString().slice(0, 10);

export function range(key: string, period: Grain) {
  if (period === "monthly" || period === "quarterly" || period === "yearly") {
    const year = Number(key.slice(0, 4));
    const month =
      period === "quarterly"
        ? 3 * (Number(key.at(-1)) - 1)
        : period === "monthly"
          ? Number(key.slice(5)) - 1
          : 0;
    const count = period === "yearly" ? 12 : period === "quarterly" ? 3 : 1;
    return {
      from: iso(new Date(Date.UTC(year, month, 1))),
      to: iso(new Date(Date.UTC(year, month + count, 0))),
    };
  }
  const date = new Date(`${key}T12:00:00Z`);
  if (period === "weekly") date.setUTCDate(date.getUTCDate() + 6);
  return { from: key, to: iso(date) };
}
export function shift(key: string, period: Grain, delta: number) {
  const date = new Date(`${range(key, period).from}T12:00:00Z`);
  if (period === "daily" || period === "weekly")
    date.setUTCDate(date.getUTCDate() + delta * (period === "weekly" ? 7 : 1));
  else
    date.setUTCMonth(
      date.getUTCMonth() +
        delta * (period === "yearly" ? 12 : period === "quarterly" ? 3 : 1),
    );
  if (period === "yearly") return String(date.getUTCFullYear());
  if (period === "quarterly")
    return `${date.getUTCFullYear()}-Q${Math.ceil((date.getUTCMonth() + 1) / 3)}`;
  return period === "monthly" ? iso(date).slice(0, 7) : iso(date);
}

export function windowSeries(
  timeline: InsightPoint[],
  period: Grain,
  endKey?: string,
  count = 30,
) {
  const last = endKey || timeline.at(-1)?.key;
  if (!last) return { rows: [], average: 0 };
  const lookup = new Map(timeline.map((row) => [row.key, row]));
  const rows = Array.from({ length: count }, (_, i) => {
    const key = shift(last, period, i - count + 1);
    const row = lookup.get(key) || { key, spending: 0, income: 0 };
    return {
      ...row,
      ...range(key, period),
      hasActivity: lookup.has(key),
      value: Math.round((row.spending - row.income) * 100) / 100,
    };
  });
  return {
    rows,
    average:
      Math.round(
        rows.reduce((sum, row) => sum + Math.round(row.value * 100), 0) / count,
      ) / 100,
  };
}
export function tick(key: string, period: Grain) {
  if (period === "yearly") return key;
  if (period === "quarterly") return key.replace("-", " ");
  const date = new Date(`${range(key, period).from}T12:00:00Z`);
  const parts: Intl.DateTimeFormatOptions =
    period === "monthly"
      ? { month: "short", year: "2-digit" }
      : { month: "short", day: "numeric" };
  return date.toLocaleDateString("en-CA", { ...parts, timeZone: "UTC" });
}
