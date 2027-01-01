import { Popover } from "@base-ui/react/popover";
import { Pencil } from "lucide-react";
import { type FormEvent, type Ref, useId, useState } from "react";
import {
  CurrencyInput,
  cadAmount,
} from "../../components/financial/currency-input";
import { dateText } from "../../components/financial/format";
import { ActionTooltip } from "../../components/ui/action-tooltip";
import { Button } from "../../components/ui/button";
import { FieldSelect } from "../../components/ui/select";
import type { AgendaRow } from "./types";

export type AmountScope = "occurrence" | "future" | "estimate";

export function OccurrenceAmount({
  row,
  recurring,
  check,
  focusTarget,
  confirm,
  checking,
  save,
}: {
  row: AgendaRow;
  recurring: boolean;
  check?: boolean;
  focusTarget?: Ref<HTMLButtonElement>;
  confirm?: () => Promise<void>;
  checking?: boolean;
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
          setAmount(
            (row.estimatedBase ?? row.baseAmount ?? row.amount).toFixed(2),
          );
          setScope(row.kind === "variable" ? "estimate" : "occurrence");
          setError("");
        }
        setOpen(next);
      }}
    >
      <ActionTooltip label={check ? "Check amount" : "Edit amount"}>
        <Popover.Trigger
          ref={focusTarget}
          data-review-statement={
            row.statement?.needsReview ? row.id : undefined
          }
          data-confirm-statement={
            row.statement?.needsReview ? row.id : undefined
          }
          render={
            <Button
              variant={check ? "outline" : "ghost"}
              size={row.kind === "variable" ? "compact" : "icon"}
            />
          }
          aria-label={`${check ? "Check" : "Edit"} amount for ${row.name}`}
        >
          {row.kind === "variable" ? (
            check ? (
              "Check amount"
            ) : (
              "Edit amount"
            )
          ) : (
            <Pencil aria-hidden />
          )}
        </Popover.Trigger>
      </ActionTooltip>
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
                    ...(row.kind === "variable"
                      ? [{ value: "estimate", label: "This month’s estimate" }]
                      : []),
                    {
                      value: "occurrence",
                      label:
                        row.kind === "variable"
                          ? "Confirm billed amount"
                          : "This occurrence only",
                    },
                    {
                      value: "future",
                      label:
                        row.kind === "variable"
                          ? "This and future months · estimates"
                          : "This and future occurrences",
                    },
                  ]}
                  onChange={(next) => {
                    setScope(next as AmountScope);
                    if (row.kind === "variable" && row.amountConfirmed)
                      setAmount(
                        (next === "occurrence"
                          ? row.baseAmount
                          : row.estimatedBase
                        )?.toFixed(2) ?? amount,
                      );
                  }}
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
              <div className="tw:flex tw:flex-wrap tw:justify-end tw:gap-2">
                {confirm && (
                  <Button
                    variant="outline"
                    size="compact"
                    type="button"
                    disabled={checking || saving}
                    onClick={() => void confirm()}
                  >
                    Confirm unchanged amount
                  </Button>
                )}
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
