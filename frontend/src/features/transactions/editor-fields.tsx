import { useCallback, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";
import {
  CategorySelect,
  type FinancialCategory,
} from "../../components/ui/category-select";
import { ChoicePicker } from "../../components/ui/choice-picker";
import { CurrencyInput } from "../../components/ui/currency-input";
import { FinancialDate } from "../../components/ui/financial-date";
import { FieldSelect, type SelectOption } from "../../components/ui/select";

type EditorRecord = {
  date: string;
  amount: number;
  bankAmount?: number;
  account?: string;
  category: string;
  person?: string;
  notes?: string;
  tags?: string;
  mcc?: string;
  goalId?: string;
  splits?: { category: string }[];
};
type EditorProps = {
  transaction: EditorRecord;
  partial: boolean;
  locked: boolean;
  owners: { value: string; label: string }[];
  categories: FinancialCategory[];
  splitRemoved?: boolean;
  accounts?: SelectOption[];
  goals?: SelectOption[];
  markChanged: () => void;
};

function EditorFields({
  transaction,
  partial,
  locked,
  owners,
  categories,
  splitRemoved,
  accounts,
  goals,
  markChanged,
}: EditorProps) {
  const [date, setDate] = useState(transaction.date);
  const [category, setCategory] = useState(transaction.category);
  const [account, setAccount] = useState(transaction.account || "");
  const [owner, setOwner] = useState(transaction.person || "");
  const [goal, setGoal] = useState(transaction.goalId || "");
  const [amount, setAmount] = useState(
    (transaction.bankAmount ?? transaction.amount).toFixed(2),
  );
  const [portal, setPortal] = useState<HTMLElement | null>(null);
  const findPortal = useCallback((form: HTMLFormElement | null) => {
    setPortal(form?.closest('[role="dialog"]') ?? null);
  }, []);
  const ownerOptions = [
    { value: "", label: "Use account owner" },
    ...owners.map(({ value, label }) => ({
      value: value === "__joint__" ? "Household / Joint" : value,
      label,
    })),
  ];
  const goalOptions = [{ value: "", label: "No goal" }, ...(goals ?? [])];
  if (goal && !goalOptions.some((item) => item.value === goal))
    goalOptions.push({ value: goal, label: "Linked goal" });
  const split = !!transaction.splits?.length && !splitRemoved;
  return (
    <form
      ref={findPortal}
      id="transactionEditForm"
      className="tw:grid tw:gap-3"
    >
      <label htmlFor="editTxAmount">
        Amount
        <CurrencyInput
          id="editTxAmount"
          value={amount}
          signed
          disabled={locked}
          onChange={(next) => {
            if (next.replaceAll(",", "") !== amount.replaceAll(",", ""))
              markChanged();
            setAmount(next);
          }}
        />
      </label>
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
      <div className="tw:grid tw:grid-cols-1 tw:gap-3 tw:sm:grid-cols-2">
        <div>
          <span id="transactionAccountLabel" className="tw:block tw:text-sm">
            Account
          </span>
          <ChoicePicker
            label="Accounts"
            value={account}
            choices={accounts ?? []}
            loading={!accounts}
            trigger={
              <Button
                type="button"
                variant="outline"
                aria-labelledby="transactionAccountLabel"
                disabled={locked || split}
                className="tw:w-full tw:justify-start tw:truncate"
              >
                <span className="tw:truncate">
                  {account || "Choose account"}
                </span>
              </Button>
            }
            choose={(next) => {
              setAccount(next);
              markChanged();
            }}
          />
          <input id="editTxAccount" type="hidden" value={account} />
        </div>
        <div>
          <span id="transactionOwnerLabel" className="tw:block tw:text-sm">
            Owner
          </span>
          <FieldSelect
            labelledBy="transactionOwnerLabel"
            portal={portal}
            disabled={locked || split}
            value={owner}
            options={ownerOptions}
            onChange={(next) => {
              setOwner(next);
              markChanged();
            }}
          />
          <input id="editTxPerson" type="hidden" value={owner} />
        </div>
      </div>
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
      </div>
      <details>
        <summary className="tw:cursor-pointer tw:py-2 tw:text-sm">
          More transaction information
        </summary>
        <div className="tw:grid tw:gap-3 tw:py-2">
          <label>
            Merchant category code (MCC)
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
          <div>
            <span id="transactionGoalLabel" className="tw:block tw:text-sm">
              Goal
            </span>
            <FieldSelect
              labelledBy="transactionGoalLabel"
              portal={portal}
              disabled={partial}
              value={goal}
              options={goalOptions}
              onChange={(next) => {
                setGoal(next);
                markChanged();
              }}
            />
            <input id="editTxGoal" type="hidden" value={goal} />
            <p className="chart-caption">Linking a goal does not move money.</p>
          </div>
        </div>
      </details>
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
