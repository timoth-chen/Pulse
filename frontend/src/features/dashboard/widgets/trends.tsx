import { paceChart, trendChart } from "../charts/options";
import { Plot, SeriesKey, ValuesTable } from "../charts/presentation";
import { dateText, money, monthText, signedMoney } from "../reporting/format";
import type { DashboardReport } from "../types";
import { ActionLink, Disclosure, Metric, Panel, type Run } from "./widget-ui";

const nullableMoney = (value: number | null) =>
  value === null ? "—" : money(value);

export function Outlook({
  report,
  run,
}: {
  report: DashboardReport;
  run: Run;
}) {
  const outlook = report.monthlyOutlook;
  return (
    <Panel
      id="outlook"
      note={monthText(outlook.asOf)}
      action={
        <ActionLink run={run} view="budgets">
          Budget
        </ActionLink>
      }
    >
      <dl className="pulse-summary" data-columns="3">
        <Metric
          label="Spent so far"
          detail={`Through ${dateText(outlook.asOf)}`}
        >
          {outlook.hasRecords ? money(outlook.actualSpending) : "—"}
        </Metric>
        <Metric
          label="Projected spending"
          detail={
            outlook.budgetTarget > 0
              ? `Target ${money(outlook.budgetTarget)}`
              : "No monthly target"
          }
        >
          {outlook.hasRecords ? money(outlook.projectedSpending) : "—"}
        </Metric>
        <Metric
          label="Projected net at pace"
          detail={
            outlook.hasRecords
              ? `Income at pace ${money(outlook.projectedIncome)}`
              : "No recorded activity"
          }
          tone={outlook.hasRecords ? outlook.projectedSurplus : undefined}
        >
          {outlook.hasRecords ? signedMoney(outlook.projectedSurplus) : "—"}
        </Metric>
      </dl>
      <SeriesKey
        series={[
          { label: "Recorded", color: "var(--dash-accent)" },
          { label: "Projected", color: "var(--dash-warning)", style: "dashed" },
          ...(outlook.budgetTarget > 0
            ? [
                {
                  label: "Budget target",
                  color: "var(--dash-muted)",
                  style: "dotted" as const,
                },
              ]
            : []),
        ]}
      />
      <Plot
        title="Recorded and projected spending this month"
        options={(palette) => paceChart(report, palette)}
      />
      <Disclosure label="Pace estimate and daily values">
        <p className="tw:mb-2">
          {outlook.method}. Bills and Cash Outlook use scheduled cash events.
          The estimate uses recorded month-to-date income and may change
          significantly when pay is recorded.
        </p>
        <ValuesTable
          columns={["Date", "Recorded", "Projected", "Budget target"]}
          rows={outlook.spendingPace.map((p) => [
            dateText(p.date),
            nullableMoney(p.actual),
            nullableMoney(p.projected),
            nullableMoney(p.target),
          ])}
        />
      </Disclosure>
    </Panel>
  );
}

const intervalLabel = (label: string) =>
  label.length === 7
    ? monthText(label)
    : label.length === 10
      ? dateText(label)
      : label;

export function Trend({
  report,
  compact,
}: {
  report: DashboardReport;
  compact: boolean;
}) {
  const latest = report.trend.at(-1);
  return (
    <Panel
      id="trend"
      note={latest && `Latest interval · ${intervalLabel(latest.label)}`}
    >
      {latest?.hasRecords && (
        <dl className="pulse-summary" data-columns="3">
          <Metric label="Income">{money(latest.income)}</Metric>
          <Metric label="Spending">{money(latest.spending)}</Metric>
          <Metric label="Net cash flow" tone={latest.income - latest.spending}>
            {signedMoney(latest.income - latest.spending)}
          </Metric>
        </dl>
      )}
      {latest && !latest.hasRecords && (
        <p className="tw:text-sm tw:text-subtle">
          No records in the latest interval
        </p>
      )}
      {!compact && (
        <SeriesKey
          series={[
            { label: "Income", color: "var(--dash-income)" },
            { label: "Spending", color: "var(--dash-spending)" },
          ]}
        />
      )}
      <Plot
        title="Income and spending by interval"
        options={(palette) => trendChart(report, palette)}
      />
      <Disclosure label="Income and spending by interval">
        <ValuesTable
          columns={["Period", "Income", "Spending", "Coverage"]}
          rows={report.trend.map((row) => [
            intervalLabel(row.label),
            row.hasRecords ? money(row.income) : "—",
            row.hasRecords ? money(row.spending) : "—",
            row.hasRecords ? "Recorded" : "No records",
          ])}
        />
      </Disclosure>
    </Panel>
  );
}
