import type { RefObject } from "react";

const formatter = new Intl.NumberFormat("en-CA", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function positiveCad(input: string) {
  const value = input.trim().replace(/^\$\s*/, "");
  if (
    !/^(?:\d+(?:\.\d{0,2})?|\d{1,3}(?:,\d{3})+(?:\.\d{0,2})?|\.\d{1,2})$/.test(
      value,
    )
  )
    throw new Error("Enter a CAD amount with up to two decimal places.");
  const amount = Number(value.replaceAll(",", ""));
  if (!Number.isFinite(amount) || amount <= 0)
    throw new Error("Enter an amount greater than $0.00.");
  return amount;
}

export function CurrencyInput({
  id,
  value,
  onChange,
  disabled,
  inputRef,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  return (
    <span className="pulse-currency-input">
      <span aria-hidden>CAD</span>
      <input
        ref={inputRef}
        id={id}
        value={value}
        inputMode="decimal"
        placeholder="0.00"
        required
        disabled={disabled}
        onChange={(event) => onChange(event.currentTarget.value)}
        onFocus={() => onChange(value.replaceAll(",", ""))}
        onBlur={() => {
          try {
            onChange(formatter.format(positiveCad(value)));
          } catch {
            /* Keep incomplete or invalid drafts editable. */
          }
        }}
      />
    </span>
  );
}
