import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Plot,
  SeriesKey,
  ValuesTable,
} from "../../components/charts/presentation";
import { SelectField } from "../../components/financial/financial-fields";
import {
  type CategoryIdentity,
  CategoryLabel,
} from "../../components/financial/financial-identity";
import {
  dateText,
  money,
  signedMoney,
} from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import {
  type Grain,
  type InsightPoint,
  shift,
  tick,
  windowSeries,
} from "./insight-model.mjs";

type Range = { key: string; from: string; to: string };
export type InsightProps = {
  identity: string;
  kind: string;
  category?: CategoryIdentity;
  name: string;
  grain: Grain;
  range: Range | null;
  timeline: InsightPoint[];
  filter: (range: Range | null) => void;
  change: (grain: Grain) => void;
  back: () => void;
  edit: () => void;
};
const grains = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Quarterly" },
  { value: "yearly", label: "Yearly" },
];
function Insight({
  name,
  kind,
  category,
  grain,
  range,
  timeline,
  filter,
  change,
  back,
  edit,
}: InsightProps) {
  const [end, setEnd] = useState("");
  const last = timeline.at(-1)?.key || "";
  const first = timeline[0]?.key || "";
  const { rows, average } = windowSeries(
    timeline,
    grain,
    end && end < last ? end : last,
  );
  const start = rows[0];
  const stop = rows.at(-1);
  const select = (key: string) => {
    if (!key || key === range?.key) {
      filter(null);
      return;
    }
    const row = rows.find((item) => item.key === key && item.hasActivity);
    if (row) filter({ key, from: row.from, to: row.to });
  };
  return (
    <section className="pulse-panel tw:min-w-0 tw:mb-4 tw:grid tw:grid-cols-1 tw:gap-3">
      <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-x-3 tw:gap-y-2">
        <Button variant="link" onClick={back} className="tw:px-0">
          <ChevronLeft aria-hidden />
          Transactions
        </Button>
        <h3 className="tw:m-0 tw:mr-auto tw:min-w-0 tw:text-lg tw:wrap-anywhere">
          {category ? <CategoryLabel {...category} /> : name}
        </h3>
        {kind === "category" && (
          <Button variant="outline" onClick={edit}>
            Edit subcategory
          </Button>
        )}
      </div>
      <div className="pulse-financial-form">
        <div className="pulse-financial-fields">
          <SelectField
            label="Group periods"
            value={grain}
            options={grains}
            change={(value) => {
              setEnd("");
              change(value as Grain);
            }}
          />
          <SelectField
            label="Filter ledger period"
            value={range?.key || ""}
            options={[
              { value: "", label: "All matching dates" },
              ...(range?.key && !rows.some((row) => row.key === range.key)
                ? [
                    {
                      value: range.key,
                      label: `${dateText(range.from)} – ${dateText(range.to)}`,
                    },
                  ]
                : []),
              ...rows
                .filter((row) => row.hasActivity)
                .map((row) => ({
                  value: row.key,
                  label: tick(row.key, grain),
                })),
            ]}
            change={select}
          />
        </div>
      </div>
      {start && stop ? (
        <>
          <SeriesKey
            series={[
              { label: "Net spending", color: "var(--dash-spending)" },
              { label: "Net income or credit", color: "var(--dash-income)" },
              {
                label: `Average net spending ${signedMoney(average)}`,
                color: "var(--dash-accent)",
                style: "dashed",
              },
            ]}
          />
          <Plot
            title={`${name} history and average net spending`}
            onSelect={select}
            options={(palette) => ({
              grid: { left: 52, right: 14, top: 12, bottom: 32 },
              tooltip: {
                trigger: "axis",
                valueFormatter: (value) =>
                  typeof value === "number" ? money(value) : "No activity",
              },
              xAxis: {
                type: "category",
                data: rows.map((row) => row.key),
                axisLabel: {
                  hideOverlap: true,
                  color: palette.muted,
                  formatter: (label: string) => tick(label, grain),
                },
              },
              yAxis: {
                type: "value",
                axisLabel: { color: palette.muted },
                splitLine: { lineStyle: { color: palette.line } },
              },
              series: [
                {
                  name: "Net spending",
                  type: "bar",
                  data: rows.map((row) =>
                    row.hasActivity
                      ? {
                          value: row.value,
                          itemStyle: {
                            color:
                              row.value < 0 ? palette.income : palette.spending,
                            borderColor: palette.accent,
                            borderWidth: row.key === range?.key ? 2 : 0,
                          },
                        }
                      : null,
                  ),
                },
                {
                  name: "Average net spending",
                  type: "line",
                  symbol: "none",
                  lineStyle: { type: "dashed", color: palette.accent },
                  data: rows.map(() => average),
                },
              ],
            })}
          />
          <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2 tw:text-sm">
            <Button
              variant="outline"
              size="icon"
              aria-label="Earlier 30 periods"
              disabled={start.key <= first}
              onClick={() => setEnd(shift(stop.key, grain, -30))}
            >
              <ChevronLeft aria-hidden />
            </Button>
            <span>
              {dateText(start.from)} – {dateText(stop.to)}
            </span>
            <Button
              variant="outline"
              size="icon"
              aria-label="Later 30 periods"
              disabled={stop.key >= last}
              onClick={() => setEnd(shift(stop.key, grain, 30))}
            >
              <ChevronRight aria-hidden />
            </Button>
          </div>
          <details>
            <summary className="tw:cursor-pointer tw:text-sm tw:font-medium">
              View period amounts
            </summary>
            <ValuesTable
              columns={[
                "Period",
                "Spending",
                "Income / credits",
                "Net spending",
              ]}
              rows={rows.map((row) => [
                tick(row.key, grain),
                row.hasActivity ? money(row.spending) : "—",
                row.hasActivity ? money(row.income) : "—",
                row.hasActivity ? signedMoney(row.value) : "—",
              ])}
            />
          </details>
        </>
      ) : (
        <p className="tw:text-sm tw:text-subtle">
          No activity matches the ledger filters.
        </p>
      )}
    </section>
  );
}
export function mountEntityInsight(host: HTMLElement) {
  const root = createRoot(host);
  return (props: InsightProps | null) =>
    root.render(props && <Insight key={props.identity} {...props} />);
}
