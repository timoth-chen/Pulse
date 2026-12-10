import { useEffect, useId, useRef, useState } from "react";
import { Button } from "../../components/ui/button";
import {
  CategorySelect,
  type FinancialCategory,
} from "../../components/ui/category-select";
import { CurrencyInput, cadAmount } from "../../components/ui/currency-input";
import { FinancialDate } from "../../components/ui/financial-date";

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
  categories,
  cancel,
  save,
}: {
  field: ImportField;
  initial: string;
  categories: () => Promise<FinancialCategory[]>;
  cancel: () => void;
  save: (value: string | number) => Promise<void>;
}) {
  const [value, setValue] = useState(initial);
  const [choices, setChoices] = useState<FinancialCategory[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const label = `Edit ${fieldLabels[field]}`;

  useEffect(() => {
    input.current?.focus();
    if (field !== "date") input.current?.select();
  }, [field]);
  useEffect(() => {
    if (field !== "category") return;
    let active = true;
    void categories()
      .then((items) => {
        if (active) setChoices(items);
      })
      .catch(() => {
        if (active)
          setError("Categories could not load. Reopen this editor to retry.");
      });
    return () => {
      active = false;
    };
  }, [categories, field]);

  return (
    <form
      className="pulse-import-inline"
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
      ) : field === "amount" ? (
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
      ) : field === "category" ? (
        <CategorySelect
          label={label}
          inputRef={input}
          value={value}
          onChange={setValue}
          categories={choices}
          disabled={saving}
        />
      ) : (
        <input
          ref={input}
          className="pulse-field"
          aria-label={label}
          autoComplete="off"
          value={value}
          onChange={(event) => setValue(event.currentTarget.value)}
          required
          disabled={saving}
          maxLength={4000}
        />
      )}
      <div className="pulse-import-inline-actions">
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
