import {
  Plot,
  SeriesKey,
  ValuesTable,
} from "../../../components/charts/presentation";
import { Disclosure, Metric } from "../../../components/financial/display";
import {
  dateText,
  money,
  monthText,
  signedMoney,
} from "../../../components/financial/format";
import { FieldSelect } from "../../../components/ui/select";
import { paceChart, trendChart } from "../charts/options";
import type { DashboardReport } from "../types";
import { ActionLink, Panel, type Run } from "./widget-ui";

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
          label="Daily-pace estimate"
          detail={
            outlook.budgetTarget > 0
              ? `Target ${money(outlook.budgetTarget)}`
              : "No monthly target"
          }
        >
          {outlook.hasRecords ? money(outlook.projectedSpending) : "—"}
        </Metric>
        <Metric label="Recorded income">
          {outlook.hasRecords ? money(outlook.actualIncome) : "—"}
        </Metric>
      </dl>
      <SeriesKey
        series={[
          { label: "Recorded", color: "var(--dash-accent)" },
          {
            label: "Spending at pace",
            color: "var(--dash-warning)",
            style: "dashed",
          },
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
          {outlook.method}. It spreads recorded spending, including fixed and
          non-monthly expenses, across elapsed calendar days. Upcoming bills,
          payroll and seasonal timing are excluded from the estimate.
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
  grouping,
  setGrouping,
}: {
  report: DashboardReport;
  compact: boolean;
  grouping: string;
  setGrouping: (grouping: string) => void;
}) {
  const latest = report.trend.findLast((row) => row.hasRecords);
  return (
    <Panel
      id="trend"
      note={report.period.label}
      action={
        <FieldSelect
          label="Group income and spending by"
          compact
          value={report.trendGroupings.includes(grouping) ? grouping : "auto"}
          options={report.trendGroupings.map((option) => ({
            value: option,
            label:
              option === "auto"
                ? `Auto · ${report.trendGrouping}`
                : option[0].toUpperCase() + option.slice(1),
          }))}
          onChange={setGrouping}
        />
      }
    >
      <dl className="pulse-summary" data-columns="3">
        <Metric label="Income">{money(report.income)}</Metric>
        <Metric label={report.spending < 0 ? "Net recovery" : "Net spending"}>
          {money(Math.abs(report.spending))}
        </Metric>
        <Metric label="Income less spending" tone={report.net}>
          {signedMoney(report.net)}
        </Metric>
      </dl>
      {report.movements && (
        <div className="tw:flex tw:flex-wrap tw:gap-x-3 tw:text-xs tw:text-subtle">
          <span>Including transfers</span>
          <span>
            In{" "}
            <strong className="tw:whitespace-nowrap tw:text-ink">
              {money(report.movements.incoming)}
            </strong>
          </span>
          <span>
            Out{" "}
            <strong className="tw:whitespace-nowrap tw:text-ink">
              {money(report.movements.outgoing)}
            </strong>
          </span>
        </div>
      )}
      {report.movements && <MovementDetails amounts={report.movements} />}
      {!latest && (
        <p className="tw:text-sm tw:text-subtle">
          No recorded activity in this reporting period
        </p>
      )}
      {!compact && (
        <SeriesKey
          series={[
            { label: "Income", color: "var(--dash-income)" },
            { label: "Net spending", color: "var(--dash-spending)" },
          ]}
        />
      )}
      <Plot
        title="Income and spending by interval"
        options={(palette) => trendChart(report, palette)}
      />
      <Disclosure label="Income and spending by interval">
        <ValuesTable
          columns={[
            "Period",
            "Income",
            "Net spending",
            "Expense credits",
            "Coverage",
          ]}
          rows={report.trend.map((row) => [
            row.start === row.end
              ? intervalLabel(row.start)
              : `${dateText(row.start)} – ${dateText(row.end)}`,
            row.hasRecords ? money(row.income) : "—",
            row.hasRecords ? money(row.spending) : "—",
            row.hasRecords ? money(row.expenseRefunds ?? 0) : "—",
            row.hasRecords
              ? row.partial
                ? "Recorded · partial interval"
                : "Recorded"
              : "No records",
          ])}
        />
      </Disclosure>
    </Panel>
  );
}

function MovementDetails({
  amounts: a,
}: {
  amounts: NonNullable<DashboardReport["movements"]>;
}) {
  const rows = [
    ["Incoming", a.incoming],
    ["Outgoing", -a.outgoing],
    ["Net movement", a.incoming - a.outgoing],
    ["Gross spending", a.grossSpending],
    ["Merchant refunds", a.refunds],
    ["Insurance reimbursements", a.insurance],
    ["Other expense credits", a.otherCredits],
    ["Shared payments received", a.sharedReceived],
    ["Shared payments sent", a.sharedSent],
    ["Of which unapplied advances", a.advances],
    ["Other transfers in", a.internalIn],
    ["Other transfers out", a.internalOut],
    ["Credit card payments", a.cardPayments],
    ["Investment transfers in", a.investmentIn],
    ["Investment transfers out", a.investmentOut],
  ] as const;
  return (
    <Disclosure label="Transfer and credit details">
      <p className="tw:my-2">
        Recorded ledger entries include card activity and both sides of
        transfers. Credits reduce spending. Shared payments and transfers are
        excluded from savings.
      </p>
      <dl className="tw:my-2 tw:grid tw:gap-1">
        {rows.map(
          ([label, value], index) =>
            (index < 4 || value !== 0) && (
              <div
                key={label}
                className="tw:flex tw:flex-wrap tw:justify-between tw:gap-2"
              >
                <dt>{label}</dt>
                <dd className="tw:m-0 pulse-money">{money(value)}</dd>
              </div>
            ),
        )}
      </dl>
    </Disclosure>
  );
}
