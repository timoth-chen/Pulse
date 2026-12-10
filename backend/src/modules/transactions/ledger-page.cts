type PaginationQuery = {
  offset?: unknown;
  limit?: unknown;
};

type OrderedRow = {
  date: string;
  amount: number;
  account?: string;
};

type SourceRow = { id: string; person?: string; originalStatement?: string };
type ExportRow = OrderedRow &
  SourceRow & {
    displayName?: string;
    merchant: string;
    category?: string;
    tags?: string;
    notes?: string;
    scopePartial?: boolean;
    splits?: {
      category?: string;
      amount: number;
      person?: string;
      note?: string;
    }[];
  };

type RowOrder = (left: OrderedRow, right: OrderedRow) => number;

const recentFirst: RowOrder = (left, right) =>
  right.date.localeCompare(left.date);
const orderings = new Map<string, RowOrder>([
  ["date-desc", recentFirst],
  ["date-asc", (left, right) => left.date.localeCompare(right.date)],
  [
    "amount-desc",
    (left, right) => Math.abs(right.amount) - Math.abs(left.amount),
  ],
  [
    "amount-asc",
    (left, right) => Math.abs(left.amount) - Math.abs(right.amount),
  ],
  [
    "account-asc",
    (left, right) => (left.account || "").localeCompare(right.account || ""),
  ],
  [
    "account-desc",
    (left, right) => (right.account || "").localeCompare(left.account || ""),
  ],
]);

function orderLedger<Row extends OrderedRow>(rows: Row[], sort: unknown) {
  rows.sort((typeof sort === "string" && orderings.get(sort)) || recentFirst);
}

const exportHeaders = [
  "Pulse Transaction ID",
  "Date",
  "Merchant",
  "Category",
  "Account",
  "Owner",
  "Amount",
  "Tags",
  "Notes",
  "Original Statement",
  "Pulse Row Scope",
  "Split Number",
  "Split Category",
  "Split Amount",
  "Split Owner",
  "Split Note",
];

function csvRow(values: (string | number | undefined)[]) {
  return values
    .map((value) => `"${String(value ?? "").replace(/"/g, '""')}"`)
    .join(",");
}

function ledgerCsv(rows: readonly ExportRow[], sources: readonly SourceRow[]) {
  const byId = new Map(sources.map((row) => [row.id, row]));
  return [
    csvRow(exportHeaders),
    ...rows.flatMap((row) => {
      const source = byId.get(row.id) ?? row;
      const base = [
        row.id,
        row.date,
        row.displayName || row.merchant,
        row.category,
        row.account,
        source.person,
        row.amount,
        row.tags,
        row.notes,
        source.originalStatement,
        row.scopePartial ? "partial" : "full",
      ];
      return row.splits?.length
        ? row.splits.map((part, index) =>
            csvRow([
              ...base,
              index + 1,
              part.category,
              part.amount,
              part.person || source.person,
              part.note,
            ]),
          )
        : [csvRow([...base, "", "", "", "", ""])];
    }),
  ].join("\r\n");
}

function ledgerPage<Row>(list: readonly Row[], query: PaginationQuery) {
  const offset = Math.max(0, Math.floor(Number(query.offset) || 0));
  const limit = Math.min(
    2000,
    Math.max(1, Math.floor(Number(query.limit) || 200)),
  );
  return {
    offset,
    limit,
    transactions: list.slice(offset, offset + limit),
    total: list.length,
  };
}

function matchingLedgerRow<Row extends { id: string }>(
  list: readonly Row[],
  id: string,
) {
  const position = list.findIndex((row) => row.id === id);
  return { transaction: list[position] ?? null, position, total: list.length };
}

module.exports = { ledgerCsv, ledgerPage, matchingLedgerRow, orderLedger };
