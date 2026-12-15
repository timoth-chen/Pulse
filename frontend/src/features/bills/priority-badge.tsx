import { Badge } from "../../components/ui/badge";
import type { BillPriority } from "./types";

export function BillPriorityBadge({ priority }: { priority?: BillPriority }) {
  return priority?.label ? (
    <Badge
      tone={
        priority.state === "overdue"
          ? "danger"
          : priority.state === "soon"
            ? "active"
            : "warning"
      }
    >
      {priority.label}
    </Badge>
  ) : null;
}
