import {
  QueryClient,
  QueryClientProvider,
  useMutation,
  useQuery,
} from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import { datedMoneyChart } from "../../components/charts/options";
import { Plot } from "../../components/charts/presentation";
import { cadAmount } from "../../components/financial/currency-input";
import { AmountField } from "../../components/financial/financial-fields";
import { FinancialAvatar } from "../../components/financial/financial-identity";
import { dateText, money } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import { LoanHistory } from "./history";
import type { Loan, Projection, Terms } from "./types";

export { renderLoanHistory } from "./history";
export const loadLoanEditor = () => import("./loan-editor");

type Scope = readonly [string, string];
type Props = {
  scope: Scope;
  read: (signal: AbortSignal) => Promise<{ loans: Loan[] }>;
  preview: (
    loan: string,
    terms: Terms,
    signal: AbortSignal,
  ) => Promise<Projection>;
  update: (loan: string, terms: Terms) => Promise<void>;
  edit: (loan?: Loan) => void;
  details: (loan: string) => void;
  accountName: (account?: string) => string;
};
const client = new QueryClient({
  defaultOptions: {
    queries: { retry: false, staleTime: 10_000, gcTime: 60_000 },
  },
});
export function invalidateLoans(profile: string) {
  void client.invalidateQueries({ queryKey: ["loan-overview", profile] });
  void client.invalidateQueries({ queryKey: ["loan-preview", profile] });
}
function Metric({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="tw:min-w-0">
      <dt className="tw:text-xs tw:text-subtle">{label}</dt>
      <dd className="tw:mt-0.5 tw:font-semibold tw:tabular-nums">{children}</dd>
    </div>
  );
}
function canonicalPayment(value: string) {
  try {
    return String(cadAmount(value));
  } catch {
    return value.trim();
  }
}
function Scenario({
  loan,
  scope,
  preview,
  update,
}: Pick<Props, "scope" | "preview" | "update"> & { loan: Loan }) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const [payment, setPayment] = useState(String(loan.monthlyPayment ?? ""));
  const [apr, setApr] = useState(String(loan.apr ?? ""));
  const [applied, setApplied] = useState(false);
  const paymentKey = canonicalPayment(payment);
  const [settled, setSettled] = useState({ payment: paymentKey, apr });
  useEffect(() => {
    const timer = window.setTimeout(
      () => setSettled({ payment: paymentKey, apr }),
      180,
    );
    return () => window.clearTimeout(timer);
  }, [paymentKey, apr]);
  const pending = paymentKey !== settled.payment || apr !== settled.apr;
  const complete = !!settled.payment.trim() && !!settled.apr.trim();
  const result = useQuery({
    queryKey: [
      "loan-preview",
      ...scope,
      loan.id,
      loan.balance,
      loan.nextDueDate ?? "",
      settled.payment,
      settled.apr,
    ],
    queryFn: ({ signal }) => {
      const monthlyPayment = cadAmount(settled.payment);
      const rate = Number(settled.apr);
      if (monthlyPayment <= 0)
        throw new Error("Enter a positive monthly payment.");
      if (!Number.isFinite(rate) || rate < 0)
        throw new Error("Enter an APR of zero or more.");
      return preview(loan.id, { monthlyPayment, apr: rate }, signal);
    },
    enabled: expanded && complete && !pending,
  });
  const mutation = useMutation({
    mutationFn: (terms: Terms) => update(loan.id, terms),
    onSuccess: () => setApplied(true),
  });
  const plan =
    complete && !pending && !result.isError ? result.data : undefined;
  const base = loan.interestProjection;
  const savings =
    base && plan
      ? Math.round(base.totalInterest * 100) -
        Math.round(plan.totalInterest * 100)
      : null;
  return (
    <details
      className="tw:min-w-0 tw:border-t tw:border-line tw:pt-3"
      onToggle={(event) => setExpanded(event.currentTarget.open)}
    >
      <summary className="tw:cursor-pointer tw:font-medium">
        Compare a different payment
      </summary>
      {expanded && (
        <div className="pulse-financial-form tw:mt-3 tw:gap-3">
          <div className="pulse-financial-fields">
            <AmountField
              label="Scenario monthly payment · CAD"
              value={payment}
              change={(value) => {
                setPayment(value);
                if (canonicalPayment(value) !== paymentKey) {
                  setApplied(false);
                  mutation.reset();
                }
              }}
              disabled={mutation.isPending}
            />
            <div className="pulse-financial-field">
              <label htmlFor={id}>Scenario APR (%)</label>
              <input
                id={id}
                type="number"
                min="0"
                step="any"
                value={apr}
                disabled={mutation.isPending}
                onChange={(event) => {
                  setApr(event.currentTarget.value);
                  setApplied(false);
                  mutation.reset();
                }}
              />
            </div>
          </div>
          {!complete && !pending && (
            <p className="tw:text-sm tw:text-subtle">
              Enter a payment and APR to estimate payoff.
            </p>
          )}
          {(pending || result.isFetching) && (
            <p role="status" className="tw:text-sm tw:text-subtle">
              Calculating payoff…
            </p>
          )}
          {result.isError && !pending && (
            <p role="alert" className="tw:text-sm tw:text-negative">
              {result.error.message}
            </p>
          )}
          {plan && (
            <div className="tw:grid tw:min-w-0 tw:gap-3 tw:rounded-lg tw:bg-quiet tw:p-3">
              <dl className="tw:grid tw:grid-cols-2 tw:gap-3 tw:sm:grid-cols-4">
                <Metric label="Estimated payoff">
                  {dateText(plan.payoffDate)}
                </Metric>
                <Metric label="Payments remaining">{plan.months}</Metric>
                <Metric label="Estimated interest">
                  {money(plan.totalInterest)}
                </Metric>
                <Metric label="Estimated total paid">
                  {money(plan.totalPaid)}
                </Metric>
                {savings !== null && (
                  <Metric
                    label={
                      savings < 0
                        ? "Additional estimated interest"
                        : "Estimated interest saved"
                    }
                  >
                    {money(Math.abs(savings) / 100)}
                  </Metric>
                )}
              </dl>
              <p className="tw:text-xs tw:text-subtle">
                Uses the entered monthly payment and APR. Fees and later rate
                changes are outside this projection.
              </p>
              {plan.schedule.length > 1 && (
                <details className="tw:min-w-0">
                  <summary className="tw:cursor-pointer tw:text-sm tw:font-medium">
                    Projected loan balance
                  </summary>
                  <Plot
                    title="Projected principal after each payment"
                    options={(palette) =>
                      datedMoneyChart(
                        [
                          {
                            label: "Projected balance",
                            points: plan.schedule.map((row) => [
                              Date.parse(`${row.date}T12:00:00Z`),
                              row.balance,
                            ]),
                            colour: palette.accent,
                          },
                        ],
                        palette,
                      )
                    }
                  />
                  <p className="tw:text-sm tw:text-subtle">
                    First payment leaves {money(plan.schedule[0].balance)}.
                    Final scheduled balance is{" "}
                    {money(plan.schedule.at(-1)?.balance ?? 0)}.
                  </p>
                </details>
              )}
              <div>
                <Button
                  type="button"
                  disabled={mutation.isPending || result.isFetching || applied}
                  onClick={() =>
                    mutation.mutate({
                      monthlyPayment: plan.monthlyPayment,
                      apr: plan.apr,
                    })
                  }
                >
                  Use this payment
                </Button>
              </div>
              {applied && (
                <p role="status" className="tw:text-sm tw:text-positive">
                  Loan plan updated.
                </p>
              )}
              {mutation.isError && (
                <p role="alert" className="tw:text-sm tw:text-negative">
                  {mutation.error.message}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </details>
  );
}
function LoanCard({
  loan,
  scope,
  preview,
  update,
  edit,
  details,
  accountName,
}: Omit<Props, "read"> & { loan: Loan }) {
  const started = loan.repaymentStartDate || loan.startDate;
  const recorded = loan.balanceAsOf;
  return (
    <article className="pulse-panel tw:grid tw:min-w-0 tw:content-start tw:gap-4">
      <div className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-2">
        <div className="tw:min-w-0">
          <h2 className="tw:text-lg tw:font-semibold tw:wrap-anywhere">
            {loan.name}
          </h2>
          <div className="tw:flex tw:items-center tw:gap-2 tw:text-sm tw:text-subtle">
            {loan.person && <FinancialAvatar name={loan.person} owner />}
            <span className="tw:wrap-anywhere">
              {[loan.person, loan.lender].filter(Boolean).join(" · ") ||
                "Owner not set"}
            </span>
          </div>
        </div>
        <Button variant="outline" onClick={() => edit(loan)}>
          Edit plan
        </Button>
      </div>
      <div className="tw:grid tw:gap-2">
        <div className="tw:flex tw:flex-wrap tw:items-baseline tw:justify-between tw:gap-2">
          <div>
            <span className="tw:block tw:text-sm tw:text-subtle">
              Recorded balance{recorded ? ` · ${dateText(recorded)}` : ""}
            </span>
            <strong className="tw:text-3xl tw:font-semibold tw:tracking-tight tw:tabular-nums">
              {money(loan.balance)}
            </strong>
          </div>
          {loan.pctPaid !== null && (
            <span className="tw:text-sm tw:text-subtle">
              {loan.pctPaid}% of principal paid
            </span>
          )}
        </div>
        {loan.pctPaid !== null && (
          <progress
            aria-label="Principal paid down"
            value={loan.pctPaid}
            max={100}
            className="pulse-progress tw:block tw:h-2! tw:w-full"
          />
        )}
      </div>
      <dl className="tw:grid tw:grid-cols-2 tw:gap-3 tw:lg:grid-cols-3">
        <Metric label="Original principal">
          {loan.originalAmount && loan.originalAmount > 0
            ? money(loan.originalAmount)
            : "Not recorded"}
        </Metric>
        {loan.originalAmount && loan.originalAmount > 0 ? (
          <Metric label="Principal paid down">
            {money(
              Math.max(
                0,
                Math.round(loan.originalAmount * 100) -
                  Math.round(loan.balance * 100),
              ) / 100,
            )}
          </Metric>
        ) : null}
        <Metric label="APR">
          {loan.apr == null ? "Not set" : `${loan.apr}%`}
        </Metric>
        <Metric label="Scheduled monthly payment">
          {loan.monthlyPayment ? money(loan.monthlyPayment) : "Not set"}
        </Metric>
        <Metric
          label={
            loan.paymentsRemainingBasis === "contract"
              ? "Scheduled payments left"
              : "Estimated payments left"
          }
        >
          {loan.paymentsRemaining ?? "Unavailable"}
        </Metric>
        <Metric label="Next provider payment">
          {loan.nextDueDate ? dateText(loan.nextDueDate) : "Not set"}
        </Metric>
        {started && (
          <Metric
            label={
              loan.repaymentStartDate ? "Repayment started" : "Loan started"
            }
          >
            {dateText(started)}
          </Metric>
        )}
        {loan.maturityDate && (
          <Metric label="Contract maturity">
            {dateText(loan.maturityDate)}
          </Metric>
        )}
        <Metric label="Estimated payoff">
          {loan.payoffDate
            ? dateText(loan.payoffDate)
            : loan.estimateReason || "Unavailable"}
        </Metric>
        <Metric label="Pay from">{accountName(loan.payFromAccountId)}</Metric>
      </dl>
      <LoanHistory loan={loan} />
      <Scenario
        key={JSON.stringify([loan.id, loan.balance, loan.nextDueDate])}
        loan={loan}
        scope={scope}
        preview={preview}
        update={update}
      />
      <div>
        <Button variant="link" onClick={() => details(loan.id)}>
          Balance history →
        </Button>
      </div>
    </article>
  );
}
function Workspace(props: Props) {
  const { scope, read } = props;
  const result = useQuery({
    queryKey: ["loan-overview", ...scope],
    queryFn: ({ signal }) => read(signal),
  });
  const active =
    result.data?.loans.filter((loan) => Number(loan.balance) > 0) ?? [];
  const totals = active.reduce(
    (sum, loan) => ({
      balance: sum.balance + Math.round(loan.balance * 100),
      payment: sum.payment + Math.round((loan.monthlyPayment ?? 0) * 100),
      missing: sum.missing + Number(!loan.monthlyPayment || loan.apr == null),
    }),
    { balance: 0, payment: 0, missing: 0 },
  );
  return (
    <div
      className={`pulse-dashboard-ui tw:grid tw:gap-4 ${active.length <= 1 ? "tw:mx-auto tw:w-full tw:max-w-4xl" : ""}`}
    >
      {result.isPending && <p role="status">Loading recorded loans…</p>}
      {result.isError && (
        <div className="tw:grid tw:justify-items-start tw:gap-2">
          <p role="alert">{result.error.message}</p>
          <Button variant="outline" onClick={() => void result.refetch()}>
            Retry
          </Button>
        </div>
      )}
      {result.data && (
        <>
          <dl className="pulse-panel tw:grid tw:grid-cols-2 tw:gap-3 tw:sm:grid-cols-3">
            <Metric label="Total recorded loan balances">
              {money(totals.balance / 100)}
            </Metric>
            <Metric label="Scheduled monthly payments">
              {money(totals.payment / 100)}
            </Metric>
            {totals.missing > 0 && (
              <Metric label="Missing payment or APR">{totals.missing}</Metric>
            )}
          </dl>
          {active.length === 0 ? (
            <p className="pulse-panel tw:text-sm tw:text-subtle">
              No outstanding loans in this view.
            </p>
          ) : (
            <div
              className={`tw:grid tw:items-start tw:gap-4 ${active.length > 1 ? "tw:xl:grid-cols-2" : ""}`}
            >
              {active.map((loan) => (
                <LoanCard key={loan.id} loan={loan} {...props} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
export function mountLoanWorkspace(host: HTMLElement, actions: HTMLElement) {
  const root = createRoot(host);
  return (props?: Props) =>
    root.render(
      props ? (
        <QueryClientProvider client={client}>
          {createPortal(
            <Button onClick={() => props.edit()}>
              <Plus aria-hidden />
              Add loan
            </Button>,
            actions,
          )}
          <Workspace key={JSON.stringify(props.scope)} {...props} />
        </QueryClientProvider>
      ) : null,
    );
}
