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

export function CorrectBillPayment({
  row,
  submit,
  close,
}: {
  row: AgendaRow;
  submit: () => Promise<void>;
  close: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const label = row.transactionId
    ? "Remove payment link"
    : "Undo payment confirmation";
  const due = row.dueDate || row.date;
  async function save() {
    setSaving(true);
    setError("");
    try {
      await submit();
      close();
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Unable to correct payment",
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open, event) => {
        if (saving) event.cancel();
        else if (!open) close();
      }}
    >
      <DialogContent>
        <div className="tw:pr-8">
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription>
            {row.name}
            {due && ` · Due ${dateText(due)}`}.
            {row.transactionId
              ? " The recorded bank transaction stays in Transactions. Any separate confirmation or other payment remains in place."
              : " Pulse will recalculate the remaining amount for this occurrence."}
          </DialogDescription>
        </div>
        {error && <FormStatus>{error}</FormStatus>}
        <div className="tw:flex tw:flex-wrap tw:justify-end tw:gap-2">
          <Button variant="outline" disabled={saving} onClick={close}>
            Cancel
          </Button>
          <Button disabled={saving} onClick={() => void save()}>
            {label}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
