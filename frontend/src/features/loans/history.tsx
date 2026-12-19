import { createRoot } from "react-dom/client";
import { dateText, money } from "../../components/financial/format";
import type { Loan, Payment } from "./types";

function Payments({
  title,
  rows,
  interest,
}: {
  title: string;
  rows: Payment[];
  interest: string;
}) {
  return (
    <section
      // biome-ignore lint/a11y/noNoninteractiveTabindex: The scroll region must be reachable by keyboard.
      tabIndex={0}
      aria-label={title}
      className="tw:overflow-x-auto tw:rounded-md tw:focus-visible:outline-2 tw:focus-visible:outline-focus"
    >
      <table className="tw:w-full tw:text-sm" aria-label={title}>
        <thead>
          <tr className="tw:border-b tw:border-line">
            {["Provider date", "Payment", "Principal", interest, "Balance"].map(
              (label, index) => (
                <th
                  key={label}
                  scope="col"
                  className={`tw:p-2 tw:whitespace-nowrap ${index === 0 ? "tw:text-start" : "tw:text-end"}`}
                >
                  {label}
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr
              // biome-ignore lint/suspicious/noArrayIndexKey: Read-only payment rows can repeat on the same date.
              key={`${row.date}-${index}`}
              className="tw:border-b tw:border-line"
            >
              <th
                scope="row"
                className="tw:p-2 tw:text-start tw:whitespace-nowrap"
              >
                {dateText(row.date)}
              </th>
              {[row.amount, row.principal, row.interest, row.balance].map(
                (value, column) => (
                  <td
                    key={["amount", "principal", "interest", "balance"][column]}
                    className="tw:p-2 tw:text-end tw:whitespace-nowrap tw:tabular-nums"
                  >
                    {money(value)}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
export function LoanHistory({ loan }: { loan: Loan }) {
  const matched = loan.detectedPayments ?? [];
  const projected = loan.interestProjection;
  const lifetime = loan.lifetimeInterest;
  return (
    <section className="tw:grid tw:min-w-0 tw:gap-2">
      <div className="tw:flex tw:flex-wrap tw:items-baseline tw:justify-between tw:gap-2">
        <span>
          {lifetime?.estimated
            ? "Estimated interest paid since start"
            : "Interest paid since start"}
        </span>
        <strong className="tw:tabular-nums">
          {lifetime?.amount == null ? "Not verified" : money(lifetime.amount)}
        </strong>
      </div>
      {lifetime?.basis && (
        <p className="tw:text-xs tw:text-subtle">{lifetime.basis}</p>
      )}
      {loan.paymentBalanceAnchor && (
        <p className="tw:text-xs tw:text-subtle">
          Matched provider payments after{" "}
          {dateText(loan.paymentBalanceAnchor.asOf)}. Processing fees are
          separate from principal.
        </p>
      )}
      <details className="tw:min-w-0">
        <summary className="tw:cursor-pointer tw:text-sm tw:font-medium">
          Matched payments{matched.length ? ` · ${matched.length}` : ""}
        </summary>
        {matched.length ? (
          <Payments
            title="Matched provider payments"
            rows={matched}
            interest={Number(loan.apr) > 0 ? "Interest estimate" : "Interest"}
          />
        ) : (
          <p className="tw:text-sm tw:text-subtle">
            No matched provider payments after the recorded balance.
          </p>
        )}
      </details>
      {!!projected?.schedule.length && Number(loan.apr) > 0 && (
        <details className="tw:min-w-0">
          <summary className="tw:cursor-pointer tw:text-sm tw:font-medium">
            Estimated interest schedule · {money(projected.totalInterest)}
          </summary>
          <Payments
            title="Estimated interest schedule"
            rows={projected.schedule}
            interest="Estimated interest"
          />
        </details>
      )}
    </section>
  );
}
export function renderLoanHistory(host: HTMLElement, loan: Loan) {
  const root = createRoot(host);
  root.render(<LoanHistory loan={loan} />);
  return () => root.unmount();
}
