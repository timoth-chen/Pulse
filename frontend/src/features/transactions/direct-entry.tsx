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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";
import { FieldSelect } from "../../components/ui/select";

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
  const formId = useId();
  const firstInput = useRef<HTMLInputElement>(null);
  const [date, setDate] = useState(context.today);
  const [account, setAccount] = useState(
    () =>
      context.accounts.find(({ name }) => name === context.account)?.id ?? "",
  );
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
      const selectedAccount = context.accounts.find(({ id }) => id === account);
      if (!selectedAccount) throw Error("Choose an account.");
      await save({
        date,
        merchant: value("merchant"),
        account: selectedAccount.name,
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
    <Dialog
      open
      onOpenChange={(next, event) => {
        if (busy.current) event.cancel();
        else if (!next) close();
      }}
    >
      <DialogContent initialFocus={firstInput}>
        <div className="tw:pr-8">
          <DialogTitle>Add a transaction</DialogTitle>
          <DialogDescription className="tw:sr-only">
            Record a posted transaction with its account and amount.
          </DialogDescription>
        </div>
        <form
          id={formId}
          className="pulse-financial-form tw:min-h-0 tw:overflow-y-auto"
          onSubmit={submit}
        >
          <div className="tw:grid tw:gap-3 tw:sm:grid-cols-2">
            <label className="pulse-financial-field">
              Merchant
              <input
                ref={firstInput}
                name="merchant"
                required
                maxLength={200}
              />
            </label>
            <FinancialDate
              label="Date"
              value={date}
              onChange={setDate}
              required
            />
            <div className="pulse-financial-field">
              <label htmlFor={accountId}>Account</label>
              <FieldSelect
                id={accountId}
                label="Account"
                required
                value={account}
                onChange={setAccount}
                options={[
                  { value: "", label: "Choose an account" },
                  ...context.accounts.map(({ id, name }) => ({
                    value: id,
                    label: name,
                  })),
                ]}
              />
            </div>
            <CategorySelect
              label="Category"
              value={category}
              onChange={setCategory}
              categories={context.categories}
            />
            <label htmlFor={amountId} className="pulse-financial-field">
              Amount (negative = spending)
              <CurrencyInput
                id={amountId}
                value={amount}
                onChange={setAmount}
                signed
              />
            </label>
            <label className="pulse-financial-field">
              Person
              <input name="person" defaultValue={context.person} />
            </label>
            <label className="pulse-financial-field tw:sm:col-span-2">
              Notes
              <input name="notes" />
            </label>
          </div>
          {error && (
            <p className="tw:m-0 tw:text-negative" role="alert">
              {error}
            </p>
          )}
        </form>
        <div className="tw:flex tw:justify-end">
          <Button type="submit" form={formId} disabled={saving}>
            {saving ? "Adding…" : "Add transaction"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function connectDirectTransactionEntry(
  host: HTMLElement,
  create: (entry: Entry) => Promise<unknown>,
  refresh: () => Promise<void>,
) {
  const root = createRoot(host);
  let active: EntryContext | undefined;
  function close() {
    if (!active) return;
    active = undefined;
    root.render(null);
  }
  return {
    close,
    isOpen: () => active !== undefined,
    open(context: EntryContext) {
      if (active || !context.current()) return;
      active = context;
      async function save(entry: Entry) {
        await create(entry);
        if (context.current() && active === context) close();
        if (context.current()) await refresh();
      }
      flushSync(() =>
        root.render(
          <DirectEntry context={context} close={close} save={save} />,
        ),
      );
    },
  };
}
