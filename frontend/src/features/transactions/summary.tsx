import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { dateText, money } from "../../components/financial/format";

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
    ["Largest absolute amount", money(largestTransaction)],
    ["Average absolute amount", money(averageTransaction)],
  ];
  return (
    <>
      {metrics.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd className="pulse-money">{value}</dd>
        </div>
      ))}
      <div className="tw:col-span-full">
        <dt>Matching transactions</dt>
        <dd className="tw:text-[0.8125rem]! tw:font-normal! tw:text-subtle!">
          <span data-matching-transactions>
            {total.toLocaleString("en-CA")}
          </span>
          {firstDate &&
            lastDate &&
            ` · ${dateText(firstDate)}${lastDate === firstDate ? "" : ` – ${dateText(lastDate)}`}`}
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
