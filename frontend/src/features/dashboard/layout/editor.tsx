import { closestCenter, DndContext } from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "../../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../../components/ui/dialog";
import { FieldSelect } from "../../../components/ui/select";
import {
  SortableRow,
  useReorderSensors,
} from "../../../components/ui/sortable-list";
import { presets } from "../reporting/dates";
import type { Layout, WidgetId, WidgetWidth, WidgetWidths } from "../types";
import { historyPeriods } from "../widgets/summaries";
import { variableDetail, widgets } from "./widgets";

const widthLabels: Record<WidgetWidth, string> = {
  normal: "Standard width",
  wide: "Wide",
  narrow: "Narrow",
};

export default function LayoutEditor({
  layout,
  defaults,
  widths,
  save,
  accountOptions,
  onClose,
}: {
  layout: Layout;
  defaults: Layout;
  widths: WidgetWidths;
  save: (value: Layout) => Promise<void>;
  accountOptions: { value: string; label: string }[];
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(layout);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState("");

  const sensors = useReorderSensors();
  const id = useId();

  function move(id: WidgetId, next: number) {
    const index = draft.order.indexOf(id);
    if (index < 0 || next < 0 || next >= draft.order.length || next === index)
      return;
    const order = arrayMove(draft.order, index, next);
    setDraft({ ...draft, order });
    setAnnouncement(
      `${widgets[id]} moved to position ${next + 1} of ${order.length}`,
    );
  }

  async function submit() {
    setSaving(true);
    setError("");
    try {
      await save(draft);
      onClose();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Unable to save dashboard.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !saving) onClose();
      }}
    >
      <DialogContent>
        <div className="tw:grid tw:gap-2">
          <DialogTitle className="pulse-heading tw:pr-10">
            Customize dashboard
          </DialogTitle>
          <DialogDescription className="tw:mt-1 tw:text-sm tw:text-subtle">
            Use the arrow keys on a drag handle to reorder. Changes are saved to
            your profile.
          </DialogDescription>
          <div className="tw:grid tw:gap-2 tw:sm:grid-cols-3">
            <div className="pulse-financial-field">
              <label htmlFor={`${id}-report`}>Default reporting period</label>
              <FieldSelect
                id={`${id}-report`}
                value={draft.defaultPeriod ?? "month"}
                options={presets
                  .filter(([value]) => value !== "custom")
                  .map(([value, label]) => ({ value, label }))}
                onChange={(value) =>
                  setDraft({
                    ...draft,
                    defaultPeriod: value as Layout["defaultPeriod"],
                  })
                }
              />
            </div>
            <div className="pulse-financial-field">
              <label htmlFor={`${id}-worth-period`}>
                Default net worth period
              </label>
              <FieldSelect
                id={`${id}-worth-period`}
                value={draft.worthPeriod ?? "1m"}
                options={historyPeriods}
                onChange={(value) => setDraft({ ...draft, worthPeriod: value })}
              />
            </div>
            <div className="pulse-financial-field">
              <label htmlFor={`${id}-worth-account`}>
                Default net worth account
              </label>
              <FieldSelect
                id={`${id}-worth-account`}
                value={draft.worthAccount ?? ""}
                options={[
                  { value: "", label: "All accounts" },
                  ...accountOptions,
                ]}
                onChange={(value) =>
                  setDraft({ ...draft, worthAccount: value })
                }
              />
            </div>
          </div>
        </div>
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={({ active, over }) => {
            const id = draft.order.find((widget) => widget === active.id);
            const target = draft.order.find((widget) => widget === over?.id);
            if (id && target) move(id, draft.order.indexOf(target));
          }}
        >
          <SortableContext
            items={draft.order}
            strategy={verticalListSortingStrategy}
          >
            <ol
              className="tw:min-h-0 tw:overflow-y-auto tw:overscroll-contain"
              aria-label="Dashboard widgets"
            >
              {draft.order.map((id, index) => (
                <SortableRow
                  key={id}
                  id={id}
                  name={widgets[id]}
                  moveBy={(offset) => move(id, index + offset)}
                >
                  <label className="tw:inline-flex tw:min-h-control tw:items-center tw:gap-2 tw:text-sm tw:font-medium">
                    <input
                      type="checkbox"
                      className="pulse-checkbox"
                      checked={!draft.hidden.includes(id)}
                      onChange={(event) => {
                        const { checked } = event.currentTarget;
                        setDraft((current) => ({
                          ...current,
                          hidden: checked
                            ? current.hidden.filter((item) => item !== id)
                            : [...current.hidden, id],
                        }));
                      }}
                    />
                    {widgets[id]}
                  </label>
                  <div className="tw:col-span-3 tw:col-start-1 tw:row-start-2 tw:flex tw:flex-wrap tw:gap-2 tw:sm:col-span-1 tw:sm:col-start-auto tw:sm:row-auto">
                    {widths[id].length > 1 && (
                      <select
                        aria-label={`${widgets[id]} width`}
                        className="pulse-field"
                        value={draft.sizes[id] ?? "normal"}
                        onChange={(event) => {
                          const value = widths[id].find(
                            (option) => option === event.target.value,
                          );
                          if (value)
                            setDraft((current) => ({
                              ...current,
                              sizes: { ...current.sizes, [id]: value },
                            }));
                        }}
                      >
                        {widths[id].map((option) => (
                          <option value={option} key={option}>
                            {widthLabels[option]}
                          </option>
                        ))}
                      </select>
                    )}
                    {variableDetail.has(id) && (
                      <select
                        aria-label={`${widgets[id]} detail`}
                        className="pulse-field"
                        value={draft.views[id] ?? "detailed"}
                        onChange={(event) =>
                          setDraft({
                            ...draft,
                            views: {
                              ...draft.views,
                              [id]:
                                event.target.value === "compact"
                                  ? "compact"
                                  : "detailed",
                            },
                          })
                        }
                      >
                        <option value="detailed">Detailed</option>
                        <option value="compact">Compact</option>
                      </select>
                    )}
                  </div>
                  <div className="tw:flex tw:gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Move ${widgets[id]} up`}
                      aria-disabled={index === 0}
                      onClick={() => {
                        if (index > 0) move(id, index - 1);
                      }}
                    >
                      <ArrowUp aria-hidden />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Move ${widgets[id]} down`}
                      aria-disabled={index === draft.order.length - 1}
                      onClick={() => {
                        if (index < draft.order.length - 1) move(id, index + 1);
                      }}
                    >
                      <ArrowDown aria-hidden />
                    </Button>
                  </div>
                </SortableRow>
              ))}
            </ol>
          </SortableContext>
        </DndContext>
        <footer className="tw:grid tw:gap-2">
          <p aria-live="polite" className="tw:sr-only">
            {announcement}
          </p>
          {error && (
            <p role="alert" className="tw:text-sm tw:text-negative">
              {error}
            </p>
          )}
          <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2">
            <Button
              variant="ghost"
              disabled={saving}
              onClick={() => setDraft({ ...defaults, v2Order: layout.v2Order })}
            >
              Reset defaults
            </Button>
            <div className="tw:flex tw:gap-2">
              <DialogClose
                render={<Button variant="outline" disabled={saving} />}
              >
                Cancel
              </DialogClose>
              <Button disabled={saving} onClick={submit}>
                {saving ? "Saving…" : "Save layout"}
              </Button>
            </div>
          </div>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
