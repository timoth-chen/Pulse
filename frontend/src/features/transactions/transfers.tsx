import { type FormEvent, useId, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  CurrencyInput,
  cadAmount,
} from "../../components/financial/currency-input";
import { FinancialDate } from "../../components/financial/financial-date";
import { dateText, money, today } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";
import { FieldSelect, type SelectOption } from "../../components/ui/select";

type Transfer = {
  id: string;
  date: string;
  amount: number;
  fromAccountName?: string;
  toAccountName?: string;
  scopePartial?: boolean;
};
type TransferDraft = {
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  date: string;
  updateBalances: boolean;
};
type Options = {
  accounts: SelectOption[];
  items: Transfer[];
  save: (draft: TransferDraft) => Promise<Transfer[]>;
  remove: (id: string) => Promise<Transfer[]>;
};

function Transfers({ accounts, items: initial, save, remove }: Options) {
  const [items, setItems] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [fromAccountId, setFrom] = useState("");
  const [toAccountId, setTo] = useState("");
  const [date, setDate] = useState(today());
  const [amount, setAmount] = useState("");
  const [deletion, setDeletion] = useState<Transfer>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const amountId = useId();
  async function commit(action: () => Promise<Transfer[]>) {
    setBusy(true);
    setError("");
    try {
      setItems(await action());
      setEditing(false);
      setDeletion(undefined);
      setAmount("");
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void commit(() =>
      save({
        fromAccountId,
        toAccountId,
        date,
        amount: cadAmount(amount),
        updateBalances: fields.has("apply"),
      }),
    );
  }
  return (
    <section
      className="pulse-dashboard-ui tw:grid tw:gap-3"
      aria-labelledby="transfers-heading"
    >
      <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2">
        <h2 id="transfers-heading" className="pulse-heading">
          Account transfers
        </h2>
        <Button
          variant="outline"
          onClick={() => {
            setError("");
            setEditing(true);
          }}
        >
          Record transfer
        </Button>
      </div>
      <p className="tw:m-0 tw:text-sm tw:text-subtle">
        To match two imported bank records, open one transaction and choose the
        transfer action.
      </p>
      <ul className="tw:m-0 tw:list-none tw:divide-y tw:divide-line tw:p-0">
        {items.map((item) => (
          <li
            key={item.id}
            className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2 tw:py-2"
          >
            <div className="tw:min-w-0 tw:wrap-anywhere">
              <strong>
                {item.fromAccountName || "Other account"} →{" "}
                {item.toAccountName || "Other account"}
              </strong>
              <p className="tw:m-0 tw:text-sm">
                {dateText(item.date)} ·{" "}
                <span className="pulse-money">{money(item.amount)}</span>
              </p>
            </div>
            {!item.scopePartial && (
              <Button
                variant="ghost"
                size="compact"
                onClick={() => {
                  setError("");
                  setDeletion(item);
                }}
              >
                Remove manual transfer
              </Button>
            )}
          </li>
        ))}
      </ul>
      {!items.length && <p>No manual transfers in this view.</p>}
      {editing && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) setEditing(false);
          }}
        >
          <DialogContent>
            <DialogTitle className="pulse-heading">Record transfer</DialogTitle>
            <DialogDescription>
              Record a new movement between tracked accounts.
            </DialogDescription>
            <form className="pulse-financial-form" onSubmit={submit}>
              <div className="pulse-financial-fields">
                <FieldSelect
                  label="From account"
                  options={accounts.filter(
                    ({ value }) => value !== toAccountId,
                  )}
                  value={fromAccountId}
                  onChange={setFrom}
                  required
                />
                <FieldSelect
                  label="To account"
                  options={accounts.filter(
                    ({ value }) => value !== fromAccountId,
                  )}
                  value={toAccountId}
                  onChange={setTo}
                  required
                />
                <FinancialDate
                  label="Transfer date"
                  value={date}
                  onChange={setDate}
                  required
                />
                <label htmlFor={amountId}>
                  Amount
                  <CurrencyInput
                    id={amountId}
                    value={amount}
                    onChange={setAmount}
                  />
                </label>
              </div>
              <label className="tw:flex tw:items-center tw:gap-2">
                <input name="apply" type="checkbox" /> Apply this transfer to
                current balances
              </label>
              {error && <p role="alert">{error}</p>}
              <div className="tw:flex tw:gap-2">
                <Button
                  type="submit"
                  disabled={busy || !fromAccountId || !toAccountId}
                >
                  Record transfer
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setEditing(false)}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}
      {deletion && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) setDeletion(undefined);
          }}
        >
          <DialogContent>
            <DialogTitle className="pulse-heading">
              Remove manual transfer?
            </DialogTitle>
            <DialogDescription>
              {money(deletion.amount)} recorded on {dateText(deletion.date)}.
              Pulse reverses any balance change applied by this transfer when
              the balance history still permits it.
            </DialogDescription>
            {error && <p role="alert">{error}</p>}
            <div className="tw:flex tw:gap-2">
              <Button
                variant="outline"
                className="tw:text-negative"
                disabled={busy}
                onClick={() => void commit(() => remove(deletion.id))}
              >
                Remove transfer
              </Button>
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => setDeletion(undefined)}
              >
                Cancel
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}

export function mountTransfers(element: HTMLElement, options: Options) {
  const root = createRoot(element);
  root.render(<Transfers {...options} />);
  return () => root.unmount();
}
