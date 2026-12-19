import { useMemo, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import Chart from "../../components/charts/chart";
import { valueHistoryChart } from "../../components/charts/options";
import { dateText, money } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import { FieldSelect } from "../../components/ui/select";

import { AccountAllocation, AccountBreakdown } from "./overview-charts";

type BalancePoint = {
  date: string;
  value: number;
  totalAssets?: number;
  totalLiabilities?: number;
};
type History = { points: BalancePoint[]; label: string };
type Observation = {
  id: string | null;
  at: string;
  date: string;
  balanceCents: number;
  source: string;
  revision: number;
};
type HistoryProps = History & {
  observations?: Observation[];
  editObservation?: (observation: Observation) => void;
};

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

function HistoryTable({
  points,
  label,
  observations,
  editObservation,
}: HistoryProps) {
  const detailed = label === "Net worth";
  if (!points.length)
    return (
      <p className="tw:py-3 tw:text-sm tw:text-subtle">
        No history for this selection.
      </p>
    );
  return (
    <div className="pulse-dashboard-ui tw:grid tw:gap-3">
      {observations && editObservation && (
        <details className="tw:rounded-lg tw:border tw:border-line tw:p-3">
          <summary className="tw:cursor-pointer tw:font-medium">
            Recorded historical observations · {observations.length}
          </summary>
          <p className="tw:my-2 tw:text-sm tw:text-subtle">
            Correct a prior recorded bank or asset observation. The current
            balance is preserved. Ledger-derived dates are calculated from
            posted activity.
          </p>
          {observations.length ? (
            <ul className="tw:my-2 tw:list-none tw:divide-y tw:divide-line tw:p-0">
              {observations.map((row) => (
                <li
                  key={row.id || row.at}
                  className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2 tw:py-2"
                >
                  <div className="tw:grid tw:gap-1">
                    <strong className="tw:text-sm">{dateText(row.date)}</strong>
                    <small className="tw:text-subtle">
                      {money(row.balanceCents / 100)}
                      {row.revision ? " · Corrected" : ""}
                    </small>
                  </div>
                  <Button
                    variant="outline"
                    size="compact"
                    onClick={() => editObservation(row)}
                    aria-label={`Correct observation on ${dateText(row.date)}`}
                  >
                    Correct
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="tw:text-sm tw:text-subtle">
              No prior recorded observations are available to correct.
            </p>
          )}
        </details>
      )}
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
export function renderAccountHistory(host: HTMLElement, history: HistoryProps) {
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
