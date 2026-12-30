import { accountPath } from "../../../app/shell/routes";
import { valueHistoryChart } from "../../../components/charts/options";
import { Plot, ValuesTable } from "../../../components/charts/presentation";
import { Disclosure, Metric } from "../../../components/financial/display";
import {
  dateText,
  money,
  signedMoney,
} from "../../../components/financial/format";
import { FieldSelect } from "../../../components/ui/select";
import type { DashboardReport } from "../types";
import { ActionLink, Panel, type Run } from "./widget-ui";
import { Growth } from "./worth-growth";
export const historyPeriods = [
  { value: "1m", label: "1M" },
  { value: "3m", label: "3M" },
  { value: "6m", label: "6M" },
  { value: "ytd", label: "YTD" },
  { value: "1y", label: "1Y" },
  { value: "all", label: "All" },
  { value: "reporting", label: "Reporting period" },
];

export function Overview({ report }: { report: DashboardReport }) {
  const { attribution, account } = report.netWorthSummary;
  const sameDates =
    attribution.openingDate &&
    attribution.closingDate === report.period.end &&
    Date.parse(report.period.start) - Date.parse(attribution.openingDate) ===
      86400000;
  const growth = sameDates && !account ? attribution.growth : undefined;
  return (
    <Panel id="overview" note={report.period.label}>
      <dl className="pulse-summary">
        <Metric label="Income">{money(report.income)}</Metric>
        <Metric label="Spending">{money(report.spending)}</Metric>
        <Metric label="Net savings" tone={report.net}>
          {signedMoney(report.net)}
        </Metric>
        <Metric label="Savings rate" tone={report.net}>
          {report.income > 0 ? `${report.savingsRate}%` : "—"}
        </Metric>
      </dl>
      <p className="tw:text-xs tw:text-subtle">
        {growth
          ? `Net worth savings ${signedMoney(growth.savings)} · Difference ${signedMoney(growth.savings - report.net)}`
          : "Posted activity includes loan payments. Net worth separates debt and investment income."}
      </p>
      <Disclosure label="What’s included">
        {growth && (
          <p>
            Net worth income {money(growth.income)} · Expenses{" "}
            {money(growth.expenses)}. Loan payments outside the selected
            accounts, investment income and reimbursements for prior months can
            change this comparison.
          </p>
        )}
        <p>
          {report.count} transactions · {report.transfersExcluded} transfers and
          card payments excluded
        </p>
        {!!report.transfersMoved && (
          <p>Transfers moved {money(report.transfersMoved)}</p>
        )}
        {report.partnerBalances.map(({ debtor, creditor, amount }) => (
          <p key={`${debtor}/${creditor}`}>
            {debtor} owes {creditor} {money(amount)}
          </p>
        ))}
      </Disclosure>
    </Panel>
  );
}

export function Worth({
  report,
  compact,
  run,
  setPeriod,
  setAccount,
}: {
  report: DashboardReport;
  compact: boolean;
  run: Run;
  setPeriod: (period: string) => void;
  setAccount: (account: string) => void;
}) {
  const summary = report.netWorthSummary;
  const {
    value,
    assets,
    liabilities,
    period,
    account,
    accountOptions,
    history,
    attribution,
  } = summary;
  const change = attribution.change;
  return (
    <Panel
      id="networth"
      action={
        account ? (
          <a
            className="pulse-context-link"
            href={accountPath(account, period, report.period)}
          >
            Account details
          </a>
        ) : (
          <ActionLink run={run} view="accounts">
            Account details
          </ActionLink>
        )
      }
    >
      <div className="tw:grid tw:gap-4 tw:@min-[52rem]:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        <div className="tw:min-w-0">
          <div className="tw:grid tw:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] tw:gap-2">
            <FieldSelect
              label="Net worth account"
              compact
              value={
                accountOptions.some((option) => option.value === account)
                  ? account
                  : ""
              }
              options={[
                { value: "", label: "All accounts" },
                ...accountOptions,
              ]}
              onChange={setAccount}
            />
            <FieldSelect
              label="Net worth history"
              compact
              options={historyPeriods}
              value={period}
              onChange={setPeriod}
            />
          </div>
          <p className="pulse-amount pulse-money pulse-headline tw:mt-3 tw:overflow-x-auto">
            {money(value)}
          </p>
          <div className="tw:mt-2 tw:text-sm tw:tabular-nums">
            <strong
              className={
                change && change > 0
                  ? "tw:text-positive"
                  : change && change < 0
                    ? "tw:text-negative"
                    : ""
              }
            >
              {change !== null ? signedMoney(change) : "Change unavailable"}
              {attribution.changePercent !== null &&
                ` (${attribution.changePercent > 0 ? "+" : ""}${attribution.changePercent}%)`}
            </strong>
            <div className="tw:text-xs tw:text-subtle">
              {attribution.openingDate && attribution.closingDate
                ? `${dateText(attribution.openingDate)} – ${dateText(attribution.closingDate)}`
                : "Opening balance needed"}
            </div>
          </div>
          <dl className="pulse-summary tw:@max-[21rem]:grid-cols-1">
            <Metric label="Assets">{money(assets)}</Metric>
            <Metric label="Liabilities">{money(liabilities)}</Metric>
          </dl>
          {history.length < 2 ? (
            <p className="pulse-chart tw:grid tw:place-items-center tw:text-sm tw:text-subtle">
              More balance observations needed for a trend.
            </p>
          ) : (
            <Plot
              title="Net worth for the selected history period"
              options={(palette) =>
                valueHistoryChart(history, "Net worth", palette)
              }
            />
          )}
          {!compact && (
            <div className="tw:overflow-y-auto tw:max-h-24">
              <Disclosure label="Recorded net worth by date">
                <ValuesTable
                  columns={["Date", "Net worth"]}
                  rows={history.map((row) => [
                    dateText(row.date),
                    money(row.value),
                  ])}
                />
              </Disclosure>
            </div>
          )}
        </div>
        <Growth summary={summary} reporting={report.period} />
      </div>
    </Panel>
  );
}
