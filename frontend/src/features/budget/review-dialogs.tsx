import { ArrowDown, ArrowUp } from "lucide-react";
import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useId,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import { transactionEntityPath } from "../../app/shell/routes";
import { SelectField } from "../../components/financial/financial-fields";
import { FinancialMonth } from "../../components/financial/financial-month";
import {
  dateText,
  money,
  monthText,
  signedMoney,
} from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import { Checkbox } from "../../components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";

type ShellProps = {
  title: string;
  description: string;
  children: ReactNode;
  actions?: ReactNode;
  busy?: boolean;
  side?: boolean;
  dismiss?: boolean;
  onClose: () => void;
};
function ReviewDialog({
  title,
  description,
  children,
  actions,
  busy,
  side,
  dismiss,
  onClose,
}: ShellProps) {
  const [open, setOpen] = useState(true);
  return (
    <Dialog
      open={open && !dismiss}
      onOpenChange={(next, event) => {
        if (busy) event.cancel();
        else setOpen(next);
      }}
      onOpenChangeComplete={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent side={side}>
        <div className="tw:pr-8">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </div>
        <div className="tw:min-h-0 tw:min-w-0 tw:overflow-y-auto tw:pr-1">
          {children}
        </div>
        <div className="tw:flex tw:flex-wrap tw:justify-end tw:gap-2">
          <Button
            variant="outline"
            type="button"
            disabled={busy}
            onClick={() => setOpen(false)}
          >
            {actions ? "Cancel" : "Close"}
          </Button>
          {actions}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function mount(render: (close: () => void) => ReactNode) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  function close() {
    if (host.isConnected) {
      root.unmount();
      host.remove();
    }
  }
  root.render(render(close));
  return close;
}
function message(failure: unknown) {
  return failure instanceof Error
    ? failure.message
    : "The Budget request could not be completed.";
}
function useRead<T>(read: (signal: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  const [retry, setRetry] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Explicit retries repeat the current scoped read.
  useEffect(() => {
    const abort = new AbortController();
    void read(abort.signal).then(
      (data) => {
        if (!abort.signal.aborted) setState({ data });
      },
      (failure) => {
        if (!abort.signal.aborted) setState({ error: message(failure) });
      },
    );
    return () => abort.abort();
  }, [read, retry]);
  return {
    state,
    retry: () => {
      setState({});
      setRetry((count) => count + 1);
    },
  };
}
function ReadStatus({ error, retry }: { error?: string; retry: () => void }) {
  return error ? (
    <div className="tw:grid tw:justify-items-start tw:gap-2">
      <p role="alert" className="tw:text-negative">
        {error}
      </p>
      <Button variant="outline" onClick={retry}>
        Retry
      </Button>
    </div>
  ) : (
    <p role="status" className="tw:text-sm tw:text-subtle">
      Loading…
    </p>
  );
}

type OrderRow = {
  key: string;
  name: string;
  person: string;
  kind: string;
  section: string;
};
function Order({
  rows,
  save,
  close,
}: {
  rows: OrderRow[];
  save: (keys: string[]) => Promise<void>;
  close: () => void;
}) {
  const [order, setOrder] = useState(rows);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  function move(index: number, offset: number) {
    const current = order[index],
      next = order[index + offset];
    if (!next || current.section !== next.section) return;
    const updated = [...order];
    [updated[index], updated[index + offset]] = [next, current];
    setOrder(updated);
    setAnnouncement(`${current.name} moved ${offset < 0 ? "up" : "down"}.`);
  }
  async function submit() {
    setBusy(true);
    setError("");
    try {
      await save(order.map((row) => row.key));
      close();
    } catch (failure) {
      setError(message(failure));
      setBusy(false);
    }
  }
  return (
    <ReviewDialog
      title="Reorder budget groups"
      description="Move groups within each plan section. The order is saved for your profile and owner view."
      busy={busy}
      onClose={close}
      actions={
        <Button
          onClick={() => void submit()}
          disabled={
            busy || order.every((row, index) => row.key === rows[index]?.key)
          }
        >
          Save order
        </Button>
      }
    >
      <ul className="tw:m-0 tw:list-none tw:divide-y tw:divide-line tw:p-0">
        {order.map((row, index) => (
          <li
            key={row.key}
            className="tw:grid tw:grid-cols-[minmax(0,1fr)_auto_auto] tw:items-center tw:gap-2 tw:py-2"
          >
            <div className="tw:wrap-anywhere">
              <strong>{row.name}</strong>
              <span className="tw:block tw:text-sm tw:text-subtle">
                {row.person || "Everyone"} · {row.kind}
              </span>
            </div>
            <Button
              aria-label={`Move ${row.name} up`}
              size="icon"
              variant="ghost"
              disabled={busy}
              aria-disabled={order[index - 1]?.section !== row.section}
              onClick={() => move(index, -1)}
            >
              <ArrowUp aria-hidden />
            </Button>
            <Button
              aria-label={`Move ${row.name} down`}
              size="icon"
              variant="ghost"
              disabled={busy}
              aria-disabled={order[index + 1]?.section !== row.section}
              onClick={() => move(index, 1)}
            >
              <ArrowDown aria-hidden />
            </Button>
          </li>
        ))}
      </ul>
      <span role="status" className="tw:sr-only">
        {announcement}
      </span>
      {error && (
        <p role="alert" className="tw:text-negative">
          {error}
        </p>
      )}
    </ReviewDialog>
  );
}

type Source = {
  category: string;
  targetType: string;
  budgetType: string;
  person: string;
  amount: number;
  group: string;
  source: string;
  reasons: string[];
};
type Preview = {
  month: string;
  employers: string[];
  employer: string;
  items: Source[];
  payrollWarning?: string;
};
type SourceProps = {
  month: string;
  read: (employer: string, signal: AbortSignal) => Promise<Preview>;
  save: (items: Source[]) => Promise<void>;
};
function Sources({
  month,
  read,
  save,
  close,
}: SourceProps & { close: () => void }) {
  const id = useId();
  const [employer, setEmployer] = useState("");
  const [preview, setPreview] = useState<Preview>();
  const [unchecked, setUnchecked] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Explicit retries repeat the current scoped read.
  useEffect(() => {
    const abort = new AbortController();
    void read(employer, abort.signal).then(
      (data) => {
        if (!abort.signal.aborted) setPreview(data);
      },
      (failure) => {
        if (!abort.signal.aborted) setError(message(failure));
      },
    );
    return () => abort.abort();
  }, [employer, read, retry]);
  const ready = preview?.employer === employer;
  const selected = ready
    ? preview.items.filter((_, index) => !unchecked.includes(index))
    : [];
  async function submit() {
    setBusy(true);
    setError("");
    try {
      await save(selected);
      close();
    } catch (failure) {
      setError(message(failure));
      setBusy(false);
    }
  }
  return (
    <ReviewDialog
      title="Review automatic planning sources"
      description={`Use selected bill and payroll estimates as manual overrides for ${monthText(month)}.`}
      busy={busy}
      onClose={close}
      actions={
        <Button
          disabled={busy || !selected.length}
          onClick={() => void submit()}
        >
          Use selected estimates
        </Button>
      }
    >
      {preview && preview.employers.length > 1 && (
        <div className="pulse-financial-form tw:mb-3">
          <SelectField
            label="Payroll employer"
            value={employer}
            options={[
              { value: "", label: "All employers" },
              ...preview.employers.map((value) => ({ value, label: value })),
            ]}
            disabled={busy}
            change={(value) => {
              setEmployer(value);
              setUnchecked([]);
              setError("");
            }}
          />
        </div>
      )}
      {ready ? (
        <>
          {preview.payrollWarning && (
            <p className="tw:text-sm tw:text-subtle">
              {preview.payrollWarning}
            </p>
          )}
          {preview.items.length ? (
            <ul className="tw:m-0 tw:list-none tw:divide-y tw:divide-line tw:p-0">
              {preview.items.map((row, index) => (
                <li
                  key={JSON.stringify([
                    row.source,
                    row.category,
                    row.person,
                    row.group,
                  ])}
                >
                  <label
                    htmlFor={`${id}-source-${index}`}
                    className="tw:grid tw:grid-cols-[auto_minmax(0,1fr)_auto] tw:items-start tw:gap-3 tw:py-2 tw:text-sm"
                  >
                    <Checkbox
                      id={`${id}-source-${index}`}
                      checked={!unchecked.includes(index)}
                      disabled={busy}
                      aria-label={`${row.category} · ${row.person || "Everyone"}`}
                      onCheckedChange={(checked) =>
                        setUnchecked((current) =>
                          checked
                            ? current.filter((value) => value !== index)
                            : [...current, index],
                        )
                      }
                    />
                    <span className="tw:wrap-anywhere">
                      <strong>{row.category}</strong>
                      <span className="tw:block tw:text-xs tw:text-subtle">
                        {[row.person, ...row.reasons]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                    <strong className="tw:whitespace-nowrap tw:tabular-nums">
                      {money(row.amount)}
                    </strong>
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <p className="tw:text-sm tw:text-subtle">
              No estimates available for these sources.
            </p>
          )}
          {error && (
            <p role="alert" className="tw:text-negative">
              {error}
            </p>
          )}
        </>
      ) : (
        <ReadStatus
          error={error}
          retry={() => {
            setError("");
            setRetry((value) => value + 1);
          }}
        />
      )}
    </ReviewDialog>
  );
}

type Allocation = {
  id: string;
  date: string;
  merchant: string;
  account?: string;
  category: string;
  person?: string;
  amount: number;
  budgetRepayment?: boolean;
  sourceAmount?: number;
  fundedBy?: string;
  outsideExpense?: boolean;
  tags?: string;
};
type LedgerProps = {
  category: string;
  month: string;
  person: string;
  parent: boolean;
  read: (
    signal: AbortSignal,
  ) => Promise<{ rows: Allocation[]; actual: number }>;
  prepareOpen: (id: string) => Promise<() => void>;
};
function Ledger({
  category,
  month,
  person,
  parent,
  read,
  prepareOpen,
  close,
}: LedgerProps & { close: () => void }) {
  const { state, retry } = useRead(read);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [next, setNext] = useState<() => void>();
  async function go(id: string) {
    setPending(true);
    setError("");
    try {
      const open = await prepareOpen(id);
      setNext(() => open);
    } catch (failure) {
      setError(message(failure));
      setPending(false);
    }
  }
  return (
    <ReviewDialog
      title={category}
      side
      description={`${monthText(month)} · ${person || "Everyone"} · recorded allocations`}
      onClose={() => {
        close();
        next?.();
      }}
      dismiss={!!next}
      busy={pending}
    >
      <a
        className="pulse-context-link"
        href={transactionEntityPath(
          parent ? "category-group" : "category",
          category,
          {
            from: `${month}-01`,
            to: new Date(
              Date.UTC(Number(month.slice(0, 4)), Number(month.slice(-2)), 0),
            )
              .toISOString()
              .slice(0, 10),
          },
        )}
      >
        Open Transactions
      </a>
      {!state.data ? (
        <ReadStatus error={state.error} retry={retry} />
      ) : state.data.rows.length ? (
        <>
          <p className="tw:font-semibold tw:tabular-nums">
            Posted total {money(state.data.actual)}
          </p>
          <ul className="tw:m-0 tw:list-none tw:divide-y tw:divide-line tw:p-0">
            {state.data.rows.map((row, index) => (
              <li
                // biome-ignore lint/suspicious/noArrayIndexKey: Multiple recorded parts of the same transaction can be identical.
                key={`${row.id}-${index}`}
                className="tw:grid tw:grid-cols-[minmax(0,1fr)_auto] tw:items-start tw:gap-2 tw:py-2"
              >
                <div className="tw:min-w-0">
                  <Button
                    variant="link"
                    className="tw:h-auto tw:min-h-8 tw:justify-start tw:px-0 tw:text-start tw:whitespace-normal tw:wrap-anywhere"
                    disabled={pending}
                    onClick={() => void go(row.id)}
                  >
                    {row.merchant || "Transaction"}
                  </Button>
                  <p className="tw:text-xs tw:text-subtle tw:wrap-anywhere">
                    {[
                      dateText(row.date),
                      row.account,
                      row.category !== category && row.category,
                      row.budgetRepayment && "Paid by repayment",
                      row.outsideExpense && "Outside purchase · share settled",
                      row.fundedBy &&
                        row.sourceAmount != null &&
                        `${row.fundedBy} paid ${money(-row.sourceAmount)} · allocated share`,
                      row.tags,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <strong className="tw:pt-1 tw:whitespace-nowrap tw:tabular-nums">
                  {signedMoney(row.amount)}
                </strong>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="tw:text-sm tw:text-subtle">
          No recorded transactions for this category and month.
        </p>
      )}
      {error && (
        <p role="alert" className="tw:text-negative">
          {error}
        </p>
      )}
    </ReviewDialog>
  );
}

type Contribution = {
  id: string;
  splitIndex: number | null;
  date: string;
  merchant: string;
  amount: number;
  person: string;
  paidBy: string;
  budgetMonth: string;
};
type ContributionRead = {
  bill: { id: string; name: string };
  people: string[];
  rows: Contribution[];
};
type Link = {
  transactionId: string;
  splitIndex: number | null;
  person: string;
  month: string;
};
function ContributionRow({
  row,
  people,
  save,
  disabled,
  onBusy,
}: {
  row: Contribution;
  people: string[];
  save: (link: Link) => Promise<void>;
  disabled: boolean;
  onBusy: (busy: boolean) => void;
}) {
  const defaultMonth = row.budgetMonth || row.date.slice(0, 7);
  const [person, setPerson] = useState(row.paidBy || "");
  const [month, setMonth] = useState(defaultMonth);
  const [saved, setSaved] = useState({
    person: row.paidBy || "",
    month: defaultMonth,
  });
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onBusy(true);
    setError("");
    setStatus("");
    try {
      await save({
        transactionId: row.id,
        splitIndex: row.splitIndex,
        person,
        month,
      });
      setSaved({ person, month });
      setStatus(person ? "Contribution linked." : "Contribution unlinked.");
    } catch (failure) {
      setError(message(failure));
    } finally {
      onBusy(false);
    }
  }
  const senderOptions = people.filter((choice) => choice !== row.person);
  return (
    <form
      className="pulse-financial-form tw:gap-2 tw:border-b tw:border-line tw:py-3"
      onSubmit={submit}
    >
      <div className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-2">
        <div className="tw:min-w-0 tw:wrap-anywhere">
          <strong>{row.merchant}</strong>
          <p className="tw:text-xs tw:text-subtle">
            {dateText(row.date)}
            {row.person ? ` · Received by ${row.person}` : ""}
          </p>
        </div>
        <strong className="tw:tabular-nums">{money(row.amount)}</strong>
      </div>
      <div className="pulse-financial-fields">
        <SelectField
          label="Sent by"
          value={person}
          options={[
            { value: "", label: "Unlinked" },
            ...senderOptions.map((value) => ({ value, label: value })),
          ]}
          disabled={disabled}
          change={setPerson}
        />
        <div className="pulse-financial-field">
          <span className="tw:text-subtle">Bill month</span>
          <FinancialMonth
            label="Bill month"
            value={month}
            onChange={setMonth}
            allowFuture
            disabled={disabled}
          />
        </div>
      </div>
      <div>
        <Button
          type="submit"
          disabled={
            disabled ||
            (saved.person === person && (!person || saved.month === month))
          }
        >
          Save link
        </Button>
      </div>
      {status && (
        <p role="status" className="tw:text-positive">
          {status}
        </p>
      )}
      {error && (
        <p role="alert" className="tw:text-negative">
          {error}
        </p>
      )}
    </form>
  );
}
function Contributions({
  read,
  save,
  close,
}: {
  read: (signal: AbortSignal) => Promise<ContributionRead>;
  save: (link: Link) => Promise<void>;
  close: () => void;
}) {
  const { state, retry } = useRead(read);
  const [busy, setBusy] = useState(false);
  return (
    <ReviewDialog
      title="Shared contributions"
      description={
        state.data
          ? `Link a recorded household contribution to ${state.data.bill.name} and its bill month.`
          : "Review recorded payments for this shared bill."
      }
      busy={busy}
      onClose={close}
    >
      {!state.data ? (
        <ReadStatus error={state.error} retry={retry} />
      ) : state.data.rows.length ? (
        state.data.rows.map((row) => (
          <ContributionRow
            key={`${row.id}:${row.splitIndex ?? "parent"}`}
            row={row}
            people={state.data?.people ?? []}
            save={save}
            disabled={busy}
            onBusy={setBusy}
          />
        ))
      ) : (
        <p className="tw:text-sm tw:text-subtle">
          No incoming transactions in this bill’s category.
        </p>
      )}
    </ReviewDialog>
  );
}

export function openOrderReview(
  props: Omit<Parameters<typeof Order>[0], "close">,
) {
  return mount((close) => <Order {...props} close={close} />);
}
export function openSourceReview(props: SourceProps) {
  return mount((close) => <Sources {...props} close={close} />);
}
export function openBudgetLedger(props: LedgerProps) {
  return mount((close) => <Ledger {...props} close={close} />);
}
export function openContributionReview(
  props: Omit<Parameters<typeof Contributions>[0], "close">,
) {
  return mount((close) => <Contributions {...props} close={close} />);
}
type RemovalProps = {
  category: string;
  month: string;
  remove: () => Promise<void>;
};
function Removal({
  category,
  month,
  remove,
  close,
}: RemovalProps & { close: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit() {
    setBusy(true);
    setError("");
    try {
      await remove();
      close();
    } catch (failure) {
      setError(message(failure));
      setBusy(false);
    }
  }
  return (
    <ReviewDialog
      title="Remove allocation"
      description={`Remove the ${category} limit from ${monthText(month)} onward?`}
      busy={busy}
      onClose={close}
      actions={
        <Button
          variant="outline"
          className="tw:text-negative"
          disabled={busy}
          onClick={() => void submit()}
        >
          Remove allocation
        </Button>
      }
    >
      {error && (
        <p role="alert" className="tw:text-negative">
          {error}
        </p>
      )}
    </ReviewDialog>
  );
}
export function openAllocationRemoval(props: RemovalProps) {
  return mount((close) => <Removal {...props} close={close} />);
}
