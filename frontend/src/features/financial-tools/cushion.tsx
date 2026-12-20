import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { type FormEvent, useEffect, useId, useState } from "react";
import { createRoot } from "react-dom/client";
import { cadAmount } from "../../components/financial/currency-input";
import {
  AmountField,
  SelectField,
} from "../../components/financial/financial-fields";
import {
  type CategoryIdentity,
  CategoryLabel,
} from "../../components/financial/financial-identity";
import { dateText, money, monthText } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import { Checkbox } from "../../components/ui/checkbox";

type Plan = {
  source: string;
  lookback: number;
  targetMonths: number;
  reserved: number;
  buildMonths: number;
  extraMonthly: number;
  employer: string;
  essentialCategories: string[];
  confirmedMonths: string[];
};
type Category = {
  name: string;
  monthly: number;
  essential: boolean;
  suggested: boolean;
  identity?: CategoryIdentity;
};
type Analysis = {
  ready: boolean;
  window: { month: string; count: number; confirmed: boolean }[];
  categories: Category[];
  essentialMonthly: number;
  threeMonths: number;
  sixMonths: number;
  gap: number;
  targetMonths: number;
  buildMonths: number;
  monthlyToTarget: number;
  coverageMonths: number;
  incomeKnown: boolean;
  savingsFitsObserved: boolean;
  payrollWarning?: string;
  incomeSource: string;
  monthlyIncome: number;
  afterObservedSpending: number;
  notes: string[];
};
type Data = {
  plan: Partial<Plan>;
  trackedGoal: { id: string } | null;
  analysis: Analysis;
  employers: string[];
};
type Check = {
  complete: boolean;
  firstNegative?: { date: string };
  monthly: number;
  end: string;
  firstDate: string;
  minimum: number;
  canAfford: boolean;
};
type Props = {
  scope: readonly [string, string];
  read: (signal: AbortSignal) => Promise<Data>;
  save: (body: Plan) => Promise<void>;
  check: () => Promise<Check>;
  track: () => Promise<{ id: string }>;
  refreshGoals: () => void;
};
const client = new QueryClient({
  defaultOptions: {
    queries: { retry: false, staleTime: 10_000, gcTime: 90_000 },
  },
});
const errText = (error: unknown) =>
  error instanceof Error
    ? error.message
    : "The cushion estimate could not be updated.";
function fromData(data: Data) {
  const p = data.plan;
  return {
    source: p.source || "planned",
    lookback: String(p.lookback ?? 6),
    targetMonths: String(p.targetMonths ?? 3),
    reserved: String(p.reserved ?? 0),
    buildMonths: String(p.buildMonths ?? 12),
    extraMonthly: String(p.extraMonthly ?? 0),
    employer: p.employer || "",
    essentialCategories: data.analysis.categories
      .filter((row) => row.essential)
      .map((row) => row.name),
    confirmedMonths: data.analysis.window
      .filter((row) => row.confirmed)
      .map((row) => row.month),
  };
}
function CushionForm({
  data,
  props,
  replace,
}: {
  data: Data;
  props: Props;
  replace: () => Promise<Data | undefined>;
}) {
  const id = useId();
  const [draft, setDraft] = useState(() => fromData(data));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(!data.trackedGoal);
  const [reviewOpen, setReviewOpen] = useState(!data.analysis.ready);
  function change(patch: Partial<typeof draft>) {
    setDraft((previous) => ({ ...previous, ...patch }));
    setDirty(true);
    setError("");
    setStatus("");
  }
  // A tracked goal supplies updated reserved money after a contribution or purchase.
  const reserved = data.trackedGoal
    ? String(data.plan.reserved ?? 0)
    : draft.reserved;
  function payload(): Plan {
    const buildMonths = Number(draft.buildMonths);
    if (!Number.isInteger(buildMonths) || buildMonths < 1 || buildMonths > 120)
      throw Error("Choose 1–120 months to build the cushion.");
    const extraMonthly = draft.extraMonthly.trim()
        ? cadAmount(draft.extraMonthly)
        : 0,
      amount = reserved.trim() ? cadAmount(reserved) : 0;
    if (extraMonthly < 0 || amount < 0)
      throw Error("Enter nonnegative reserved savings and expenses.");
    return {
      ...draft,
      lookback: Number(draft.lookback),
      targetMonths: Number(draft.targetMonths),
      buildMonths,
      extraMonthly,
      reserved: amount,
    };
  }
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await action();
    } catch (error) {
      setError(errText(error));
    } finally {
      setBusy(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      await props.save(payload());
      const updated = await replace();
      if (updated) {
        setDraft(fromData(updated));
        setDirty(false);
        setReviewOpen(!updated.analysis.ready);
        setStatus(
          updated.analysis.ready
            ? "Cushion calculated."
            : "Add essential costs or confirm the selected history months.",
        );
      }
    });
  }
  function toggle(
    field: "essentialCategories" | "confirmedMonths",
    name: string,
    selected: boolean,
  ) {
    change({
      [field]: selected
        ? [...draft[field], name]
        : draft[field].filter((value) => value !== name),
    });
  }
  const a = data.analysis;
  return (
    <section className="pulse-panel tw:min-w-0 tw:mt-4">
      <h3 className="tw:m-0 tw:text-base">Emergency cushion</h3>
      {data.trackedGoal && (
        <p className="tw:mt-1 tw:text-sm tw:text-subtle">
          Track contributions and withdrawals under your Savings goal.
        </p>
      )}
      <details
        open={open}
        onToggle={(event) => setOpen(event.currentTarget.open)}
      >
        <summary className="tw:cursor-pointer tw:py-2 tw:font-medium">
          Review or adjust cushion estimate
        </summary>
        <form className="pulse-financial-form tw:gap-3" onSubmit={submit}>
          <div className="pulse-financial-fields">
            <SelectField
              label="Expense source"
              value={draft.source}
              change={(value) => change({ source: value })}
              disabled={busy}
              options={[
                { value: "planned", label: "Bills and budget" },
                { value: "history", label: "Reviewed transaction history" },
              ]}
            />
            {draft.source === "history" && (
              <SelectField
                label="History"
                value={draft.lookback}
                change={(value) => change({ lookback: value })}
                disabled={busy}
                options={[3, 6, 12].map((months) => ({
                  value: String(months),
                  label: `${months} completed months`,
                }))}
              />
            )}
            <SelectField
              label="Cushion size"
              value={draft.targetMonths}
              disabled={busy}
              change={(value) => change({ targetMonths: value })}
              options={[3, 4, 5, 6].map((months) => ({
                value: String(months),
                label: `${months} months`,
              }))}
            />
            <SelectField
              label="Income estimate employer"
              value={draft.employer}
              disabled={busy}
              change={(value) => change({ employer: value })}
              options={[
                { value: "", label: "Choose automatically" },
                ...data.employers.map((value) => ({ value, label: value })),
              ]}
            />
            {!data.trackedGoal && (
              <AmountField
                label="Already reserved for emergencies · CAD"
                value={reserved}
                change={(value) => change({ reserved: value })}
                disabled={busy}
              />
            )}
            <AmountField
              label="Missing essentials per month · CAD"
              value={draft.extraMonthly}
              change={(value) => change({ extraMonthly: value })}
              disabled={busy}
            />
            <div className="pulse-financial-field">
              <label htmlFor={`${id}-build`}>Months to build it</label>
              <input
                id={`${id}-build`}
                type="number"
                min="1"
                max="120"
                value={draft.buildMonths}
                disabled={busy}
                onChange={(event) =>
                  change({ buildMonths: event.currentTarget.value })
                }
              />
            </div>
          </div>
          <details
            open={reviewOpen}
            onToggle={(event) => setReviewOpen(event.currentTarget.open)}
          >
            <summary className="tw:cursor-pointer tw:font-medium tw:text-sm">
              Review essential expenses
            </summary>
            {draft.source === "history" && (
              <fieldset className="tw:m-0 tw:border-0 tw:p-0 tw:grid tw:gap-2">
                <legend className="tw:font-medium tw:text-sm">
                  Choose completed months
                </legend>
                {a.window.map((row, index) => (
                  <label
                    htmlFor={`${id}month${index}`}
                    className="tw:flex tw:items-start tw:gap-2 tw:text-sm"
                    key={row.month}
                  >
                    <Checkbox
                      id={`${id}month${index}`}
                      disabled={busy}
                      checked={draft.confirmedMonths.includes(row.month)}
                      onCheckedChange={(value) =>
                        toggle("confirmedMonths", row.month, value)
                      }
                    />
                    {monthText(row.month)} · {row.count} transactions
                  </label>
                ))}
              </fieldset>
            )}
            <div className="pulse-financial-field tw:mt-3">
              <label htmlFor={`${id}-search`}>Find essential expenses</label>
              <input
                id={`${id}-search`}
                value={search}
                type="search"
                onChange={(event) => setSearch(event.currentTarget.value)}
              />
            </div>
            <ul className="tw:m-0 tw:max-h-72 tw:overflow-y-auto tw:list-none tw:divide-y tw:divide-line tw:p-0">
              {a.categories
                .filter((row) =>
                  row.name.toLowerCase().includes(search.toLowerCase()),
                )
                .map((row, index) => (
                  <li className="tw:py-2" key={row.name}>
                    <label
                      htmlFor={`${id}category${index}`}
                      className="tw:flex tw:items-start tw:gap-2 tw:text-sm"
                    >
                      <Checkbox
                        id={`${id}category${index}`}
                        disabled={busy}
                        checked={draft.essentialCategories.includes(row.name)}
                        onCheckedChange={(value) =>
                          toggle("essentialCategories", row.name, value)
                        }
                      />
                      <span className="tw:min-w-0 tw:flex-1">
                        {row.identity ? (
                          <CategoryLabel
                            presentation="plain"
                            {...row.identity}
                          />
                        ) : (
                          row.name
                        )}
                        {row.suggested && (
                          <small className="tw:block tw:text-xs tw:text-subtle">
                            Suggested essential
                          </small>
                        )}
                      </span>
                      <span className="tw:shrink-0 tw:tabular-nums">
                        {money(row.monthly)} / month
                      </span>
                    </label>
                  </li>
                ))}
            </ul>
          </details>
          <div className="tw:flex tw:flex-wrap tw:gap-2">
            <Button type="submit" disabled={busy}>
              Save &amp; calculate
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy || dirty || !a.ready}
              onClick={() =>
                void run(async () => {
                  const check = await props.check();
                  setStatus(
                    !check.complete
                      ? "Some cash-flow details are missing. Review Cash Outlook before relying on the estimate."
                      : check.firstNegative
                        ? `Saving ${money(check.monthly)} per month would take chequing below zero on ${dateText(check.firstNegative.date)}.`
                        : check.canAfford
                          ? `The forecast supports ${money(check.monthly)} per month through ${dateText(check.end)}. Lowest cash: ${money(check.minimum)}.`
                          : "The estimate leaves insufficient cash for the buffer or reserved payments.",
                  );
                })
              }
            >
              Test in Cash Outlook
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy || dirty || !a.ready}
              onClick={() =>
                void run(async () => {
                  const { id: goal } = await props.track();
                  props.refreshGoals();
                  await replace();
                  setOpen(false);
                  setStatus("Emergency cushion saved to Savings goals.");
                  document
                    .getElementById(`goal-${goal}`)
                    ?.scrollIntoView({ block: "nearest" });
                })
              }
            >
              {data.trackedGoal ? "Update goal target" : "Track as a goal"}
            </Button>
          </div>
        </form>
      </details>
      {error && (
        <p role="alert" className="tw:mt-2 tw:text-sm tw:text-negative">
          {error}
        </p>
      )}
      {status && (
        <p role="status" className="tw:mt-2 tw:text-sm tw:text-subtle">
          {status}
        </p>
      )}
      {dirty ? (
        <p className="tw:text-sm tw:text-subtle">
          Inputs changed. Save and calculate to refresh the target.
        </p>
      ) : a.ready ? (
        <>
          <dl className="tw:m-0 tw:mt-3 tw:grid tw:grid-cols-2 tw:gap-3 tw:sm:grid-cols-4">
            {[
              ["Essentials per month", a.essentialMonthly],
              ["3-month cushion", a.threeMonths],
              ["6-month cushion", a.sixMonths],
              ["Still to build", a.gap],
            ].map(([label, value]) => (
              <div key={label} className="tw:min-w-0">
                <dt className="tw:text-sm tw:text-subtle">{label}</dt>
                <dd className="tw:m-0 tw:font-semibold tw:tabular-nums tw:wrap-anywhere">
                  {money(Number(value))}
                </dd>
              </div>
            ))}
          </dl>
          <p className="tw:mt-3 tw:text-sm">
            Save <strong>{money(a.monthlyToTarget)} per month</strong> to reach
            a {a.targetMonths}-month cushion in {a.buildMonths} months. Current
            coverage: {a.coverageMonths.toFixed(1)} months.
          </p>
          <p className="tw:text-sm tw:text-subtle">
            {!a.incomeKnown
              ? "Income needs review."
              : a.savingsFitsObserved
                ? "Fits observed monthly surplus."
                : "Above observed monthly surplus."}
          </p>
          {a.payrollWarning && (
            <p className="tw:text-sm tw:text-subtle">{a.payrollWarning}</p>
          )}
          <details className="tw:my-2 tw:text-sm">
            <summary className="tw:cursor-pointer tw:font-medium">
              How this is calculated
            </summary>
            <p>
              {a.incomeSource} · {money(a.monthlyIncome)} per month.{" "}
              {money(a.afterObservedSpending)} remains after observed spending.
            </p>
            {a.notes.map((note) => (
              <p className="tw:text-subtle" key={note}>
                {note}
              </p>
            ))}
          </details>
        </>
      ) : (
        <p className="tw:text-sm tw:text-subtle">
          {draft.source === "history"
            ? "Review the completed months and essential expenses."
            : "Add or select essential costs to calculate the target."}
        </p>
      )}
      <a
        className="tw:text-sm tw:text-accent"
        href="https://www.canada.ca/en/financial-consumer-agency/services/savings-investments/setting-up-emergency-funds.html"
        target="_blank"
        rel="noreferrer"
      >
        FCAC emergency savings information
      </a>
    </section>
  );
}
function Cushion(props: Props) {
  const key = ["cushion", ...props.scope];
  const query = useQueryClient();
  const result = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => props.read(signal),
  });
  useEffect(() => {
    const update = () =>
      void query.invalidateQueries({ queryKey: ["cushion"] });
    document.addEventListener("pulse:financial-records-changed", update);
    return () =>
      document.removeEventListener("pulse:financial-records-changed", update);
  }, [query]);
  return result.data ? (
    <CushionForm
      data={result.data}
      props={props}
      replace={async () => (await result.refetch()).data}
    />
  ) : result.error ? (
    <div className="pulse-panel">
      <p role="alert" className="tw:text-negative">
        {errText(result.error)}
      </p>
      <Button variant="outline" onClick={() => void result.refetch()}>
        Retry
      </Button>
    </div>
  ) : (
    <p role="status" className="tw:text-sm tw:text-subtle">
      Loading cushion estimate…
    </p>
  );
}
export function mountCushion(host: HTMLElement) {
  const root = createRoot(host);
  return (props: Props | null) =>
    root.render(
      props ? (
        <QueryClientProvider client={client}>
          <Cushion key={JSON.stringify(props.scope)} {...props} />
        </QueryClientProvider>
      ) : null,
    );
}
