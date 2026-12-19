import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import { money } from "../../components/financial/format";
import {
  type LedgerTransaction,
  mountTransactionLedger,
} from "../transactions/ledger";
import {
  ActivityFilterMenu,
  type ActivityFilters,
  defaultActivityFilters,
} from "./activity-filters";

type LedgerProps = Parameters<
  ReturnType<typeof mountTransactionLedger>["render"]
>[0];
type AccountTransaction = Omit<
  LedgerTransaction,
  "name" | "owner" | "accountLabel" | "flagged" | "annotations"
> & {
  displayName?: string;
  merchant?: string;
  originalStatement?: string;
  personResolved?: string;
  tags?: string;
  transferLinkId?: string;
  repaymentOriginal?: string;
  sharedClaimId?: string;
};
type Activity = {
  key: string;
  rows: AccountTransaction[];
  owner?: string;
  edits: LedgerProps["edits"];
  describe: (
    row: AccountTransaction,
  ) => Pick<LedgerTransaction, "annotations" | "merchantBrand">;
  open: LedgerProps["onOpen"];
  onImport: LedgerProps["onImport"];
};
const tags = (row: AccountTransaction) =>
  String(row.tags || "")
    .split(/[,;]/)
    .map((tag) => tag.trim())
    .filter(Boolean);

function match(rows: AccountTransaction[], filters: ActivityFilters) {
  const { search, sort, category, merchant, owner, tag, min, max, from, to } =
    filters;
  const query = search.trim().toLowerCase();
  return rows
    .filter((row) => {
      const parts = row.splits?.length ? row.splits : [row];
      const name = row.displayName || row.merchant;
      return (
        (!merchant || name === merchant) &&
        parts.some(
          (part) =>
            (!category || part.category === category) &&
            (!owner ||
              (part.person || row.personResolved || row.person) === owner),
        ) &&
        (!tag || tags(row).includes(tag)) &&
        (!from || row.date >= from) &&
        (!to || row.date <= to) &&
        (!min || Math.abs(row.amount) >= Number(min)) &&
        (!max || Math.abs(row.amount) <= Number(max)) &&
        [
          name,
          row.category,
          row.originalStatement,
          ...parts.map((part) => part.category),
        ]
          .join(" ")
          .toLowerCase()
          .includes(query)
      );
    })
    .sort((a, b) =>
      sort === "amount"
        ? Math.abs(b.amount) - Math.abs(a.amount)
        : sort === "oldest"
          ? a.date.localeCompare(b.date)
          : b.date.localeCompare(a.date),
    );
}

function ActivitySummary({ rows }: { rows: AccountTransaction[] }) {
  const posted = rows.filter(({ pending, hidden }) => !pending && !hidden);
  const costs = posted.reduce(
    (sum, { amount }) => sum + Math.max(0, -Math.round(amount * 100)),
    0,
  );
  const income = posted.reduce(
    (sum, { amount }) => sum + Math.max(0, Math.round(amount * 100)),
    0,
  );
  return (
    <>
      <h3>Filtered activity</h3>
      <dl className="account-metadata">
        <dt>Transactions</dt>
        <dd>{rows.length}</dd>
        <dt>Money out</dt>
        <dd>{money(costs / 100)}</dd>
        <dt>Money in</dt>
        <dd>{money(income / 100)}</dd>
        <dt>Net activity</dt>
        <dd>{money((income - costs) / 100)}</dd>
      </dl>
    </>
  );
}

const savedFilters = new Map<string, ActivityFilters>();

export function mountAccountActivity(
  host: HTMLElement,
  status: HTMLElement,
  summary: HTMLElement,
  filterHost: HTMLElement,
) {
  const root = createRoot(status);
  const ledger = mountTransactionLedger(host);
  function render(activity: Activity) {
    const {
      key,
      rows: transactions,
      owner,
      edits,
      describe,
      open,
      onImport,
    } = activity;
    const filters = savedFilters.get(key) ?? defaultActivityFilters;
    const choices = (values: (string | undefined)[]) =>
      [...new Set(values.filter((value): value is string => Boolean(value)))]
        .sort((a, b) => a.localeCompare(b))
        .map((value) => ({ value, label: value }));
    const parts = transactions.flatMap((row) =>
      row.splits?.length ? row.splits : [row],
    );
    const catalog = [...edits.categories];
    for (const { value } of choices(parts.map(({ category }) => category))) {
      if (!catalog.some(({ name }) => name === value))
        catalog.push({ name: value, group: "Historical categories" });
    }
    const filtered = Object.entries(filters).some(
      ([name, value]) => name !== "sort" && value,
    );
    const rows = match(transactions, filters);
    summary.classList.toggle("hidden", !filtered);
    root.render(
      <>
        {rows.length.toLocaleString()}{" "}
        {rows.length === 1 ? "transaction" : "transactions"}
        {createPortal(
          <ActivityFilterMenu
            filters={filters}
            choices={{
              categories: catalog,
              merchant: choices(
                transactions.map(
                  ({ displayName, merchant }) => displayName || merchant,
                ),
              ),
              owner: choices(parts.map(({ person }) => person)),
              tag: choices(transactions.flatMap(tags)),
            }}
            save={(next) => {
              savedFilters.set(key, next);
              render(activity);
            }}
          />,
          filterHost,
        )}
        {filtered && createPortal(<ActivitySummary rows={rows} />, summary)}
      </>,
    );
    const categories = new Map(
      edits.categories.map((category) => [category.name, category.type]),
    );
    ledger.render({
      accountActivity: true,
      rows: rows.map((row) => ({
        ...row,
        ...describe(row),
        name: row.displayName || row.merchant || "Unknown",
        owner: row.personResolved || row.person || owner || "Account owner",
        accountLabel: row.account,
        categoryType: categories.get(row.category),
        flagged: false,
        locked: Boolean(
          row.transferLinkId || row.repaymentOriginal || row.sharedClaimId,
        ),
      })),
      categories: edits.categories,
      selected: [],
      groupDates: filters.sort !== "amount",
      onImport,
      onOpen: open,
      onReview: async () => {},
      onSelection: () => {},
      edits,
    });
  }
  return {
    render,
    dispose() {
      ledger.dispose();
      root.unmount();
    },
  };
}
