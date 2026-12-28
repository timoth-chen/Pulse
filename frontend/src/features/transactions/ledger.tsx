import { Popover } from "@base-ui/react/popover";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  ArrowLeftRight,
  Check,
  Flag,
  HandCoins,
  Link,
  NotebookText,
  PanelRightOpen,
  Paperclip,
  RotateCcw,
  Tags,
  UsersRound,
} from "lucide-react";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { financialColour } from "../../components/financial/financial-colour";
import {
  AccountLabel,
  CategoryLabel,
  FinancialAvatar,
} from "../../components/financial/financial-identity";
import {
  dateText,
  money,
  signedMoney,
} from "../../components/financial/format";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Checkbox } from "../../components/ui/checkbox";
import { Menu, MenuPopup, menuItemClass } from "../../components/ui/menu";
import {
  type EditContext,
  InlineEditor,
  scopedEditOptions,
} from "./inline-editor";
import { useLedgerWindow } from "./ledger-window";

export { mountTransactionBulk } from "./bulk-actions";
export { mountTransactionDates } from "./date-filter";
export { mountTransactionFacets } from "./facet-filter";
export { connectLedgerFilters } from "./ledger-filters";
export { openLedgerRoute } from "./navigation";
export { createLedgerWorkspace } from "./workspace";

type Split = { category: string; person?: string; amount: number };
type Category =
  import("../../components/financial/financial-identity").CategoryIdentity;
export type LedgerTransaction = {
  id: string;
  date: string;
  name: string;
  amount: number;
  category: string;
  account: string;
  accountId: string;
  accountLabel: string;
  accountType?: string;
  categoryType?: string;
  flow?: "income" | "expense" | "transfer";
  owner: string;
  merchantBrand?: string;
  attachmentCount?: number;
  pending?: boolean;
  postingStatusOverride?: { pending: boolean };
  hidden?: boolean;
  flagged: boolean;
  transferLink?: { kind: string } | null;
  sharedContribution?: boolean;
  manualTransfer?: boolean;
  isReimbursement?: boolean;
  isTransfer?: boolean;
  scopePartial?: boolean;
  locked?: boolean;
  person?: string;
  splits?: Split[];
  annotations: { note: string; truncated: boolean; tags: string[] };
};

function categoryLabel(name: string, catalog: Map<string, Category>) {
  const category = catalog.get(name.trim().toLowerCase());
  return <CategoryLabel {...category} name={name} />;
}

function amountColour(row: LedgerTransaction) {
  if (
    row.pending ||
    row.hidden ||
    row.splits?.length ||
    row.transferLink ||
    row.sharedContribution ||
    row.isReimbursement ||
    row.isTransfer ||
    row.manualTransfer
  )
    return;
  if (row.flow === "income") return financialColour("income");
  if (row.flow === "expense")
    return financialColour(row.amount > 0 ? "refund" : "expense");
}

function MerchantCell({
  row,
  name,
  groupDates,
}: {
  row: LedgerTransaction;
  name: string;
  groupDates: boolean;
}) {
  return (
    <>
      <FinancialAvatar
        name={name}
        image={
          row.merchantBrand
            ? `/assets/merchants/${row.merchantBrand}.svg`
            : undefined
        }
      />
      <span className="tw:block tw:min-w-0 tw:flex-1">
        <span
          data-slot="ledger-merchant-name"
          className="tw:block tw:truncate tw:@max-[720px]/ledger:line-clamp-2 tw:@max-[720px]/ledger:whitespace-normal! tw:@max-[720px]/ledger:wrap-anywhere!"
        >
          {name}
        </span>
        {row.hidden && (
          <span className="tw:mt-0.5 tw:flex tw:flex-wrap tw:items-center tw:gap-1">
            {row.hidden && <Badge tone="neutral">Excluded</Badge>}
          </span>
        )}
        {!groupDates && (
          <small className="tw:mt-0.5 tw:block tw:text-xs tw:text-subtle">
            {dateText(row.date)}
          </small>
        )}
      </span>
    </>
  );
}

function relationship(row: LedgerTransaction) {
  switch (row.transferLink?.kind) {
    case "card-payment":
      return {
        label: "Verified linked payment",
        Icon: Link,
        colour: financialColour("card"),
      };
    case "household-settlement":
      return {
        label: "Household settlement",
        Icon: UsersRound,
        colour: financialColour("household"),
      };
    default:
      if (row.transferLink)
        return {
          label: "Linked transfer",
          Icon: ArrowLeftRight,
          colour: financialColour("transfer"),
        };
      if (row.sharedContribution)
        return {
          label: "Shared contribution",
          Icon: HandCoins,
          colour: financialColour("contribution"),
        };
      return undefined;
  }
}

function Categories({
  row,
  catalog,
  edits,
}: {
  row: LedgerTransaction;
  catalog: Map<string, Category>;
  edits: EditContext;
}) {
  if (!row.splits?.length) {
    const category = row.category || "Uncategorized";
    return (
      <div className="tw:flex tw:min-w-0">
        {row.locked || row.scopePartial ? (
          categoryLabel(category, catalog)
        ) : (
          <InlineEditor
            id={row.id}
            field="category"
            value={category}
            context={edits}
            trigger={(next, busy) => (
              <Button
                type="button"
                variant="ghost"
                size="compact"
                disabled={busy}
                className={ledgerEdit}
                aria-label={`Edit category for ${row.name}`}
              >
                {categoryLabel(next, catalog)}
              </Button>
            )}
          />
        )}
      </div>
    );
  }
  const multipleOwners =
    new Set(row.splits.map((part) => part.person || row.owner)).size > 1;
  return (
    <ul
      className="transaction-split-breakdown tw:m-0 tw:grid tw:min-w-0 tw:list-none tw:gap-1 tw:p-0"
      aria-label="Split allocations"
    >
      {/* The split API returns ordered allocations without individual identifiers. */}
      {row.splits.map((part, index) => (
        <li
          className="transaction-split-part tw:grid tw:min-w-0 tw:grid-cols-[minmax(0,1fr)_auto] tw:items-center tw:gap-1 tw:max-[900px]:grid-cols-1"
          // biome-ignore lint/suspicious/noArrayIndexKey: Allocations have no identifiers and the ledger snapshot is replaced after edits.
          key={index}
        >
          <span className="tw:min-w-0">
            {categoryLabel(part.category, catalog)}
            {multipleOwners && (
              <small className="tw:block tw:text-xs tw:text-subtle">
                {part.person || row.owner}
              </small>
            )}
          </span>
          <span
            className={`tw:text-end tw:text-xs tw:tabular-nums ${part.amount > 0 ? "amount-pos" : "amount-neg"}`}
          >
            {signedMoney(part.amount)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Annotations({ row }: { row: LedgerTransaction }) {
  const { note, tags, truncated } = row.annotations;
  const relation = relationship(row);
  const attachmentCount = row.attachmentCount || 0;
  const refund =
    row.flow === "expense" && row.amount > 0 && !row.splits?.length;
  const entries = [
    relation?.label,
    refund && "Expense refund",
    note && "Note",
    attachmentCount > 0 &&
      `${attachmentCount} ${attachmentCount === 1 ? "attachment" : "attachments"}`,
    tags.length > 0 && `${tags.length} ${tags.length === 1 ? "tag" : "tags"}`,
  ].filter(Boolean);
  if (!entries.length) return null;
  return (
    <Popover.Root>
      <Popover.Trigger
        openOnHover
        delay={160}
        closeDelay={120}
        render={
          <Button
            type="button"
            variant="ghost"
            size="compact"
            className="tw:h-9! tw:w-14! tw:min-w-14! tw:p-0! tw:@max-[720px]/ledger:h-touch! tw:@max-[720px]/ledger:w-touch! tw:@max-[720px]/ledger:min-w-touch!"
          />
        }
        aria-label={`Transaction details for ${row.name}: ${entries.join(", ")}`}
      >
        <span className="tw:grid tw:grid-cols-3 tw:items-center tw:justify-items-center tw:gap-0.5 tw:[&_svg]:size-3.5 tw:@max-[720px]/ledger:[&_svg]:size-3">
          {relation && (
            <span role="img" aria-label={relation.label} title={relation.label}>
              <relation.Icon aria-hidden style={{ color: relation.colour }} />
            </span>
          )}
          {refund && (
            <span role="img" aria-label="Expense refund" title="Expense refund">
              <RotateCcw aria-hidden className="tw:text-(--finance-refund)" />
            </span>
          )}
          {note && (
            <span role="img" aria-label="Transaction note">
              <NotebookText aria-hidden />
            </span>
          )}
          {attachmentCount > 0 && (
            <span
              role="img"
              aria-label={`${attachmentCount} ${attachmentCount === 1 ? "attachment" : "attachments"}`}
            >
              <Paperclip aria-hidden />
            </span>
          )}
          {tags.length > 0 && (
            <span
              role="img"
              aria-label={`${tags.length} ${tags.length === 1 ? "tag" : "tags"}`}
            >
              <Tags aria-hidden />
            </span>
          )}
        </span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          sideOffset={6}
          collisionPadding={12}
          className="tw:z-[160]"
        >
          <Popover.Popup className="pulse-dashboard-ui tw:grid tw:w-[min(20rem,var(--available-width))] tw:gap-3 tw:rounded-lg tw:border tw:border-line tw:bg-panel tw:p-3 tw:text-sm tw:shadow-lg">
            <Popover.Title className="tw:text-sm tw:font-semibold">
              Transaction details
            </Popover.Title>
            {relation && (
              <p className="tw:flex tw:items-center tw:gap-2">
                <relation.Icon
                  aria-hidden
                  size={16}
                  style={{ color: relation.colour }}
                />{" "}
                {relation.label}
              </p>
            )}
            {refund && (
              <p className="tw:flex tw:items-center tw:gap-2">
                <RotateCcw
                  aria-hidden
                  size={16}
                  className="tw:text-(--finance-refund)"
                />{" "}
                Expense refund
              </p>
            )}
            {note && (
              <div>
                <strong>Note</strong>
                <p className="tw:wrap-anywhere">{note}</p>
                {truncated && (
                  <p className="tw:text-xs tw:text-subtle">
                    Open the transaction to read the full note.
                  </p>
                )}
              </div>
            )}
            {tags.length > 0 && (
              <div>
                <strong>Tags</strong>
                <p className="tw:wrap-anywhere">{tags.join(" · ")}</p>
              </div>
            )}
            {attachmentCount > 0 && (
              <p>
                {attachmentCount}{" "}
                {attachmentCount === 1 ? "attachment" : "attachments"}
              </p>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

type LedgerProps = {
  layoutVersion?: number;
  returnAnchor?: string;
  rows: LedgerTransaction[];
  categories: Category[];
  selected: string[];
  groupDates: boolean;
  onImport: () => void;
  onOpen: (id: string) => void;
  onPostingStatus?: (
    id: string,
    pending: boolean,
    expected: boolean,
  ) => Promise<void>;
  onReview: (id: string, flagged: boolean) => Promise<void>;
  onSelection: (ids: string[]) => void;
  selectionEvents: EventTarget;
  columnsHost?: HTMLElement;
  accountActivity?: boolean;
  edits: EditContext;
};

const ledgerEdit =
  "tw:h-auto! tw:min-h-8 tw:max-w-full tw:justify-start! tw:border-0! tw:p-0! tw:text-start! tw:font-normal tw:whitespace-normal tw:focus-visible:-outline-offset-2! tw:max-sm:min-h-touch";
const ledgerCell =
  "tw:min-w-0! tw:px-1.5! tw:py-1! tw:align-middle tw:@max-[720px]/ledger:p-0! tw:@max-[720px]/ledger:border-0!";

const ledgerColumns = {
  category: "Category",
  account: "Account",
  owner: "Owner",
} as const;
type LedgerColumn = keyof typeof ledgerColumns;
const columnKeys = Object.keys(ledgerColumns) as LedgerColumn[];

function readHiddenColumns() {
  try {
    return columnKeys.filter(
      (key) => localStorage.getItem(`pulse-ledger-column-${key}`) === "false",
    );
  } catch {
    return [];
  }
}

function LedgerSpacer({
  height,
  columns,
}: {
  height: number;
  columns: number;
}) {
  return (
    <tr aria-hidden className="tw:@max-[720px]/ledger:block" style={{ height }}>
      <td
        colSpan={columns}
        className="tw:border-0! tw:p-0! tw:@max-[720px]/ledger:block"
        style={{ height }}
      />
    </tr>
  );
}

function Ledger({
  rows,
  categories,
  selected,
  groupDates,
  onImport,
  onOpen,
  onReview,
  onPostingStatus,
  onSelection,
  selectionEvents,
  columnsHost,
  layoutVersion,
  returnAnchor,
  accountActivity = false,
  edits,
}: LedgerProps) {
  const [selection, setSelection] = useState(selected);
  const [storedHiddenColumns, setHiddenColumns] = useState(readHiddenColumns);
  const hiddenColumns: readonly LedgerColumn[] = accountActivity
    ? ["account"]
    : storedHiddenColumns;
  useEffect(() => setSelection(selected), [selected]);
  const [reviewing, setReviewing] = useState<string[]>([]);
  const [reviewError, setReviewError] = useState("");
  const [changingStatus, setChangingStatus] = useState<string | null>(null);
  const [allRows, setAllRows] = useState(() => {
    try {
      return localStorage.getItem("pulse-ledger-render-all") === "true";
    } catch {
      return false;
    }
  });
  const [retainedEditors, setRetainedEditors] = useState<
    Record<string, string>
  >({});
  const retainEditor = useCallback(
    (id: string, field: string, retain: boolean) => {
      const token = JSON.stringify([id, field]);
      setRetainedEditors((previous) => {
        if (retain === Object.hasOwn(previous, token)) return previous;
        const next = { ...previous };
        if (retain) next[token] = `row:${id}`;
        else delete next[token];
        return next;
      });
    },
    [],
  );
  const editorContext = useMemo(
    () => ({ ...edits, retainEditor }),
    [edits, retainEditor],
  );
  const entries = useMemo(
    () =>
      rows.flatMap((row, index) => [
        ...(groupDates && rows[index - 1]?.date !== row.date
          ? [{ key: `date:${row.date}`, kind: "date" as const, row }]
          : []),
        { key: `row:${row.id}`, kind: "row" as const, row },
      ]),
    [rows, groupDates],
  );
  const retained = useMemo(
    () =>
      new Set([
        ...Object.values(retainedEditors),
        ...reviewing.map((id) => `row:${id}`),
        ...(returnAnchor ? [`row:${returnAnchor}`] : []),
      ]),
    [retainedEditors, reviewing, returnAnchor],
  );
  const windowed = rows.length >= 150 && !allRows;
  const ledgerWindow = useLedgerWindow(
    entries,
    windowed,
    retained,
    layoutVersion,
  );
  const toggleAllRows = (next: boolean) => {
    setAllRows(next);
    try {
      localStorage.setItem("pulse-ledger-render-all", String(next));
    } catch {}
  };
  const catalog = useMemo(
    () =>
      new Map(
        categories.map((category) => [
          category.name.trim().toLowerCase(),
          category,
        ]),
      ),
    [categories],
  );
  const dailyTotals = useMemo(() => {
    const totals = new Map<string, number>();
    if (groupDates)
      for (const row of rows)
        totals.set(
          row.date,
          (totals.get(row.date) ?? 0) + Math.round(row.amount * 100),
        );
    return totals;
  }, [groupDates, rows]);
  const select = (ids: string[]) => {
    setSelection(ids);
    onSelection(ids);
  };
  useEffect(() => {
    const clear = () => setSelection([]);
    selectionEvents.addEventListener("clear", clear);
    return () => selectionEvents.removeEventListener("clear", clear);
  }, [selectionEvents]);
  if (!rows.length)
    return (
      <div className="detail-empty">
        <h3>No transactions in this view</h3>
        <p className="muted">Adjust the filters or import more transactions.</p>
        <Button type="button" variant="outline" onClick={onImport}>
          Import transactions
        </Button>
      </div>
    );

  const checked = new Set(selection);
  const eligible = rows.filter((row) => !row.scopePartial).map((row) => row.id);
  const selectedCount = eligible.filter((id) => checked.has(id)).length;
  const allSelected = selectedCount > 0 && selectedCount === eligible.length;
  return (
    <>
      {columnsHost &&
        createPortal(
          <Menu.Root>
            <Menu.Trigger render={<Button variant="outline" />}>
              Columns
            </Menu.Trigger>
            <MenuPopup>
              {rows.length >= 150 && (
                <Menu.CheckboxItem
                  className={menuItemClass}
                  checked={allRows}
                  onCheckedChange={toggleAllRows}
                >
                  <Menu.CheckboxItemIndicator>
                    <Check aria-hidden />
                  </Menu.CheckboxItemIndicator>
                  Show all loaded rows
                </Menu.CheckboxItem>
              )}
              {columnKeys.map((key) => (
                <Menu.CheckboxItem
                  className={menuItemClass}
                  key={key}
                  checked={!hiddenColumns.includes(key)}
                  closeOnClick={false}
                  onCheckedChange={(shown) => {
                    setHiddenColumns((hidden) =>
                      shown
                        ? hidden.filter((column) => column !== key)
                        : [...hidden, key],
                    );
                    try {
                      localStorage.setItem(
                        `pulse-ledger-column-${key}`,
                        String(shown),
                      );
                    } catch {
                      // Storage may be disabled. The current view still applies the setting.
                    }
                  }}
                >
                  <Menu.CheckboxItemIndicator>
                    <Check aria-hidden />
                  </Menu.CheckboxItemIndicator>
                  {ledgerColumns[key]}
                </Menu.CheckboxItem>
              ))}
            </MenuPopup>
          </Menu.Root>,
          columnsHost,
        )}
      {accountActivity && rows.length >= 150 && (
        <Button
          variant="link"
          size="compact"
          onClick={() => toggleAllRows(!allRows)}
        >
          {allRows ? "Use windowed rows" : "Show all loaded rows"}
        </Button>
      )}
      {reviewError && <p role="alert">{reviewError}</p>}
      <table
        className="transaction-table tw:w-full tw:table-fixed! tw:text-sm tw:@max-[720px]/ledger:block tw:@max-[720px]/ledger:min-w-0!"
        aria-label={accountActivity ? "Account transactions" : "Transactions"}
        aria-rowcount={windowed ? entries.length + 1 : undefined}
        data-loaded-row-count={rows.length}
        data-windowed={windowed ? "true" : "false"}
        onFocusCapture={(event) => ledgerWindow.focus(event.target)}
      >
        <colgroup className="tw:@max-[720px]/ledger:hidden">
          {!accountActivity && (
            <>
              <col className="tw:w-8" />
              <col className="tw:w-10" />
            </>
          )}
          <col />
          {!hiddenColumns.includes("category") && (
            <col className="tw:w-[20%]" />
          )}
          {!hiddenColumns.includes("account") && <col className="tw:w-[18%]" />}
          {!hiddenColumns.includes("owner") && <col className="tw:w-11" />}
          <col className="tw:w-[6.5rem]" />
          <col className="tw:w-14" />
          <col className="tw:w-11" />
        </colgroup>
        <thead className="tw:@max-[720px]/ledger:sr-only">
          <tr>
            {!accountActivity && (
              <>
                <th scope="col">
                  <Checkbox
                    aria-label="Select all loaded editable transactions"
                    checked={allSelected}
                    indeterminate={selectedCount > 0 && !allSelected}
                    disabled={!eligible.length}
                    onCheckedChange={(checked) =>
                      select(checked ? eligible : [])
                    }
                  />
                </th>
                <th scope="col" className="tx-review-heading">
                  <span className="tw:sr-only">Review</span>
                </th>
              </>
            )}
            <th scope="col">Transaction</th>
            {columnKeys.map((key) => (
              <th
                scope="col"
                key={key}
                className={key === "owner" ? "tw:text-center!" : undefined}
                hidden={hiddenColumns.includes(key)}
              >
                {ledgerColumns[key]}
              </th>
            ))}
            <th scope="col" className="tw:px-2! tw:text-end!">
              Amount
            </th>
            <th scope="col">
              <span className="tw:sr-only">Annotations and relationships</span>
            </th>
            <th scope="col">
              <span className="tw:sr-only">Details</span>
            </th>
          </tr>
        </thead>
        <tbody
          ref={ledgerWindow.body}
          className="tw:@max-[720px]/ledger:block tw:@max-[720px]/ledger:w-full"
        >
          {ledgerWindow.items.map(({ entry, index, gap }) => {
            const { row, kind, key } = entry;

            const reviewLabel = row.flagged
              ? "Remove review flag"
              : "Flag for review";
            return (
              <Fragment key={key}>
                {gap > 0 && (
                  <LedgerSpacer
                    height={gap}
                    columns={(accountActivity ? 7 : 9) - hiddenColumns.length}
                  />
                )}
                {kind === "date" ? (
                  <tr
                    data-ledger-day={row.date}
                    data-ledger-entry={key}
                    data-index={index}
                    ref={ledgerWindow.measure}
                    aria-rowindex={windowed ? index + 2 : undefined}
                    className="tw:@max-[720px]/ledger:block"
                  >
                    <th
                      className="tw:bg-transparent! tw:px-2! tw:pt-4! tw:pb-2! tw:text-xs! tw:text-subtle! tw:@max-[720px]/ledger:block tw:@max-[720px]/ledger:w-full"
                      colSpan={(accountActivity ? 7 : 9) - hiddenColumns.length}
                    >
                      <span className="tw:flex tw:w-full tw:items-baseline tw:justify-between tw:gap-2 tw:font-medium">
                        <span>{dateText(row.date)}</span>
                        <span className="tw:text-end tw:tabular-nums">
                          <span className="tw:sr-only">Daily total </span>
                          {money((dailyTotals.get(row.date) ?? 0) / 100)}
                        </span>
                      </span>
                    </th>
                  </tr>
                ) : (
                  <tr
                    data-ledger-entry={key}
                    data-index={index}
                    ref={ledgerWindow.measure}
                    aria-rowindex={windowed ? index + 2 : undefined}
                    className={`transaction-row tw:cursor-pointer tw:hover:bg-quiet tw:@max-[720px]/ledger:grid! tw:@max-[720px]/ledger:items-center tw:@max-[720px]/ledger:gap-x-2! tw:@max-[720px]/ledger:gap-y-0! tw:@max-[720px]/ledger:border-b tw:@max-[720px]/ledger:border-line tw:@max-[720px]/ledger:py-1! ${
                      accountActivity
                        ? "tw:@max-[720px]/ledger:grid-cols-[minmax(0,1fr)_5.5rem_2.5rem]!"
                        : "tw:@max-[720px]/ledger:grid-cols-[1.5rem_minmax(0,1fr)_5.5rem_2.5rem]!"
                    }`}
                    data-transaction-row={row.id}
                    onPointerUp={(event) => {
                      if (
                        event.button === 0 &&
                        event.target instanceof Element &&
                        event.currentTarget.contains(event.target) &&
                        !event.target.closest(
                          "button,input,select,a,[role=checkbox],[data-inline-field]",
                        )
                      )
                        onOpen(row.id);
                    }}
                  >
                    {!accountActivity && (
                      <>
                        <td
                          className={`${ledgerCell} tx-check tw:@max-[720px]/ledger:col-start-1! tw:@max-[720px]/ledger:row-start-1! tw:@max-[720px]/ledger:row-span-1! tw:@max-[720px]/ledger:self-center`}
                        >
                          <Checkbox
                            data-select-transaction={row.id}
                            aria-label={`Select ${row.name}`}
                            disabled={row.scopePartial}
                            checked={checked.has(row.id)}
                            onCheckedChange={(selected) =>
                              select(
                                selected
                                  ? [...selection, row.id]
                                  : selection.filter((id) => id !== row.id),
                              )
                            }
                          />
                        </td>
                        <td
                          className={`${ledgerCell} tx-review-flag tw:@max-[720px]/ledger:col-start-1! tw:@max-[720px]/ledger:row-start-2! tw:@max-[720px]/ledger:[&>button]:min-w-0! tw:@max-[720px]/ledger:[&>button]:w-6!`}
                        >
                          <button
                            type="button"
                            className="row-review-flag"
                            data-review-transaction={row.id}
                            aria-pressed={row.flagged}
                            aria-label={reviewLabel}
                            title={
                              row.scopePartial
                                ? "Choose Everyone to change this review flag"
                                : reviewLabel
                            }
                            disabled={
                              row.scopePartial || reviewing.includes(row.id)
                            }
                            onClick={async () => {
                              setReviewing((ids) => [...ids, row.id]);
                              setReviewError("");
                              try {
                                await onReview(row.id, row.flagged);
                              } catch (cause) {
                                setReviewError(
                                  cause instanceof Error
                                    ? cause.message
                                    : "The review flag could not be updated.",
                                );
                              } finally {
                                setReviewing((ids) =>
                                  ids.filter((id) => id !== row.id),
                                );
                              }
                            }}
                          >
                            <Flag aria-hidden />
                          </button>
                        </td>
                      </>
                    )}
                    <td
                      className={`${ledgerCell} tx-merchant tw:@max-[720px]/ledger:row-start-1! ${accountActivity ? "tw:@max-[720px]/ledger:col-start-1!" : "tw:@max-[720px]/ledger:col-start-2!"}`}
                    >
                      <div className="tw:flex tw:min-w-0">
                        {row.scopePartial ? (
                          <span className="tw:flex tw:min-h-8 tw:min-w-0 tw:items-center tw:gap-2 tw:max-sm:min-h-touch">
                            <MerchantCell
                              row={row}
                              name={row.name}
                              groupDates={groupDates}
                            />
                          </span>
                        ) : (
                          <InlineEditor
                            id={row.id}
                            value={row.name}
                            field="displayName"
                            context={editorContext}
                            trigger={(name, busy) => (
                              <Button
                                type="button"
                                variant="ghost"
                                size="compact"
                                disabled={busy}
                                className={ledgerEdit}
                                aria-label={`Edit merchant for ${row.name}`}
                              >
                                <MerchantCell
                                  row={row}
                                  name={name}
                                  groupDates={groupDates}
                                />
                              </Button>
                            )}
                          />
                        )}
                      </div>
                    </td>
                    <td
                      className={`${ledgerCell} tx-category tw:@max-[720px]/ledger:col-end-[-2]! tw:@max-[720px]/ledger:row-start-2! ${accountActivity ? "tw:@max-[720px]/ledger:col-start-1!" : "tw:@max-[720px]/ledger:col-start-2!"}`}
                      hidden={hiddenColumns.includes("category")}
                    >
                      <Categories
                        row={row}
                        catalog={catalog}
                        edits={editorContext}
                      />
                    </td>
                    <td
                      className={`${ledgerCell} tx-account tw:@max-[720px]/ledger:col-end-[-2]! tw:@max-[720px]/ledger:row-start-3! tw:@max-[720px]/ledger:[&_button]:min-h-8! tw:@max-[720px]/ledger:[&_button]:h-8! tw:@max-[720px]/ledger:[&_[data-slot=account-label]>span:last-child]:truncate tw:@max-[720px]/ledger:[&_[data-slot=account-label]>span:last-child]:whitespace-nowrap! ${accountActivity ? "tw:@max-[720px]/ledger:col-start-1!" : "tw:@max-[720px]/ledger:col-start-2!"}`}
                      hidden={hiddenColumns.includes("account")}
                    >
                      <div className="tw:flex tw:min-w-0">
                        {row.locked ||
                        row.scopePartial ||
                        row.splits?.length ? (
                          <span className="tw:flex tw:min-w-0 tw:items-center">
                            <AccountLabel
                              name={row.accountLabel}
                              type={row.accountType}
                            />
                          </span>
                        ) : (
                          <InlineEditor
                            id={row.id}
                            field="account"
                            value={row.account}
                            context={editorContext}
                            trigger={(next, busy) => (
                              <Button
                                type="button"
                                variant="ghost"
                                size="compact"
                                disabled={busy}
                                className={ledgerEdit}
                                aria-label={`Edit account for ${row.name}`}
                              >
                                <AccountLabel
                                  name={next || row.accountLabel}
                                  type={
                                    next === row.account
                                      ? row.accountType
                                      : undefined
                                  }
                                />
                              </Button>
                            )}
                          />
                        )}
                      </div>
                    </td>
                    <td
                      className={`${ledgerCell} tx-owner tw:text-center! tw:@max-[720px]/ledger:col-start-[-2]! tw:@max-[720px]/ledger:row-start-2!`}
                      hidden={hiddenColumns.includes("owner")}
                    >
                      {row.locked || row.scopePartial || row.splits?.length ? (
                        <span className="tw:inline-flex tw:align-middle">
                          <FinancialAvatar owner name={row.owner} />
                        </span>
                      ) : (
                        <InlineEditor
                          id={row.id}
                          field="person"
                          value={row.person ?? ""}
                          context={editorContext}
                          trigger={(_next, busy) => (
                            <Button
                              type="button"
                              variant="ghost"
                              size="compact"
                              disabled={busy}
                              className="tw:px-1"
                              aria-label={`Edit owner for ${row.name}`}
                            >
                              <FinancialAvatar owner name={row.owner} />
                            </Button>
                          )}
                        />
                      )}
                    </td>
                    <td
                      className={`${ledgerCell} tx-money tw:text-end! tw:@max-[720px]/ledger:col-start-[-3]! tw:@max-[720px]/ledger:row-start-1! tw:@max-[720px]/ledger:self-center!`}
                    >
                      <div
                        className="tw:flex tw:flex-col tw:items-end"
                        style={{ color: amountColour(row) }}
                      >
                        <div
                          className="tw:flex tw:min-h-7 tw:items-center tw:justify-end"
                          data-slot="ledger-amount"
                        >
                          {row.locked ||
                          row.scopePartial ||
                          row.splits?.length ? (
                            <span className="tw:text-sm tw:font-medium tw:tabular-nums tw:@max-[720px]/ledger:text-xs">
                              {signedMoney(row.amount)}
                            </span>
                          ) : (
                            <InlineEditor
                              id={row.id}
                              field="amount"
                              value={row.amount.toFixed(2)}
                              context={editorContext}
                              trigger={() => (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="compact"
                                  className="tw:w-auto! tw:min-w-0! tw:border-0! tw:p-0! tw:font-medium tw:text-inherit tw:tabular-nums tw:@max-[720px]/ledger:text-xs!"
                                  aria-label={`Edit amount for ${row.name}, ${signedMoney(row.amount)}`}
                                >
                                  <span>{signedMoney(row.amount)}</span>
                                </Button>
                              )}
                            />
                          )}
                        </div>
                        {onPostingStatus && !row.scopePartial ? (
                          <Menu.Root>
                            <Menu.Trigger
                              render={
                                <Button
                                  variant="ghost"
                                  size="compact"
                                  className="tw:h-6! tw:min-h-6! tw:px-1.5 tw:text-xs tw:text-subtle tw:@max-[720px]/ledger:h-8!"
                                />
                              }
                              aria-label={`Posting status for ${row.name}: ${row.pending ? "Pending" : "Posted"}`}
                              title={
                                row.postingStatusOverride
                                  ? "Manual status override"
                                  : undefined
                              }
                              disabled={changingStatus === row.id}
                            >
                              {row.pending ? "Pending" : "Posted"}
                              {row.postingStatusOverride && " · Edited"}
                            </Menu.Trigger>
                            <MenuPopup>
                              {[false, true].map((pending) => (
                                <Menu.Item
                                  key={String(pending)}
                                  className={menuItemClass}
                                  disabled={pending === Boolean(row.pending)}
                                  onClick={async () => {
                                    setChangingStatus(row.id);
                                    setReviewError("");
                                    try {
                                      await onPostingStatus(
                                        row.id,
                                        pending,
                                        Boolean(row.pending),
                                      );
                                    } catch (error) {
                                      setReviewError(
                                        error instanceof Error
                                          ? error.message
                                          : "Posting status could not be saved.",
                                      );
                                    } finally {
                                      setChangingStatus(null);
                                    }
                                  }}
                                >
                                  Mark {pending ? "pending" : "posted"}
                                </Menu.Item>
                              ))}
                            </MenuPopup>
                          </Menu.Root>
                        ) : (
                          row.pending && <Badge tone="neutral">Pending</Badge>
                        )}
                      </div>
                    </td>
                    <td
                      className={`${ledgerCell} tw:text-center! tw:h-10 tw:@max-[720px]/ledger:col-start-[-2]! tw:@max-[720px]/ledger:row-start-3! tw:@max-[720px]/ledger:h-auto tw:@max-[720px]/ledger:empty:hidden`}
                    >
                      <Annotations row={row} />
                    </td>
                    <td
                      className={`${ledgerCell} tx-open tw:text-center! tw:@max-[720px]/ledger:block! tw:@max-[720px]/ledger:col-start-[-2]! tw:@max-[720px]/ledger:row-start-1! tw:@max-[720px]/ledger:self-center`}
                    >
                      <Button
                        type="button"
                        variant="ghost"
                        size="compact"
                        data-open-transaction={row.id}
                        aria-label={`Open ${row.name}`}
                        onClick={() => onOpen(row.id)}
                      >
                        <PanelRightOpen size={16} aria-hidden />
                      </Button>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
          {ledgerWindow.remaining > 0 && (
            <LedgerSpacer
              height={ledgerWindow.remaining}
              columns={(accountActivity ? 7 : 9) - hiddenColumns.length}
            />
          )}
        </tbody>
      </table>
    </>
  );
}

export function mountTransactionLedger(
  element: HTMLElement,
  columnsHost?: HTMLElement,
) {
  element.classList.add("tw:@container/ledger");
  const root = createRoot(element);

  const selectionEvents = new EventTarget();
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 60_000 } },
  });
  return {
    render(props: Omit<LedgerProps, "selectionEvents" | "columnsHost">) {
      flushSync(() =>
        root.render(
          <QueryClientProvider client={queryClient}>
            <Ledger
              {...props}
              columnsHost={columnsHost}
              selectionEvents={selectionEvents}
            />
          </QueryClientProvider>,
        ),
      );
      if (props.rows.length)
        void queryClient.prefetchQuery(scopedEditOptions(props.edits));
    },
    dispose() {
      void queryClient.cancelQueries();
      queryClient.clear();
      root.unmount();
    },
    clearSelection() {
      selectionEvents.dispatchEvent(new Event("clear"));
    },
    clear() {
      flushSync(() => root.render(null));
      void queryClient.cancelQueries();
      queryClient.clear();
    },
  };
}
