import { valueHistoryChart } from "../charts/options";
import { Plot, ValuesTable } from "../charts/presentation";
import { dateText, money, signedMoney } from "../reporting/format";
import type { DashboardReport } from "../types";
import {
  ActionLink,
  Disclosure,
  Empty,
  Metric,
  Panel,
  type Run,
} from "./widget-ui";
export function Overview({ report }: { report: DashboardReport }) {
  return (
    <Panel id="overview" note={report.period.label}>
      <dl className="pulse-summary">
        <Metric label="Income">{money(report.income)}</Metric>
        <Metric label="Spending">{money(report.spending)}</Metric>
        <Metric label="Net cash flow" tone={report.net}>
          {signedMoney(report.net)}
        </Metric>
        <Metric label="Savings rate" tone={report.net}>
          {report.income ? `${report.savingsRate}%` : "—"}
        </Metric>
      </dl>
      <Disclosure label="What’s included">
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
}: {
  report: DashboardReport;
  compact: boolean;
  run: Run;
  setPeriod: (period: string) => void;
}) {
  const {
    value,
    assets,
    liabilities,
    period,
    latestValuation,
    staleCount,
    undatedCount,
    change,
    history,
    accountCoverage,
  } = report.netWorthSummary;
  const coverageChanged =
    accountCoverage.added > 0 || accountCoverage.removed > 0;
  return (
    <Panel
      id="networth"
      action={
        <ActionLink run={run} view="accounts">
          Accounts
        </ActionLink>
      }
    >
      <p className="pulse-amount pulse-money pulse-headline">{money(value)}</p>
      <p className="tw:mt-1 tw:text-xs tw:text-subtle">
        Latest recorded position
        {latestValuation &&
          ` · newest observation ${dateText(latestValuation)}`}
      </p>
      <dl className="pulse-summary">
        <Metric label="Assets">{money(assets)}</Metric>
        <Metric label="Liabilities">{money(liabilities)}</Metric>
      </dl>
      {!!(staleCount || undatedCount) && (
        <p className="tw:text-xs tw:text-subtle">
          {staleCount > 0 && `${staleCount} older than 14 days`}
          {staleCount > 0 && undatedCount > 0 && " · "}
          {undatedCount > 0 && `${undatedCount} without an observation date`}
        </p>
      )}
      <label className="pulse-widget-period">
        Net worth history
        <select
          className="pulse-field"
          value={period}
          onChange={(event) => setPeriod(event.target.value)}
        >
          {Object.entries({
            "1m": "1M",
            "3m": "3M",
            "6m": "6M",
            ytd: "YTD",
            "1y": "1Y",
            all: "All",
          }).map(([value, label]) => (
            <option value={value} key={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {change != null && (
        <div className="tw:mt-2 tw:text-sm">
          <strong className="pulse-money">{signedMoney(change)}</strong>{" "}
          <span className="tw:text-subtle">
            {coverageChanged
              ? "recorded change"
              : "change in recorded balances"}
          </span>
          {coverageChanged && (
            <p className="tw:mt-1 tw:text-xs tw:text-subtle">
              Account coverage changed in this period.{" "}
              {accountCoverage.added > 0
                ? `${accountCoverage.added} newly included.`
                : ""}{" "}
              {accountCoverage.removed > 0
                ? `${accountCoverage.removed} left the history.`
                : ""}
            </p>
          )}
        </div>
      )}
      {history.length < 2 ? (
        <Empty>More balance observations are needed for a trend.</Empty>
      ) : (
        !compact && (
          <>
            <Plot
              title="Net worth for the selected history period"
              options={(palette) =>
                valueHistoryChart(history, "Net worth", palette)
              }
            />
            <Disclosure label="Recorded net worth by date">
              <ValuesTable
                columns={["Date", "Net worth"]}
                rows={history.map((row) => [
                  dateText(row.date),
                  money(row.value),
                ])}
              />
            </Disclosure>
          </>
        )
      )}
    </Panel>
  );
}
