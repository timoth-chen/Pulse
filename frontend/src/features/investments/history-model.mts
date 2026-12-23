export const ranges: [string, string][] = [
  ["1", "1 day"],
  ["7", "1 week"],
  ["30", "1 month"],
  ["90", "3 months"],
  ["180", "6 months"],
  ["ytd", "Year to date"],
  ["365", "1 year"],
  ["1095", "3 years"],
  ["1825", "5 years"],
  ["all", "All time"],
];

type Point = {
  date: string;
  valueCAD?: number | null;
  netFundingCAD?: number | null;
  compareFunding?: boolean;
  breakBefore?: boolean;
  valuationGapBefore?: boolean;
};

type Snapshot = Point & {
  kind: string;
  accountId: string;
  contributions?: number | null;
};
type HistoricalAccount = {
  id: string;
  name: string;
  balance?: number | null;
  balanceAsOf?: string;
};
type Reconstruction = { accountId: string; points?: Point[] };

const isoDay = /^\d{4}-\d{2}-\d{2}$/;
const finite = (value: number | null | undefined): value is number =>
  Number.isFinite(value);
const cents = (value: number) => Math.round(value * 100) / 100;

export function points<T extends Point>(rows: T[]) {
  const ordered = rows
    .filter(
      (row): row is T & { valueCAD: number } =>
        isoDay.test(row.date || "") && finite(row.valueCAD),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
  return [...new Map(ordered.map((row) => [row.date, { ...row }])).values()];
}

export function range<T extends Point>(rows: T[], value: string) {
  const all = points(rows);
  const latest = all.at(-1);
  if (value === "all" || !latest) return all;
  const date = new Date(`${latest.date}T12:00:00Z`);
  if (value === "ytd") date.setUTCMonth(0, 1);
  else date.setUTCDate(date.getUTCDate() - Number(value));
  const cut = date.toISOString().slice(0, 10);
  const previous = all.filter((row) => row.date < cut).at(-1);
  const inside = all.filter((row) => row.date >= cut);
  return [
    ...(previous && inside[0]?.date !== cut && !inside[0]?.valuationGapBefore
      ? [{ ...previous, date: cut, carriedFrom: previous.date }]
      : []),
    ...inside,
  ];
}

export function extent(rows: Point[]) {
  const values = rows
    .flatMap((row) =>
      row.compareFunding ? [row.valueCAD, row.netFundingCAD] : [row.valueCAD],
    )
    .filter(finite);
  return { min: Math.min(...values), max: Math.max(...values) };
}

export function performance(rows: Point[]) {
  const ordered = points(rows);
  const first = ordered[0],
    last = ordered.at(-1);
  if (!last || !finite(first.netFundingCAD) || !finite(last.netFundingCAD))
    return null;
  return (
    last.valueCAD - last.netFundingCAD - (first.valueCAD - first.netFundingCAD)
  );
}

export function summary(rows: Point[]) {
  const ordered = points(rows);
  const last = ordered.at(-1)?.valueCAD;
  if (last === undefined) return null;
  const first = ordered[0].valueCAD;
  const change = last - first;
  return {
    first,
    last,
    change,
    percent: first ? (change / Math.abs(first)) * 100 : null,
  };
}

export function portfolio(
  accounts: HistoricalAccount[],
  snapshots: Snapshot[],
  runs: Reconstruction[],
) {
  const histories = accounts.map((account) => {
    const reported = snapshots.filter(
      (row) => row.kind === "account" && row.accountId === account.id,
    );
    const rebuilt =
      runs.find((row) => row.accountId === account.id)?.points || [];
    const current =
      account.balanceAsOf &&
      isoDay.test(account.balanceAsOf) &&
      finite(account.balance)
        ? [
            {
              date: account.balanceAsOf,
              valueCAD: account.balance,
              source: "Recorded account balance",
            },
          ]
        : [];
    const funding = [
      ...new Map(
        [
          ...reported.flatMap(({ date, contributions }) =>
            finite(contributions) ? [{ date, amount: contributions }] : [],
          ),
          ...rebuilt.flatMap(({ date, netFundingCAD }) =>
            netFundingCAD !== undefined
              ? [{ date, amount: netFundingCAD }]
              : [],
          ),
        ].map((observation) => [observation.date, observation]),
      ).values(),
    ].sort((a, b) => a.date.localeCompare(b.date));
    return {
      account,
      rows: points<Point>([...current, ...reported, ...rebuilt]),
      funding,
      cursor: -1,
      fundingCursor: -1,
    };
  });
  const days = [
    ...new Set(histories.flatMap(({ rows }) => rows.map(({ date }) => date))),
  ].sort();
  let previousCoverage = "";
  return days.flatMap((date) => {
    const known = [];
    const missingAccounts = [];
    const funded = [];
    for (const history of histories) {
      while (history.rows[history.cursor + 1]?.date <= date) history.cursor++;
      const observed = history.rows[history.cursor];
      const next = history.rows[history.cursor + 1];
      if (observed && (observed.date === date || !next?.breakBefore))
        known.push({
          id: history.account.id,
          point: observed,
        });
      else {
        missingAccounts.push(history.account.name);
        continue;
      }
      while (history.funding[history.fundingCursor + 1]?.date <= date)
        history.fundingCursor++;
      const funding = history.funding[history.fundingCursor]?.amount;
      if (finite(funding)) funded.push(funding);
    }
    if (!known.length) return [];
    const coverage = known.map(({ id }) => id).join("|");
    const value = known.reduce((sum, { point }) => sum + point.valueCAD, 0);
    const funding = funded.reduce((sum, amount) => sum + amount, 0);
    const completeFunding = funded.length === accounts.length;
    const carried = known.some(({ point }) => point.date < date);
    const valuationGapBefore = known.some(
      ({ point }) => point.date === date && point.breakBefore,
    );
    const result = {
      date,
      valueCAD: cents(value),
      accountCount: known.length,
      totalAccounts: accounts.length,
      partial: missingAccounts.length > 0,
      missingAccounts,
      knownNetFundingCAD: funded.length ? cents(funding) : null,
      fundingAccountCount: funded.length,
      ...(completeFunding
        ? {
            netFundingCAD: cents(funding),
            gainCAD: cents(value - funding),
            compareFunding: true,
          }
        : {}),
      source: `Recorded portfolio values · ${known.length} of ${accounts.length} accounts${carried ? " · includes last recorded balances" : ""}`,
      ...(valuationGapBefore ? { valuationGapBefore } : {}),
      ...(previousCoverage &&
      (coverage !== previousCoverage || valuationGapBefore)
        ? { breakBefore: true }
        : {}),
    };
    previousCoverage = coverage;
    return [result];
  });
}
