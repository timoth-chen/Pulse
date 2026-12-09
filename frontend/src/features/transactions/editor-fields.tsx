import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { FinancialDate } from "../../components/ui/financial-date";

type EditorRecord = {
  date: string;
  category: string;
  person?: string;
  notes?: string;
  tags?: string;
  mcc?: string;
  goalId?: string;
  reviewed?: boolean;
  reviewAssignee?: string;
  splits?: { category: string }[];
};
type EditorProps = {
  transaction: EditorRecord;
  partial: boolean;
  locked: boolean;
  owners: { value: string; label: string }[];
  categories: { name: string; group: string; icon?: string }[];
};

function EditorFields({
  transaction,
  partial,
  locked,
  owners,
  categories,
}: EditorProps) {
  const [date, setDate] = useState(transaction.date);
  const split = !!transaction.splits?.length;
  const groups = new Map<string, EditorProps["categories"]>();
  for (const category of categories) {
    const group = groups.get(category.group);
    if (group) group.push(category);
    else groups.set(category.group, [category]);
  }
  if (
    transaction.category &&
    !categories.some(({ name }) => name === transaction.category)
  ) {
    groups.set("Other", [
      ...(groups.get("Other") ?? []),
      { name: transaction.category, group: "Other" },
    ]);
  }
  return (
    <form id="transactionEditForm">
      <FinancialDate
        label="Transaction date"
        value={date}
        onChange={setDate}
        disabled={locked}
        required
      />
      <input id="editTxDate" value={date} type="hidden" />
      <div className="category-label">
        <label htmlFor="editTxCategory">Category</label>
        <button
          type="button"
          id="inlineSplitShortcut"
          className="text-action"
          disabled={locked}
        >
          {split ? "Edit split" : "Split"}
        </button>
      </div>
      <select
        id="editTxCategory"
        aria-label="Category"
        disabled={locked || split}
        defaultValue={split ? "" : transaction.category}
      >
        {split ? (
          <option value="">
            Split across {transaction.splits?.length} categories
          </option>
        ) : (
          [...groups].map(([name, rows]) => (
            <optgroup key={name} label={name}>
              {rows.map((row) => (
                <option key={row.name} value={row.name}>
                  {row.icon ? `${row.icon} ` : ""}
                  {row.name}
                </option>
              ))}
            </optgroup>
          ))
        )}
      </select>
      <label className="mcc-field">
        MCC{" "}
        <input
          id="editTxMcc"
          inputMode="numeric"
          pattern="[0-9]{4}"
          maxLength={4}
          defaultValue={transaction.mcc}
          placeholder="Optional code"
          disabled={partial}
        />
      </label>
      <label>
        Owner
        <select
          id="editTxPerson"
          disabled={locked || split}
          defaultValue={transaction.person || ""}
        >
          <option value="">Use account owner</option>
          {owners.map(({ value, label }) => (
            <option
              key={value}
              value={value === "__joint__" ? "Household / Joint" : value}
            >
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Notes
        <textarea
          id="editTxNotes"
          placeholder="Add a note…"
          defaultValue={transaction.notes}
          disabled={partial}
        />
      </label>
      <div id="extraTransactionFields">
        <label>
          Tags
          <input
            id="editTxTags"
            list="transactionTagOptions"
            defaultValue={transaction.tags}
            disabled={partial}
          />
        </label>
        <datalist id="transactionTagOptions" />
        <label>
          Goal
          <select
            id="editTxGoal"
            disabled={partial}
            defaultValue={transaction.goalId || ""}
          >
            <option value={transaction.goalId || ""}>
              {transaction.goalId ? "Linked goal" : "No goal"}
            </option>
          </select>
        </label>
        <p className="chart-caption">Linking a goal does not move money.</p>
      </div>
      <input
        id="editTxReviewed"
        type="checkbox"
        className="sr-only"
        defaultChecked={transaction.reviewed}
      />
      <select
        id="editTxReviewer"
        className="hidden"
        defaultValue={transaction.reviewAssignee || ""}
      >
        <option value={transaction.reviewAssignee || ""}>
          {transaction.reviewAssignee}
        </option>
      </select>
      <p id="editTxMsg" role="status" />
    </form>
  );
}

export function mountTransactionEditor(
  element: HTMLElement,
  props: EditorProps,
) {
  const root = createRoot(element);
  flushSync(() => root.render(<EditorFields {...props} />));
  return () => root.unmount();
}
