import type { ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { datedMoneyChart } from "../../components/charts/options";
import { Plot, SeriesKey } from "../../components/charts/presentation";
import { dateText, money } from "../../components/financial/format";
import { FieldSelect } from "../../components/ui/select";

import { type Allocation, InvestmentAllocation } from "./allocation-chart";

type Mode = "area" | "line" | "bars";
type Point = {
  date: string;
  valueCAD: number;
  netFundingCAD?: number;
  compareFunding?: boolean;
  accountCount?: number;
  breakBefore?: boolean;
  valuationGapBefore?: boolean;
  carriedFrom?: string;
  missingAccounts?: string[];
};
type Config = { range: string; type: Mode };
type Input = {
  label: string;
  rows: Point[];
  config: Config;
  ranges: [string, string][];
  range: (rows: Point[], range: string) => Point[];
  summary: (rows: Point[]) => { last: number; change: number } | null;
  performance: (rows: Point[]) => number | null;
};
const chartTypes = [
  { value: "area", label: "Area" },
  { value: "line", label: "Line" },
  { value: "bars", label: "Change bars" },
] as const;

function HistoryChart({
  input,
  onRangeChange,
  refresh,
}: {
  input: Input;
  refresh: () => void;
  onRangeChange: (range: string) => void;
}) {
  const { label, rows, config, ranges, range, summary, performance } = input;
  const points = range(rows, config.range);
  const totals = summary(points);
  const expectedCoverage = points[0]?.accountCount;
  const coverageChanged = points.some(
    (point) => point.breakBefore || point.accountCount !== expectedCoverage,
  );
  const comparableFunding = points.some((point) => point.compareFunding);
  const compare = !coverageChanged && comparableFunding;
  const change = coverageChanged
    ? null
    : compare
      ? performance(points)
      : totals?.change;
  const amounts: [number, number | null][] = [];
  const funding: [number, number | null][] = [];
  for (const [index, point] of points.entries()) {
    const at = Date.parse(point.date);
    const previous = points[index - 1];
    if (config.type === "bars") {
      if (
        previous &&
        !point.breakBefore &&
        previous.accountCount === point.accountCount
      )
        amounts.push([at, point.valueCAD - previous.valueCAD]);
    } else {
      if (point.breakBefore && previous) {
        const gap = (Date.parse(previous.date) + at) / 2;
        amounts.push([gap, null]);
        funding.push([gap, null]);
      }
      amounts.push([at, point.valueCAD]);
      funding.push([
        at,
        point.compareFunding ? (point.netFundingCAD ?? null) : null,
      ]);
    }
  }
  const displayFunding =
    config.type !== "bars" && funding.some(([, value]) => value !== null);
  const missing = points.at(-1)?.missingAccounts;
  return (
    <section className="pulse-dashboard-ui tw:grid tw:min-w-0 tw:grid-cols-[minmax(0,1fr)] tw:gap-2">
      <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2">
        <h3 className="pulse-heading">{label}</h3>
        <div className="tw:flex tw:flex-wrap tw:gap-2">
          <FieldSelect
            compact
            label={`${label} chart type`}
            value={config.type}
            options={[...chartTypes]}
            onChange={(next) => {
              config.type = next as Mode;
              refresh();
            }}
          />
          <FieldSelect
            compact
            label={`${label} date range`}
            value={config.range}
            options={ranges.map(([value, label]) => ({ value, label }))}
            onChange={(next) => {
              config.range = next;
              refresh();
              onRangeChange(next);
            }}
          />
        </div>
      </div>
      {totals ? (
        <>
          <div className="tw:flex tw:flex-wrap tw:items-baseline tw:gap-x-3 tw:gap-y-1">
            <strong className="tw:text-xl tw:tabular-nums">
              {money(totals.last)}
            </strong>
            {points.length > 1 && change != null && (
              <span className="tw:text-sm tw:tabular-nums">
                {compare ? "Change after recorded net funding" : "Value change"}{" "}
                {money(change)}
              </span>
            )}
            {coverageChanged && (
              <small className="tw:text-(--finance-warning)">
                This period has gaps in account or price coverage.
              </small>
            )}
            {!!missing?.length && (
              <small className="tw:text-(--finance-warning)">
                Missing values for {missing.join(", ")}.
              </small>
            )}
          </div>
          <Plot
            title={
              config.type === "bars"
                ? `${label} changes between recorded values`
                : `${label} history`
            }
            options={(palette) =>
              datedMoneyChart(
                [
                  {
                    label: config.type === "bars" ? "Value change" : label,
                    colour: palette.accent,
                    points: amounts,
                    mode: config.type,
                  },
                  ...(displayFunding
                    ? [
                        {
                          label: "Recorded net funding",
                          colour: palette.income,
                          points: funding,
                          reference: true,
                        },
                      ]
                    : []),
                ],
                palette,
              )
            }
          />
          {displayFunding && (
            <SeriesKey
              series={[
                { label, color: "var(--dash-accent)" },
                {
                  label: "Recorded net funding",
                  color: "var(--dash-income)",
                  style: "dashed",
                },
              ]}
            />
          )}
          <details>
            <summary className="tw:cursor-pointer tw:text-sm">
              Recorded values
            </summary>
            <div className="tw:overflow-x-auto">
              <table className="pulse-values tw:w-full tw:text-sm">
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">{label}</th>
                    {displayFunding && (
                      <th scope="col">Recorded net funding</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {[...points].reverse().map((point) => (
                    <tr key={point.date}>
                      <th scope="row">
                        {dateText(point.date)}
                        {point.carriedFrom && (
                          <small className="tw:block tw:text-subtle">
                            Carried from {dateText(point.carriedFrom)}
                          </small>
                        )}
                      </th>
                      <td>{money(point.valueCAD)}</td>
                      {displayFunding && (
                        <td>
                          {point.compareFunding && point.netFundingCAD != null
                            ? money(point.netFundingCAD)
                            : "—"}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      ) : (
        <p className="tw:text-sm tw:text-subtle">
          No recorded values. Add a dated balance or import balance history.
        </p>
      )}
    </section>
  );
}

class InvestmentHistoryHost extends HTMLElement {
  #root?: Root;

  show(input: Input) {
    this.#root ??= createRoot(this);
    const root = this.#root;
    const onRangeChange = (range: string) =>
      this.dispatchEvent(
        new CustomEvent("pulse-investment-range", { detail: range }),
      );
    function render() {
      root.render(
        <HistoryChart
          input={input}
          refresh={render}
          onRangeChange={onRangeChange}
        />,
      );
    }
    render();
  }

  showAllocation(content: ReactNode) {
    this.#root ??= createRoot(this);
    this.#root.render(content);
  }

  disconnectedCallback() {
    queueMicrotask(() => {
      if (this.isConnected) return;
      this.#root?.unmount();
      this.#root = undefined;
    });
  }
}

customElements.define("pulse-investment-history", InvestmentHistoryHost);

export function mountInvestmentHistory(host: HTMLElement, input: Input) {
  if (host.isConnected && host instanceof InvestmentHistoryHost)
    host.show(input);
}

export function mountInvestmentAllocation(
  host: HTMLElement,
  input: { model: Allocation; label: string; sector: boolean },
) {
  if (host.isConnected && host instanceof InvestmentHistoryHost) {
    host.showAllocation(<InvestmentAllocation {...input} />);
  }
}
