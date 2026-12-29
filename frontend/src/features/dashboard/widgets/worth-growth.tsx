import { ChartNoAxesCombined, Wallet } from "lucide-react";
import { accountPath } from "../../../app/shell/routes";
import {
  dateText,
  money,
  signedMoney,
} from "../../../components/financial/format";
import type { DashboardReport, WorthGrowth } from "../types";

type Summary = DashboardReport["netWorthSummary"];

function explanation({ savings, investment, partial }: WorthGrowth) {
  const saved =
    savings < 0
      ? `You spent ${money(-savings)} more than you earned`
      : savings > 0
        ? `You saved ${money(savings)}`
        : "You broke even";
  if (investment === null) return `${saved}. Investment return is unavailable.`;
  const subject = partial ? "Tracked investments" : "Investments";
  const result =
    investment < 0
      ? `lost ${money(-investment)}`
      : investment > 0
        ? `gained ${money(investment)}`
        : "broke even";
  return `${saved}. ${subject} ${result}.`;
}

function comparison(current: WorthGrowth, prior: WorthGrowth) {
  const change = (value: number, previous: number, label: string) => {
    const cents = Math.round(value * 100) - Math.round(previous * 100);
    return cents
      ? `${label} ${money(Math.abs(cents) / 100)} ${cents > 0 ? "more" : "less"}`
      : "";
  };
  const comparisons = [
    change(current.income, prior.income, "Earned"),
    change(current.expenses, prior.expenses, "Spent"),
    change(current.savings, prior.savings, "Saved"),
  ];
  if (
    !current.partial &&
    !prior.partial &&
    current.investment !== null &&
    prior.investment !== null
  ) {
    const delta =
      Math.round(current.investment * 100) - Math.round(prior.investment * 100);
    if (delta)
      comparisons.push(
        `Return ${delta > 0 ? "up" : "down"} ${money(Math.abs(delta) / 100)}`,
      );
  }
  return (
    comparisons.filter(Boolean).join(" · ") ||
    "No change in the comparable figures."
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
    <section className="tw:min-w-0 tw:rounded-xl tw:bg-primary/5 tw:p-3">
      <h3 className="tw:m-0 tw:flex tw:items-center tw:gap-1.5 tw:text-sm tw:font-semibold">
        {title === "Savings" ? (
          <Wallet size={16} aria-hidden />
        ) : (
          <ChartNoAxesCombined size={16} aria-hidden />
        )}
        {title}
      </h3>
      <dl className="tw:mt-1 tw:grid tw:gap-1 tw:tabular-nums">
        <div className="tw:flex tw:flex-wrap tw:items-baseline tw:justify-between tw:gap-x-2">
          <dt>{label}</dt>
          <dd
            className={`tw:m-0 tw:text-right tw:text-xl tw:font-semibold tw:whitespace-nowrap ${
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

export function Growth({ summary }: { summary: Summary }) {
  const { previous, attribution, staleCount, undatedCount } = summary;
  const { growth, unexplained, change } = attribution;
  const components = new Map<string, number>();
  const labels: Record<string, string> = {
    boundary: "Transfers in and out",
    revaluation: "Asset values and accruals",
    sharedFunding: "Shared purchases",
    sharedSettlement: "Shared payments",
    balanceAdjustment: "Balance corrections",
    coverage: "Account coverage",
    principal: "Debt principal",
    internal: "Internal movements",
  };
  for (const row of attribution.rows) {
    if (
      [
        "employment",
        "otherIncome",
        "cashback",
        "expenses",
        "fees",
        "realized",
        "unrealized",
        "dividends",
        "interest",
        "fx",
      ].includes(row.kind)
    )
      continue;
    const label = labels[row.kind] || row.label;
    components.set(
      label,
      (components.get(label) || 0) + Math.round(row.amount * 100),
    );
  }
  const signed = (value?: number | null) =>
    value == null ? "—" : signedMoney(value);
  return (
    <section
      aria-label="Growth breakdown"
      data-worth-growth
      className="tw:grid tw:min-w-0 tw:content-start tw:gap-3 tw:text-sm"
    >
      <p className="tw:m-0 tw:font-medium tw:leading-5">
        {growth && change !== null
          ? explanation(growth)
          : "Add opening and closing balances to explain this period."}
      </p>
      <div className="tw:grid tw:gap-3 tw:@min-[40rem]:grid-cols-2">
        <Metrics
          title="Savings"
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
        {growth && components.size > 0 && (
          <div className="tw:flex tw:flex-wrap tw:gap-x-3 tw:gap-y-0.5 tw:tabular-nums">
            {Array.from(
              components,
              ([label, cents]) =>
                cents !== 0 && (
                  <span key={label}>
                    {label}{" "}
                    <strong className="tw:whitespace-nowrap">
                      {signedMoney(cents / 100)}
                    </strong>
                  </span>
                ),
            )}
          </div>
        )}
        {summary.account && (
          <a className="pulse-context-link" href={accountPath(summary.account)}>
            {
              summary.accountOptions.find(
                (option) => option.value === summary.account,
              )?.label
            }
          </a>
        )}
        {unexplained ? (
          <p className="tw:font-medium tw:text-(--finance-warning)">
            Unexplained {signedMoney(unexplained)} · Check Accounts
          </p>
        ) : null}
        {!unexplained && (staleCount || undatedCount) ? (
          <p className="tw:text-subtle">Check balance dates in Accounts</p>
        ) : null}
        {growth && previous ? (
          <div className="tw:border-t tw:border-line tw:pt-2">
            <p className="tw:text-subtle">
              Compared with {dateText(previous.start)} –{" "}
              {dateText(previous.end)}
            </p>
            <p>{comparison(growth, previous.growth)}</p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
