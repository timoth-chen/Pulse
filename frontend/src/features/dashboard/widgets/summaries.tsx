import { worthChart } from "../charts/options";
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
}: {
  report: DashboardReport;
  compact: boolean;
  run: Run;
}) {
  const { value, change, history, accountCoverage } = report.netWorthSummary;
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
        Latest recorded balances · 30-day history
      </p>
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
              title="Net worth over the last 30 days"
              options={(palette) => worthChart(report, palette)}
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
