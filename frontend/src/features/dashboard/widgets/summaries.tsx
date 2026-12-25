import { useState } from "react";
import { valueHistoryChart } from "../../../components/charts/options";
import { Plot, ValuesTable } from "../../../components/charts/presentation";
import {
  Disclosure,
  Empty,
  Metric,
} from "../../../components/financial/display";
import {
  dateText,
  money,
  signedMoney,
} from "../../../components/financial/format";
import { Button } from "../../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../../components/ui/dialog";
import { FieldSelect } from "../../../components/ui/select";
import type { DashboardReport } from "../types";
import { WorthAttribution } from "./net-worth-attribution";
import { ActionLink, Panel, type Run } from "./widget-ui";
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
  return (
    <Panel id="overview" note={report.period.label}>
      <dl className="pulse-summary">
        <Metric label="Income">{money(report.income)}</Metric>
        <Metric label="Spending">{money(report.spending)}</Metric>
        <Metric label="Net savings" tone={report.net}>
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
  setAccount,
}: {
  report: DashboardReport;
  compact: boolean;
  run: Run;
  setPeriod: (period: string) => void;
  setAccount: (account: string) => void;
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
    attribution,
    account,
    accountOptions,
  } = report.netWorthSummary;
  const [growth, setGrowth] = useState(false);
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
      {change != null && (
        <div className="tw:mt-2 tw:text-sm">
          <strong
            className={`pulse-money ${change > 0 ? "tw:text-positive" : change < 0 ? "tw:text-negative" : ""}`}
          >
            {signedMoney(change)}
            {attribution.changePercent !== null &&
              ` (${attribution.changePercent > 0 ? "+" : ""}${attribution.changePercent}%)`}
          </strong>{" "}
          <span className="tw:text-subtle">recorded change</span>
        </div>
      )}
      <dl className="pulse-summary">
        <Metric label="Assets">{money(assets)}</Metric>
        <Metric label="Liabilities">{money(liabilities)}</Metric>
      </dl>
      <div className="pulse-widget-period">
        <FieldSelect
          label="Net worth account"
          compact
          value={
            accountOptions.some(({ value }) => value === account) ? account : ""
          }
          options={[{ value: "", label: "All accounts" }, ...accountOptions]}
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
      {history.length < 2 ? (
        <Empty>More balance observations are needed for a trend.</Empty>
      ) : (
        <>
          <Plot
            title="Net worth for the selected history period"
            options={(palette) =>
              valueHistoryChart(history, "Net worth", palette)
            }
          />
          {!compact && (
            <Disclosure label="Recorded net worth by date">
              <ValuesTable
                columns={["Date", "Net worth"]}
                rows={history.map((row) => [
                  dateText(row.date),
                  money(row.value),
                ])}
              />
            </Disclosure>
          )}
        </>
      )}
      {attribution.change !== null && (
        <Dialog open={growth} onOpenChange={setGrowth}>
          <Button variant="outline" onClick={() => setGrowth(true)}>
            Growth breakdown
          </Button>
          <DialogContent>
            <div className="tw:pr-8">
              <DialogTitle>Growth breakdown</DialogTitle>
              <DialogDescription>
                {attribution.openingDate && dateText(attribution.openingDate)} –{" "}
                {attribution.closingDate && dateText(attribution.closingDate)}
                {" · "}
                {signedMoney(attribution.change)}
              </DialogDescription>
            </div>
            <div className="tw:overflow-y-auto tw:pr-1">
              <WorthAttribution result={attribution} heading={false} />
            </div>
            <ActionLink run={run} view="accounts">
              Account reconciliation
            </ActionLink>
          </DialogContent>
        </Dialog>
      )}
      {attribution.shared?.adjustedClosing != null &&
        !!(
          attribution.shared.closing.payables ||
          attribution.shared.closing.receivables
        ) && (
          <p className="tw:mt-2 tw:text-xs tw:text-subtle">
            With shared balances{" "}
            <strong className="pulse-money">
              {money(attribution.shared.adjustedClosing)}
            </strong>
          </p>
        )}
      {!!(
        coverageChanged ||
        staleCount ||
        undatedCount ||
        attribution.investmentCoverage?.issues?.length
      ) && (
        <p className="tw:mt-2 tw:text-xs tw:text-subtle">
          {coverageChanged && "Account coverage changed. "}
          {staleCount > 0 &&
            `${staleCount} ${staleCount === 1 ? "balance" : "balances"} older than 14 days. `}
          {undatedCount > 0 &&
            `${undatedCount} ${undatedCount === 1 ? "balance lacks" : "balances lack"} a date. `}
          {!!attribution.investmentCoverage?.issues?.length &&
            "Investment evidence is incomplete. "}
          <ActionLink run={run} view="accounts">
            Review balances
          </ActionLink>
        </p>
      )}
    </Panel>
  );
}
