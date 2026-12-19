import { useId } from "react";
import { FieldSelect, type SelectOption } from "../ui/select";
import { CurrencyInput } from "./currency-input";

export function AmountField({
  label,
  value,
  change,
  required = false,
  disabled,
}: {
  label: string;
  value: string;
  change: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="pulse-financial-field">
      <label htmlFor={id}>{label}</label>
      <CurrencyInput
        id={id}
        value={value}
        onChange={change}
        required={required}
        disabled={disabled}
        signed
      />
    </div>
  );
}

export function SelectField({
  label,
  value,
  options,
  change,
  disabled,
}: {
  label: string;
  value: string;
  options: SelectOption[];
  change: (value: string) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="pulse-financial-field">
      <label htmlFor={id}>{label}</label>
      <FieldSelect
        id={id}
        label={label}
        value={value}
        options={options}
        onChange={change}
        disabled={disabled}
      />
    </div>
  );
}
