import { Popover } from "@base-ui/react/popover";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { Button } from "../../../components/ui/button";
import type { DashboardReport, Reporting } from "../types";
import { presets, resetReporting, shiftReporting } from "./dates";

export function ReportingControl({
  reporting,
  report,
  onChange,
}: {
  reporting: Reporting;
  report?: DashboardReport;
  onChange: (value: Reporting) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(reporting);
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft(reporting);
        setOpen(next);
      }}
    >
      <Popover.Trigger
        render={
          <Button
            variant="outline"
            aria-label={
              report
                ? `Dashboard dates · ${report.period.label}`
                : "Dashboard dates"
            }
          />
        }
      >
        <CalendarDays aria-hidden />
        <span className="tw:truncate">
          {report?.period.label ?? "Reporting dates"}
        </span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          sideOffset={8}
          align="start"
          collisionPadding={12}
          className="tw:z-100"
        >
          <Popover.Popup className="pulse-dashboard-ui tw:grid tw:w-[min(24rem,calc(100vw-1.5rem))] tw:gap-3 tw:rounded-xl tw:border tw:border-line tw:bg-panel tw:p-4 tw:text-ink tw:shadow-xl">
            <Popover.Title className="tw:text-base tw:font-semibold">
              Reporting dates
            </Popover.Title>
            <label className="tw:grid tw:gap-1.5 tw:text-sm">
              Period
              <select
                className="pulse-field"
                aria-label="Period"
                value={draft.preset}
                onChange={(event) => {
                  const preset = presets.find(
                    ([value]) => value === event.target.value,
                  )?.[0];
                  if (!preset) return;
                  const next = resetReporting(preset);
                  setDraft(next);
                  if (preset !== "custom") {
                    onChange(next);
                    setOpen(false);
                  }
                }}
              >
                {presets.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {draft.preset === "custom" && (
              <form
                className="tw:grid tw:grid-cols-2 tw:items-end tw:gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  onChange(draft);
                  setOpen(false);
                }}
              >
                <label className="tw:grid tw:min-w-0 tw:gap-1.5 tw:text-sm">
                  From
                  <input
                    className="pulse-field"
                    type="date"
                    data-no-clear
                    required
                    value={draft.from}
                    max={draft.to}
                    onChange={(event) =>
                      setDraft({ ...draft, from: event.target.value })
                    }
                  />
                </label>
                <label className="tw:grid tw:min-w-0 tw:gap-1.5 tw:text-sm">
                  To
                  <input
                    className="pulse-field"
                    type="date"
                    data-no-clear
                    required
                    value={draft.to}
                    min={draft.from}
                    onChange={(event) =>
                      setDraft({ ...draft, to: event.target.value })
                    }
                  />
                </label>
                <Button
                  type="submit"
                  className="tw:col-span-2 tw:justify-self-end"
                >
                  Apply dates
                </Button>
              </form>
            )}
            <div className="tw:flex tw:items-center tw:justify-between tw:gap-2 tw:border-t tw:border-line tw:pt-2">
              <Button
                variant="outline"
                size="icon"
                aria-label="Previous period"
                disabled={!report || draft.preset !== reporting.preset}
                onClick={() => {
                  if (!report) return;
                  const next = shiftReporting(reporting, report, -1);
                  setDraft(next);
                  onChange(next);
                }}
              >
                <ChevronLeft aria-hidden />
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  const next = resetReporting(draft.preset);
                  setDraft(next);
                  onChange(next);
                }}
              >
                Current period
              </Button>
              <Button
                variant="outline"
                size="icon"
                aria-label="Next period"
                disabled={!report || draft.preset !== reporting.preset}
                onClick={() => {
                  if (!report) return;
                  const next = shiftReporting(reporting, report, 1);
                  setDraft(next);
                  onChange(next);
                }}
              >
                <ChevronRight aria-hidden />
              </Button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
