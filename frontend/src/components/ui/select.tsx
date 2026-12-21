import { Select } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";
import { useCallback, useState } from "react";
import {
  popupSurface,
  selectItemClass,
  selectPopupClass,
} from "./choice-styles";

export type SelectOption = { value: string; label: string };

export function FieldSelect({
  id,
  label,
  labelledBy,
  options,
  value,
  onChange,
  disabled,
  required,
  compact,
  portal,
}: {
  id?: string;
  label?: string;
  labelledBy?: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  compact?: boolean;
  portal?: HTMLElement | null;
}) {
  const [dialog, setDialog] = useState<HTMLElement | null>(null);
  const attach = useCallback((element: HTMLElement | null) => {
    setDialog(
      element?.closest<HTMLElement>('[role="dialog"], dialog[open]') ?? null,
    );
  }, []);
  return (
    <Select.Root
      items={options}
      value={options.some((option) => option.value === value) ? value : null}
      disabled={disabled}
      required={required}
      onValueChange={(next) => {
        if (next !== null) onChange(next);
      }}
    >
      <Select.Trigger
        ref={attach}
        id={id}
        aria-label={label}
        aria-labelledby={labelledBy}
        className="pulse-field-select"
        data-compact={compact || undefined}
        data-selected-value={value}
      >
        <Select.Value
          className="pulse-field-select-value tw:wrap-anywhere"
          placeholder={
            value === ""
              ? (options.find((option) => option.value === "")?.label ??
                "Choose…")
              : "Choose…"
          }
        />
        <Select.Icon>
          <ChevronDown aria-hidden size={16} />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal container={portal ?? dialog ?? undefined}>
        <Select.Positioner
          align="end"
          alignItemWithTrigger={false}
          sideOffset={4}
          collisionPadding={12}
          className="tw:z-100"
        >
          <Select.Popup
            className={`pulse-dashboard-ui ${popupSurface} ${selectPopupClass}`}
          >
            <Select.List>
              {options.map(({ value, label }) => (
                <Select.Item
                  className={selectItemClass}
                  key={value}
                  value={value}
                  data-option-value={value}
                >
                  <Select.ItemIndicator>
                    <Check aria-hidden size={15} />
                  </Select.ItemIndicator>
                  <Select.ItemText>{label}</Select.ItemText>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}
