import { Popover } from "@base-ui/react/popover";
import { Pencil } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { Button } from "../../components/ui/button";
import { CurrencyInput, cadAmount } from "../../components/ui/currency-input";
import { FieldSelect } from "../../components/ui/select";
import { dateText } from "../dashboard/reporting/format";
import type { AgendaRow } from "./types";

export type AmountScope = "occurrence" | "future";

export function OccurrenceAmount({
  row,
  recurring,
  save,
}: {
  row: AgendaRow;
  recurring: boolean;
  save: (amount: number, scope: AmountScope) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [scope, setScope] = useState<AmountScope>("occurrence");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const field = useId();
  const feedback = useId();
  const due = row.dueDate || row.date;
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const value = cadAmount(amount);
      if (value < 0) throw new Error("Enter a nonnegative bill amount.");
      await save(value, scope);
      setOpen(false);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Bill amount could not be updated.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (saving) return;
        if (next) {
          setAmount((row.baseAmount ?? row.amount).toFixed(2));
          setScope("occurrence");
          setError("");
        }
        setOpen(next);
      }}
    >
      <Popover.Trigger
        render={<Button variant="ghost" size="compact" />}
        aria-label={`Edit amount for ${row.name}`}
        title="Edit amount"
      >
        <Pencil aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={6} align="end" className="tw:z-[150]">
          <Popover.Popup className="pulse-dashboard-ui pulse-panel tw:w-72 tw:max-w-[calc(100vw-2rem)] tw:shadow-xl">
            <Popover.Title className="tw:m-0 tw:text-sm tw:font-semibold">
              Edit amount{due && ` · ${dateText(due)}`}
            </Popover.Title>
            <form className="pulse-financial-form tw:mt-2" onSubmit={submit}>
              <div className="pulse-financial-field">
                <label htmlFor={field}>
                  {row.processingFee ? "Provider amount" : "Bill amount"}
                </label>
                <CurrencyInput
                  id={field}
                  value={amount}
                  onChange={setAmount}
                  invalid={!!error}
                  describedBy={error ? feedback : undefined}
                />
              </div>
              {recurring && (
                <FieldSelect
                  label="Apply amount to"
                  value={scope}
                  options={[
                    { value: "occurrence", label: "This occurrence only" },
                    { value: "future", label: "This and future occurrences" },
                  ]}
                  onChange={(next) => setScope(next as AmountScope)}
                />
              )}
              {error && (
                <p
                  id={feedback}
                  role="alert"
                  className="tw:m-0 tw:text-sm tw:text-negative"
                >
                  {error}
                </p>
              )}
              <div className="tw:flex tw:justify-end">
                <Button size="compact" type="submit" disabled={saving}>
                  Save amount
                </Button>
              </div>
            </form>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
