import { type FormEvent, useId, useState } from "react";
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
import { FormStatus } from "./rows";
import type { AgendaRow } from "./types";

export function RecordPayment({
  row,
  submit,
  close,
}: {
  row: AgendaRow;
  submit: (date: string, amount: number) => Promise<void>;
  close: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState(row.amount.toFixed(2));
  const amountId = useId();
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const actual = cadAmount(amount);
      if (actual < 0) throw new Error("Enter a nonnegative payment amount.");
      await submit(date, actual);
      close();
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Unable to record payment",
      );
    } finally {
      setSaving(false);
    }
  }
  const due = row.dueDate || row.date;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) close();
      }}
    >
      <DialogContent>
        <div>
          <DialogTitle className="pulse-heading">
            Record bill payment
          </DialogTitle>
          <DialogDescription className="tw:text-sm tw:text-subtle">
            {row.name}
            {due && ` · Due ${dateText(due)}`}. This records the payment status.
            Post or import the bank transaction separately.
          </DialogDescription>
        </div>
        <form
          id="pulse-bill-payment"
          className="pulse-financial-form"
          onSubmit={save}
        >
          <div className="pulse-financial-fields">
            <div className="pulse-financial-field">
              <label htmlFor={amountId}>Actual amount paid</label>
              <CurrencyInput
                id={amountId}
                value={amount}
                onChange={setAmount}
              />
            </div>
            <FinancialDate
              label="Payment date"
              value={date}
              onChange={setDate}
              required
            />
          </div>
          {error && <FormStatus>{error}</FormStatus>}
        </form>
        <div className="tw:flex tw:justify-end">
          <Button form="pulse-bill-payment" type="submit" disabled={saving}>
            Confirm paid
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
