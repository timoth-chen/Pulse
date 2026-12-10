type ImportRow = {
  id: string;
  include: boolean;
  error?: string;
  excluded?: boolean;
  duplicate?: boolean;
  existingReviewRequired?: boolean;
  existingDecision?: string;
  captureReviewRequired?: boolean;
  captureDecision?: string;
  cleanupReviewed?: boolean;
  recognized?: boolean;
  matchedRules?: unknown[];
  manualCorrections?: unknown[];
  proposals?: { status: string; source?: string }[];
  transaction: {
    category?: string;
    merchant?: string;
    reviewRequired?: boolean;
  };
};

type ImportStage = {
  rows: ImportRow[];
  format?: string;
  imageVerified?: boolean;
  cleanupBatch?: { rowIds?: string[] };
};

export type CleanupChoice = "" | "none" | "api" | "chat";

function selectedRows(rows: ImportRow[]) {
  return rows.filter(
    ({ include, error, excluded, duplicate }) =>
      include && !error && !excluded && !duplicate,
  );
}

function eligibleForCleanup({
  cleanupReviewed,
  recognized,
  matchedRules,
  proposals,
}: ImportRow) {
  return (
    !cleanupReviewed &&
    !recognized &&
    !matchedRules?.length &&
    !proposals?.some(
      ({ source, status }) =>
        source !== "merchant-normalization" || status === "pending",
    )
  );
}

export function counts(stage: ImportStage | null) {
  const rows = stage?.rows ?? [];
  const selected = selectedRows(rows);
  return {
    total: rows.length,
    selected: selected.length,
    duplicates: rows.filter(({ duplicate }) => duplicate).length,
    unresolved: rows.filter(
      (row) =>
        (row.existingReviewRequired && !row.existingDecision) ||
        (row.captureReviewRequired && !row.captureDecision),
    ).length,
    kept: rows.filter(
      (row) =>
        row.existingDecision === "match" || row.captureDecision === "match",
    ).length,
    ignored: rows.filter(
      (row) =>
        !row.include &&
        !row.duplicate &&
        row.existingDecision !== "match" &&
        row.captureDecision !== "match",
    ).length,
    invalid: rows.filter(({ error }) => error).length,
    missing: selected.filter(
      ({ transaction: { category, merchant } }) =>
        !category ||
        category === "Uncategorized" ||
        !merchant ||
        merchant === "Unknown",
    ).length,
    flagged: selected.filter(({ transaction }) => transaction.reviewRequired)
      .length,
    pending: rows.reduce(
      (sum, row) =>
        sum +
        (row.proposals?.filter(({ status }) => status === "pending").length ??
          0),
      0,
    ),
    edited: rows.filter(({ manualCorrections }) => manualCorrections?.length)
      .length,
    eligible: selected.filter(eligibleForCleanup).length,
  };
}

export function cleanupProgress(stage: ImportStage | null) {
  const rows = selectedRows(stage?.rows ?? []);
  const batch = new Set(stage?.cleanupBatch?.rowIds ?? []);
  const completed = rows.filter(
    ({ cleanupReviewed }) => cleanupReviewed,
  ).length;
  const current = rows.filter(
    ({ id, cleanupReviewed }) => batch.has(id) && !cleanupReviewed,
  ).length;
  const remaining = rows.filter(
    (row) => !batch.has(row.id) && eligibleForCleanup(row),
  ).length;
  return {
    completed,
    current,
    remaining,
    total: completed + current + remaining,
  };
}

export function block(
  stage: ImportStage | null,
  target: number,
  {
    matchesDirty = false,
    editOpen = false,
    cleanupMethod = "",
  }: {
    matchesDirty?: boolean;
    editOpen?: boolean;
    cleanupMethod?: CleanupChoice;
  } = {},
) {
  const { unresolved, pending } = counts(stage);
  if (target < 4) return "";
  if (matchesDirty)
    return "Confirm your duplicate decisions before continuing.";
  if (unresolved)
    return `Resolve ${unresolved} possible ${unresolved === 1 ? "duplicate" : "duplicates"} before continuing.`;
  if (target < 5) return "";
  if (editOpen)
    return "Save or cancel the transaction edit before reviewing the import.";
  if (pending)
    return `Accept or reject ${pending} pending ${pending === 1 ? "suggestion" : "suggestions"} before continuing.`;
  if (stage?.format === "screenshot" && !stage.imageVerified)
    return "Verify the screenshot dates and amounts before continuing.";
  if (cleanupMethod && cleanupMethod !== "none") {
    const { current, remaining } = cleanupProgress(stage);
    if (current || remaining)
      return "Finish the current batch and remaining rows, or choose Skip remaining AI review.";
  }
  return "";
}

export function matchRows<
  Row extends { existingReviewRequired?: boolean; existingDecision?: string },
>(stage: { rows: Row[] }, view = "needs") {
  const matches = stage.rows.filter(
    ({ existingReviewRequired }) => existingReviewRequired,
  );
  const unresolved = matches.filter(
    ({ existingDecision }) => !existingDecision,
  );
  return view === "all"
    ? [
        ...unresolved,
        ...matches.filter(({ existingDecision }) => existingDecision),
      ]
    : unresolved;
}
