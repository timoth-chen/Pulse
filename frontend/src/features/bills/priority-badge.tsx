import { Badge } from "../../components/ui/badge";
import type { BillPriority } from "./types";

const tones = {
  overdue: "danger",
  "due-today": "due",
  statement: "review",
  confirmation: "warning",
  "awaiting-bank-match": "neutral",
  soon: "upcoming",
  scheduled: "neutral",
  resolved: "success",
} as const;

export function BillPriorityBadge({ priority }: { priority?: BillPriority }) {
  return priority?.label ? (
    <Badge tone={tones[priority.state]}>{priority.label}</Badge>
  ) : null;
}
