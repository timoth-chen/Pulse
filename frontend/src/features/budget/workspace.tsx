import { QueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";
import { CurrencyInput, cadAmount } from "../../components/ui/currency-input";
import { FinancialMonth } from "../../components/ui/financial-month";
import { money, monthText, today } from "../dashboard/reporting/format";

export { mountBudgetCategoryRows } from "./category-rows";
export { mountQuickAllocation } from "./quick-allocation";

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
type Group = { planned: number; actual: number; available?: number };
type BudgetSummary = {
  past: boolean;
  totals: Totals;
  groups: Record<string, Group>;
};
type Progress = {
  fill: number;
  label: string;
  state: string;
};
const tones: Record<string, string> = {
  Fixed: "fixed",
  Flexible: "flexible",
  "Non-monthly": "non-monthly",
};
function MonthlySummary({
  data,
  progress,
}: {
  data: BudgetSummary;
  progress: (actual: number, available: number) => Progress;
}) {
  const { totals, past, groups } = data;
  const [expanded, expand] = useState(
    () => matchMedia("(min-width: 1251px)").matches,
  );
  const figures = [
    ["Expected income", totals.plannedIncome],
    ["Income received", totals.actualIncome],
    ["Planned expenses", totals.plannedExpenses],
    ["Actual spending", totals.actualExpenses],
    ...(past ? [["Planned surplus", totals.leftToAllocate] as const] : []),
    ...(!past ? [["Actual net cash flow", totals.actualLeft] as const] : []),
    ["Spending outside allocations", totals.unplannedSpending],
  ] as const;
  return (
    <section aria-label="Budget summary" className="pulse-panel">
      <div className="tw:flex tw:flex-wrap tw:items-end tw:gap-x-8 tw:gap-y-2">
        <div className="tw:grid tw:gap-0.5">
          <span className="tw:text-sm tw:text-subtle">
            {past ? "Actual net cash flow" : "Projected month-end surplus"}
          </span>
          <strong
            className={`tw:text-3xl tw:tabular-nums ${totals.projectedLeft < 0 ? "tw:text-negative" : "tw:text-(--finance-income)"}`}
          >
            {money(totals.projectedLeft)}
          </strong>
        </div>
        {!past && (
          <div className="tw:grid tw:gap-0.5">
            <span className="tw:text-sm tw:text-subtle">Planned surplus</span>
            <strong className="tw:font-semibold tw:tabular-nums">
              {money(totals.leftToAllocate)}
            </strong>
          </div>
        )}
      </div>
      <details
        className="tw:mt-4"
        open={expanded}
        onToggle={(event) => expand(event.currentTarget.open)}
      >
        <summary className="tw:cursor-pointer tw:text-sm tw:font-semibold">
          Income, spending &amp; remaining
        </summary>
        <dl className="tw:mt-3 tw:grid tw:gap-2">
          {figures.map(([label, value]) => (
            <div
              key={label}
              className="tw:flex tw:justify-between tw:gap-3 tw:text-sm"
            >
              <dt className="tw:text-subtle">{label}</dt>
              <dd className="tw:m-0 tw:text-end tw:font-medium tw:tabular-nums">
                {money(value)}
              </dd>
            </div>
          ))}
        </dl>
        {Object.entries(groups).map(([label, group]) => {
          const usage = progress(
            group.actual,
            group.available ?? group.planned,
          );
          return (
            <div
              key={label}
              className="tw:mt-3 tw:grid tw:gap-1 tw:border-t tw:border-line tw:pt-2"
            >
              <strong className="tw:text-sm">{label}</strong>
              <progress
                className="pulse-progress"
                max={100}
                value={usage.fill}
                data-tone={tones[label]}
                data-over={usage.state === "over"}
                aria-label={`${label} budget progress`}
                aria-valuetext={usage.label}
              />
              <small className="tw:text-xs tw:text-subtle">
                {money(group.actual)} actual / {money(group.planned)} planned
              </small>
            </div>
          );
        })}
        <p className="tw:mt-3 tw:text-xs tw:text-subtle">
          Net spending includes eligible credits. Shared advances stay separate
          from spending until an expense is incurred.
        </p>
      </details>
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

type PlanField = { label: string; value: number };
type InlinePlan = {
  fields: PlanField[];
  percent?: boolean;
  save: (values: number[]) => Promise<boolean>;
  close: (restoreFocus: boolean) => void;
};
function PlanEditor({ fields, percent, save, close }: InlinePlan) {
  const [draft, update] = useState(fields.map(({ value }) => value.toFixed(2)));
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const writing = useRef(false);
  const first = useRef<HTMLInputElement>(null);
  const firstPercent = useRef<HTMLInputElement>(null);
  const id = useId();
  useEffect(() => {
    const input = percent ? firstPercent.current : first.current;
    input?.focus();
    input?.select();
  }, [percent]);
  function change(index: number, value: string) {
    if (error) setError("");
    const next = [...draft];
    next[index] = value;
    if (
      percent &&
      fields.length === 2 &&
      value &&
      Number(value) >= 0 &&
      Number(value) <= 100
    ) {
      next[1 - index] = (
        (10000 - Math.round(Number(value) * 100)) /
        100
      ).toFixed(2);
    }
    update(next);
  }
  async function submit(restoreFocus = false) {
    if (writing.current) return;
    writing.current = true;
    setPending(true);
    setError("");
    try {
      const values = draft.map((value) => {
        const parsed = cadAmount(value);
        if (parsed < 0 || (percent && parsed > 100))
          throw new Error(
            percent
              ? "Enter a percentage from 0 to 100."
              : "Enter a nonnegative planned amount.",
          );
        return parsed;
      });
      if (
        percent &&
        values.reduce((total, value) => total + Math.round(value * 100), 0) !==
          10000
      )
        throw new Error("Shares must total 100%.");
      if (!(await save(values))) close(restoreFocus);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The budget plan could not be saved.",
      );
    } finally {
      writing.current = false;
      setPending(false);
    }
  }
  function commit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit(true);
  }
  return (
    <form
      className="pulse-financial-form tw:grid tw:min-w-0 tw:gap-2 tw:sm:grid-cols-2"
      onSubmit={commit}
      onBlur={(event) => {
        if (
          fields.length === 1 &&
          !percent &&
          !event.currentTarget.contains(event.relatedTarget)
        )
          void submit();
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          void submit(true);
        }
        if (event.key === "Escape" && !pending) {
          event.preventDefault();
          event.stopPropagation();
          close(true);
        }
      }}
    >
      {fields.map(({ label }, index) => (
        <div className="pulse-financial-field" key={label}>
          <label
            htmlFor={`${id}-${index}`}
            className="tw:text-xs tw:font-medium"
          >
            {label}
          </label>
          {percent ? (
            <input
              ref={index === 0 ? firstPercent : undefined}
              id={`${id}-${index}`}
              type="number"
              min="0"
              max="100"
              step=".01"
              required
              value={draft[index]}
              disabled={pending}
              onChange={(event) => change(index, event.target.value)}
            />
          ) : (
            <CurrencyInput
              inputRef={index === 0 ? first : undefined}
              id={`${id}-${index}`}
              value={draft[index]}
              onChange={(value) => change(index, value)}
              invalid={!!error}
              describedBy={error ? `${id}-error` : undefined}
              disabled={pending}
            />
          )}
        </div>
      ))}
      {(fields.length > 1 || percent) && (
        <div className="tw:col-span-full tw:flex tw:justify-end tw:gap-2">
          <Button
            type="button"
            size="compact"
            variant="outline"
            disabled={pending}
            onClick={() => close(true)}
          >
            Cancel
          </Button>
          <Button type="submit" size="compact" disabled={pending}>
            Save changes
          </Button>
        </div>
      )}
      {error && (
        <p
          id={`${id}-error`}
          role="alert"
          className="tw:col-span-full tw:m-0 tw:text-xs tw:text-negative"
        >
          {error}
        </p>
      )}
    </form>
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
export function mountBudgetPlan(
  button: HTMLButtonElement,
  props: Omit<InlinePlan, "close">,
) {
  const host = document.createElement("div");
  host.className =
    "pulse-dashboard-ui tw:mx-2 tw:my-2 tw:min-w-0 tw:rounded-lg tw:border tw:border-line tw:bg-panel tw:p-3";
  const row = button.closest(".budget-table-row");
  if (row instanceof HTMLElement) {
    row.after(host);
    if (
      row.tagName === "SUMMARY" &&
      row.parentElement instanceof HTMLDetailsElement
    )
      row.parentElement.open = true;
  } else {
    button.after(host);
  }
  button.hidden = true;
  const root = createRoot(host);
  let active = true;
  function close(focus = false) {
    if (!active) return;
    active = false;
    root.unmount();
    host.remove();
    button.hidden = false;
    if (focus) button.focus();
  }
  flushSync(() => root.render(<PlanEditor {...props} close={close} />));
  return close;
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
