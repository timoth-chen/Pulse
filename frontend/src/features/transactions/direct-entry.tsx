import { X } from "lucide-react";
import { type FormEvent, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import {
  CategorySelect,
  type FinancialCategory,
} from "../../components/financial/category-select";
import {
  CurrencyInput,
  cadAmount,
} from "../../components/financial/currency-input";
import { FinancialDate } from "../../components/financial/financial-date";
import { Button } from "../../components/ui/button";

type Entry = {
  date: string;
  merchant: string;
  category: string;
  person: string;
  amount: number;
  account: string;
  notes: string;
};
type EntryContext = {
  today: string;
  account: string;
  person: string;
  accounts: { id: string; name: string }[];
  categories: FinancialCategory[];
  current: () => boolean;
};

function DirectEntry({
  context,
  close,
  save,
}: {
  context: EntryContext;
  close: () => void;
  save: (entry: Entry) => Promise<void>;
}) {
  const amountId = useId();
  const accountId = useId();
  const [date, setDate] = useState(context.today);
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("");
  const [error, setError] = useState("");
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || !context.current()) return;
    const fields = new FormData(event.currentTarget);
    const value = (name: string) => String(fields.get(name) ?? "").trim();
    setError("");
    busy.current = true;
    setSaving(true);
    try {
      await save({
        date,
        merchant: value("merchant"),
        account: value("account"),
        person: value("person") || context.person,
        notes: value("notes"),
        category: category || "Uncategorized",
        amount: cadAmount(amount),
      });
    } catch (cause) {
      if (context.current())
        setError(
          cause instanceof Error ? cause.message : "Could not add transaction.",
        );
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return (
    <form className="pulse-dashboard-ui tw:grid tw:gap-4" onSubmit={submit}>
      <div className="tw:flex tw:items-center tw:justify-between">
        <h2 id="newTxTitle" className="tw:m-0">
          Add a transaction
        </h2>
        <Button
          variant="ghost"
          size="icon"
          type="button"
          aria-label="Close new transaction"
          onClick={close}
          disabled={saving}
        >
          <X aria-hidden />
        </Button>
      </div>
      <div className="formgrid">
        <label>
          Merchant
          <input name="merchant" required maxLength={200} />
        </label>
        <FinancialDate label="Date" value={date} onChange={setDate} required />
        <div>
          <label htmlFor={accountId}>Account</label>
          <select
            id={accountId}
            name="account"
            required
            defaultValue={context.account}
          >
            <option value="">Choose an account</option>
            {context.accounts.map(({ id, name }) => (
              <option key={id} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <CategorySelect
          label="Category"
          value={category}
          onChange={setCategory}
          categories={context.categories}
        />
        <label htmlFor={amountId}>
          Amount (negative = spending)
          <CurrencyInput
            id={amountId}
            value={amount}
            onChange={setAmount}
            signed
          />
        </label>
        <label>
          Person
          <input name="person" defaultValue={context.person} />
        </label>
        <label>
          Notes
          <input name="notes" />
        </label>
      </div>
      {error && (
        <p className="tw:m-0 tw:text-negative" role="alert">
          {error}
        </p>
      )}
      <div>
        <Button type="submit" disabled={saving}>
          {saving ? "Adding…" : "Add transaction"}
        </Button>
      </div>
    </form>
  );
}

export function connectDirectTransactionEntry(
  dialog: HTMLDialogElement,
  create: (entry: Entry) => Promise<unknown>,
  refresh: () => Promise<void>,
) {
  const root = createRoot(dialog);
  let active: EntryContext | undefined;
  dialog.addEventListener("close", () => {
    if (!dialog.open) {
      active = undefined;
      root.render(null);
    }
  });
  return (context: EntryContext) => {
    if (dialog.open || !context.current()) return;
    active = context;
    const close = () => dialog.close();
    async function save(entry: Entry) {
      await create(entry);
      if (context.current() && active === context && dialog.open) close();
      if (context.current()) await refresh();
    }
    flushSync(() =>
      root.render(<DirectEntry context={context} close={close} save={save} />),
    );
    dialog.showModal();
    dialog.querySelector<HTMLInputElement>('[name="merchant"]')?.focus();
  };
}
