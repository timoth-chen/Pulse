import type { Forecast } from "./types";

export function fundsChartData(forecast: Forecast, compare: boolean) {
  const original = new Map(
    (compare ? forecast.baseline.timeline : forecast.timeline).map((row) => [
      row.date,
      row,
    ]),
  );
  const rows = [...forecast.timeline].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  if (
    original.size !== rows.length ||
    new Set(rows.map(({ date }) => date)).size !== rows.length ||
    rows.some(({ date }) => !original.has(date))
  )
    throw new Error("Forecast timelines do not cover the same dates.");
  const impacts = new Map<string, { amount: number; account: string }[]>();
  if (compare)
    for (const purchase of forecast.purchaseImpacts) {
      const flows =
        purchase.cashFlows ??
        (purchase.date
          ? [
              {
                date: purchase.date,
                amount: purchase.cashAmount ?? purchase.amount,
              },
            ]
          : []);
      for (const flow of flows) {
        if (!flow.amount) continue;
        const daily = impacts.get(flow.date) ?? [];
        daily.push({ account: purchase.account, amount: flow.amount });
        impacts.set(flow.date, daily);
      }
    }
  return rows.map((row) => {
    const baselineDay = original.get(row.date) ?? row;
    const baseline = baselineDay.balance;
    return {
      ...row,
      baseline,
      baselineDay,
      time: Date.parse(`${row.date}T00:00:00Z`),
      difference:
        (Math.round(row.balance * 100) - Math.round(baseline * 100)) / 100,
      impacts: impacts.get(row.date) ?? [],
    };
  });
}

export type ChartDay = ReturnType<typeof fundsChartData>[number];
