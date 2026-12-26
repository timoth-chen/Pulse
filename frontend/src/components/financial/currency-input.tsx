import type { RefObject } from "react";

const formatter = new Intl.NumberFormat("en-CA", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function cadAmount(input: string) {
  const value = input.trim().replace(/^([+-]?)\$\s*/, "$1");
  if (
    !/^[+-]?(?:\d+(?:\.\d{0,2})?|\d{1,3}(?:,\d{3})+(?:\.\d{0,2})?|\.\d{1,2})$/.test(
      value,
    )
  )
    throw new Error("Enter a CAD amount with up to two decimal places.");
  const amount = Number(value.replaceAll(",", ""));
  if (!Number.isSafeInteger(Math.round(amount * 100)))
    throw new Error("Enter an amount within the supported range.");
  return amount;
}

export function positiveCad(input: string) {
  const amount = cadAmount(input);
  if (amount <= 0) throw new Error("Enter an amount greater than $0.00.");
  return amount;
}

export function CurrencyInput({
  id,
  value,
  onChange,
  disabled,
  inputRef,
  required = true,
  placeholder = "0.00",
  invalid,
  describedBy,
  signed,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  placeholder?: string;
  invalid?: boolean;
  describedBy?: string;
  signed?: boolean;
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  return (
    <span className="pulse-currency-input">
      <span aria-hidden>$</span>
      <input
        ref={inputRef}
        id={id}
        value={value}
        inputMode="decimal"
        placeholder={placeholder}
        required={required}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        disabled={disabled}
        onChange={(event) => onChange(event.currentTarget.value)}
        onFocus={() => {
          const editable = value.replaceAll(",", "");
          if (editable !== value) onChange(editable);
        }}
        onBlur={() => {
          try {
            const formatted = formatter.format(
              signed ? cadAmount(value) : positiveCad(value),
            );
            if (formatted !== value) onChange(formatted);
          } catch {
            /* Keep incomplete or invalid drafts editable. */
          }
        }}
      />
    </span>
  );
}
