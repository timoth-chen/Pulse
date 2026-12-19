import { QueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { createRoot } from "react-dom/client";
import { FinancialMonth } from "../../components/financial/financial-month";
import { money, monthText, today } from "../../components/financial/format";
import { Button } from "../../components/ui/button";

export { mountAdvancedAllocation } from "./advanced-allocation";
export { mountBudgetCategoryRows } from "./category-rows";
export { mountQuickAllocation } from "./quick-allocation";
export const loadBudgetReviews = () => import("./review-dialogs");

type Totals = {
  projectedLeft: number;
  plannedIncome: number;
  plannedExpenses: number;
  leftToAllocate: number;
  actualIncome: number;
  actualExpenses: number;
  actualLeft: number;
  unplannedSpending: number;
};
type BudgetSummary = { past: boolean; totals: Totals };
function MonthlySummary({ data }: { data: BudgetSummary }) {
  const { totals, past } = data;
  const figures = [
    ["Expected income", totals.plannedIncome],
    ["Income received", totals.actualIncome],
    ["Planned expenses", totals.plannedExpenses],
    ["Actual spending", totals.actualExpenses],
  ] as const;
  return (
    <section aria-label="Budget summary" className="pulse-panel">
      <div className="tw:flex tw:flex-wrap tw:items-end tw:gap-x-8 tw:gap-y-2">
        <div className="tw:grid tw:gap-0.5">
          <span className="tw:text-sm tw:text-subtle">
            {past ? "Actual net cash flow" : "Projected month-end surplus"}
          </span>
          <strong
            className={`tw:text-3xl tw:tabular-nums ${totals.projectedLeft < 0 ? "tw:text-negative" : "tw:text-positive"}`}
          >
            {money(totals.projectedLeft)}
          </strong>
        </div>
        <div className="tw:grid tw:gap-0.5">
          <span className="tw:text-sm tw:text-subtle">Planned surplus</span>
          <strong className="tw:font-semibold tw:tabular-nums">
            {money(totals.leftToAllocate)}
          </strong>
        </div>
      </div>
      <dl className="tw:mt-3 tw:grid tw:grid-cols-2 tw:gap-2 tw:md:grid-cols-4">
        {figures.map(([label, value]) => (
          <div key={label}>
            <dt className="tw:text-xs tw:text-subtle">{label}</dt>
            <dd className="tw:m-0 tw:font-medium tw:tabular-nums">
              {money(value)}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

type HistoryMonth = {
  month: string;
  plannedIncome: number;
  actualIncome: number;
  plannedExpenses: number;
  actualExpenses: number;
  actualLeft: number;
  transactions: number;
};
type HistoryProps = {
  months: HistoryMonth[];
  navigate: (month: string) => void;
};
function YearReview({ months, navigate }: HistoryProps) {
  return (
    <div className="tw:max-w-full tw:min-w-0 tw:overflow-x-auto">
      <table
        className="tw:w-full tw:min-w-145"
        aria-label="Planned versus actual budget by month"
      >
        <thead>
          <tr>
            {[
              "Month",
              "Planned income",
              "Actual income",
              "Allocated",
              "Actual spending",
              "Actual left",
            ].map((label) => (
              <th key={label} scope="col">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {months.map((row) => (
            <tr key={row.month}>
              <th scope="row">
                <Button
                  type="button"
                  variant="link"
                  size="compact"
                  data-budget-history={row.month}
                  onClick={() => navigate(row.month)}
                >
                  {monthText(row.month)}
                </Button>
              </th>
              {[
                row.plannedIncome,
                row.actualIncome,
                row.plannedExpenses,
                row.actualExpenses,
              ].map((value, index) => (
                <td
                  key={
                    [
                      "plannedIncome",
                      "actualIncome",
                      "plannedExpenses",
                      "actualExpenses",
                    ][index]
                  }
                  className="tw:tabular-nums"
                >
                  {money(value)}
                </td>
              ))}
              <td className="tw:tabular-nums">
                {money(row.actualLeft)}
                {!row.transactions && (
                  <small className="tw:block tw:text-subtle">
                    No imported activity
                  </small>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const client = new QueryClient({
  defaultOptions: { queries: { retry: false, gcTime: 120_000 } },
});
export function readBudget<Response>(
  profile: string,
  owner: string,
  url: string,
  get: (url: string) => Promise<Response>,
) {
  return client.fetchQuery({
    queryKey: ["budget", profile, owner, url],
    queryFn: () => get(url),
  });
}
export function mountBudgetSummary(host: HTMLElement) {
  const root = createRoot(host);
  return (props: Parameters<typeof MonthlySummary>[0] | null) =>
    root.render(props && <MonthlySummary {...props} />);
}
export function mountBudgetYear(host: HTMLElement) {
  const root = createRoot(host);
  return (props: HistoryProps | { error: string } | null) =>
    root.render(
      props &&
        ("error" in props ? (
          <p role="alert">{props.error}</p>
        ) : (
          <YearReview {...props} />
        )),
    );
}
export function mountBudgetMonth(host: HTMLElement) {
  const root = createRoot(host);
  return (month: string, select: (month: string) => void) => {
    function move(offset: number) {
      const date = new Date(`${month}-01T12:00:00Z`);
      date.setUTCMonth(date.getUTCMonth() + offset);
      select(date.toISOString().slice(0, 7));
    }
    root.render(
      <>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="Previous month"
          onClick={() => move(-1)}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <FinancialMonth
          label="Planning month"
          value={month}
          onChange={select}
          allowFuture
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="Next month"
          onClick={() => move(1)}
        >
          <ChevronRight aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="compact"
          onClick={() => select(today().slice(0, 7))}
        >
          This month
        </Button>
      </>,
    );
  };
}

export function mountBudgetActions(host: HTMLElement) {
  const root = createRoot(host);
  return (props: {
    source: () => void;
    reorder: () => void;
    categories: () => void;
    allocate: () => void;
    past: boolean;
    loaded: boolean;
  }) => {
    root.render(
      <>
        <Button
          id="budgetFillSources"
          variant="outline"
          disabled={props.past}
          onClick={props.source}
        >
          Review sources
        </Button>
        <Button
          id="budgetReorder"
          variant="outline"
          disabled={!props.loaded}
          onClick={props.reorder}
        >
          Reorder groups
        </Button>
        <Button
          id="budgetCategories"
          variant="outline"
          onClick={props.categories}
        >
          Manage categories
        </Button>
        <Button id="budgetAddAllocation" onClick={props.allocate}>
          <Plus aria-hidden />
          Allocation
        </Button>
      </>,
    );
  };
}
