import { Popover } from "@base-ui/react/popover";
import { ChevronDown } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "../ui/button";
import { popupSurface } from "../ui/choice-styles";
import { day, today } from "./format";

const monthName = new Intl.DateTimeFormat("en-CA", {
  month: "short",
  timeZone: "UTC",
});
const monthAndYear = new Intl.DateTimeFormat("en-CA", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const months = Array.from({ length: 12 }, (_, index) => {
  const month = String(index + 1).padStart(2, "0");
  return { month, label: monthName.format(day(`2024-${month}-01`)) };
});

export function FinancialMonth({
  label,
  value,
  onChange,
  allowFuture = false,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  allowFuture?: boolean;
  disabled?: boolean;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [year, setYear] = useState(value.slice(0, 4));
  const [open, setOpen] = useState(false);
  const latest = today().slice(0, 7);
  const shown = monthAndYear.format(day(`${value}-01`));
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (next) setYear(value.slice(0, 4));
        setOpen(next);
      }}
    >
      <Popover.Trigger
        ref={trigger}
        disabled={disabled}
        className="pulse-field-select"
        data-compact
        aria-label={`${label}, ${shown}`}
      >
        {shown}
        <ChevronDown aria-hidden size={16} />
      </Popover.Trigger>
      <Popover.Portal
        container={
          trigger.current?.closest('dialog, [role="dialog"]') ?? undefined
        }
      >
        <Popover.Positioner
          align="end"
          sideOffset={4}
          collisionPadding={12}
          className="tw:z-100"
        >
          <Popover.Popup
            className={`pulse-dashboard-ui ${popupSurface} pulse-financial-month tw:w-52`}
          >
            <Popover.Title className="tw:sr-only">{label}</Popover.Title>
            <label>
              Year
              <input
                type="number"
                className="pulse-field tw:box-border"
                min={1}
                max={allowFuture ? 9999 : latest.slice(0, 4)}
                value={year}
                onChange={(event) => setYear(event.currentTarget.value)}
              />
            </label>
            <div className="tw:mt-2 tw:grid tw:grid-cols-3 tw:gap-1">
              {months.map(({ month, label }) => {
                const key = `${year.padStart(4, "0")}-${month}`;
                return (
                  <Button
                    key={month}
                    type="button"
                    variant={key === value ? "outline" : "ghost"}
                    disabled={
                      !/^\d{1,4}$/.test(year) ||
                      Number(year) < 1 ||
                      (!allowFuture && key > latest)
                    }
                    aria-pressed={key === value}
                    onClick={() => {
                      onChange(key);
                      setOpen(false);
                    }}
                  >
                    {label}
                  </Button>
                );
              })}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
