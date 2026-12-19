import { type FormEvent, useId, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  CurrencyInput,
  cadAmount,
} from "../../components/financial/currency-input";
import { FinancialDate } from "../../components/financial/financial-date";
import { dateText, today } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";

type Props = {
  account: { name: string; type?: string };
  historical?: { date: string; balanceCents: number };
  save: (data: {
    balance: number;
    balanceAsOf: string;
    confirmBalance: true;
  }) => Promise<void>;
  close: () => void;
};

function ObservedBalance({ account, historical, save, close }: Props) {
  const id = useId();
  const todayDate = today();
  const [amount, setAmount] = useState(
    historical ? (historical.balanceCents / 100).toFixed(2) : "",
  );
  const [date, setDate] = useState(historical?.date || todayDate);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(true);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setError("");
    try {
      const balance = cadAmount(amount);
      setSaving(true);
      await save({ balance, balanceAsOf: date, confirmBalance: true });
      setOpen(false);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The observed balance could not be saved.",
      );
      setSaving(false);
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next, details) => {
        if (saving) details.cancel();
        else setOpen(next);
      }}
      onOpenChangeComplete={(next) => {
        if (!next) close();
      }}
    >
      <DialogContent>
        <div className="tw:pr-8">
          <DialogTitle>
            {historical ? "Correct historical balance" : "Update balance"} ·{" "}
            {account.name}
          </DialogTitle>
          <DialogDescription>
            {historical
              ? "Correct the recorded observation for this date. The original amount remains in the correction history, and the current account balance stays unchanged."
              : "Record the actual balance and the date you observed it. Pulse uses that observation in account history and Cash Outlook."}
          </DialogDescription>
        </div>
        <form className="pulse-financial-form" id={id} onSubmit={submit}>
          <div className="pulse-financial-fields">
            <div className="pulse-financial-field">
              <label htmlFor={`${id}-amount`}>
                {account.type === "credit"
                  ? "Amount owed · CAD"
                  : "Observed balance · CAD"}
              </label>
              <CurrencyInput
                id={`${id}-amount`}
                signed
                value={amount}
                disabled={saving}
                onChange={setAmount}
              />
            </div>
            {historical ? (
              <div className="pulse-financial-field">
                <span className="tw:text-sm tw:text-subtle">
                  Observation date
                </span>
                <strong>{dateText(date)}</strong>
              </div>
            ) : (
              <FinancialDate
                label="Balance as of"
                value={date}
                max={todayDate}
                onChange={setDate}
                required
                disabled={saving}
              />
            )}
          </div>
        </form>
        <div className="tw:grid tw:gap-2">
          {error && (
            <p role="alert" className="tw:text-negative">
              {error}
            </p>
          )}
          <div className="tw:flex tw:flex-wrap tw:justify-end tw:gap-2">
            <Button
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" form={id} disabled={saving}>
              {historical ? "Save correction" : "Save observed balance"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function openObservedBalance(props: Omit<Props, "close">) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  function close() {
    if (host.isConnected) {
      root.unmount();
      host.remove();
    }
  }
  root.render(<ObservedBalance {...props} close={close} />);
  return close;
}
