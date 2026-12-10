import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import {
  CategorySelect,
  type FinancialCategory,
} from "../../components/ui/category-select";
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
  categories: FinancialCategory[];
  splitRemoved?: boolean;
  markChanged: () => void;
};

function EditorFields({
  transaction,
  partial,
  locked,
  owners,
  categories,
  splitRemoved,
  markChanged,
}: EditorProps) {
  const [date, setDate] = useState(transaction.date);
  const [category, setCategory] = useState(transaction.category);
  const split = !!transaction.splits?.length && !splitRemoved;
  return (
    <form id="transactionEditForm">
      <FinancialDate
        label="Transaction date"
        value={date}
        onChange={(value) => {
          setDate(value);
          markChanged();
        }}
        disabled={locked}
        required
      />
      <input id="editTxDate" value={date} type="hidden" />
      <input id="editTxCategory" value={category} type="hidden" />
      <div className="category-label">
        {split && (
          <span>Split across {transaction.splits?.length} categories</span>
        )}
        <button
          type="button"
          id="inlineSplitShortcut"
          className="text-action"
          disabled={locked}
        >
          {split ? "Edit split" : "Split"}
        </button>
      </div>
      {!split && (
        <CategorySelect
          label="Category"
          value={category}
          onChange={(value) => {
            setCategory(value);
            markChanged();
          }}
          categories={categories}
          disabled={locked}
        />
      )}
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
  const render = (next: EditorProps) => {
    flushSync(() => root.render(<EditorFields {...next} />));
  };
  render(props);
  return { render, unmount: () => root.unmount() };
}
