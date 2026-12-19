import { Popover } from "@base-ui/react/popover";
import { type FormEvent, useState } from "react";
import type { FinancialCategory } from "../../components/financial/category-select";
import {
  CurrencyInput,
  positiveCad,
} from "../../components/financial/currency-input";
import { CategoryLabel } from "../../components/financial/financial-identity";
import { Button } from "../../components/ui/button";
import { ChoicePicker } from "../../components/ui/choice-picker";

export function InlineTransfer({
  field,
  label,
  display,
  value,
  categories,
  save,
}: {
  field: "label" | "amount" | "category";
  label: string;
  display: string;
  value: string;
  categories: FinancialCategory[];
  save: (value: string | number) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function change(next: string | number) {
    if (String(next) === value || busy) return;
    setBusy(true);
    setError("");
    try {
      await save(next);
      setOpen(false);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The transfer could not be updated.",
      );
    } finally {
      setBusy(false);
    }
  }
  const trigger = (
    <Button
      type="button"
      size="compact"
      variant="ghost"
      disabled={busy}
      className="tw:h-auto tw:min-h-8 tw:min-w-0 tw:justify-start tw:whitespace-normal tw:wrap-anywhere tw:px-1 tw:text-start"
      aria-label={`Edit ${field} for ${label}`}
    >
      {field === "category" && value ? (
        <CategoryLabel
          {...categories.find(({ name }) => name === value)}
          name={value}
        />
      ) : (
        display
      )}
    </Button>
  );
  if (field === "category") {
    const choices = [
      { value: "", label: "No category" },
      ...categories.map((category) => ({
        value: category.name,
        label: category.name,
        group: category.group,
        content: <CategoryLabel {...category} />,
      })),
    ];
    return (
      <>
        <ChoicePicker
          label="Categories"
          value={value}
          choices={choices}
          trigger={trigger}
          choose={(next) => void change(next)}
        />
        {error && (
          <span role="alert" className="tw:block tw:text-xs tw:text-negative">
            {error}
          </span>
        )}
      </>
    );
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const next = field === "amount" ? positiveCad(draft) : draft.trim();
      if (!next) throw new Error("Enter a transfer name.");
      void change(next);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Check the transfer details.",
      );
    }
  }
  const name = field === "amount" ? "Amount" : "Transfer name";
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (next) {
          setDraft(value);
          setError("");
        }
        setOpen(next);
      }}
    >
      <Popover.Trigger render={trigger} />
      <Popover.Portal>
        <Popover.Positioner
          className="pulse-select-positioner"
          sideOffset={4}
          collisionPadding={12}
        >
          <Popover.Popup className="pulse-dashboard-ui pulse-panel tw:w-[min(19rem,var(--available-width))]">
            <Popover.Title className="tw:mb-2 tw:text-sm tw:font-semibold">
              {name}
            </Popover.Title>
            <form className="pulse-financial-form" onSubmit={submit}>
              {field === "amount" ? (
                <CurrencyInput
                  aria-label={name}
                  value={draft}
                  onChange={setDraft}
                  disabled={busy}
                />
              ) : (
                <input
                  aria-label={name}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  maxLength={120}
                  disabled={busy}
                  required
                />
              )}
              {error && (
                <p role="alert" className="tw:text-sm tw:text-negative">
                  {error}
                </p>
              )}
              <Button type="submit" size="compact" disabled={busy}>
                Save
              </Button>
            </form>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
