import { ArrowDownLeft, ArrowUpRight, ChartNoAxesCombined } from "lucide-react";
import { CategoryLabel } from "../../../components/ui/financial-identity";
import { dateText, money, signedMoney } from "../reporting/format";
import type { NetWorthAttribution } from "../types";
import { Disclosure, Metric } from "./widget-ui";

export function WorthAttribution({ result }: { result: NetWorthAttribution }) {
  function total(kind: string) {
    return (
      result.rows
        .filter((row) => row.kind === kind)
        .reduce((sum, row) => sum + Math.round(row.amount * 100), 0) / 100
    );
  }
  const coverage = result.investmentCoverage;
  const income = total("employment") + total("otherIncome") + total("cashback");
  const investmentIncome = total("dividends") + total("interest");
  const expenses =
    (Math.round(total("expenses") * 100) + Math.round(total("fees") * 100)) /
    100;
  const shared = result.shared;
  function investmentValue(kind: "realized" | "unrealized") {
    if (!coverage?.[kind])
      return kind === "realized" ? "Activity needed" : "Valuations needed";
    return `${signedMoney(total(kind))}${coverage[kind] < coverage.accounts ? " · partial" : ""}`;
  }
  return (
    <div className="tw:grid tw:gap-2 tw:mt-3">
      {result.change !== null && (
        <section className="tw:grid tw:gap-2" aria-label="Growth breakdown">
          <h3 className="tw:m-0 tw:text-sm tw:font-semibold tw:flex tw:items-center tw:gap-2">
            <ChartNoAxesCombined
              className="tw:size-4 tw:text-primary"
              aria-hidden="true"
            />
            Growth breakdown
          </h3>
          <dl className="pulse-summary">
            <Metric label="Net savings" tone={income + expenses}>
              {signedMoney(income + expenses)}
            </Metric>
            <Metric label="Income" tone={income}>
              {signedMoney(income)}
            </Metric>
            <Metric
              label={expenses > 0 ? "Net expense credits" : "Expenses and fees"}
              tone={expenses}
            >
              {signedMoney(expenses)}
            </Metric>
            {investmentIncome !== 0 && (
              <Metric label="Dividends and interest" tone={investmentIncome}>
                {signedMoney(investmentIncome)}
              </Metric>
            )}
            {!!coverage?.accounts && (
              <>
                <Metric label="Realized gain or loss" tone={total("realized")}>
                  {investmentValue("realized")}
                </Metric>
                <Metric label="Unrealized change" tone={total("unrealized")}>
                  {investmentValue("unrealized")}
                </Metric>
              </>
            )}
          </dl>
          {!!coverage?.issues?.length && (
            <p className="tw:m-0 tw:text-xs tw:text-subtle">
              {coverage.issues.includes("activity") &&
                "Some investment accounts lack a complete activity history. "}
              {coverage.issues.includes("stale") &&
                "Some valuation histories need rebuilding. "}
              {coverage.issues.includes("valuations") &&
                "Some opening or closing holdings lack verified prices. "}
              {(coverage.issues.includes("basis") ||
                coverage.issues.includes("history")) &&
                "Some investment activity needs review."}
            </p>
          )}
        </section>
      )}
      {shared?.adjustedClosing != null &&
        (shared.closing.payables > 0 ||
          shared.closing.receivables > 0 ||
          Boolean(shared.opening?.payables || shared.opening?.receivables)) && (
          <Disclosure
            label={`With shared balances · ${money(shared.adjustedClosing)}`}
          >
            <p className="tw:text-xs tw:text-subtle">
              Includes eligible amounts owed at the period close. Available cash
              is tracked in Cash Outlook.
            </p>
            <dl className="pulse-summary">
              <Metric
                label="Money owed to you"
                tone={shared.closing.receivables}
              >
                <ArrowDownLeft
                  className="tw:inline tw:size-4"
                  aria-hidden="true"
                />{" "}
                {money(shared.closing.receivables)}
              </Metric>
              <Metric label="Money you owe" tone={-shared.closing.payables}>
                <ArrowUpRight
                  className="tw:inline tw:size-4"
                  aria-hidden="true"
                />{" "}
                {money(shared.closing.payables)}
              </Metric>
              {shared.change !== null && (
                <Metric label="Adjusted change" tone={shared.change}>
                  {signedMoney(shared.change)}
                </Metric>
              )}
            </dl>
          </Disclosure>
        )}
      <Disclosure label="What changed net worth">
        {result.opening !== null && result.closing !== null && (
          <>
            <dl className="pulse-summary">
              <Metric
                label={
                  result.openingDate
                    ? `Opening · ${dateText(result.openingDate)}`
                    : "Opening"
                }
              >
                {money(result.opening)}
              </Metric>
              <Metric
                label={
                  result.closingDate
                    ? `Closing · ${dateText(result.closingDate)}`
                    : "Closing"
                }
              >
                {money(result.closing)}
              </Metric>
              <Metric label="Unexplained change" tone={result.unexplained ?? 0}>
                {signedMoney(result.unexplained ?? 0)}
              </Metric>
            </dl>
            <ul className="tw:list-none tw:p-0 tw:divide-y tw:divide-border">
              {result.rows.map((row) => (
                <li key={row.id} className="tw:py-2">
                  <div className="tw:flex tw:justify-between tw:gap-3">
                    {row.categoryIdentity ? (
                      <CategoryLabel {...row.categoryIdentity} />
                    ) : (
                      <span>{row.label}</span>
                    )}
                    <strong className="pulse-money">
                      {signedMoney(row.amount)}
                    </strong>
                  </div>
                  <Disclosure
                    label={`${row.label} sources · ${row.sourceCount}`}
                  >
                    <ul>
                      {row.sources.map((source) => (
                        <li key={source.id}>
                          {source.transactionId ? (
                            <a
                              className="pulse-context-link"
                              href={`/transactions/${encodeURIComponent(source.transactionId)}`}
                            >
                              {source.name}
                            </a>
                          ) : source.account ? (
                            <a
                              className="pulse-context-link"
                              href={`/accounts/${source.account.startsWith("loan:") ? "loans/" : ""}${encodeURIComponent(source.account.split(":")[1])}`}
                            >
                              {source.name}
                            </a>
                          ) : (
                            source.name
                          )}{" "}
                          · {dateText(source.date)}
                        </li>
                      ))}
                    </ul>
                    {row.sourceCount > row.sources.length && (
                      <p>
                        {row.sources.length} of {row.sourceCount} sources shown.
                      </p>
                    )}
                  </Disclosure>
                </li>
              ))}
            </ul>
          </>
        )}
        {result.warnings.map((warning) => (
          <p key={warning} className="tw:text-sm tw:text-subtle">
            {warning}
          </p>
        ))}
      </Disclosure>
    </div>
  );
}
