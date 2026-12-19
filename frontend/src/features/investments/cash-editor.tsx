import { type FormEvent, useId, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  CurrencyInput,
  cadAmount,
} from "../../components/financial/currency-input";
import { FinancialDate } from "../../components/financial/financial-date";
import { today } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";
import { FieldSelect } from "../../components/ui/select";

type Cash = { valueCAD: number; date: string };
type Props = {
  account: {
    name: string;
    investmentCash?: Cash;
    investmentValuationMode?: string;
  };
  save: (cash: Cash & { mode: string }) => Promise<void>;
  close: () => void;
};

function CashEditor({ account, save, close }: Props) {
  const [amount, setAmount] = useState(
    String(account.investmentCash?.valueCAD ?? ""),
  );
  const [date, setDate] = useState(account.investmentCash?.date || today);
  const [mode, setMode] = useState(
    account.investmentValuationMode || "reported",
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const id = useId();
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setError("");
    try {
      const valueCAD = cadAmount(amount);
      if (valueCAD < 0) throw Error("Enter a nonnegative CAD cash balance.");
      setSaving(true);
      await save({ valueCAD, date, mode });
      close();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The cash balance could not be saved.",
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!saving && !open) close();
      }}
    >
      <DialogContent>
        <div>
          <DialogTitle>Cash inside {account.name}</DialogTitle>
          <DialogDescription>
            Record the CAD cash already held in this investment account.
          </DialogDescription>
        </div>
        <form
          className="pulse-financial-form tw:overflow-y-auto"
          onSubmit={submit}
        >
          <div className="pulse-financial-fields">
            <div className="pulse-financial-field">
              <label htmlFor={id}>Cash balance · CAD</label>
              <CurrencyInput
                id={id}
                value={amount}
                disabled={saving}
                onChange={setAmount}
              />
            </div>
            <FinancialDate
              label="As of"
              value={date}
              disabled={saving}
              onChange={setDate}
              required
            />
          </div>
          <FieldSelect
            label="Account valuation"
            value={mode}
            onChange={setMode}
            disabled={saving}
            options={[
              { value: "reported", label: "Reported account total" },
              { value: "holdings", label: "All holdings plus recorded cash" },
            ]}
          />
          {mode === "holdings" && (
            <p className="tw:text-sm tw:text-subtle">
              Every holding needs a price before Pulse can use holdings plus
              cash.
            </p>
          )}
          {error && (
            <p role="alert" className="tw:text-negative">
              {error}
            </p>
          )}
          <div className="tw:flex tw:justify-end tw:gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={close}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              Save cash balance
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function openInvestmentCashEditor(props: Omit<Props, "close">) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  function close() {
    if (!host.isConnected) return;
    root.unmount();
    host.remove();
  }
  root.render(<CashEditor {...props} close={close} />);
  return close;
}
