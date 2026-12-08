import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "../../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../../components/ui/dialog";
import type { Layout, WidgetId } from "../types";
import { variableDetail, widgets } from "./widgets";

function SortableWidget({
  id,
  children,
}: {
  id: WidgetId;
  children: ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });
  return (
    <li
      ref={setNodeRef}
      className="tw:grid tw:grid-cols-[auto_minmax(0,1fr)_auto] tw:items-center tw:gap-2 tw:border-b tw:border-line tw:py-2 tw:pr-1 tw:sm:grid-cols-[auto_minmax(0,1fr)_auto_auto]"
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        position: isDragging ? "relative" : undefined,
        zIndex: isDragging ? 1 : undefined,
      }}
    >
      <Button
        variant="ghost"
        size="icon"
        className="tw:touch-none tw:cursor-grab"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Drag ${widgets[id]}`}
      >
        <GripVertical aria-hidden />
      </Button>
      {children}
    </li>
  );
}

export default function LayoutEditor({
  layout,
  defaults,
  save,
  onClose,
}: {
  layout: Layout;
  defaults: Layout;
  save: (value: Layout) => Promise<void>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(layout);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState("");

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 200, tolerance: 8 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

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
        <div className="tw:pr-10">
          <DialogTitle className="pulse-heading">
            Customize dashboard
          </DialogTitle>
          <DialogDescription className="tw:mt-1 tw:text-sm tw:text-subtle">
            Choose what appears on your dashboard. Changes are saved to your
            profile.
          </DialogDescription>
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
                <SortableWidget key={id} id={id}>
                  <label className="tw:inline-flex tw:min-h-control tw:items-center tw:gap-2 tw:text-sm tw:font-medium">
                    <input
                      type="checkbox"
                      className="pulse-checkbox"
                      checked={!draft.hidden.includes(id)}
                      onChange={(event) =>
                        setDraft({
                          ...draft,
                          hidden: event.target.checked
                            ? draft.hidden.filter((item) => item !== id)
                            : [...draft.hidden, id],
                        })
                      }
                    />
                    {widgets[id]}
                  </label>
                  <div className="tw:col-span-3 tw:col-start-1 tw:row-start-2 tw:flex tw:flex-wrap tw:gap-2 tw:sm:col-span-1 tw:sm:col-start-auto tw:sm:row-auto">
                    {id !== "funds" && (
                      <select
                        aria-label={`${widgets[id]} width`}
                        className="pulse-field"
                        value={draft.sizes[id] ?? "normal"}
                        onChange={(event) =>
                          setDraft({
                            ...draft,
                            sizes: {
                              ...draft.sizes,
                              [id]:
                                event.target.value === "wide"
                                  ? "wide"
                                  : "normal",
                            },
                          })
                        }
                      >
                        <option value="normal">Standard width</option>
                        <option value="wide">Wide</option>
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
                </SortableWidget>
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
