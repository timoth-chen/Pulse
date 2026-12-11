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
  const income =
    ["employment", "otherIncome", "dividends", "interest", "cashback"].reduce(
      (sum, kind) => sum + Math.round(total(kind) * 100),
      0,
    ) / 100;
  const expenses =
    (Math.round(total("expenses") * 100) + Math.round(total("fees") * 100)) /
    100;
  return (
    <div className="tw:grid tw:gap-2 tw:mt-3">
      {result.change !== null && (
        <dl className="pulse-summary">
          <Metric label="Income" tone={income}>
            {signedMoney(income)}
          </Metric>
          <Metric label="Expenses and fees" tone={expenses}>
            {signedMoney(expenses)}
          </Metric>
          {!!coverage?.accounts && (
            <>
              <Metric label="Realized gain or loss" tone={total("realized")}>
                {coverage.realized
                  ? signedMoney(total("realized"))
                  : "Unavailable"}
              </Metric>
              <Metric label="Unrealized change" tone={total("unrealized")}>
                {coverage.unrealized
                  ? signedMoney(total("unrealized"))
                  : "Unavailable"}
              </Metric>
            </>
          )}
        </dl>
      )}
      <Disclosure label="What changed net worth">
        {result.opening !== null && result.closing !== null && (
          <>
            <dl className="pulse-summary">
              <Metric label={`Opening · ${dateText(result.openingDate ?? "")}`}>
                {money(result.opening)}
              </Metric>
              <Metric label={`Closing · ${dateText(result.closingDate ?? "")}`}>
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
                    <span>{row.label}</span>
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
                              href={`/accounts/${encodeURIComponent(source.account.split(":")[1])}`}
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
