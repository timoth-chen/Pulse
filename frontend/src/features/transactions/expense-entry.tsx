import { type FormEvent, useId, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";
import { CurrencyInput, positiveCad } from "../../components/ui/currency-input";
import { FinancialDate } from "../../components/ui/financial-date";
import { today } from "../dashboard/reporting/format";

type Entry = {
  amount: number;
  merchant: string;
  account: string;
  date: string;
  category: string;
  receipt?: File;
};
type Options = {
  accounts: { id: string; name: string }[];
  categories: { name: string }[];
  preferredAccount: string;
  save: (entry: Entry) => Promise<void>;
  openTransactionForm: () => void;
};

function ExpenseEntry({
  accounts,
  categories,
  preferredAccount,
  save,
  openTransactionForm,
}: Options) {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const amountId = useId();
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
        throw new Error("Enter an amount within the purchase limit.");
      await save({
        amount: value,
        date,
        merchant: String(fields.get("merchant") || "").trim(),
        account: String(fields.get("account") || ""),
        category: String(fields.get("category") || "Uncategorized"),
        receipt: receipt instanceof File && receipt.size ? receipt : undefined,
      });
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The expense could not be saved.",
      );
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <form className="quick-expense-form pulse-dashboard-ui" onSubmit={submit}>
      <label htmlFor={amountId}>
        Amount (CAD)
        <CurrencyInput
          id={amountId}
          value={amount}
          onChange={setAmount}
          disabled={busy}
        />
      </label>
      <label>
        What was it for?
        <input
          name="merchant"
          required
          maxLength={200}
          placeholder="Coffee or groceries"
        />
      </label>
      <label>
        Paid with
        <select name="account" required defaultValue={preferredAccount}>
          <option value="">Choose a card or account</option>
          {accounts.map(({ id, name }) => (
            <option key={id} value={name}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Category
        <select name="category" defaultValue="Uncategorized">
          <option>Uncategorized</option>
          {categories.map(({ name }) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
      <FinancialDate
        label="Purchase date"
        value={date}
        onChange={setDate}
        required
        disabled={busy}
      />
      <label>
        Receipt <span className="muted">· optional</span>
        <input
          name="receipt"
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          capture="environment"
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="dialog-actions">
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={openTransactionForm}
        >
          Full transaction form
        </Button>
        <Button type="submit" disabled={busy || !accounts.length}>
          {busy ? "Saving…" : "Save expense"}
        </Button>
      </div>
    </form>
  );
}

export function mountExpenseEntry(element: HTMLElement, options: Options) {
  const root = createRoot(element);
  root.render(<ExpenseEntry {...options} />);
  return () => root.unmount();
}
