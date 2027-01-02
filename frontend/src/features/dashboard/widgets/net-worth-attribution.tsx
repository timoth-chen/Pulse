import {
  ArrowDownLeft,
  ArrowUpRight,
  ChartNoAxesCombined,
  CircleHelp,
  Coins,
  Layers3,
  PiggyBank,
} from "lucide-react";
import { Disclosure, Metric } from "../../../components/financial/display";
import {
  type FinancialColour,
  financialColour,
} from "../../../components/financial/financial-colour";
import {
  CategoryLabel,
  IdentityGlyph,
} from "../../../components/financial/financial-identity";
import {
  dateText,
  money,
  signedMoney,
} from "../../../components/financial/format";
import { Badge } from "../../../components/ui/badge";
import type { NetWorthAttribution } from "../types";

const componentNames: Record<string, string> = {
  employment: "Employment income",
  otherIncome: "Other income",
  expenses: "Expenses and credits",
  fees: "Fees",
  realized: "Realized gain or loss",
  unrealized: "Unrealized change",
  interest: "Interest",
  dividends: "Dividends",
  fx: "Currency effects",
  principal: "Debt principal",
  internal: "Internal movement",
  boundary: "Movement across selected accounts",
  sharedFunding: "Shared purchases",
  sharedSettlement: "Shared payments",
  balanceAdjustment: "Balance adjustments",
  revaluation: "Asset valuation",
  coverage: "Coverage change",
};

export function WorthGrowth({
  result,
  heading = true,
}: {
  result: NetWorthAttribution;
  heading?: boolean;
}) {
  if (result.change === null) return null;
  function total(...kinds: string[]) {
    return result.rows
      .filter((row) => kinds.includes(row.kind))
      .reduce((sum, row) => sum + Math.round(row.amount * 100), 0);
  }
  const income = Math.round((result.growth?.income ?? 0) * 100);
  const savings = result.savings;
  const expenses = -Math.round((result.growth?.expenses ?? 0) * 100);
  const investmentIncome = total("dividends", "interest");
  const realized = total("realized");
  const unrealized = total("unrealized");
  const other =
    Math.round((result.explained ?? 0) * 100) -
    income -
    expenses -
    investmentIncome -
    realized -
    unrealized;
  const coverage = result.investmentCoverage;
  function investmentValue(kind: "realized" | "unrealized", amount: number) {
    if (!coverage?.[kind])
      return kind === "realized" ? "Activity needed" : "Valuations needed";
    if (
      kind === "realized" &&
      coverage[kind] < coverage.accounts &&
      !result.rows.some((row) => row.kind === kind)
    ) {
      return "No verified sales";
    }
    return signedMoney(amount / 100);
  }
  const incomplete = (kind: "realized" | "unrealized") =>
    coverage && coverage[kind] < coverage.accounts
      ? `${coverage[kind]} of ${coverage.accounts} investment accounts with supporting evidence`
      : undefined;
  const rows = [
    {
      label: "Net savings",
      Icon: PiggyBank,
      tone: income + expenses,
      concept: "savings",
    },
    ...(investmentIncome
      ? [
          {
            label: "Dividends and interest",
            Icon: Coins,
            tone: investmentIncome,
            concept: "yield",
          },
        ]
      : []),
    ...(coverage?.accounts
      ? [
          {
            label: "Realized gain or loss",
            Icon: ArrowUpRight,
            tone: realized,
            value: investmentValue("realized", realized),
            concept: "realized",
            coverage: incomplete("realized"),
          },
          {
            label: "Unrealized change",
            Icon: ChartNoAxesCombined,
            tone: unrealized,
            value: investmentValue("unrealized", unrealized),
            concept: "unrealized",
            coverage: incomplete("unrealized"),
          },
        ]
      : []),
    ...(other
      ? [
          {
            label: "Other recorded changes",
            Icon: Layers3,
            tone: other,
            concept: "recorded",
          },
        ]
      : []),
    ...(result.unexplained
      ? [
          {
            label: "Unexplained change",
            Icon: CircleHelp,
            tone: Math.round(result.unexplained * 100),
            concept: "warning",
            coverage:
              "Difference between recorded change and supported attribution",
          },
        ]
      : []),
  ] as {
    label: string;
    Icon: typeof PiggyBank;
    tone: number;
    concept: FinancialColour;
    value?: string;
    coverage?: string;
  }[];
  return (
    <section className="tw:mt-4 tw:grid tw:gap-2" aria-label="Growth breakdown">
      {heading && (
        <h3 className="tw:m-0 tw:text-sm tw:font-semibold">Growth breakdown</h3>
      )}
      <dl className="tw:m-0 tw:grid tw:gap-2 tw:text-sm">
        {rows.map(({ label, Icon, tone, concept, value, coverage }) => (
          <div
            key={label}
            className="tw:grid tw:grid-cols-[minmax(0,1fr)_auto] tw:items-start tw:gap-2"
          >
            <dt className="tw:flex tw:min-w-0 tw:items-center tw:gap-2 tw:text-subtle">
              <IdentityGlyph color={financialColour(concept)}>
                <Icon size={15} />
              </IdentityGlyph>
              <span>
                {label}
                {coverage && (
                  <small className="tw:block tw:text-xs tw:font-normal tw:text-subtle">
                    {coverage}
                  </small>
                )}
              </span>
            </dt>
            <dd
              className={`tw:m-0 tw:text-end tw:font-medium ${concept === "warning" ? "tw:text-(--finance-warning)" : tone < 0 ? "tw:text-negative" : tone > 0 ? "tw:text-positive" : "tw:text-subtle"}`}
            >
              {value === "Valuations needed" || value === "Activity needed" ? (
                <Badge tone="warning">{value}</Badge>
              ) : (
                <span className="pulse-money">
                  {value ?? signedMoney(tone / 100)}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <Disclosure label="Savings details">
        <dl className="tw:my-2 tw:grid tw:gap-2">
          {[
            ["Recognized income", income / 100],
            ["Gross spending", savings?.grossSpending],
            ["Merchant refunds", savings?.refunds],
            ["Insurance reimbursements", savings?.insurance],
            ["Other expense credits", savings?.otherCredits],
            ["Net spending", -expenses / 100],
            ["Net savings", (income + expenses) / 100],
          ].map(
            ([label, value]) =>
              typeof value === "number" && (
                <div
                  key={label}
                  className="tw:flex tw:justify-between tw:gap-2"
                >
                  <dt>{label}</dt>
                  <dd className="tw:m-0 pulse-money">{money(value)}</dd>
                </div>
              ),
          )}
        </dl>
        <p>
          Dividends and interest appear separately. Credits reduce gross
          spending. Shared repayments are transfers.
        </p>
        {!!(savings?.sharedReceived || savings?.sharedSent) && (
          <p>
            Shared payments received {money(savings.sharedReceived)} · Sent{" "}
            {money(savings.sharedSent)}
          </p>
        )}
      </Disclosure>
    </section>
  );
}

export function WorthAttribution({
  result,
  heading = true,
  evidence = false,
}: {
  result: NetWorthAttribution;
  heading?: boolean;
  evidence?: boolean;
}) {
  const shared = result.shared;
  const accounts = result.accounts?.toSorted(
    (a, b) => Math.abs(b.unexplained ?? 0) - Math.abs(a.unexplained ?? 0),
  );
  return (
    <div className="tw:mt-3 tw:grid tw:max-w-3xl tw:gap-2">
      <WorthGrowth result={result} heading={heading} />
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
        {result.balances && (
          <p className="tw:text-sm tw:text-subtle">
            Current balances available for {result.balances.available} of{" "}
            {result.balances.total} accounts. Opening and closing observations
            for {result.balances.comparable} of {result.balances.total}.
          </p>
        )}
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
              <Metric label="Recorded change" tone={result.change ?? 0}>
                {signedMoney(result.change ?? 0)}
              </Metric>
            </dl>
            {!!accounts?.length && (
              <Disclosure label="Reconcile by account" initiallyOpen={evidence}>
                {accounts.map((item) => (
                  <Disclosure
                    key={item.key}
                    initiallyOpen={evidence && Boolean(item.unexplained)}
                    label={`${item.name} · ${item.change === null ? "Missing boundary" : item.unexplained ? `${signedMoney(item.unexplained)} unexplained` : signedMoney(item.change)}`}
                  >
                    <dl className="tw:my-2 tw:grid tw:gap-1">
                      {[
                        ["Opening", item.opening],
                        ["Closing", item.closing],
                      ].map(([label, value]) => (
                        <div
                          key={String(label)}
                          className="tw:flex tw:flex-wrap tw:justify-between tw:gap-2"
                        >
                          <dt>
                            {String(label)}{" "}
                            {value &&
                              typeof value === "object" &&
                              dateText(value.date)}
                          </dt>
                          <dd className="tw:m-0 pulse-money">
                            {value && typeof value === "object"
                              ? money(value.amount)
                              : "No observation"}
                          </dd>
                        </div>
                      ))}
                      <div className="tw:my-1 tw:text-xs tw:text-subtle">
                        Posted ledger movement · In {money(item.incoming)} · Out{" "}
                        {money(item.outgoing)}
                      </div>
                      {Object.entries(item.components).map(([kind, value]) => (
                        <div
                          key={kind}
                          className="tw:flex tw:justify-between tw:gap-2"
                        >
                          <dt>{componentNames[kind] ?? kind}</dt>
                          <dd className="tw:m-0 pulse-money">
                            {signedMoney(value)}
                          </dd>
                        </div>
                      ))}
                      <div className="tw:flex tw:justify-between tw:gap-2">
                        <dt>Unexplained</dt>
                        <dd className="tw:m-0 pulse-money">
                          {item.unexplained === null
                            ? "Unavailable"
                            : signedMoney(item.unexplained)}
                        </dd>
                      </div>
                    </dl>
                    {!!item.unexplained && (
                      <p>
                        Compare the observation dates with the complete posted
                        activity and any missing valuations.
                      </p>
                    )}
                  </Disclosure>
                ))}
              </Disclosure>
            )}
            <ul className="tw:list-none tw:p-0 tw:divide-y tw:divide-border">
              {result.rows.map((row) => (
                <li key={row.id} className="tw:py-2">
                  <div className="tw:flex tw:justify-between tw:gap-3">
                    {row.categoryIdentity ? (
                      <CategoryLabel
                        presentation="plain"
                        {...row.categoryIdentity}
                      />
                    ) : (
                      <span>{row.label}</span>
                    )}
                    <strong className="pulse-money">
                      {signedMoney(row.amount)}
                    </strong>
                  </div>
                  {row.kind === "boundary" && (
                    <p className="tw:text-xs tw:text-subtle">
                      Only one side is in this view. Payments to excluded loans
                      reduce the selected balance. Paired transfers within the
                      selected accounts cancel out.
                    </p>
                  )}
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
                          {source.amount != null && (
                            <strong className="tw:whitespace-nowrap">
                              {" "}
                              · {signedMoney(source.amount)}
                            </strong>
                          )}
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
        {result.investmentCoverage &&
          result.investmentCoverage.details.length > 0 && (
            <Disclosure label="Investment valuation coverage">
              <ul className="tw:grid tw:list-none tw:gap-3 tw:p-0">
                {result.investmentCoverage.details.map((item) => (
                  <li key={item.account} className="tw:text-sm">
                    <a
                      className="pulse-context-link"
                      href={`/accounts/${encodeURIComponent(item.account.slice("account:".length))}`}
                    >
                      {item.name}
                    </a>
                    <p className="tw:m-0 tw:text-xs tw:text-subtle">
                      {item.unchangedPositions
                        ? "Same shares at both dates. The price change is supported. Historical cost basis still needs review."
                        : item.brokerThrough
                          ? `Broker closing evidence ${item.brokerOpening ? `${dateText(item.brokerOpening)} – ` : "through "}${dateText(item.brokerThrough)}. Sale gains require original trades and cost basis.`
                          : item.historyIssues.includes("coverage")
                            ? "Account entered or left the selected balance history."
                            : item.unrealized
                              ? "Verified activity, basis and boundary prices."
                              : item.historyIssues.includes("activity")
                                ? "Confirm complete investment activity and opening positions."
                                : item.historyIssues.includes("basis")
                                  ? "Review trades, currency conversions and cost basis."
                                  : item.missingOpening && item.missingClosing
                                    ? "Opening and closing prices need verification."
                                    : item.missingOpening
                                      ? "Opening prices need verification."
                                      : "Closing prices need verification."}
                      {item.reconstructionThrough &&
                        ` Last reconstruction through ${dateText(item.reconstructionThrough)}.`}
                      {item.lastActivity &&
                        ` Last recorded activity ${dateText(item.lastActivity)}.`}
                    </p>
                    {item.observations && (
                      <ul className="tw:my-1 tw:grid tw:list-none tw:gap-1 tw:p-0 tw:text-xs tw:text-subtle">
                        {item.observations.map((observation, index) => (
                          <li key={index === 0 ? "Opening" : "Closing"}>
                            {index === 0 ? "Opening" : "Closing"}{" "}
                            {observation
                              ? `${money(observation.amount)} · ${dateText(observation.date)} · ${observation.source}`
                              : "observation missing"}
                            {item.estimates?.[index] && (
                              <div>
                                Reconstructed estimate{" "}
                                {money(item.estimates[index].value)}
                                {" · "}Difference{" "}
                                {signedMoney(item.estimates[index].difference)}
                              </div>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                    {!item.unrealized &&
                      !item.historyIssues.includes("coverage") && (
                        <p className="tw:my-1 tw:text-xs tw:text-subtle">
                          Compare both dates with broker positions, cash and
                          cost basis. Check trades, transfers and currency
                          conversions between them before applying a new
                          snapshot.
                        </p>
                      )}
                    {item.tradeCount !== undefined && (
                      <p className="tw:m-0 tw:text-xs tw:text-subtle">
                        {item.tradeCount} trades · {item.movementCount} funding
                        movements · {item.mappedPrices} mapped price series
                        {!!item.currencies?.length &&
                          ` · ${item.currencies.join(", ")}`}
                      </p>
                    )}
                    {!!item.evidenceIssues?.length && (
                      <ul className="tw:mt-1 tw:grid tw:gap-1 tw:text-xs tw:text-subtle">
                        {item.evidenceIssues.map(
                          ({ message, date, security }) => (
                            <li key={`${date}/${security}/${message}`}>
                              {dateText(date)} {security && `· ${security} `}·{" "}
                              {message}
                            </li>
                          ),
                        )}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            </Disclosure>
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
