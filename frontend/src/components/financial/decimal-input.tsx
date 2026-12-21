import type { ComponentProps } from "react";

export function formatDecimalInput(input: HTMLInputElement) {
  if (
    input.value &&
    input.validity.valid &&
    Number.isFinite(input.valueAsNumber)
  )
    input.value = input.valueAsNumber.toFixed(2);
}

export function DecimalInput({
  onBlur,
  ...props
}: Omit<ComponentProps<"input">, "type" | "step">) {
  return (
    <input
      {...props}
      type="number"
      step="0.01"
      onBlur={(event) => {
        onBlur?.(event);
        formatDecimalInput(event.currentTarget);
      }}
    />
  );
}
