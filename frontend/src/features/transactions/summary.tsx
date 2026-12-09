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
    ["Matching transactions", total.toLocaleString("en-CA")],
    ["Largest transaction", money(largestTransaction)],
    ["Average transaction", money(averageTransaction)],
    ["Total spending", money(spending)],
    ["First transaction", firstDate ? dateText(firstDate) : "—"],
    ["Last transaction", lastDate ? dateText(lastDate) : "—"],
  ];
  return metrics.map(([label, value]) => (
    <div key={label}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  ));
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
