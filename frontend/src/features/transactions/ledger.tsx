import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  ArrowLeftRight,
  Check,
  Flag,
  HandCoins,
  Link,
  NotebookText,
  PanelRightOpen,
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
        {!groupDates && (
          <small className="transaction-row-date">{dateText(row.date)}</small>
        )}
      </span>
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
      <div className="transaction-cell tw:min-w-0">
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
                className="tw:h-auto! tw:min-h-8 tw:px-1 tw:font-normal tw:max-sm:min-h-touch"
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
    <ul className="transaction-split-breakdown" aria-label="Split allocations">
      {/* The split API returns ordered allocations without individual identifiers. */}
      {row.splits.map((part, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: Allocations have no identifiers and the ledger snapshot is replaced after edits.
        <li className="transaction-split-part" key={index}>
          <span className="split-category-label">
            {categoryLabel(part.category, catalog)}
            {multipleOwners && <small>{part.person || row.owner}</small>}
          </span>
          <span
            className={`split-part-amount ${part.amount > 0 ? "amount-pos" : "amount-neg"}`}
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
    <span className="transaction-annotations">
      <button
        type="button"
        className={`transaction-annotation${isNote ? "" : " annotation-tags"}`}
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
        {!isNote && tags.length > 1 && <small>{tags.length}</small>}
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
        className="transaction-table tw:w-full"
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
          <col className="tw:w-29" />
          <col className="tw:w-10" />
        </colgroup>
        <thead>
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
                <th
                  scope="col"
                  className="tx-review-heading"
                  aria-label="Review"
                />
              </>
            )}
            <th scope="col">Transaction</th>
            {columnKeys.map((key) => (
              <th scope="col" key={key} hidden={hiddenColumns.includes(key)}>
                {ledgerColumns[key]}
              </th>
            ))}
            <th scope="col" className="tx-money-heading">
              Amount
            </th>
            <th scope="col" aria-label="Details" />
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const reviewLabel = row.flagged
              ? "Remove review flag"
              : "Flag for review";
            return (
              <Fragment key={row.id}>
                {groupDates && rows[index - 1]?.date !== row.date && (
                  <tr className="transaction-day">
                    <th
                      colSpan={(accountActivity ? 6 : 8) - hiddenColumns.length}
                    >
                      {dateText(row.date)}
                      <span className="day-total">
                        {money((dailyTotals.get(row.date) ?? 0) / 100)}
                      </span>
                    </th>
                  </tr>
                )}
                <tr
                  className={
                    accountActivity
                      ? "transaction-row tw:max-[700px]:grid-cols-[minmax(0,1fr)_auto_auto]!"
                      : "transaction-row"
                  }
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
                      <td className="tx-check">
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
                      <td className="tx-review-flag">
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
                    className={
                      accountActivity
                        ? "tx-merchant tw:max-[700px]:col-start-1! tw:max-[700px]:row-start-1!"
                        : "tx-merchant"
                    }
                  >
                    <div className="transaction-cell tw:min-w-0">
                      {row.scopePartial ? (
                        <span className="tw:flex tw:min-w-0 tw:items-center tw:gap-2 tw:px-1">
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
                              className="tw:h-auto! tw:min-h-8 tw:w-full tw:min-w-0 tw:justify-start tw:whitespace-normal tw:px-1 tw:text-start tw:font-normal tw:max-sm:min-h-touch"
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
                      <Annotations row={row} kind="Tags" />
                    </div>
                  </td>
                  <td
                    className={
                      accountActivity
                        ? "tx-category tw:max-[700px]:col-start-1! tw:max-[700px]:row-start-2!"
                        : "tx-category"
                    }
                    hidden={hiddenColumns.includes("category")}
                  >
                    <Categories row={row} catalog={catalog} edits={edits} />
                  </td>
                  <td
                    className="tx-account"
                    hidden={hiddenColumns.includes("account")}
                  >
                    <div className="transaction-cell tw:min-w-0">
                      {row.locked || row.scopePartial || row.splits?.length ? (
                        <span className="tw:block tw:w-full tw:min-w-0 tw:px-1 tw:text-sm tw:wrap-anywhere">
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
                              className="tw:h-auto! tw:min-h-8 tw:w-full tw:min-w-0 tw:justify-start tw:whitespace-normal tw:px-1 tw:text-start tw:font-normal tw:max-sm:min-h-touch"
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
                    className={
                      accountActivity
                        ? "tx-owner tw:max-[700px]:col-start-2! tw:max-[700px]:row-start-2!"
                        : "tx-owner"
                    }
                    hidden={hiddenColumns.includes("owner")}
                  >
                    {row.locked || row.scopePartial || row.splits?.length ? (
                      <span className="tw:inline-flex tw:px-1">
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
                    className={
                      accountActivity
                        ? "tx-money tw:max-[700px]:col-start-2! tw:max-[700px]:row-start-1!"
                        : "tx-money"
                    }
                  >
                    <span
                      className="transaction-amount-content"
                      style={{ color: amountColour(row) }}
                    >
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
                      {row.locked || row.scopePartial || row.splits?.length ? (
                        <span className="tw:px-1 tw:text-sm tw:font-medium tw:tabular-nums">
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
                              className="tw:px-1 tw:font-medium tw:text-inherit tw:tabular-nums"
                              aria-label={`Edit amount for ${row.name}`}
                            >
                              {signedMoney(row.amount)}
                            </Button>
                          )}
                        />
                      )}
                    </span>
                  </td>
                  <td
                    className={
                      accountActivity
                        ? "tx-open tw:max-[700px]:block! tw:max-[700px]:col-start-3! tw:max-[700px]:row-start-1!"
                        : "tx-open"
                    }
                  >
                    <button
                      type="button"
                      data-open-transaction={row.id}
                      aria-label={`Open ${row.name}`}
                      onClick={() => onOpen(row.id)}
                    >
                      <PanelRightOpen size={16} aria-hidden />
                    </button>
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
