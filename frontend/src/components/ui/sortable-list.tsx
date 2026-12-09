import { MouseSensor, TouchSensor, useSensor, useSensors } from "@dnd-kit/core";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./button";

export function useReorderSensors() {
  return useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 200, tolerance: 8 },
    }),
  );
}

export function SortableRow({
  id,
  name,
  children,
  moveBy,
}: {
  id: string;
  name: string;
  children: ReactNode;
  moveBy: (offset: number) => void;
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
        aria-label={`Drag ${name}`}
        aria-keyshortcuts="ArrowUp ArrowDown"
        onKeyDown={(event) => {
          const offset =
            event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
          if (!offset) return;
          event.preventDefault();
          moveBy(offset);
        }}
      >
        <GripVertical aria-hidden />
      </Button>
      {children}
    </li>
  );
}
