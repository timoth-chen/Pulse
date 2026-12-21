import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  CategorySelect,
  type FinancialCategory,
} from "../../components/financial/category-select";
import {
  cadAmount,
  positiveCad,
} from "../../components/financial/currency-input";
import { Disclosure } from "../../components/financial/display";
import { FinancialDate } from "../../components/financial/financial-date";
import {
  AmountField,
  SelectField,
} from "../../components/financial/financial-fields";
import {
  dateText,
  money,
  signedMoney,
  today,
} from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";
import type { SelectOption } from "../../components/ui/select";

type PurchasePlan = {
  kind: "vehicle" | "property";
  expectedPrice: number;
  apr: number | null;
  termMonths: number | null;
  monthlyPayment: number | null;
};
export type DownPaymentPreview = {
  id: string;
  label: string;
  amount: number;
  date: string;
};
type Goal = {
  purchasePlan?: PurchasePlan | null;
  id: string;
  name: string;
  person?: string;
  currentAmount: number;
  targetAmount: number;
  targetDate?: string;
  monthlyContribution?: number;
  accountId?: string;
  note?: string;
};
type Movement = {
  id: string;
  goalId: string;
  date: string;
  kind: string;
  amount: number;
  note?: string;
  transactionId?: string;
  accountId?: string;
};
type Account = { id: string; name: string; type?: string; archived?: boolean };
type Data = {
  goals: Goal[];
  events: Movement[];
  accounts: Account[];
  categories: FinancialCategory[];
};
type Intent = "edit" | "move" | "spend" | "remove";
type Command = Record<string, string | number | PurchasePlan | null>;
type Props = {
  profile: string;
  owner: string;
  defaultOwner: string;
  owners: SelectOption[];
  spendTarget?: { id: string; request: number };
  read: (signal: AbortSignal) => Promise<Data>;
  save: (mode: Intent, id: string | undefined, body: Command) => Promise<void>;
  transaction: (id: string) => void;
  previewDownPayment: (preview: DownPaymentPreview) => void;
};
const client = new QueryClient({
  defaultOptions: {
    queries: { retry: false, staleTime: 20_000, gcTime: 90_000 },
  },
});
const labels: Record<string, string> = {
  contribution: "Contribution",
  withdrawal: "Withdrawal",
  purchase: "Purchase",
  "balance-adjustment": "Balance adjustment",
};
const optionalAmount = (text: string) => (text.trim() ? cadAmount(text) : 0);
const byId = (accounts: Account[], id?: string) =>
  accounts.find((row) => row.id === id)?.name;
const errorText = (error: unknown) =>
  error instanceof Error
    ? error.message
    : "The savings goal could not be updated.";

function GoalDialog({
  mode,
  goal,
  data,
  props,
  close,
  onSaved,
}: {
  mode: Intent;
  goal?: Goal;
  data: Data;
  props: Props;
  close: () => void;
  onSaved: () => void;
}) {
  const id = useId();
  const editing = mode === "edit";
  const available = goal?.currentAmount ?? 0;
  const [owner, setOwner] = useState(goal?.person ?? props.defaultOwner);
  const [selected, setSelected] = useState(
    mode === "spend" || editing ? goal?.accountId || "" : "",
  );
  const [category, setCategory] = useState("Shopping");
  const [date, setDate] = useState(editing ? goal?.targetDate || "" : today());
  const [target, setTarget] = useState(goal?.targetAmount?.toString() || "");
  const [current, setCurrent] = useState(goal?.currentAmount?.toString() || "");
  const [monthly, setMonthly] = useState(
    goal?.monthlyContribution?.toString() || "",
  );
  const [planKind, setPlanKind] = useState<PurchasePlan["kind"] | "">(
    goal?.purchasePlan?.kind || "",
  );
  const [price, setPrice] = useState(
    String(goal?.purchasePlan?.expectedPrice ?? ""),
  );
  const [assumedPayment, setAssumedPayment] = useState(
    String(goal?.purchasePlan?.monthlyPayment ?? ""),
  );
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const accountOptions = [
    {
      value: "",
      label: mode === "spend" ? "Choose account" : "No linked account",
    },
    ...data.accounts
      .filter((row) => !row.archived || row.id === selected)
      .map((row) => ({
        value: row.id,
        label:
          row.name +
          (row.archived
            ? " · Archived"
            : row.type === "credit"
              ? " · Credit card"
              : ""),
      })),
  ];
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const text = (key: string) => String(form.get(key) || "").trim();
    setError("");
    setBusy(true);
    try {
      let body: Command = {};
      if (editing) {
        const name = text("name");
        if (!name) throw Error("Enter a goal name.");
        body = {
          name,
          person: owner,
          targetAmount: positiveCad(target),
          currentAmount: optionalAmount(current),
          targetDate: date,
          monthlyContribution: optionalAmount(monthly),
          accountId: selected,
          note: text("note"),
          purchasePlan: planKind
            ? {
                kind: planKind,
                expectedPrice: positiveCad(price),
                apr: text("planApr") ? Number(text("planApr")) : null,
                termMonths: text("planTerm") ? Number(text("planTerm")) : null,
                monthlyPayment: assumedPayment.trim()
                  ? cadAmount(assumedPayment)
                  : null,
              }
            : null,
        };
      } else if (mode === "move") {
        const value = cadAmount(amount);
        if (value === 0) throw Error("Enter a nonzero amount.");
        if (
          value < 0 &&
          Math.round(Math.abs(value) * 100) > Math.round(available * 100)
        )
          throw Error(
            "A withdrawal cannot exceed the goal’s current allocation.",
          );
        body = { amount: value, date, accountId: selected, note: text("note") };
      } else if (mode === "spend") {
        const value = positiveCad(amount);
        if (Math.round(value * 100) > Math.round(available * 100))
          throw Error("Choose an amount within the goal’s current allocation.");
        if (!selected || !category || !text("merchant"))
          throw Error("Choose an account and category and enter a merchant.");
        body = {
          amount: value,
          date,
          accountId: selected,
          category,
          merchant: text("merchant"),
        };
      }
      await props.save(mode, goal?.id, body);
      onSaved();
      close();
    } catch (error) {
      setError(errorText(error));
      setBusy(false);
    }
  }
  const title = editing
    ? goal
      ? "Edit savings goal"
      : "Add savings goal"
    : mode === "move"
      ? "Contribute or withdraw"
      : mode === "spend"
        ? "Record a purchase from this goal"
        : "Delete savings goal?";
  return (
    <Dialog
      open
      onOpenChange={(open, event) => {
        if (busy) event.cancel();
        else if (!open) close();
      }}
    >
      <DialogContent>
        <div className="tw:pr-8">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {goal
              ? `${goal.name} · ${money(available)} allocated`
              : "Set aside an amount and track progress toward a target."}
          </DialogDescription>
        </div>
        <form
          className="pulse-financial-form tw:min-h-0 tw:overflow-y-auto tw:pr-1"
          onSubmit={(event) => void submit(event)}
        >
          {mode === "remove" ? (
            <p className="tw:text-sm">
              Remove this goal and its allocation from Savings. Recorded
              purchases stay in Transactions.
            </p>
          ) : (
            <div className="pulse-financial-fields">
              {editing ? (
                <>
                  <div className="pulse-financial-field">
                    <label htmlFor={`${id}-name`}>Goal name</label>
                    <input
                      id={`${id}-name`}
                      name="name"
                      defaultValue={goal?.name}
                      required
                      maxLength={200}
                      disabled={busy}
                    />
                  </div>
                  <SelectField
                    label="Owner"
                    value={owner}
                    disabled={busy}
                    options={[
                      { value: "", label: "Unassigned" },
                      ...props.owners,
                      ...(goal?.person &&
                      !props.owners.some(
                        (option) => option.value === goal.person,
                      )
                        ? [{ value: goal.person, label: goal.person }]
                        : []),
                    ]}
                    change={setOwner}
                  />
                  <AmountField
                    label="Target amount · CAD"
                    value={target}
                    change={setTarget}
                    disabled={busy}
                    required
                  />
                  <AmountField
                    label="Currently allocated · CAD"
                    value={current}
                    change={setCurrent}
                    disabled={busy}
                  />
                  <FinancialDate
                    label="Target date"
                    value={date}
                    onChange={setDate}
                    disabled={busy}
                  />
                  <AmountField
                    label="Planned monthly contribution · CAD"
                    value={monthly}
                    change={setMonthly}
                    disabled={busy}
                  />
                  <div className="tw:col-span-full">
                    <Disclosure label="Future vehicle or property purchase">
                      <div className="pulse-financial-fields">
                        <SelectField
                          label="Purchase type"
                          value={planKind}
                          options={[
                            { value: "", label: "Ordinary savings goal" },
                            { value: "vehicle", label: "Vehicle" },
                            { value: "property", label: "Property" },
                          ]}
                          change={(value) =>
                            setPlanKind(value as typeof planKind)
                          }
                          disabled={busy}
                        />
                        {planKind && (
                          <>
                            <AmountField
                              label="Expected purchase price · CAD"
                              value={price}
                              change={setPrice}
                              disabled={busy}
                              required
                            />
                            <label className="pulse-financial-field">
                              Assumed annual rate (%)
                              <input
                                name="planApr"
                                type="number"
                                min="0"
                                max="100"
                                step="0.01"
                                defaultValue={goal?.purchasePlan?.apr ?? ""}
                                disabled={busy}
                              />
                            </label>
                            <label className="pulse-financial-field">
                              Financing term (months)
                              <input
                                name="planTerm"
                                type="number"
                                min="1"
                                step="1"
                                defaultValue={
                                  goal?.purchasePlan?.termMonths ?? ""
                                }
                                disabled={busy}
                              />
                            </label>
                            <AmountField
                              label="Estimated monthly payment · CAD"
                              value={assumedPayment}
                              change={setAssumedPayment}
                              disabled={busy}
                            />
                          </>
                        )}
                      </div>
                      <p className="tw:text-xs tw:text-ink">
                        Use the goal target as the planned down payment. Enter
                        lender assumptions or a payment estimate for your
                        planning records.
                      </p>
                    </Disclosure>
                  </div>
                </>
              ) : (
                <>
                  {mode === "spend" && (
                    <div className="pulse-financial-field">
                      <label htmlFor={`${id}-merchant`}>Merchant</label>
                      <input
                        id={`${id}-merchant`}
                        name="merchant"
                        required
                        maxLength={200}
                        disabled={busy}
                      />
                    </div>
                  )}
                  <AmountField
                    label="Amount · CAD"
                    value={amount}
                    change={setAmount}
                    disabled={busy}
                    required
                  />
                  <FinancialDate
                    label="Date"
                    value={date}
                    onChange={setDate}
                    disabled={busy}
                    required
                  />
                </>
              )}
              <SelectField
                label={mode === "spend" ? "Paid with" : "Linked account"}
                value={selected}
                options={accountOptions}
                change={setSelected}
                disabled={busy}
              />
              {mode === "spend" ? (
                <CategorySelect
                  label="Category"
                  categories={data.categories}
                  value={category}
                  onChange={setCategory}
                  disabled={busy}
                />
              ) : (
                <div className="pulse-financial-field">
                  <label htmlFor={`${id}-note`}>Note</label>
                  <input
                    id={`${id}-note`}
                    name="note"
                    maxLength={2000}
                    defaultValue={editing ? goal?.note : ""}
                    disabled={busy}
                  />
                </div>
              )}
            </div>
          )}
          {mode === "move" && (
            <p className="tw:text-sm tw:text-subtle">
              Enter a positive amount to allocate savings or a negative amount
              to withdraw an allocation. Bank balances are independent of these
              allocations.
            </p>
          )}
          {mode === "spend" && (
            <p className="tw:text-sm tw:text-subtle">
              Records one expense and reduces the savings allocation by the same
              amount.
            </p>
          )}
          {error && (
            <p role="alert" className="tw:text-sm tw:text-negative">
              {error}
            </p>
          )}
          <div className="tw:flex tw:flex-wrap tw:justify-end tw:gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={close}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant={mode === "remove" ? "outline" : "default"}
              className={mode === "remove" ? "tw:text-negative" : undefined}
              disabled={busy}
            >
              {mode === "remove"
                ? "Delete goal"
                : editing
                  ? "Save goal"
                  : mode === "move"
                    ? "Record allocation"
                    : "Record purchase"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Workspace(props: Props) {
  const key = ["savings-goals", props.profile, props.owner];
  const query = useQueryClient();
  useEffect(() => {
    const refresh = () =>
      void query.invalidateQueries({ queryKey: ["savings-goals"] });
    document.addEventListener("pulse:financial-records-changed", refresh);
    return () =>
      document.removeEventListener("pulse:financial-records-changed", refresh);
  }, [query]);
  const result = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => props.read(signal),
  });
  const [intent, setIntent] = useState<{ mode: Intent; id?: string }>();
  const [message, setMessage] = useState("");
  const data = result.data;
  const handledTarget = useRef(0);
  const [targetError, setTargetError] = useState("");
  useEffect(() => {
    const target = props.spendTarget;
    if (
      !target ||
      !data ||
      result.isFetching ||
      result.error ||
      handledTarget.current === target.request
    )
      return;
    handledTarget.current = target.request;
    const goal = data.goals.find((item) => item.id === target.id);
    if (!goal || goal.currentAmount <= 0) {
      setTargetError(
        "This goal has no available spending allocation in the current view.",
      );
      return;
    }
    setTargetError("");
    setIntent({ mode: "spend", id: goal.id });
  }, [props.spendTarget, data, result.isFetching, result.error]);
  return (
    <div className="tw:grid tw:min-w-0 tw:gap-4">
      <div>
        <Button onClick={() => setIntent({ mode: "edit" })} disabled={!data}>
          Add goal
        </Button>
      </div>
      {targetError && (
        <p role="alert" className="tw:m-0 tw:text-sm tw:text-negative">
          {targetError}
        </p>
      )}
      {message && (
        <p role="status" className="tw:m-0 tw:text-sm tw:text-positive">
          {message}
        </p>
      )}
      {result.error ? (
        <div className="tw:flex tw:items-center tw:gap-2">
          <p role="alert" className="tw:text-negative">
            {errorText(result.error)}
          </p>
          <Button variant="outline" onClick={() => void result.refetch()}>
            Retry
          </Button>
        </div>
      ) : !data ? (
        <p role="status" className="tw:text-sm tw:text-subtle">
          Loading savings goals…
        </p>
      ) : !data.goals.length ? (
        <p className="tw:text-sm tw:text-subtle">
          No savings goals in this owner view.
        </p>
      ) : (
        <div className="tw:grid tw:min-w-0 tw:gap-4 tw:xl:grid-cols-2">
          {data.goals.map((goal) => {
            const remaining =
              Math.max(
                0,
                Math.round(goal.targetAmount * 100) -
                  Math.round(goal.currentAmount * 100),
              ) / 100;
            const fraction =
              goal.targetAmount > 0
                ? goal.currentAmount / goal.targetAmount
                : 0;
            const lead = goal.targetDate
              ? Math.max(
                  1,
                  Math.ceil(
                    (Date.parse(goal.targetDate) - Date.parse(today())) /
                      (86400000 * 30.44),
                  ),
                )
              : null;
            const regular = goal.monthlyContribution || 0;
            const notes = [
              goal.person || "Unassigned",
              byId(data.accounts, goal.accountId),
              goal.targetDate ? `Target ${dateText(goal.targetDate)}` : null,
            ]
              .filter(Boolean)
              .join(" · ");
            const rows = data.events.filter(
              (event) => event.goalId === goal.id,
            );
            return (
              <article
                id={`goal-${goal.id}`}
                tabIndex={-1}
                key={goal.id}
                className="pulse-panel tw:grid tw:min-w-0 tw:content-start tw:gap-3"
              >
                <div className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-2">
                  <div className="tw:min-w-0">
                    <h3 className="tw:m-0 tw:text-base tw:wrap-anywhere">
                      {goal.name}
                    </h3>
                    <p className="tw:m-0 tw:text-sm tw:text-subtle tw:wrap-anywhere">
                      {notes}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    onClick={() => setIntent({ mode: "edit", id: goal.id })}
                  >
                    Edit goal
                  </Button>
                </div>
                <div className="tw:flex tw:flex-wrap tw:items-baseline tw:justify-between tw:gap-2">
                  <div className="tw:min-w-0 tw:wrap-anywhere">
                    <strong className="tw:text-lg tw:tabular-nums">
                      {money(goal.currentAmount)}
                    </strong>{" "}
                    <span className="tw:text-sm tw:text-subtle">
                      of {money(goal.targetAmount)}
                    </span>
                  </div>
                  <strong className="tw:text-sm tw:tabular-nums">
                    {Math.round(fraction * 100)}%
                  </strong>
                </div>
                <div
                  aria-hidden
                  className="tw:h-2 tw:overflow-hidden tw:rounded-full tw:bg-quiet"
                >
                  <div
                    className="tw:h-full tw:rounded-full tw:bg-(--finance-savings)"
                    style={{
                      width: `${Math.max(0, Math.min(100, fraction * 100))}%`,
                    }}
                  />
                </div>
                <p className="tw:m-0 tw:text-sm">
                  {remaining ? `${money(remaining)} to go` : "Target reached"}
                </p>
                {!!(remaining && (regular || lead)) && (
                  <p className="tw:m-0 tw:text-sm tw:text-subtle">
                    {regular > 0
                      ? "At " +
                        money(regular) +
                        " per month, about " +
                        Math.ceil(remaining / regular) +
                        " months."
                      : ""}
                    {lead
                      ? " About " +
                        money(remaining / lead) +
                        " per month by your target date."
                      : ""}
                  </p>
                )}
                {goal.purchasePlan && (
                  <section
                    className="tw:grid tw:gap-2 tw:border-t tw:border-line tw:pt-3"
                    aria-label="Future purchase plan"
                  >
                    <h4 className="tw:text-sm tw:font-semibold">
                      {goal.purchasePlan.kind === "vehicle"
                        ? "Vehicle"
                        : "Property"}{" "}
                      purchase plan
                    </h4>
                    <dl className="tw:grid tw:grid-cols-[minmax(0,1fr)_auto] tw:gap-1 tw:text-sm tw:[&>dd]:text-end tw:[&>dd]:tabular-nums">
                      <dt>Expected price</dt>
                      <dd>{money(goal.purchasePlan.expectedPrice)}</dd>
                      <dt>Down payment target</dt>
                      <dd>{money(goal.targetAmount)}</dd>
                      <dt>Estimated financing</dt>
                      <dd>
                        {money(
                          goal.purchasePlan.expectedPrice - goal.targetAmount,
                        )}
                      </dd>
                      {goal.purchasePlan.apr != null && (
                        <>
                          <dt>Assumed annual rate</dt>
                          <dd>{goal.purchasePlan.apr}%</dd>
                        </>
                      )}
                      {goal.purchasePlan.termMonths != null && (
                        <>
                          <dt>Financing term</dt>
                          <dd>{goal.purchasePlan.termMonths} months</dd>
                        </>
                      )}
                      <dt>Estimated monthly payment</dt>
                      <dd>
                        {goal.purchasePlan.monthlyPayment == null
                          ? "Not entered"
                          : money(goal.purchasePlan.monthlyPayment)}
                      </dd>
                    </dl>
                    <p className="tw:text-xs tw:text-ink">
                      Planning assumptions. The down payment preview uses your
                      Cash Outlook funding account and supports dates within one
                      year.
                    </p>
                    <Button
                      variant="outline"
                      disabled={
                        !goal.targetDate ||
                        goal.targetDate < today() ||
                        Date.parse(goal.targetDate) - Date.parse(today()) >
                          365 * 86400000
                      }
                      onClick={() =>
                        props.previewDownPayment({
                          id: goal.id,
                          label: goal.name,
                          amount: goal.targetAmount,
                          date: goal.targetDate || today(),
                        })
                      }
                    >
                      Simulate down payment
                    </Button>
                  </section>
                )}
                <div className="tw:flex tw:flex-wrap tw:gap-2">
                  <Button
                    variant="outline"
                    onClick={() => setIntent({ mode: "move", id: goal.id })}
                  >
                    Contribute or withdraw
                  </Button>
                  <Button
                    variant="outline"
                    disabled={goal.currentAmount <= 0}
                    onClick={() => setIntent({ mode: "spend", id: goal.id })}
                  >
                    Spend from goal
                  </Button>
                </div>
                <details className="tw:border-t tw:border-line tw:pt-3">
                  <summary className="tw:cursor-pointer tw:font-medium">
                    Activity
                  </summary>
                  {rows.length ? (
                    <ul className="tw:m-0 tw:list-none tw:divide-y tw:divide-line tw:p-0">
                      {rows.map((event) => (
                        <li
                          key={event.id}
                          className="tw:grid tw:grid-cols-[minmax(0,1fr)_auto] tw:items-start tw:gap-2 tw:py-2 tw:text-sm"
                        >
                          <div className="tw:min-w-0 tw:wrap-anywhere">
                            {event.transactionId ? (
                              <Button
                                variant="link"
                                className="tw:px-0"
                                onClick={() => {
                                  if (event.transactionId)
                                    props.transaction(event.transactionId);
                                }}
                              >
                                {labels[event.kind] || event.kind}
                              </Button>
                            ) : (
                              <strong>
                                {labels[event.kind] || event.kind}
                              </strong>
                            )}
                            <p className="tw:m-0 tw:text-xs tw:text-subtle">
                              {[
                                dateText(event.date),
                                byId(data.accounts, event.accountId),
                                event.note,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          </div>
                          <strong className="tw:tabular-nums">
                            {signedMoney(event.amount)}
                          </strong>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="tw:text-sm tw:text-subtle">
                      No recorded movements. The opening allocation is included
                      in the current amount.
                    </p>
                  )}
                  <Button
                    variant="ghost"
                    className="tw:text-negative"
                    onClick={() => setIntent({ mode: "remove", id: goal.id })}
                  >
                    Delete goal
                  </Button>
                </details>
              </article>
            );
          })}
        </div>
      )}
      {intent && data && (
        <GoalDialog
          mode={intent.mode}
          goal={data.goals.find((goal) => goal.id === intent.id)}
          data={data}
          props={props}
          close={() => setIntent(undefined)}
          onSaved={() => {
            setMessage(
              intent.mode === "spend"
                ? "Purchase recorded."
                : intent.mode === "move"
                  ? "Allocation recorded."
                  : intent.mode === "remove"
                    ? "Goal deleted."
                    : "Goal saved.",
            );
            void query.invalidateQueries({ queryKey: key });
          }}
        />
      )}
    </div>
  );
}
export function mountSavings(host: HTMLElement) {
  const root = createRoot(host);
  return (props: Props | null) =>
    root.render(
      props ? (
        <QueryClientProvider client={client}>
          <Workspace
            key={JSON.stringify([props.profile, props.owner])}
            {...props}
          />
        </QueryClientProvider>
      ) : null,
    );
}
