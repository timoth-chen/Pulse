import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  CategorySelect,
  type FinancialCategory,
} from "../../components/financial/category-select";
import {
  CurrencyInput,
  positiveCad,
} from "../../components/financial/currency-input";
import { FinancialDate } from "../../components/financial/financial-date";
import { SelectField } from "../../components/financial/financial-fields";
import { today } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";

type Entry = {
  amount: number;
  merchant: string;
  account: string;
  date: string;
  category: string;
  receipt?: File;
};
type Choices = {
  accounts: { id: string; name: string }[];
  categories: FinancialCategory[];
  preferredAccount: string;
};
type Options = {
  read: (signal: AbortSignal) => Promise<Choices>;
  save: (entry: Entry) => Promise<void>;
  openTransactionForm: () => void;
};
const message = (failure: unknown) =>
  failure instanceof Error
    ? failure.message
    : "The expense could not be saved.";

function ExpenseEntry({
  data,
  save,
  close,
  openTransactionForm,
}: {
  data: Choices;
  save: Options["save"];
  close: () => void;
  openTransactionForm: () => void;
}) {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today);
  const [account, setAccount] = useState(data.preferredAccount);
  const [category, setCategory] = useState("Uncategorized");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const id = useId();
  const saving = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;
    const fields = new FormData(event.currentTarget);
    const receipt = fields.get("receipt");
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      const value = positiveCad(amount);
      if (value > 1e9)
        throw Error("Enter an amount within the purchase limit.");
      if (!account) throw Error("Choose a payment account.");
      await save({
        amount: value,
        date,
        merchant: String(fields.get("merchant") || "").trim(),
        account,
        category,
        receipt: receipt instanceof File && receipt.size ? receipt : undefined,
      });
      close();
    } catch (failure) {
      setError(message(failure));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return (
    <form className="pulse-financial-form" onSubmit={submit}>
      <div className="pulse-financial-fields">
        <div className="pulse-financial-field">
          <label htmlFor={`${id}-amount`}>Amount (CAD)</label>
          <CurrencyInput
            id={`${id}-amount`}
            value={amount}
            onChange={setAmount}
            disabled={busy}
            required
          />
        </div>
        <div className="pulse-financial-field">
          <label htmlFor={`${id}-merchant`}>What was it for?</label>
          <input
            id={`${id}-merchant`}
            name="merchant"
            required
            maxLength={200}
            placeholder="Coffee or groceries"
            disabled={busy}
          />
        </div>
        <SelectField
          label="Paid with"
          value={account}
          change={setAccount}
          disabled={busy}
          options={data.accounts.map(({ name }) => ({
            value: name,
            label: name,
          }))}
        />
        <CategorySelect
          label="Category"
          value={category}
          onChange={setCategory}
          categories={data.categories}
          disabled={busy}
        />
        <FinancialDate
          label="Purchase date"
          value={date}
          onChange={setDate}
          required
          disabled={busy}
        />
        <div className="pulse-financial-field">
          <label htmlFor={`${id}-receipt`}>Receipt · optional</label>
          <input
            id={`${id}-receipt`}
            name="receipt"
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            capture="environment"
            disabled={busy}
          />
        </div>
      </div>
      {error && (
        <p role="alert" className="tw:m-0 tw:text-negative">
          {error}
        </p>
      )}
      <div className="tw:flex tw:flex-wrap tw:justify-end tw:gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={openTransactionForm}
        >
          Full transaction form
        </Button>
        <Button type="submit" disabled={busy || !data.accounts.length}>
          {busy ? "Saving…" : "Save expense"}
        </Button>
      </div>
    </form>
  );
}

function ExpenseDialog({
  read,
  save,
  close,
  openTransactionForm,
}: Options & { close: () => void }) {
  const [open, setOpen] = useState(true);
  const [data, setData] = useState<Choices>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const afterClose = useRef<(() => void) | undefined>(undefined);
  const saving = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the retry counter explicitly repeats the scoped read.
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    void read(controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setData(result);
      },
      (failure) => {
        if (!controller.signal.aborted) setError(message(failure));
      },
    );
    return () => controller.abort();
  }, [read, retry]);
  return (
    <Dialog
      open={open}
      onOpenChange={(value, event) => {
        if (saving.current) event.cancel();
        else setOpen(value);
      }}
      onOpenChangeComplete={(value) => {
        if (!value) {
          const next = afterClose.current;
          close();
          next?.();
        }
      }}
    >
      <DialogContent>
        <div className="tw:pr-8">
          <DialogTitle>Log expense</DialogTitle>
          <DialogDescription>
            Record a purchase and optionally attach its receipt.
          </DialogDescription>
        </div>
        <div className="tw:min-h-0 tw:overflow-y-auto tw:pr-1">
          {data ? (
            <ExpenseEntry
              data={data}
              save={async (entry) => {
                saving.current = true;
                try {
                  await save(entry);
                } finally {
                  saving.current = false;
                }
              }}
              close={() => setOpen(false)}
              openTransactionForm={() => {
                afterClose.current = openTransactionForm;
                setOpen(false);
              }}
            />
          ) : error ? (
            <div className="tw:grid tw:justify-items-start tw:gap-2">
              <p role="alert" className="tw:text-negative">
                {error}
              </p>
              <Button
                variant="outline"
                onClick={() => setRetry((value) => value + 1)}
              >
                Retry
              </Button>
            </div>
          ) : (
            <p role="status" className="tw:text-subtle">
              Loading payment accounts…
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
export function openExpenseDialog(options: Options) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const close = () => {
    if (host.isConnected) {
      root.unmount();
      host.remove();
    }
  };
  root.render(<ExpenseDialog {...options} close={close} />);
  return close;
}
