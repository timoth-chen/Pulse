import { useEffect, useId, useRef, useState } from "react";
import {
  CurrencyInput,
  cadAmount,
} from "../../components/financial/currency-input";
import { FinancialDate } from "../../components/financial/financial-date";
import { Button } from "../../components/ui/button";

export const fieldLabels = {
  date: "date",
  merchant: "merchant name",
  amount: "amount",
  category: "category",
};

export type ImportField = keyof typeof fieldLabels;

export function InlineEditor({
  field,
  initial,
  cancel,
  save,
}: {
  field: "date" | "amount";
  initial: string;
  cancel: () => void;
  save: (value: string | number) => Promise<void>;
}) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const label = `Edit ${fieldLabels[field]}`;

  useEffect(() => {
    input.current?.focus();
    if (field !== "date") input.current?.select();
  }, [field]);

  return (
    <form
      className="pulse-import-inline tw:static tw:grid tw:w-auto tw:min-w-40 tw:gap-1.5"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.defaultPrevented && !saving) {
          event.preventDefault();
          cancel();
        }
      }}
      onSubmit={async (event) => {
        event.preventDefault();
        if (saving) return;
        setError("");
        try {
          const next = field === "amount" ? cadAmount(value) : value.trim();
          if (
            next === "" ||
            next === initial ||
            (field === "amount" && next === Number(initial))
          ) {
            cancel();
            return;
          }
          setSaving(true);
          await save(next);
        } catch (cause) {
          setError(
            cause instanceof Error
              ? cause.message
              : "The draft could not be updated.",
          );
          setSaving(false);
        }
      }}
    >
      {field === "date" ? (
        <FinancialDate
          id={id}
          inputRef={input}
          label={label}
          value={value}
          onChange={setValue}
          required
          disabled={saving}
        />
      ) : (
        <>
          <label className="tw:sr-only" htmlFor={id}>
            {label}
          </label>
          <CurrencyInput
            id={id}
            inputRef={input}
            value={value}
            onChange={setValue}
            signed
            disabled={saving}
            invalid={!!error}
            describedBy={error ? `${id}-error` : undefined}
          />
        </>
      )}
      <div className="tw:flex tw:flex-wrap tw:gap-1">
        <Button type="submit" size="compact" disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </Button>
        <Button
          type="button"
          size="compact"
          variant="ghost"
          disabled={saving}
          onClick={cancel}
        >
          Cancel
        </Button>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
