import { Tabs } from "@base-ui/react/tabs";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { money, signedMoney } from "../../components/financial/format";
import { Button, buttonVariants } from "../../components/ui/button";

const periods = [
  ["1m", "1 month"],
  ["3m", "3 months"],
  ["6m", "6 months"],
  ["ytd", "Year to date"],
  ["1y", "1 year"],
  ["all", "All time"],
  ["reporting", "Reporting period"],
] as const;

type RecordSummary = {
  type?: string;
  balance: number;
  includeInOverview?: boolean;
  transactionBalanceAnchor?: unknown;
  institution?: string;
  lender?: string;
  maturityDate?: string;
  note?: string;
  reportedRemainingBalance?: { amount: number; date: string };
  reviewedPaymentHistory?: { paymentsRemaining: number };
  reviewedRealizedEvidence?: {
    method: string;
    rows: { id: string; symbol: string; date: string; gainCAD: number }[];
  };
};

type UploadSummary = {
  filename: string;
  kind: string;
  uploadedAt: string;
  through?: string;
};

type DetailData = {
  record: RecordSummary;
  history: { value: number }[];
  lastRecordedAt?: string;
  uploads?: UploadSummary[];
  holdings: {
    id: string;
    name: string;
    symbol?: string;
    assetType?: string;
    currentValue: number;
  }[];
  payoff?: {
    monthsToPayoff?: number;
    payoffDate?: string;
    estimateReason?: string;
    interestProjection?: {
      totalPaid: number;
      totalInterest: number;
      payoffDate: string;
      schedule: { amount: number }[];
    } | null;
  };
};

type DetailProps = {
  data: DetailData;
  loan: boolean;
  owner: string;
  accountType: string;
  period: string;
  tab: "overview" | "history";
  onTab: (tab: "overview" | "history") => void;
  onPeriod: (period: string) => void;
};

function shortDate(value: string) {
  return new Date(`${value}T12:00:00Z`).toLocaleDateString("en-CA", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function mountAccountDetailFrame(
  host: HTMLElement,
  header: HTMLElement,
  props: DetailProps & { onEdit: () => void; onConnection?: () => void },
) {
  const frame = createRoot(host);
  const controls = createRoot(header);
  flushSync(() => {
    frame.render(<DetailFrame {...props} />);
    controls.render(
      <>
        {props.onConnection && (
          <Button variant="outline" size="compact" onClick={props.onConnection}>
            IBKR settings
          </Button>
        )}
        <div id="accountImportMenu" />
        <div id="accountActivityFilters" />
        <Button
          id="editDetailAccount"
          variant="outline"
          size="compact"
          onClick={props.onEdit}
        >
          Edit {props.loan ? "loan" : "account"}
        </Button>
      </>,
    );
  });
  return {
    frame: () => frame.unmount(),
    controls: () => controls.unmount(),
  };
}

function DetailFrame({
  data,
  loan,
  owner,
  accountType,
  period,
  tab,
  onTab,
  onPeriod,
}: DetailProps) {
  const { record, history, lastRecordedAt, uploads, holdings, payoff } = data;
  const credit = record.type === "credit";
  const investment = record.type === "investment";
  const debt = loan || credit;
  const first = history[0]?.value || 0;
  const recent = history.at(-1)?.value || 0;
  const change =
    history.length > 1 ? Math.round((recent - first) * 100) / 100 : null;
  const percent =
    change !== null && first ? Math.abs((change / first) * 100) : null;
  const recorded = lastRecordedAt
    ? shortDate(lastRecordedAt.slice(0, 10))
    : "Not yet recorded";
  const periodLabel = periods.find(([value]) => value === period)?.[1];
  const latest = uploads?.[0];
  const tabClass = buttonVariants({ variant: "ghost", size: "compact" });

  return (
    <>
      <div className="card detail-balance">
        <div className="worth-heading">
          <div>
            <div className="eyebrow">
              {debt ? "AMOUNT OWED" : "CURRENT BALANCE"}
            </div>
            <strong className="wealth-number">{money(record.balance)}</strong>
            {change !== null && (
              <div className="detail-balance-change">
                <span
                  className={
                    (debt ? change <= 0 : change >= 0)
                      ? "delta-positive"
                      : "delta-negative"
                  }
                >
                  {change > 0 ? "+" : change < 0 ? "−" : ""}
                  {money(Math.abs(change))}
                  {percent !== null && ` (${percent.toFixed(1)}%)`}
                </span>
                <span>{periodLabel} change</span>
              </div>
            )}
            <p className="chart-caption">
              CAD ·{" "}
              {record.transactionBalanceAnchor
                ? "Calculated from posted transactions"
                : `Recorded ${recorded}`}
            </p>
          </div>
        </div>
        <Tabs.Root
          defaultValue={tab}
          onValueChange={(value) => {
            if (value === "overview" || value === "history") onTab(value);
          }}
        >
          <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
            <Tabs.List
              aria-label="Account overview or history"
              className="tw:inline-flex tw:gap-1"
            >
              <Tabs.Tab
                value="overview"
                className={`${tabClass} tw:data-active:bg-quiet! tw:data-active:text-primary`}
              >
                Overview
              </Tabs.Tab>
              <Tabs.Tab
                value="history"
                className={`${tabClass} tw:data-active:bg-quiet! tw:data-active:text-primary`}
              >
                History
              </Tabs.Tab>
            </Tabs.List>
            <label className="tw:ms-auto">
              <span className="tw:sr-only">Account chart period</span>
              <select
                id="detailPeriod"
                defaultValue={period}
                onChange={(event) => onPeriod(event.currentTarget.value)}
              >
                {periods
                  .filter(
                    ([value]) =>
                      value !== "reporting" ||
                      new URLSearchParams(location.search).has("from"),
                  )
                  .map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
              </select>
            </label>
          </div>
          <Tabs.Panel value="overview" keepMounted>
            <div id="detailOverviewPanel">
              <div id="detailBalanceChart" className="account-chart-host" />
            </div>
          </Tabs.Panel>
          <Tabs.Panel value="history" keepMounted>
            <div id="detailHistoryPanel" className="history-panel" />
          </Tabs.Panel>
        </Tabs.Root>
        {credit && <div id="detailCardCycles" className="pulse-dashboard-ui" />}
      </div>
      <div className="tw:grid tw:min-w-0 tw:grid-cols-1 tw:items-start tw:gap-5 tw:max-[701px]:gap-0 tw:min-[1201px]:grid-cols-[minmax(0,2.7fr)_minmax(260px,1fr)]">
        <div data-account-detail-main className="tw:min-w-0">
          {investment && (
            <section className="card">
              <div className="widget-head">
                <h3>Holdings</h3>
                <Button id="detailAddHolding" variant="outline" size="compact">
                  Add holding
                </Button>
              </div>
              {holdings.length ? (
                holdings.map((holding) => (
                  <div className="activity-row" key={holding.id}>
                    <span className="details">
                      <strong>{holding.name}</strong>
                      <small>
                        {holding.symbol || holding.assetType || "Holding"}
                      </small>
                    </span>
                    <strong>{money(holding.currentValue)}</strong>
                  </div>
                ))
              ) : (
                <div className="detail-empty">
                  <strong>No holdings added yet</strong>
                  <p className="muted">
                    The balance CSV contains account totals. Add individual
                    holdings to see the investments inside this account.
                  </p>
                </div>
              )}
            </section>
          )}
          <section className="card account-transaction-card">
            <div className="widget-head">
              <h3>Transactions</h3>
              <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-1.5">
                <Button
                  id="detailAddTransaction"
                  variant="outline"
                  size="compact"
                >
                  Add transaction
                </Button>
              </div>
            </div>
            <div
              id="detailTransactionTable"
              className="detail-transaction-scroll"
            />
            <p
              id="detailTransactionMessage"
              className="chart-caption"
              role="status"
            />
            <p
              id="accountActivityNotice"
              className="pulse-dashboard-ui tw:text-sm tw:text-positive tw:empty:hidden"
              role="status"
            />
          </section>
        </div>
        <aside className="tw:min-w-0 tw:max-[1201px]:contents">
          <section
            className="card account-filter-summary hidden tw:max-[1201px]:row-start-1"
            id="detailFilteredSummary"
          />
          {credit && (
            <>
              <div id="detailCreditDetails" className="pulse-dashboard-ui" />
              <div id="detailCardRewards" className="pulse-dashboard-ui" />
            </>
          )}
          <section className="card">
            <h3>Summary</h3>
            <dl className="account-metadata">
              <dt>Institution</dt>
              <dd>{record.institution || record.lender || "Not set"}</dd>
              <dt>Type</dt>
              <dd>{accountType}</dd>
              <dt>Owner</dt>
              <dd>{owner}</dd>
              <dt>Data source</dt>
              <dd>Manual / CSV</dd>
              <dt>Latest upload</dt>
              <dd>
                {latest ? (
                  <>
                    {latest.filename}
                    <small>
                      {latest.kind} ·{" "}
                      {new Date(latest.uploadedAt).toLocaleString("en-CA")}
                      {latest.through && ` · Records through ${latest.through}`}
                    </small>
                  </>
                ) : (
                  "No uploaded file for this account"
                )}
              </dd>
            </dl>
            <label className="overview-setting">
              <input
                id="detailOverviewToggle"
                type="checkbox"
                defaultChecked={record.includeInOverview !== false}
              />
              Include in overview charts
            </label>
            <p className="chart-caption">
              Hiding affects the overview totals and charts. The account and its
              history stay available here.
            </p>
          </section>
          {loan && (
            <section className="card">
              <h3>Payoff plan</h3>
              <p className="wealth-number">
                {record.maturityDate
                  ? shortDate(record.maturityDate)
                  : payoff?.monthsToPayoff
                    ? `${payoff.monthsToPayoff} months`
                    : "—"}
              </p>
              <p className="muted">
                {record.maturityDate
                  ? "Contract maturity"
                  : payoff?.payoffDate
                    ? `Estimated ${shortDate(payoff.payoffDate)}`
                    : payoff?.estimateReason}
              </p>
              {record.reportedRemainingBalance && (
                <dl className="tw:mt-2 tw:grid tw:gap-1 tw:text-sm">
                  <dt>Lender-reported remaining balance</dt>
                  <dd>
                    {money(record.reportedRemainingBalance.amount)} ·{" "}
                    {shortDate(record.reportedRemainingBalance.date)}
                  </dd>
                  <dd className="tw:text-subtle">
                    {record.reviewedPaymentHistory?.paymentsRemaining} scheduled
                    payments. The lender has yet to break out principal and
                    accrued interest.
                  </dd>
                </dl>
              )}
              {payoff?.interestProjection && (
                <div className="tw:mt-2 tw:grid tw:gap-1 tw:text-sm">
                  <p>
                    Estimated remaining payments{" "}
                    {money(payoff.interestProjection.totalPaid)}
                  </p>
                  <p>
                    Interest {money(payoff.interestProjection.totalInterest)} ·
                    final{" "}
                    {money(
                      payoff.interestProjection.schedule.at(-1)?.amount ?? 0,
                    )}
                  </p>
                  {record.maturityDate &&
                    payoff.interestProjection.payoffDate !==
                      record.maturityDate && (
                      <p className="tw:text-subtle">
                        Estimated payoff{" "}
                        {shortDate(payoff.interestProjection.payoffDate)}.
                        Confirm the final amount with your lender.
                      </p>
                    )}
                </div>
              )}
              <div
                id="detailLoanHistory"
                className="pulse-dashboard-ui tw:mt-3"
              />
              <Button id="detailPayoffPlan" variant="outline" size="compact">
                Manage in Payoff
              </Button>
            </section>
          )}
          {record.reviewedRealizedEvidence?.rows.length ? (
            <section className="card">
              <h3>Historical sale results</h3>
              <p className="tw:text-sm tw:text-subtle">
                {record.reviewedRealizedEvidence.method}
              </p>
              <details>
                <summary>View sale results</summary>
                <dl className="tw:grid tw:gap-2 tw:pt-2 tw:text-sm">
                  {record.reviewedRealizedEvidence.rows.map((row) => (
                    <div
                      key={row.id}
                      className="tw:flex tw:flex-wrap tw:justify-between tw:gap-x-3"
                    >
                      <dt>
                        {row.symbol} · {shortDate(row.date)}
                      </dt>
                      <dd>{signedMoney(row.gainCAD)}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            </section>
          ) : null}
          <section className="card">
            <h3>Notes</h3>
            <label className="tw:sr-only" htmlFor="detailNotes">
              Account notes
            </label>
            <textarea
              id="detailNotes"
              placeholder="What would you like to remember about this account?"
              defaultValue={record.note || ""}
            />
            <Button id="saveDetailNotes" variant="outline" size="compact">
              Save notes
            </Button>
            <p id="detailMsg" role="status" />
          </section>
        </aside>
      </div>
    </>
  );
}
