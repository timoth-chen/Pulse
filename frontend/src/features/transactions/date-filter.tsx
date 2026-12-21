import { Popover } from "@base-ui/react/popover";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { FinancialDate } from "../../components/financial/financial-date";
import { day, iso, today } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import { popupSurface } from "../../components/ui/choice-styles";

type Range = { from: string; to: string };
type Props = { range: Range; apply: (range: Range) => void };
const presets = ["All time", "This month", "Last month", "This year"] as const;

function presetDates(preset: (typeof presets)[number]): Range {
  const now = today();
  const monthStart = `${now.slice(0, 7)}-01`;
  if (preset === "All time") return { from: "", to: "" };
  if (preset === "This year")
    return { from: `${now.slice(0, 4)}-01-01`, to: now };
  if (preset === "This month") return { from: monthStart, to: now };
  const end = day(monthStart);
  end.setUTCDate(0);
  const to = iso(end);
  return { from: `${to.slice(0, 7)}-01`, to };
}

function DateFilter({ range, apply }: Props) {
  const [draft, setDraft] = useState(range);
  const [revision, setRevision] = useState(0);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  function reset(value: Range) {
    setDraft(value);
    setError("");
    setRevision((previous) => previous + 1);
  }
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (next) reset(range);
        setOpen(next);
      }}
    >
      <Popover.Trigger
        render={<Button type="button" variant="outline" />}
        id="openTransactionDates"
        className={range.from || range.to ? "has-active-filter" : undefined}
      >
        Date <ChevronDown aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          align="end"
          sideOffset={6}
          collisionPadding={12}
          className="tw:z-100"
        >
          <Popover.Popup
            className={`pulse-dashboard-ui ${popupSurface} pulse-transaction-date-filter tw:box-border tw:w-[min(28rem,var(--available-width))] tw:p-3.5!`}
          >
            <Popover.Title>Date range</Popover.Title>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (draft.from && draft.to && draft.from > draft.to) {
                  setError("From must be on or before To.");
                  return;
                }
                apply(draft);
                setOpen(false);
              }}
            >
              <div className="tw:my-1.5 tw:flex tw:flex-wrap tw:gap-1.5">
                {presets.map((preset) => (
                  <Button
                    key={preset}
                    type="button"
                    variant="ghost"
                    size="compact"
                    onClick={() => reset(presetDates(preset))}
                  >
                    {preset}
                  </Button>
                ))}
              </div>
              <div className="pulse-financial-fields" key={revision}>
                <FinancialDate
                  label="From"
                  value={draft.from}
                  onChange={(from) => setDraft({ ...draft, from })}
                />
                <FinancialDate
                  label="To"
                  value={draft.to}
                  onChange={(to) => setDraft({ ...draft, to })}
                />
              </div>
              {error && <p role="alert">{error}</p>}
              <div className="tw:mt-3 tw:mb-1.5 tw:flex tw:flex-wrap tw:justify-end tw:gap-1.5">
                <Popover.Close
                  render={<Button type="button" variant="ghost" />}
                >
                  Cancel
                </Popover.Close>
                <Button type="submit">Apply dates</Button>
              </div>
            </form>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function mountTransactionDates(
  element: HTMLElement,
  apply: Props["apply"],
) {
  const root = createRoot(element);
  return {
    render(range: Range) {
      flushSync(() => root.render(<DateFilter range={range} apply={apply} />));
    },
    clear() {
      flushSync(() => root.render(null));
    },
  };
}
