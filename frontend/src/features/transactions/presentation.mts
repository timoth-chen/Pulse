type TransactionPresentation = {
  displayName?: string;
  merchant?: string;
  originalName?: string;
  originalStatement?: string;
  notes?: string;
  tags?: string;
  splits?: { tags?: string }[];
  reviewed?: boolean;
  reviewRequired?: boolean;
  reviewAssignee?: string;
};
const merchantBrands: [RegExp, string][] = [
  [/amazon|amzn/i, "amazon"],
  [/apple\b|itunes/i, "apple"],
  [/spotify/i, "spotify"],
  [/netflix/i, "netflix"],
  [/youtube/i, "youtube"],
  [/paypal/i, "paypal"],
  [/openai|chatgpt/i, "openai"],
  [/costco/i, "costco"],
];
export function needsTransactionReview(transaction: TransactionPresentation) {
  return (
    !transaction.reviewed &&
    Boolean(transaction.reviewRequired || transaction.reviewAssignee)
  );
}
export function transactionAnnotationData(
  transaction: TransactionPresentation,
) {
  const note = String(transaction.notes || "").trim();
  const tags = [
    ...new Set(
      [transaction.tags, ...(transaction.splits || []).map((part) => part.tags)]
        .join(",")
        .split(/[,;]/)
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ];
  const characters = Array.from(note);
  return {
    note:
      characters.slice(0, 300).join("") + (characters.length > 300 ? "…" : ""),
    truncated: characters.length > 300,
    tags,
  };
}
export function transactionPresentation(transaction: TransactionPresentation) {
  const name =
    transaction.displayName ||
    transaction.merchant ||
    transaction.originalName ||
    "?";
  const merchantBrand = merchantBrands.find(([pattern]) =>
    pattern.test(
      `${name} ${transaction.originalName || transaction.originalStatement || ""}`,
    ),
  )?.[1];
  return {
    flagged: needsTransactionReview(transaction),
    merchantBrand,
    annotations: transactionAnnotationData(transaction),
  };
}
export function parseTransactionAmount(value: string) {
  return Number(String(value).replace(/[$,\s]/g, ""));
}
