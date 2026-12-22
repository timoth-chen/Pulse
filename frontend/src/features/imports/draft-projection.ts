import { money } from "../../components/financial/format";
import type { CaptureRow, ExistingRow } from "./duplicate-review";
import type { ImportField } from "./inline-editor";

type Entry = {
  merchant: string;
  date: string;
  category: string;
  account: string;
  person?: string;
  originalStatement?: string;
  amount: number;
  splits?: {
    category: string;
    amount: number;
    person?: string;
    note?: string;
  }[];
};
type Change = Record<string, unknown>;
type Decision = "match" | "new" | "skip";
type DraftRow = {
  id: string;
  transaction: Entry;
  original?: Entry;
  include: boolean;
  duplicate?: boolean;
  error?: string;
  excluded?: boolean;
  recognized?: boolean;
  pulseBlocked?: boolean;
  isExistingUpdate?: boolean;
  existingReviewRequired?: boolean;
  existingDecision?: Decision;
  captureReviewRequired?: boolean;
  captureDecision?: "match" | "separate";
  existingCandidates?: ExistingRow["existingCandidates"];
  matchedExistingIds?: string[];
  captureCandidates?: CaptureRow["captureCandidates"];
  reconcileId?: string;
  cleanupReviewed?: boolean;
  manualCorrections?: unknown[];
  possibleMatches?: unknown[];
  matchedRules: string[];
  providerSource?: { investment?: boolean; nonCash?: boolean };
  update?: { before?: Change; changes?: Change };
  proposals: {
    id: string;
    status: string;
    source?: string;
    reason: string;
    before?: Change;
    changes: Change;
  }[];
};
type Draft = { status: string; rows: DraftRow[] };

const labels: Record<string, string> = {
  mcc: "MCC (suggested, unverified)",
  merchant: "Merchant name",
  category: "Category",
  person: "Owner",
  tags: "Tags",
  notes: "Notes",
  splits: "Split",
  include: "Include",
};
const decisions = {
  match: "Keep saved transaction",
  new: "Add separate transaction",
  skip: "Leave out of import",
};

export function importChangeLabel(value: unknown): string {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (value === 0) return "0";
  if (Array.isArray(value)) {
    const parts = value as NonNullable<Entry["splits"]>;
    return parts.length
      ? parts
          .map((part, index) =>
            [
              `${index + 1}. ${part.category}`,
              money(part.amount),
              part.person,
              part.note,
            ]
              .filter(Boolean)
              .join(" · "),
          )
          .join(" | ")
      : "Not split";
  }
  return String(value || "Empty");
}

function status(row: DraftRow) {
  if (row.error) return row.error;
  if (row.existingReviewRequired)
    return row.existingDecision
      ? decisions[row.existingDecision]
      : "Review existing match";
  if (row.providerSource?.investment)
    return "Investment activity · separate from spending";
  if (row.isExistingUpdate)
    return Object.keys(row.update?.changes ?? {}).length
      ? "Existing transaction · review changes"
      : "Existing transaction · unchanged";
  if (row.excluded) return "Excluded account";
  if (row.duplicate) return "Confirmed duplicate";
  if (!row.include) return "Excluded";
  if (!row.transaction.account) return "Unmapped account";
  if (row.possibleMatches?.length) return "Possible existing match · review";
  if (row.recognized) return "Recognized history";
  return row.matchedRules.length ? "Rule applied" : "Ready";
}

function tone(row: DraftRow): "danger" | "warning" | "neutral" | "success" {
  if (row.error) return "danger";
  if (row.excluded || row.duplicate || !row.include) return "neutral";
  if (
    (row.existingReviewRequired && !row.existingDecision) ||
    row.possibleMatches?.length ||
    (row.captureReviewRequired && !row.captureDecision) ||
    !row.transaction.account
  )
    return "warning";
  return "success";
}

function fields(row: DraftRow): ImportField[] {
  if (
    row.duplicate ||
    row.pulseBlocked ||
    row.existingDecision === "match" ||
    row.existingDecision === "skip" ||
    row.captureDecision === "match"
  )
    return [];
  const editable: ImportField[] = ["merchant"];
  if (!row.isExistingUpdate) editable.push("date");
  if (!row.transaction.splits?.length) {
    editable.push("category");
    if (!row.isExistingUpdate && !row.providerSource?.nonCash)
      editable.push("amount");
  }
  return editable;
}

export function projectImportDraft(stage: Draft) {
  return {
    count: stage.rows.length,
    readRows(start: number, count: number) {
      return stage.rows.slice(start, start + count).map((row) => {
        const { transaction } = row;
        const amount = Number.isFinite(transaction.amount)
          ? transaction.amount
          : null;
        return {
          id: row.id,
          include: row.include,
          locked:
            stage.status !== "staged" ||
            !!(
              row.error ||
              row.duplicate ||
              row.existingReviewRequired ||
              (row.captureReviewRequired && row.captureDecision !== "separate")
            ),
          editable: fields(row),
          rawAmount: amount,
          merchant: transaction.merchant,
          date: transaction.date,
          category: transaction.category,
          account: transaction.account,
          owner: transaction.person || "Owner not supplied",
          original: row.original?.originalStatement || row.original?.merchant,
          amount: row.providerSource?.nonCash
            ? "Non-cash"
            : amount === null
              ? "Unreadable"
              : money(amount),
          status: status(row),
          tone: tone(row),
        };
      });
    },
    changes: stage.rows.flatMap((row) =>
      row.proposals
        .filter((proposal) => proposal.status === "pending")
        .map((proposal) => ({
          id: proposal.id,
          rowId: row.id,
          merchant: row.transaction.merchant,
          date: row.transaction.date,
          account: row.transaction.account,
          amount: row.transaction.amount,
          reason: proposal.reason,
          changes: Object.entries(proposal.changes).map(([field, value]) => ({
            field: labels[field] ?? field,
            before: importChangeLabel(
              (proposal.before ??
                row.update?.before ??
                (row.transaction as unknown as Change))[field],
            ),
            after: importChangeLabel(value),
          })),
        })),
    ),
  };
}
