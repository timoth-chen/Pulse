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
import { Fragment, useEffect, useMemo, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Checkbox } from "../../components/ui/checkbox";
import { financialColour } from "../../components/ui/financial-colour";
import {
  AccountLabel,
  CategoryLabel,
  FinancialAvatar,
} from "../../components/ui/financial-identity";
import { Menu, MenuPopup, menuItemClass } from "../../components/ui/menu";
import { dateText, money, signedMoney } from "../dashboard/reporting/format";
import {
  type EditContext,
  InlineEditor,
  scopedEditOptions,
} from "./inline-editor";

export { mountTransactionBulk } from "./bulk-actions";
export { mountTransactionDates } from "./date-filter";
export { mountTransactionFacets } from "./facet-filter";
export { connectLedgerFilters } from "./ledger-filters";
export { openLedgerRoute } from "./navigation";
export { createLedgerWorkspace } from "./workspace";

export const loadTransactionDetails = () => import("./detail-components");
export const loadTransactionTools = () => import("./tools");
export const loadRuleNotice = () => import("./rule-notice");
export const loadRuleEditor = () => import("./rule-editor");
export const loadRulePreview = () => import("./rule-preview");

type Split = { category: string; person?: string; amount: number };
type Category =
  import("../../components/ui/financial-identity").CategoryIdentity;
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
          className="tw:whitespace-normal! tw:wrap-anywhere!"
        >
          {name}
        </span>
        {(row.pending || row.hidden) && (
          <span className="tw:mt-0.5 tw:flex tw:flex-wrap tw:items-center tw:gap-1">
            {row.pending && <Badge tone="neutral">Pending</Badge>}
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

function Relationship({ row }: { row: LedgerTransaction }) {
  return (
    <>
      {row.transferLink?.kind === "card-payment" ? (
        <span
          role="img"
          aria-label="Verified linked payment"
          title="Verified linked payment"
          className="tw:ms-1 tw:inline-flex tw:align-middle tw:text-(--finance-card)"
        >
          <Link aria-hidden size={14} />
        </span>
      ) : row.transferLink?.kind === "household-settlement" ? (
        <span
          role="img"
          aria-label="Household settlement"
          title="Household settlement"
          className="tw:ms-1 tw:inline-flex tw:align-middle tw:text-(--finance-household)"
        >
          <UsersRound aria-hidden size={14} />
        </span>
      ) : row.transferLink ? (
        <span
          role="img"
          aria-label="Linked transfer"
          title="Linked transfer"
          className="tw:ms-1 tw:inline-flex tw:align-middle tw:text-(--finance-transfer)"
        >
          <ArrowLeftRight aria-hidden size={14} />
        </span>
      ) : (
        row.sharedContribution && (
          <span
            role="img"
            aria-label="Shared contribution"
            title="Shared contribution"
            className="tw:ms-1 tw:inline-flex tw:align-middle tw:text-(--finance-contribution)"
          >
            <HandCoins aria-hidden size={14} />
          </span>
        )
      )}
    </>
  );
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

function Annotations({
  row,
  kind,
}: {
  row: LedgerTransaction;
  kind: "Note" | "Tags";
}) {
  const { note, tags, truncated } = row.annotations;
  const isNote = kind === "Note";
  if (isNote ? !note : !tags.length) return null;
  return (
    <span className="tw:inline-flex tw:shrink-0">
      <button
        type="button"
        className="transaction-annotation tw:inline-flex tw:min-h-6! tw:min-w-6! tw:items-center tw:justify-center tw:gap-0.5 tw:border-0! tw:bg-transparent! tw:p-0! tw:text-subtle tw:hover:bg-quiet! tw:[&_svg]:size-3.5"
        data-annotation-kind={kind}
        data-annotation-text={isNote ? note : tags.join(" · ")}
        data-annotation-truncated={isNote ? truncated : undefined}
        aria-expanded={false}
        aria-label={
          isNote
            ? "Preview transaction note"
            : `Show ${tags.length} transaction ${tags.length === 1 ? "tag" : "tags"}`
        }
      >
        {isNote ? <NotebookText aria-hidden /> : <Tags aria-hidden />}
        {!isNote && tags.length > 1 && (
          <small className="tw:text-[10px]">{tags.length}</small>
        )}
      </button>
    </span>
  );
}

type LedgerProps = {
  rows: LedgerTransaction[];
  categories: Category[];
  selected: string[];
  groupDates: boolean;
  onImport: () => void;
  onOpen: (id: string) => void;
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
  "tw:min-w-0! tw:px-2! tw:py-2! tw:align-middle tw:max-[700px]:p-0! tw:max-[700px]:border-0!";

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

function Ledger({
  rows,
  categories,
  selected,
  groupDates,
  onImport,
  onOpen,
  onReview,
  onSelection,
  selectionEvents,
  columnsHost,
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
      {reviewError && <p role="alert">{reviewError}</p>}
      <table
        className="transaction-table tw:w-full tw:table-fixed! tw:text-sm tw:max-[700px]:block tw:max-[700px]:min-w-0!"
        aria-label={accountActivity ? "Account transactions" : "Transactions"}
      >
        <colgroup className="tw:max-[700px]:hidden">
          {!accountActivity && (
            <>
              <col className="tw:w-9" />
              <col className="tw:w-10" />
            </>
          )}
          <col />
          {!hiddenColumns.includes("category") && (
            <col className="tw:w-[20%]" />
          )}
          {!hiddenColumns.includes("account") && <col className="tw:w-[22%]" />}
          {!hiddenColumns.includes("owner") && <col className="tw:w-17" />}
          <col className="tw:w-31" />
          <col className="tw:w-11" />
        </colgroup>
        <thead className="tw:max-[700px]:sr-only">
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
              <span className="tw:sr-only">Details</span>
            </th>
          </tr>
        </thead>
        <tbody className="tw:max-[700px]:block tw:max-[700px]:w-full">
          {rows.map((row, index) => {
            const reviewLabel = row.flagged
              ? "Remove review flag"
              : "Flag for review";
            return (
              <Fragment key={row.id}>
                {groupDates && rows[index - 1]?.date !== row.date && (
                  <tr
                    data-ledger-day={row.date}
                    className="tw:max-[700px]:block"
                  >
                    <th
                      className="tw:bg-transparent! tw:px-2! tw:pt-4! tw:pb-2! tw:text-xs! tw:text-subtle! tw:max-[700px]:block tw:max-[700px]:w-full"
                      colSpan={(accountActivity ? 6 : 8) - hiddenColumns.length}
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
                )}
                <tr
                  className={`transaction-row tw:cursor-pointer tw:hover:bg-quiet tw:max-[700px]:grid! tw:max-[700px]:items-start tw:max-[700px]:gap-x-2! tw:max-[700px]:gap-y-1! tw:max-[700px]:border-b tw:max-[700px]:border-line tw:max-[700px]:py-3! ${
                    accountActivity
                      ? "tw:max-[700px]:grid-cols-[minmax(0,1fr)_6.75rem_2.75rem]!"
                      : "tw:max-[700px]:grid-cols-[1.5rem_minmax(0,1fr)_6.75rem_2.75rem]!"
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
                        className={`${ledgerCell} tx-check tw:max-[700px]:col-start-1! tw:max-[700px]:row-start-1! tw:max-[700px]:row-span-1! tw:max-[700px]:self-center`}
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
                        className={`${ledgerCell} tx-review-flag tw:max-[700px]:col-start-1! tw:max-[700px]:row-start-2!`}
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
                    className={`${ledgerCell} tx-merchant tw:max-[700px]:row-start-1! ${accountActivity ? "tw:max-[700px]:col-start-1!" : "tw:max-[700px]:col-start-2!"}`}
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
                          context={edits}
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
                    className={`${ledgerCell} tx-category tw:max-[700px]:col-end-[-2]! tw:max-[700px]:row-start-2! ${accountActivity ? "tw:max-[700px]:col-start-1!" : "tw:max-[700px]:col-start-2!"}`}
                    hidden={hiddenColumns.includes("category")}
                  >
                    <Categories row={row} catalog={catalog} edits={edits} />
                  </td>
                  <td
                    className={`${ledgerCell} tx-account tw:max-[700px]:col-end-[-2]! tw:max-[700px]:row-start-3! ${accountActivity ? "tw:max-[700px]:col-start-1!" : "tw:max-[700px]:col-start-2!"}`}
                    hidden={hiddenColumns.includes("account")}
                  >
                    <div className="tw:flex tw:min-w-0">
                      {row.locked || row.scopePartial || row.splits?.length ? (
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
                          context={edits}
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
                    className={`${ledgerCell} tx-owner tw:text-center! tw:max-[700px]:col-start-[-2]! tw:max-[700px]:row-start-2!`}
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
                        context={edits}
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
                    className={`${ledgerCell} tx-money tw:text-end! tw:max-[700px]:col-start-[-3]! tw:max-[700px]:row-start-1! tw:max-[700px]:self-center!`}
                  >
                    <div
                      className="tw:flex tw:flex-col tw:items-end"
                      style={{ color: amountColour(row) }}
                    >
                      <div
                        className="tw:flex tw:min-h-8 tw:items-center tw:justify-end tw:max-sm:min-h-touch"
                        data-slot="ledger-amount"
                      >
                        {row.locked ||
                        row.scopePartial ||
                        row.splits?.length ? (
                          <span className="tw:text-sm tw:font-medium tw:tabular-nums tw:max-[700px]:text-xs">
                            {signedMoney(row.amount)}
                          </span>
                        ) : (
                          <InlineEditor
                            id={row.id}
                            field="amount"
                            value={row.amount.toFixed(2)}
                            context={edits}
                            trigger={() => (
                              <Button
                                type="button"
                                variant="ghost"
                                size="compact"
                                className="tw:w-auto! tw:min-w-0! tw:border-0! tw:p-0! tw:font-medium tw:text-inherit tw:tabular-nums tw:max-[700px]:text-xs!"
                                aria-label={`Edit amount for ${row.name}, ${signedMoney(row.amount)}`}
                              >
                                <span>{signedMoney(row.amount)}</span>
                              </Button>
                            )}
                          />
                        )}
                      </div>
                      <div
                        className="tw:flex tw:min-h-5 tw:w-full tw:flex-wrap tw:items-center tw:justify-end tw:gap-1 tw:empty:hidden"
                        data-slot="ledger-annotations"
                      >
                        <Relationship row={row} />
                        {row.flow === "expense" &&
                          row.amount > 0 &&
                          !row.splits?.length && (
                            <span
                              role="img"
                              aria-label="Expense refund"
                              title="Expense refund"
                            >
                              <RotateCcw aria-hidden size={13} />
                            </span>
                          )}
                        <Annotations row={row} kind="Note" />
                        {!!row.attachmentCount && (
                          <span
                            role="img"
                            className="tw:text-subtle"
                            aria-label={`${row.attachmentCount} ${row.attachmentCount === 1 ? "attachment" : "attachments"}`}
                            title={`${row.attachmentCount} ${row.attachmentCount === 1 ? "attachment" : "attachments"}`}
                          >
                            <Paperclip aria-hidden size={14} />
                          </span>
                        )}
                        <Annotations row={row} kind="Tags" />
                      </div>
                    </div>
                  </td>
                  <td
                    className={`${ledgerCell} tx-open tw:text-center! tw:max-[700px]:block! tw:max-[700px]:col-start-[-2]! tw:max-[700px]:row-start-1! tw:max-[700px]:self-center`}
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
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

export function mountTransactionLedger(
  element: HTMLElement,
  columnsHost?: HTMLElement,
) {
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
