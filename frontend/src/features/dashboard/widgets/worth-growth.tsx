import { ChevronRight } from "lucide-react";

import {
  dateText,
  money,
  signedMoney,
} from "../../../components/financial/format";
import type { DashboardReport, WorthGrowth } from "../types";

type Summary = DashboardReport["netWorthSummary"];

function comparison(current: WorthGrowth, prior: WorthGrowth) {
  const items: [string, number, number][] = [
    ["Income", current.income, prior.income],
    ["Spending", current.expenses, prior.expenses],
    ["Savings", current.savings, prior.savings],
  ];
  if (
    !current.partial &&
    !prior.partial &&
    current.investment !== null &&
    prior.investment !== null
  )
    items.push(["Return", current.investment, prior.investment]);
  return (
    <div className="tw:grid tw:grid-cols-3 tw:@max-[17rem]:grid-cols-2 tw:gap-2 tw:tabular-nums">
      {items.map(([label, value, previous]) => (
        <div key={label} className="tw:grid tw:gap-0.5">
          <span className="tw:text-subtle">{label}</span>
          <strong className="tw:whitespace-nowrap">
            {signedMoney(
              (Math.round(value * 100) - Math.round(previous * 100)) / 100,
            )}
          </strong>
        </div>
      ))}
    </div>
  );
}

function Metrics({
  title,
  total,
  label,
  rows,
}: {
  title: string;
  total: number | null;
  label: string;
  rows: [string, string][];
}) {
  return (
    <section className="tw:min-w-0 tw:rounded-lg tw:bg-primary/5 tw:p-2 tw:@min-[26rem]:p-3">
      <h3 className="tw:m-0 tw:flex tw:items-center tw:gap-1.5 tw:text-sm tw:font-semibold">
        {title}
      </h3>
      <dl className="tw:mt-1 tw:grid tw:gap-1 tw:tabular-nums">
        <div className="tw:flex tw:flex-wrap tw:items-baseline tw:justify-between tw:gap-x-2">
          <dt>{label}</dt>
          <dd
            className={`tw:m-0 tw:text-right tw:text-lg tw:@min-[26rem]:text-xl tw:font-semibold tw:whitespace-nowrap ${
              total === null
                ? "tw:text-(--finance-warning)"
                : total < 0
                  ? "tw:text-negative"
                  : total > 0
                    ? "tw:text-positive"
                    : ""
            }`}
          >
            {total === null ? "Unavailable" : signedMoney(total)}
          </dd>
        </div>
        {rows.map(([name, value]) => (
          <div
            key={name}
            className="tw:flex tw:items-baseline tw:justify-between tw:gap-2"
          >
            <dt className="tw:text-subtle">{name}</dt>
            <dd className="tw:m-0 tw:text-right tw:font-medium tw:whitespace-nowrap">
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function Growth({
  summary,
  reporting,
}: {
  summary: Summary;
  reporting: DashboardReport["period"];
}) {
  const { previous, attribution, staleCount, undatedCount } = summary;
  const { growth, unexplained, change, movementDetails } = attribution;
  const loans = movementDetails?.excludedLoans ?? 0;
  const earlier = movementDetails?.earlierExpenses ?? 0;
  const query = new URLSearchParams({
    period: summary.period,
    evidence: "movements",
  });
  if (summary.account) query.set("account", summary.account);
  if (summary.period === "reporting") {
    query.set("from", reporting.start);
    query.set("to", reporting.end);
  }
  const signed = (value?: number | null) =>
    value == null ? "—" : signedMoney(value);
  return (
    <section
      aria-label="Growth breakdown"
      data-worth-growth
      className="tw:grid tw:min-w-0 tw:content-start tw:gap-3 tw:text-sm"
    >
      {(!growth || change === null) && (
        <p className="tw:m-0 tw:font-medium tw:leading-5">
          Add opening and closing balances to explain this period.
        </p>
      )}
      <div className="tw:grid tw:gap-3 tw:@min-[40rem]:grid-cols-2">
        <Metrics
          title={loans || earlier ? "Before other movements" : "Savings"}
          label="Net savings"
          total={growth?.savings ?? null}
          rows={[
            ["Income", growth ? money(growth.income) : "—"],
            ["Net expenses", growth ? money(growth.expenses) : "—"],
            ["Savings rate", growth?.rate == null ? "—" : `${growth.rate}%`],
          ]}
        />
        <Metrics
          title="Investments"
          label={growth?.partial ? "Partial return" : "Total return"}
          total={growth?.investment ?? null}
          rows={[
            ["Realized gain or loss", signed(growth?.realized)],
            ["Unrealized change", signed(growth?.unrealized)],
            ["Dividends and interest", signed(growth?.yield)],
            ["Currency movement", signed(growth?.fx)],
          ]}
        />
      </div>
      <div className="tw:grid tw:gap-1 tw:text-xs tw:leading-5">
        {growth && (
          <a
            className="pulse-context-link tw:flex tw:items-center tw:gap-2 tw:min-h-10 tw:text-sm tw:tabular-nums"
            href={`/accounts?${query}`}
          >
            Other movements
            <strong className="tw:ms-auto tw:whitespace-nowrap">
              {signedMoney(growth.other)}
            </strong>
            <ChevronRight size={16} aria-hidden />
          </a>
        )}
        {(loans !== 0 || earlier !== 0) && growth && (
          <div className="tw:flex tw:flex-wrap tw:gap-x-3 tw:gap-y-1 tw:tabular-nums tw:text-subtle">
            {loans !== 0 && (
              <span>
                Loan payments{" "}
                <strong className="tw:whitespace-nowrap tw:text-ink">
                  {signedMoney(loans)}
                </strong>
              </span>
            )}
            {earlier !== 0 && (
              <span>
                Earlier expenses{" "}
                <strong className="tw:whitespace-nowrap tw:text-ink">
                  {signedMoney(earlier)}
                </strong>
              </span>
            )}
            <span>
              Rest{" "}
              <strong className="tw:whitespace-nowrap tw:text-ink">
                {signedMoney(
                  (Math.round(growth.other * 100) -
                    Math.round(loans * 100) -
                    Math.round(earlier * 100)) /
                    100,
                )}
              </strong>
            </span>
          </div>
        )}
        {!!unexplained && (
          <a
            className="pulse-context-link tw:font-medium tw:text-(--finance-warning)"
            href={`/accounts?${query}`}
          >
            Unexplained {signedMoney(unexplained)} · Check Accounts
          </a>
        )}
        {!unexplained && (staleCount || undatedCount) ? (
          <p className="tw:text-subtle">Check balance dates in Accounts</p>
        ) : null}
        {growth && previous ? (
          <div className="tw:grid tw:gap-1">
            <p className="tw:text-subtle">
              Compared with {dateText(previous.start)} –{" "}
              {dateText(previous.end)}
            </p>
            {comparison(growth, previous.growth)}
          </div>
        ) : null}
      </div>
    </section>
  );
}
