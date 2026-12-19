import { useState } from "react";
import type { ChartPalette } from "../../components/charts/chart";
import { mixChart, stackedBalanceChart } from "../../components/charts/options";
import { Plot, ValuesTable } from "../../components/charts/presentation";
import { dateText, money } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import { FieldSelect } from "../../components/ui/select";

type Group = { id: string; label: string; total: number };
type Position = {
  assets: Group[];
  liabilities: Group[];
  totalAssets: number;
  totalLiabilities: number;
};
type Point = Position & {
  date: string;
  month: string;
  periodKey?: string;
  value: number;
};
type Filter = (group: string) => void;
type Breakdown = { points: Point[]; frequency: string; filter: Filter };
type Allocation = { data: Position; filter: Filter };

const groupTones = {
  cash: ["income", "var(--dash-income)"],
  investments: ["accent", "var(--dash-accent)"],
  credit: ["spending", "var(--dash-spending)"],
  loans: ["warning", "var(--dash-warning)"],
  other: ["muted", "var(--dash-muted)"],
} as const;
const groupTone = (id: string) =>
  groupTones[id as keyof typeof groupTones] ?? groupTones.other;
const groupColour = (id: string, palette: ChartPalette) =>
  palette[groupTone(id)[0]];
const monthFormat = new Intl.DateTimeFormat("en-CA", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function AccountBreakdown({ points, frequency, filter }: Breakdown) {
  const [selected, select] = useState("");
  const active = points.find(({ date }) => date === selected) ?? points.at(-1);
  if (!active)
    return (
      <p className="tw:text-sm tw:text-subtle">
        No recorded balances for this period.
      </p>
    );
  const groups = new Map<string, Group>();
  const series = new Map<string, Group & { side: "assets" | "liabilities" }>();
  for (const point of points) {
    for (const side of ["assets", "liabilities"] as const) {
      for (const group of point[side]) {
        groups.set(group.id, group);
        series.set(`${side}/${group.id}`, { ...group, side });
      }
    }
  }
  function periodLabel(point: Point) {
    switch (frequency) {
      case "yearly":
        return point.periodKey || point.month.slice(0, 4);
      case "quarterly":
        return point.periodKey?.replace("-", " ") || point.month;
      default:
        return monthFormat.format(new Date(`${point.month}-01T00:00:00Z`));
    }
  }
  const periods = new Map(
    points.map((point) => [point.date, periodLabel(point)]),
  );
  return (
    <div className="pulse-dashboard-ui tw:grid tw:gap-3">
      <Plot
        title="Assets, liabilities and net worth by period"
        onSelect={select}
        options={(palette) =>
          stackedBalanceChart(
            {
              dates: points.map(({ date }) => date),
              labelFor: (date) => periods.get(date) || date,
              series: [...series.values()].map(({ id, label, side }) => ({
                label: side === "liabilities" ? `${label} owed` : label,
                colour:
                  side === "assets" && (id === "credit" || id === "loans")
                    ? palette.income
                    : groupColour(id, palette),
                values: points.map(
                  (point) =>
                    (point[side].find((entry) => entry.id === id)?.total ?? 0) *
                    (side === "assets" ? 1 : -1),
                ),
              })),
              netWorth: points.map(({ value }) => value),
            },
            palette,
          )
        }
      />
      <fieldset
        className="tw:m-0 tw:flex tw:min-w-0 tw:flex-wrap tw:gap-1 tw:border-0 tw:p-0"
        aria-label="Filter by account type"
      >
        {[...groups.values()].map(({ id, label }) => (
          <Button
            key={id}
            size="compact"
            variant="ghost"
            onClick={() => filter(id)}
            aria-label={`Filter accounts to ${label}`}
          >
            <span
              aria-hidden
              className="tw:size-2.5 tw:rounded-full"
              style={{ background: groupTone(id)[1] }}
            />
            {label}
          </Button>
        ))}
      </fieldset>
      <FieldSelect
        label="Inspect account period"
        compact
        value={active.date}
        options={points.map(({ date }) => ({
          value: date,
          label: periods.get(date) || date,
        }))}
        onChange={select}
      />
      <p className="tw:m-0 tw:text-xs tw:text-subtle">
        Balances as of {dateText(active.date)}
      </p>
      <ValuesTable
        columns={["Balance group", "Amount"]}
        rows={[
          ["Assets", money(active.totalAssets)],
          ...active.assets.map(({ label, total }) => [label, money(total)]),
          ["Liabilities", money(active.totalLiabilities)],
          ...active.liabilities.map(({ label, total }) => [
            label,
            money(total),
          ]),
          ["Net worth", money(active.value)],
        ]}
      />
    </div>
  );
}

export function AccountAllocation({ data, filter }: Allocation) {
  return (
    <div className="pulse-dashboard-ui tw:grid tw:gap-4 tw:md:grid-cols-2">
      {(
        [
          ["Assets", data.totalAssets, data.assets],
          ["Liabilities", data.totalLiabilities, data.liabilities],
        ] as const
      ).map(([label, total, groups]) => (
        <section key={label} className="pulse-panel">
          <h3 className="pulse-heading">{label}</h3>
          <strong className="tw:text-xl tw:tabular-nums">{money(total)}</strong>
          {total > 0 ? (
            <>
              <Plot
                compact
                title={`${label} by account type`}
                options={(palette) =>
                  mixChart(
                    groups.map(({ id, label, total }) => ({
                      label,
                      total,
                      groupColor: groupColour(id, palette),
                    })),
                    () => 0,
                    palette,
                  )
                }
                onSelect={(name) => {
                  const group = groups.find(({ label }) => label === name);
                  if (group) filter(group.id);
                }}
              />
              <ul className="tw:m-0 tw:list-none tw:divide-y tw:divide-line tw:p-0">
                {groups.map(({ id, label, total: amount }) => (
                  <li key={id}>
                    <Button
                      size="compact"
                      variant="ghost"
                      onClick={() => filter(id)}
                      className="tw:h-auto! tw:w-full tw:justify-between tw:text-start tw:whitespace-normal"
                      aria-label={`Filter accounts to ${label}`}
                    >
                      <span className="tw:flex tw:min-w-0 tw:items-center tw:gap-1.5">
                        <span
                          aria-hidden
                          className="tw:size-2.5 tw:shrink-0 tw:rounded-full"
                          style={{ background: groupTone(id)[1] }}
                        />
                        {label}
                      </span>
                      <span className="tw:text-end tw:tabular-nums">
                        {money(amount)}
                        <small className="tw:block tw:text-subtle">
                          {((amount / total) * 100).toFixed(1)}%
                        </small>
                      </span>
                    </Button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="tw:text-sm tw:text-subtle">
              No {label.toLowerCase()} recorded for these filters.
            </p>
          )}
        </section>
      ))}
    </div>
  );
}
