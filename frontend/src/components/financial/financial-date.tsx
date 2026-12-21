import { Popover } from "@base-ui/react/popover";
import { CalendarDays } from "lucide-react";
import { useId, useRef, useState } from "react";
import { DayPicker } from "react-day-picker";
import "react-day-picker/style.css";
import { Button } from "../ui/button";
import { popupSurface } from "../ui/choice-styles";
import { dateText, day, iso, today } from "./format";

export function parseFinancialDate(text: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const date = day(text);
    return Number.isFinite(date.valueOf()) && iso(date) === text ? text : "";
  }
  if (!/^[a-z]{3} \d{1,2}, \d{4}$/i.test(text)) return "";
  const date = new Date(`${text} 12:00 UTC`);
  if (!Number.isFinite(date.valueOf())) return "";
  const value = iso(date);
  return dateText(value).toLowerCase() === text.toLowerCase() ? value : "";
}

export function FinancialDate({
  label,
  value,
  onChange,
  id,
  min,
  max,
  required,
  disabled,
  inputRef,
}: {
  label: string;
  value: string;
  onChange: (date: string) => void;
  id?: string;
  min?: string;
  max?: string;
  required?: boolean;
  disabled?: boolean;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}) {
  const generated = useId();
  const inputId = id ?? generated;
  const defaultRef = useRef<HTMLInputElement>(null);
  const input = inputRef ?? defaultRef;
  const [draft, setDraft] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const shown = value ? dateText(value) : "";
  const select = (date?: Date) => {
    onChange(date ? iso(date) : "");
    input.current?.setCustomValidity("");
    input.current?.removeAttribute("aria-invalid");
    setDraft(null);
    setOpen(false);
  };
  return (
    <div className="pulse-financial-field">
      <label htmlFor={inputId}>{label}</label>
      <div className="pulse-adorned-input">
        <input
          ref={input}
          id={inputId}
          autoComplete="off"
          placeholder="YYYY-MM-DD"
          value={draft ?? shown}
          required={required}
          disabled={disabled}
          onChange={(event) => {
            const field = event.currentTarget;
            const text = field.value.trim();
            const canonical = parseFinancialDate(text);
            const invalid =
              text &&
              (!canonical ||
                (min && canonical < min) ||
                (max && canonical > max));
            field.setCustomValidity(
              invalid ? "Enter a valid date in the allowed range." : "",
            );
            if (invalid) field.setAttribute("aria-invalid", "true");
            else field.removeAttribute("aria-invalid");
            setDraft(field.value);
            if (!invalid) onChange(canonical);
          }}
          onBlur={(event) => {
            if (event.currentTarget.validity.valid) setDraft(null);
          }}
        />
        <Popover.Root open={open} onOpenChange={setOpen}>
          <Popover.Trigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={disabled}
              />
            }
            aria-label={`${label} calendar`}
          >
            <CalendarDays aria-hidden />
          </Popover.Trigger>
          <Popover.Portal
            container={
              input.current?.closest('dialog, [role="dialog"]') ?? undefined
            }
          >
            <Popover.Positioner
              sideOffset={4}
              align="end"
              collisionPadding={12}
              className="tw:z-100"
            >
              <Popover.Popup
                className={`pulse-dashboard-ui pulse-financial-calendar ${popupSurface}`}
              >
                <Popover.Title className="tw:sr-only">{label}</Popover.Title>
                <DayPicker
                  mode="single"
                  timeZone="UTC"
                  today={day(today())}
                  autoFocus
                  required={required}
                  defaultMonth={day(value || today())}
                  selected={value ? day(value) : undefined}
                  onSelect={select}
                  disabled={[
                    ...(min ? [{ before: day(min) }] : []),
                    ...(max ? [{ after: day(max) }] : []),
                  ]}
                />
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      </div>
    </div>
  );
}
