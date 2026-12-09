import { closestCenter, DndContext } from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useState } from "react";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";
import {
  SortableRow,
  useReorderSensors,
} from "../../components/ui/sortable-list";
import type { Link, SidebarOrder } from "./sidebar";

export default function SidebarEditor({
  links,
  layout,
  save,
  close,
}: {
  links: Link[];
  layout: SidebarOrder;
  save: (layout: SidebarOrder) => Promise<void>;
  close: () => void;
}) {
  const [draft, setDraft] = useState(layout);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const sensors = useReorderSensors();
  function move(id: string, to: number) {
    const from = draft.order.indexOf(id);
    if (from < 0 || to < 0 || to >= draft.order.length || from === to) return;
    setDraft({ ...draft, order: arrayMove(draft.order, from, to) });
    setAnnouncement(
      `${links.find((link) => link.id === id)?.label} moved to position ${to + 1}.`,
    );
  }
  async function submit() {
    setSaving(true);
    setError("");
    try {
      await save(draft);
      close();
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Unable to save sidebar",
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) close();
      }}
    >
      <DialogContent>
        <div>
          <DialogTitle className="pulse-heading">Customize sidebar</DialogTitle>
          <DialogDescription className="tw:text-sm tw:text-subtle">
            Arrange pages with a drag handle or its arrow keys.
          </DialogDescription>
        </div>
        <div className="tw:overflow-auto">
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={({ active, over }) => {
              if (over)
                move(String(active.id), draft.order.indexOf(String(over.id)));
            }}
          >
            <SortableContext
              items={draft.order}
              strategy={verticalListSortingStrategy}
            >
              <ul>
                {draft.order.map((id, index) => {
                  const name =
                    links.find((link) => link.id === id)?.label ?? id;
                  return (
                    <SortableRow
                      key={id}
                      id={id}
                      name={name}
                      moveBy={(offset) => move(id, index + offset)}
                    >
                      <label className="tw:flex tw:items-center tw:gap-2">
                        <input
                          type="checkbox"
                          disabled={id === "dashboard"}
                          checked={!draft.hidden.includes(id)}
                          onChange={(event) =>
                            setDraft({
                              ...draft,
                              hidden: event.target.checked
                                ? draft.hidden.filter((value) => value !== id)
                                : [...draft.hidden, id],
                            })
                          }
                        />
                        {name}
                      </label>
                      <div className="tw:flex">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Move ${name} up`}
                          disabled={index === 0}
                          onClick={() => move(id, index - 1)}
                        >
                          <ArrowUp aria-hidden />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Move ${name} down`}
                          disabled={index === draft.order.length - 1}
                          onClick={() => move(id, index + 1)}
                        >
                          <ArrowDown aria-hidden />
                        </Button>
                      </div>
                    </SortableRow>
                  );
                })}
              </ul>
            </SortableContext>
          </DndContext>
        </div>
        <div className="tw:flex tw:flex-wrap tw:justify-between tw:gap-2">
          <Button
            variant="ghost"
            disabled={saving}
            onClick={() =>
              setDraft({ order: links.map(({ id }) => id), hidden: [] })
            }
          >
            Reset to defaults
          </Button>
          <div className="tw:flex tw:gap-2">
            <Button variant="outline" disabled={saving} onClick={close}>
              Cancel
            </Button>
            <Button disabled={saving} onClick={submit}>
              Save layout
            </Button>
          </div>
          {error && <p role="alert">{error}</p>}
        </div>
        <p className="tw:sr-only" role="status">
          {announcement}
        </p>
      </DialogContent>
    </Dialog>
  );
}
