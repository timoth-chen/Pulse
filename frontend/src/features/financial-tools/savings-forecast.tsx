import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { type FormEvent, useId, useState } from "react";
import { createRoot } from "react-dom/client";
import { Plot, ValuesTable } from "../../components/charts/presentation";
import { cadAmount } from "../../components/financial/currency-input";
import {
  AmountField,
  SelectField,
} from "../../components/financial/financial-fields";
import { money } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";

type Inputs = { start: number; monthly: number; rate: number; years: number };
type Scenario = Inputs & { id: string; name: string };
type Account = {
  id: string;
  name: string;
  balance: number;
  type: string;
  archived?: boolean;
};
type Props = {
  scope: readonly [string, string];
  read: (
    signal: AbortSignal,
  ) => Promise<{ accounts: Account[]; scenarios: Scenario[] }>;
  save: (
    id: string,
    body: Inputs & { name: string },
  ) => Promise<{ item: Scenario }>;
  remove: (id: string) => Promise<void>;
};
type Draft = {
  start: string;
  monthly: string;
  rate: string;
  years: string;
  name: string;
  account: string;
  selected: string;
};
const initial: Draft = {
  start: "0",
  monthly: "0",
  rate: "0",
  years: "5",
  name: "",
  account: "",
  selected: "",
};
const drafts = new Map<string, Draft>();
const client = new QueryClient({
  defaultOptions: {
    queries: { retry: false, staleTime: 15_000, gcTime: 120_000 },
  },
});

export function projectSavings({ start, monthly, rate, years }: Inputs) {
  const annual = [start];
  let value = start;
  for (let month = 1; month <= years * 12; month++) {
    value = value * (1 + rate / 1200) + monthly;
    if (month % 12 === 0) annual.push(value);
  }
  const contributions = start + monthly * years * 12;
  return { annual, value, contributions, growth: value - contributions };
}
const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "The scenario could not be updated.";
function Forecast(props: Props) {
  const id = useId();
  const draftKey = JSON.stringify(props.scope);
  const queryKey = ["savings-forecast", ...props.scope];
  const query = useQueryClient();
  const [draft, setDraft] = useState(() => drafts.get(draftKey) || initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [confirm, setConfirm] = useState(false);
  const data = useQuery({
    queryKey,
    queryFn: ({ signal }) => props.read(signal),
  });
  function set(patch: Partial<Draft>) {
    const next = { ...draft, ...patch };
    drafts.set(draftKey, next);
    setDraft(next);
    setError("");
    setStatus("");
  }
  const options =
    data.data?.accounts.filter(
      (row) =>
        !row.archived &&
        ["checking", "savings", "investment", "cash"].includes(row.type) &&
        Number.isFinite(row.balance) &&
        row.balance >= 0,
    ) || [];
  const account = options.find((row) => row.id === draft.account);
  let input: Inputs | undefined;
  try {
    const start = account?.balance ?? cadAmount(draft.start),
      monthly = cadAmount(draft.monthly),
      rate = Number(draft.rate),
      years = Number(draft.years);
    if (
      start >= 0 &&
      monthly >= 0 &&
      Number.isFinite(rate) &&
      rate >= 0 &&
      rate <= 50 &&
      [1, 5, 10, 20, 30].includes(years)
    )
      input = { start, monthly, rate, years };
  } catch {}
  const projection = input ? projectSavings(input) : undefined;
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = draft.name.trim();
    if (!input || !name) {
      setError("Enter a scenario name and valid assumptions.");
      return;
    }
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const { item } = await props.save(draft.selected, { ...input, name });
      set({ selected: item.id, name: item.name });
      await query.invalidateQueries({ queryKey });
      setStatus("Scenario saved.");
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    setBusy(true);
    setError("");
    try {
      await props.remove(draft.selected);
      set({ selected: "", name: "" });
      await query.invalidateQueries({ queryKey });
      setConfirm(false);
      setStatus("Scenario deleted.");
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="tw:grid tw:min-w-0 tw:gap-4">
      <section className="pulse-panel tw:grid tw:gap-3">
        <div>
          <h3 className="tw:m-0 tw:text-base">Savings forecast</h3>
          <p className="tw:m-0 tw:text-sm tw:text-subtle">
            Project monthly saving and assumed growth. Choose a recorded
            starting balance or enter your own amount.
          </p>
        </div>
        {data.error && (
          <div className="tw:flex tw:items-center tw:gap-2">
            <p role="alert" className="tw:text-negative">
              {errorText(data.error)}
            </p>
            <Button variant="outline" onClick={() => void data.refetch()}>
              Retry
            </Button>
          </div>
        )}
        <form
          className="pulse-financial-form"
          onSubmit={(event) => void save(event)}
        >
          <div className="pulse-financial-fields">
            <SelectField
              label="Starting balance source"
              value={draft.account}
              disabled={busy}
              options={[
                { value: "", label: "Enter manually" },
                ...options.map((option) => ({
                  value: option.id,
                  label: option.name,
                })),
              ]}
              change={(value) => {
                const source = options.find((option) => option.id === value);
                set({
                  account: value,
                  ...(source ? { start: String(source.balance) } : {}),
                });
              }}
            />
            <AmountField
              label="Starting savings · CAD"
              value={account ? String(account.balance) : draft.start}
              change={(value) => set({ start: value, account: "" })}
              required
              disabled={busy}
            />
            <AmountField
              label="Monthly contribution · CAD"
              value={draft.monthly}
              change={(value) => set({ monthly: value })}
              required
              disabled={busy}
            />
            <div className="pulse-financial-field">
              <label htmlFor={`${id}-rate`}>Annual growth assumption (%)</label>
              <input
                id={`${id}-rate`}
                value={draft.rate}
                type="number"
                min="0"
                max="50"
                step=".1"
                onChange={(event) => set({ rate: event.currentTarget.value })}
                required
                disabled={busy}
              />
            </div>
            <SelectField
              label="Years"
              value={draft.years}
              options={[1, 5, 10, 20, 30].map((year) => ({
                value: String(year),
                label: String(year),
              }))}
              change={(value) => set({ years: value })}
              disabled={busy}
            />
            <SelectField
              label="Saved scenarios"
              value={draft.selected}
              disabled={busy}
              options={[
                { value: "", label: "New scenario" },
                ...(data.data?.scenarios || []).map((item) => ({
                  value: item.id,
                  label: item.name,
                })),
              ]}
              change={(value) => {
                const scenario = data.data?.scenarios.find(
                  (item) => item.id === value,
                );
                if (scenario)
                  set({
                    selected: value,
                    account: "",
                    name: scenario.name,
                    start: String(scenario.start),
                    monthly: String(scenario.monthly),
                    rate: String(scenario.rate),
                    years: String(scenario.years),
                  });
                else set({ selected: "", name: "" });
              }}
            />
            <div className="pulse-financial-field">
              <label htmlFor={`${id}-name`}>Scenario name</label>
              <input
                id={`${id}-name`}
                value={draft.name}
                maxLength={120}
                onChange={(event) => set({ name: event.currentTarget.value })}
                disabled={busy}
              />
            </div>
          </div>
          <div className="tw:flex tw:flex-wrap tw:gap-2">
            <Button type="submit" disabled={busy || !input}>
              Save scenario
            </Button>
            {draft.selected && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setConfirm(true)}
                disabled={busy}
              >
                Delete scenario
              </Button>
            )}
          </div>
        </form>
        {status && (
          <p role="status" className="tw:m-0 tw:text-sm tw:text-positive">
            {status}
          </p>
        )}
        {error && !confirm && (
          <p role="alert" className="tw:m-0 tw:text-sm tw:text-negative">
            {error}
          </p>
        )}
      </section>
      {projection ? (
        <section className="pulse-panel tw:min-w-0">
          <h3 className="tw:m-0 tw:text-lg">
            {money(projection.value)} after {draft.years}{" "}
            {draft.years === "1" ? "year" : "years"}
          </h3>
          <p className="tw:text-sm tw:text-subtle">
            Starting savings and contributions {money(projection.contributions)}{" "}
            · Assumed growth {money(projection.growth)}.
          </p>
          <Plot
            title="Projected savings by year"
            options={(palette) => ({
              grid: { left: 60, right: 16, top: 12, bottom: 36 },
              tooltip: {
                trigger: "axis",
                valueFormatter: (value) =>
                  typeof value === "number" ? money(value) : "—",
              },
              xAxis: {
                type: "category",
                data: projection.annual.map((_, i) =>
                  i === 0 ? "Start" : `Year ${i}`,
                ),
                axisLabel: { color: palette.muted, hideOverlap: true },
              },
              yAxis: {
                type: "value",
                axisLabel: { color: palette.muted },
                splitLine: { lineStyle: { color: palette.line } },
              },
              series: [
                {
                  name: "Projected balance",
                  type: "line",
                  data: projection.annual,
                  lineStyle: { color: palette.accent },
                  itemStyle: { color: palette.accent },
                  showSymbol: false,
                },
              ],
            })}
          />
          <details>
            <summary className="tw:cursor-pointer tw:text-sm tw:font-medium">
              View annual balances
            </summary>
            <ValuesTable
              columns={["Year", "Projected balance"]}
              rows={projection.annual.map((value, index) => [
                index === 0 ? "Start" : String(index),
                money(value),
              ])}
            />
          </details>
          <p className="tw:text-sm tw:text-subtle">
            Contributions are applied at the end of each month. Estimates
            exclude taxes and account fees.
          </p>
        </section>
      ) : (
        <p className="tw:text-sm tw:text-subtle">
          Enter nonnegative savings and a growth assumption from 0% to 50%.
        </p>
      )}
      {confirm && (
        <Dialog
          open
          onOpenChange={(open, event) => {
            if (busy) event.cancel();
            else if (!open) setConfirm(false);
          }}
        >
          <DialogContent>
            <div className="tw:pr-8">
              <DialogTitle>Delete savings scenario?</DialogTitle>
              <DialogDescription>{draft.name}</DialogDescription>
            </div>
            {error && (
              <p role="alert" className="tw:text-negative">
                {error}
              </p>
            )}
            <div className="tw:flex tw:flex-wrap tw:justify-end tw:gap-2">
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => setConfirm(false)}
              >
                Keep scenario
              </Button>
              <Button
                variant="outline"
                className="tw:text-negative"
                disabled={busy}
                onClick={() => void remove()}
              >
                Delete scenario
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
export function mountSavingsForecast(host: HTMLElement) {
  const root = createRoot(host);
  return (props: Props | null) =>
    root.render(
      props ? (
        <QueryClientProvider client={client}>
          <Forecast key={JSON.stringify(props.scope)} {...props} />
        </QueryClientProvider>
      ) : null,
    );
}
