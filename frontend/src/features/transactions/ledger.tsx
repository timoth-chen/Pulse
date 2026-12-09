import { ChevronRight, Flag, NotebookText, Tags } from "lucide-react";
import { type CSSProperties, Fragment, useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";
import { dateText, money, signedMoney } from "../dashboard/reporting/format";

export { mountTransactionBulk } from "./bulk-actions";
export { mountTransactionDates } from "./date-filter";
export { mountTransactionEditor } from "./editor-fields";
export { mountTransactionFacets } from "./facet-filter";

type Split = { category: string; person?: string; amount: number };
type Category = { name: string; icon?: string; hue?: number; color?: string };
type Transaction = {
  id: string;
  date: string;
  name: string;
  amount: number;
  category: string;
  account: string;
  accountId: string;
  accountLabel: string;
  owner: string;
  merchantBrand?: string;
  pending?: boolean;
  hidden?: boolean;
  flagged: boolean;
  scopePartial?: boolean;
  splits?: Split[];
  annotations: { note: string; truncated: boolean; tags: string[] };
};

function CategoryBadge({
  name,
  catalog,
}: {
  name: string;
  catalog: Map<string, Category>;
}) {
  const category = catalog.get(name);
  const color = category?.color || "";
  const style = {
    "--category-hue": category?.hue ?? 210,
    "--category-color": /^#[0-9a-f]{6}$/i.test(color) ? color : "#8fa0d2",
  } as CSSProperties;
  return (
    <span className="category-badge" style={style}>
      <span aria-hidden>{category?.icon || "◈"}</span>
      {name}
    </span>
  );
}

function Entity({
  kind,
  name,
  label,
  id,
}: {
  kind: string;
  name: string;
  label: string;
  id?: string;
}) {
  return (
    <button
      type="button"
      className="cell-detail-arrow"
      data-entity-kind={kind}
      data-entity-name={name}
      data-entity-id={id}
      aria-label={label}
    >
      <ChevronRight size={16} aria-hidden />
    </button>
  );
}

function Categories({
  row,
  catalog,
}: {
  row: Transaction;
  catalog: Map<string, Category>;
}) {
  if (!row.splits?.length) {
    const category = row.category || "Uncategorized";
    return (
      <div className="transaction-cell">
        <button
          type="button"
          className="inline-cell-button"
          data-inline-field="category"
          data-inline-id={row.id}
          title="Edit subcategory"
        >
          <CategoryBadge name={category} catalog={catalog} />
        </button>
        <Entity kind="category" name={category} label="Subcategory details" />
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
            <CategoryBadge name={part.category} catalog={catalog} />
            {multipleOwners && <small>{part.person || row.owner}</small>}
          </span>
          <span
            className={`split-part-amount ${part.amount > 0 ? "amount-pos" : "amount-neg"}`}
          >
            {signedMoney(part.amount)}
          </span>
          <Entity
            kind="category"
            name={part.category}
            label={`${part.category} details`}
          />
        </li>
      ))}
    </ul>
  );
}

function Annotations({
  row,
  kind,
}: {
  row: Transaction;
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
  rows: Transaction[];
  categories: Category[];
  selected: string[];
  groupDates: boolean;
  onImport: () => void;
  onOpen: (id: string) => void;
  onReview: (id: string, flagged: boolean) => Promise<void>;
  onSelection: (ids: string[]) => void;
  selectionEvents: EventTarget;
};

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
}: LedgerProps) {
  const [selection, setSelection] = useState(selected);
  const [reviewing, setReviewing] = useState<string[]>([]);
  const [reviewError, setReviewError] = useState("");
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

  const catalog = new Map(
    categories.map((category) => [category.name, category]),
  );
  const checked = new Set(selection);
  const eligible = rows.filter((row) => !row.scopePartial).map((row) => row.id);
  const selectedCount = eligible.filter((id) => checked.has(id)).length;
  const allSelected = selectedCount > 0 && selectedCount === eligible.length;
  const dailyTotals = new Map<string, number>();
  if (groupDates)
    for (const row of rows)
      dailyTotals.set(
        row.date,
        (dailyTotals.get(row.date) ?? 0) + Math.round(row.amount * 100),
      );
  return (
    <>
      {reviewError && <p role="alert">{reviewError}</p>}
      <table className="transaction-table" aria-label="Transactions">
        <thead>
          <tr>
            <th scope="col">
              <input
                id="selectAllTransactions"
                type="checkbox"
                aria-label="Select all loaded editable transactions"
                checked={allSelected}
                disabled={!eligible.length}
                ref={(input) => {
                  if (input)
                    input.indeterminate = selectedCount > 0 && !allSelected;
                }}
                onChange={(event) =>
                  select(event.currentTarget.checked ? eligible : [])
                }
              />
            </th>
            <th scope="col" className="tx-review-heading" aria-label="Review" />
            <th scope="col">Transaction</th>
            <th scope="col">Category</th>
            <th scope="col">Account</th>
            <th scope="col">Owner</th>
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
                    <th colSpan={8}>
                      {dateText(row.date)}
                      <span className="day-total">
                        {money((dailyTotals.get(row.date) ?? 0) / 100)}
                      </span>
                    </th>
                  </tr>
                )}
                <tr className="transaction-row" data-transaction-row={row.id}>
                  <td className="tx-check">
                    <input
                      data-select-transaction={row.id}
                      type="checkbox"
                      aria-label={`Select ${row.name}`}
                      disabled={row.scopePartial}
                      checked={checked.has(row.id)}
                      onChange={(event) =>
                        select(
                          event.currentTarget.checked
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
                      disabled={row.scopePartial || reviewing.includes(row.id)}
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
                  <td className="tx-merchant">
                    <div className="transaction-cell">
                      <button
                        type="button"
                        data-inline-field="displayName"
                        data-inline-id={row.id}
                        title="Edit display name"
                      >
                        <span className="company-avatar" aria-hidden>
                          {row.merchantBrand && (
                            <img
                              src={`/assets/merchants/${row.merchantBrand}.svg`}
                              alt=""
                              loading="lazy"
                              onError={(event) => {
                                event.currentTarget.hidden = true;
                                event.currentTarget.nextElementSibling?.removeAttribute(
                                  "hidden",
                                );
                              }}
                            />
                          )}
                          <span hidden={!!row.merchantBrand}>
                            {row.name.charAt(0).toUpperCase()}
                          </span>
                        </span>
                        <span>
                          {row.name}
                          {row.pending && (
                            <span className="pending-label">Pending</span>
                          )}
                          {row.hidden && (
                            <span className="pending-label">Excluded</span>
                          )}
                          {!groupDates && (
                            <small className="transaction-row-date">
                              {dateText(row.date)}
                            </small>
                          )}
                        </span>
                      </button>
                      <Annotations row={row} kind="Tags" />
                      <Entity
                        kind="merchant"
                        name={row.name}
                        label="Merchant details"
                      />
                    </div>
                  </td>
                  <td className="tx-category">
                    <Categories row={row} catalog={catalog} />
                  </td>
                  <td className="tx-account">
                    <div className="transaction-cell">
                      <span>{row.accountLabel}</span>
                      <Entity
                        kind="account"
                        id={row.accountId}
                        name={row.account}
                        label="Account details"
                      />
                    </div>
                  </td>
                  <td className="tx-owner">
                    <button
                      type="button"
                      className="inline-cell-button"
                      data-inline-field="person"
                      data-inline-id={row.id}
                      title="Edit owner"
                      aria-label={`Edit owner: ${row.owner}`}
                    >
                      <span
                        className="transaction-owner"
                        title={row.owner}
                        aria-hidden
                      >
                        {row.owner.includes(",")
                          ? "♧"
                          : row.owner.charAt(0).toUpperCase()}
                      </span>
                    </button>
                  </td>
                  <td className="tx-money">
                    <span className="transaction-amount-content">
                      <Annotations row={row} kind="Note" />
                      <button
                        type="button"
                        className="inline-cell-button"
                        data-inline-field="amount"
                        data-inline-id={row.id}
                        title="Edit amount"
                      >
                        {signedMoney(row.amount)}
                      </button>
                    </span>
                  </td>
                  <td className="tx-open">
                    <button
                      type="button"
                      data-open-transaction={row.id}
                      aria-label={`Open ${row.name}`}
                      onClick={() => onOpen(row.id)}
                    >
                      <ChevronRight size={16} aria-hidden />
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

export function mountTransactionLedger(element: HTMLElement) {
  const root = createRoot(element);
  let snapshot = 0;
  const selectionEvents = new EventTarget();
  return {
    render(props: Omit<LedgerProps, "selectionEvents">) {
      // Inline editors continue to own cell DOM until their migration.
      flushSync(() =>
        root.render(
          <Ledger
            key={++snapshot}
            {...props}
            selectionEvents={selectionEvents}
          />,
        ),
      );
    },
    clearSelection() {
      selectionEvents.dispatchEvent(new Event("clear"));
    },
    clear() {
      flushSync(() => root.render(null));
    },
  };
}
