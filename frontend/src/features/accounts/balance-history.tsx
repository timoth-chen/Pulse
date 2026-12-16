import { useMemo, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { FieldSelect } from "../../components/ui/select";
import Chart from "../dashboard/charts/chart";
import { valueHistoryChart } from "../dashboard/charts/options";
import { dateText, money } from "../dashboard/reporting/format";

import { AccountAllocation, AccountBreakdown } from "./overview-charts";

type BalancePoint = {
  date: string;
  value: number;
  totalAssets?: number;
  totalLiabilities?: number;
};
type History = { points: BalancePoint[]; label: string };

function BalanceChart({ points, label }: History) {
  const [selected, setSelected] = useState(points.at(-1)?.date || "");
  const exact = points.find(({ date }) => date === selected) ?? points.at(-1);
  const options = useMemo(
    () => (palette: Parameters<typeof valueHistoryChart>[2]) =>
      valueHistoryChart(points, label, palette),
    [points, label],
  );
  if (!exact)
    return (
      <p className="tw:my-5 tw:text-subtle">
        No visible balances for these filters.
      </p>
    );
  return (
    <div className="pulse-dashboard-ui tw:pb-2">
      <Chart
        title={`${label} line chart`}
        options={options}
        onSelect={(name) => {
          if (points.some(({ date }) => date === name)) setSelected(name);
        }}
      />
      <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2 tw:border-t tw:border-line tw:pt-2">
        <FieldSelect
          label={`Inspect ${label.toLowerCase()} on`}
          value={exact.date}
          options={points.map(({ date }) => ({
            value: date,
            label: dateText(date),
          }))}
          onChange={setSelected}
          compact
        />
        <p className="tw:m-0 tw:text-sm tw:tabular-nums" role="status">
          {label} <strong>{money(exact.value)}</strong>
        </p>
      </div>
    </div>
  );
}

function HistoryTable({ points, label }: History) {
  const detailed = label === "Net worth";
  if (!points.length)
    return (
      <p className="tw:py-3 tw:text-sm tw:text-subtle">
        No history for this selection.
      </p>
    );
  return (
    <div className="tw:overflow-x-auto">
      <table className="tw:w-full" aria-label={`${label} history`}>
        <thead>
          <tr>
            <th scope="col">Date</th>
            {detailed && (
              <>
                <th scope="col">Assets</th>
                <th scope="col">Liabilities</th>
              </>
            )}
            <th scope="col">{label}</th>
          </tr>
        </thead>
        <tbody>
          {[...points]
            .reverse()
            .map(({ date, value, totalAssets, totalLiabilities }) => (
              <tr key={date}>
                <th scope="row">{dateText(date)}</th>
                {detailed && (
                  <>
                    <td>
                      {totalAssets === undefined ? "—" : money(totalAssets)}
                    </td>
                    <td>
                      {totalLiabilities === undefined
                        ? "—"
                        : money(totalLiabilities)}
                    </td>
                  </>
                )}
                <td className="tw:tabular-nums">{money(value)}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}

const roots = new WeakMap<HTMLElement, Root>();
function rootFor(host: HTMLElement) {
  const existing = roots.get(host);
  if (existing) return existing;
  const root = createRoot(host);
  roots.set(host, root);
  return root;
}
export function renderBalanceChart(host: HTMLElement, history: History) {
  rootFor(host).render(<BalanceChart {...history} />);
}
export function renderAccountHistory(host: HTMLElement, history: History) {
  rootFor(host).render(<HistoryTable {...history} />);
}
export function renderAccountBreakdown(
  host: HTMLElement,
  props: React.ComponentProps<typeof AccountBreakdown>,
) {
  rootFor(host).render(<AccountBreakdown {...props} />);
}
export function renderAccountAllocation(
  host: HTMLElement,
  props: React.ComponentProps<typeof AccountAllocation>,
) {
  rootFor(host).render(<AccountAllocation {...props} />);
}
export function disposeBalanceView(host?: HTMLElement | null) {
  if (!host) return;
  roots.get(host)?.unmount();
  roots.delete(host);
}
