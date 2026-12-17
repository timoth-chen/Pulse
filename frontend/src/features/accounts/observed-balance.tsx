import { type FormEvent, useId, useState } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";
import { CurrencyInput, cadAmount } from "../../components/ui/currency-input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";
import { FinancialDate } from "../../components/ui/financial-date";
import { today } from "../dashboard/reporting/format";

type Props = {
  account: { name: string; type?: string };
  save: (data: {
    balance: number;
    balanceAsOf: string;
    confirmBalance: true;
  }) => Promise<void>;
  close: () => void;
};

function ObservedBalance({ account, save, close }: Props) {
  const id = useId();
  const todayDate = today();
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayDate);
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
          <DialogTitle>Update balance · {account.name}</DialogTitle>
          <DialogDescription>
            Record the actual balance and the date you observed it. Pulse uses
            that observation in account history and Cash Outlook.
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
            <FinancialDate
              label="Balance as of"
              value={date}
              max={todayDate}
              onChange={setDate}
              required
              disabled={saving}
            />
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
              Save observed balance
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
