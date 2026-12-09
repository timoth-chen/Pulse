import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { dateText, money } from "../dashboard/reporting/format";

type TransactionSummary = {
  total: number;
  largestTransaction: number;
  averageTransaction: number;
  spending: number;
  firstDate: string;
  lastDate: string;
};

function Summary({
  total,
  largestTransaction,
  averageTransaction,
  spending,
  firstDate,
  lastDate,
}: TransactionSummary) {
  const metrics = [
    ["Total spending", money(spending)],
    ["Largest transaction magnitude", money(largestTransaction)],
    ["Average transaction magnitude", money(averageTransaction)],
  ];
  return (
    <>
      {metrics.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd className="pulse-money">{value}</dd>
        </div>
      ))}
      <div className="pulse-transaction-summary-meta">
        <dt>Matching transactions</dt>
        <dd>
          <span data-matching-transactions>
            {total.toLocaleString("en-CA")}
          </span>
          {firstDate &&
            lastDate &&
            ` · ${dateText(firstDate)}${lastDate === firstDate ? "" : ` – ${dateText(lastDate)}`}`}
          <small>
            Largest and average use absolute amounts across all matching rows.
          </small>
        </dd>
      </div>
    </>
  );
}

export function mountTransactionSummary(element: HTMLElement) {
  const root = createRoot(element);
  return {
    render(summary: TransactionSummary) {
      flushSync(() => root.render(<Summary {...summary} />));
    },
    clear() {
      flushSync(() => root.render(null));
    },
  };
}
