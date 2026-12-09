import { type FormEvent, useState } from "react";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";
import { FinancialDate } from "../../components/ui/financial-date";
import { dateText, today } from "../dashboard/reporting/format";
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
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setSaving(true);
    setError("");
    try {
      await submit(date, Number(data.get("amount")));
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
            <label>
              Actual amount paid
              <input
                name="amount"
                type="number"
                min="0"
                step=".01"
                defaultValue={row.amount}
                required
              />
            </label>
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
