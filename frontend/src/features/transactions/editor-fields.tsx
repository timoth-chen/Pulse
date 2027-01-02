import { ChevronDown } from "lucide-react";
import { type FormEvent, useCallback, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import {
  CategorySelect,
  type FinancialCategory,
} from "../../components/financial/category-select";
import {
  CurrencyInput,
  cadAmount,
} from "../../components/financial/currency-input";
import { FinancialDate } from "../../components/financial/financial-date";
import { Button } from "../../components/ui/button";
import { ChoicePicker } from "../../components/ui/choice-picker";
import { FieldSelect, type SelectOption } from "../../components/ui/select";
import type { SplitPart } from "./split-editor";
import { TagPicker, uniqueTags } from "./tag-picker";

type PurchaseDetails = {
  kind: "receipt" | "retail";
  reference: string;
  items: string;
};
type EditorRecord = {
  date: string;
  amount: number;
  bankAmount?: number;
  account?: string;
  category: string;
  creditKind?: string;
  flow?: string;
  person?: string;
  notes?: string;
  tags?: string;
  mcc?: string;
  goalId?: string;
  purchaseDetails?: PurchaseDetails;
  splits?: { category: string }[];
};
type TransactionEdit = {
  displayName: string;
  notes: string;
  tags?: string;
  mcc: string;
  goalId: string;
  purchaseDetails?: PurchaseDetails;
  amount?: number;
  date?: string;
  category?: string;
  creditKind?: string;
  person?: string;
  account?: string;
  splits?: SplitPart[];
  splitRevision?: string;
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
  readMerchant: () => string;
  tagChoices?: string[];
  tagError?: string;
  loadTags: () => void;
  openSplit: () => void;
  readSplit: () => null | { splits: SplitPart[]; splitRevision?: string };
  setSaving: (saving: boolean) => void;
  save: (values: TransactionEdit) => Promise<void>;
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
  readMerchant,
  tagChoices,
  tagError,
  loadTags,
  openSplit,
  readSplit,
  setSaving,
  save,
}: EditorProps) {
  const [saving, busy] = useState(false);
  const [error, setError] = useState("");
  const [tags, setTags] = useState(() =>
    uniqueTags((transaction.tags ?? "").split(/[,;]/)),
  );
  const [tagsChanged, setTagsChanged] = useState(false);
  const [date, setDate] = useState(transaction.date);
  const [category, setCategory] = useState(transaction.category);
  const [creditKind, setCreditKind] = useState(transaction.creditKind || "");
  const [account, setAccount] = useState(transaction.account || "");
  const [owner, setOwner] = useState(transaction.person || "");
  const [goal, setGoal] = useState(transaction.goalId || "");
  const [purchaseKind, setPurchaseKind] = useState<
    PurchaseDetails["kind"] | ""
  >(transaction.purchaseDetails?.kind || "");
  const [purchaseReference, setPurchaseReference] = useState(
    transaction.purchaseDetails?.reference || "",
  );
  const [purchaseItems, setPurchaseItems] = useState(
    transaction.purchaseDetails?.items || "",
  );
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
  const expenseCredit =
    !split &&
    !locked &&
    Number(amount) > 0 &&
    (category === transaction.category
      ? transaction.flow === "expense"
      : categories.some(
          (item) => item.name === category && item.type === "expense",
        ));
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || partial) return;
    const form = event.currentTarget;
    busy(true);
    setSaving(true);
    setError("");
    try {
      const fields = new FormData(form);
      const payload: TransactionEdit = {
        displayName: readMerchant(),
        notes: String(fields.get("notes") || ""),
        ...(tagsChanged && { tags: tags.join(", ") }),
        mcc: String(fields.get("mcc") || ""),
        goalId: goal,
      };
      if (
        purchaseKind &&
        (purchaseKind !== transaction.purchaseDetails?.kind ||
          purchaseReference !== transaction.purchaseDetails?.reference ||
          purchaseItems !== transaction.purchaseDetails?.items)
      ) {
        payload.purchaseDetails = {
          kind: purchaseKind,
          reference: purchaseReference,
          items: purchaseItems,
        };
      }
      if (!locked) {
        payload.amount = cadAmount(amount);
        payload.date = date;
        if (!split) {
          payload.category = category;
          if (expenseCredit && creditKind !== (transaction.creditKind || ""))
            payload.creditKind = creditKind;
          payload.person = owner;
          if (account && account !== transaction.account)
            payload.account = account;
        }
      }
      await save({ ...payload, ...readSplit() });
    } catch (error) {
      setError((error as Error).message);
      requestAnimationFrame(() =>
        form
          .querySelector<HTMLElement>("[data-transaction-save-error]")
          ?.focus(),
      );
    } finally {
      busy(false);
      if (form.isConnected) setSaving(false);
    }
  }
  return (
    <form
      ref={findPortal}
      id="transactionEditForm"
      onSubmit={submit}
      className="tw:grid tw:gap-3"
    >
      <div className="tw:grid tw:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] tw:items-start tw:gap-2">
        <div className="pulse-financial-field">
          <label htmlFor="editTxAmount">Amount</label>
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
        </div>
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
      </div>
      <input id="editTxDate" value={date} type="hidden" />
      <input id="editTxCategory" value={category} type="hidden" />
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
      {expenseCredit && (
        <div>
          <span id="expenseCreditLabel" className="tw:block tw:text-sm">
            Expense credit
          </span>
          <FieldSelect
            labelledBy="expenseCreditLabel"
            portal={portal}
            value={creditKind}
            options={[
              { value: "", label: "Unspecified credit" },
              { value: "merchant-refund", label: "Merchant refund" },
              { value: "insurance", label: "Insurance reimbursement" },
            ]}
            onChange={(value) => {
              setCreditKind(value);
              markChanged();
            }}
          />
        </div>
      )}
      <div className="tw:grid tw:grid-cols-2 tw:items-start tw:gap-2">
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
                aria-label={`Account: ${account || "Choose account"}`}
                disabled={locked || split}
                className="tw:h-auto! tw:min-h-control tw:w-full tw:justify-start tw:whitespace-normal tw:py-1.5 tw:text-start tw:max-sm:min-h-touch"
              >
                <span className="tw:min-w-0 tw:wrap-anywhere">
                  {account || "Choose account"}
                </span>
                <ChevronDown
                  aria-hidden
                  size={16}
                  className="tw:ms-auto tw:shrink-0"
                />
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
      <h3 className="tw:m-0 tw:border-t tw:border-line tw:pt-3 tw:text-sm tw:font-semibold">
        Allocation and reconciliation
      </h3>
      <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-start tw:gap-2">
        {split && (
          <span>Split across {transaction.splits?.length} categories</span>
        )}
        <Button
          type="button"
          id="inlineSplitShortcut"
          onClick={openSplit}
          variant="outline"
          size="compact"
          disabled={locked}
        >
          {split ? "Edit split" : "Split"}
        </Button>
        <Button
          type="button"
          id="linkTransactionTransfer"
          variant="outline"
          size="compact"
          hidden
        >
          Link transfer
        </Button>
      </div>
      <div id="inlineSplitPanel" className="hidden" />
      <h3 className="tw:m-0 tw:border-t tw:border-line tw:pt-3 tw:text-sm tw:font-semibold">
        Tags and notes
      </h3>
      <TagPicker
        values={tags}
        choices={tagChoices}
        error={tagError}
        retry={loadTags}
        disabled={partial || saving}
        onChange={(next) => {
          markChanged();
          setTagsChanged(true);
          setTags(next);
        }}
      />
      <label>
        Notes
        <textarea
          id="editTxNotes"
          rows={2}
          className="tw:min-h-0! tw:resize-y"
          name="notes"
          placeholder="Add a note…"
          defaultValue={transaction.notes}
          disabled={partial}
        />
      </label>
      <details>
        <summary className="tw:cursor-pointer tw:py-2 tw:text-sm">
          More transaction information
        </summary>
        <div className="tw:grid tw:gap-3 tw:py-2">
          <label>
            Merchant category code (MCC)
            <input
              id="editTxMcc"
              name="mcc"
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
      {!partial && (
        <details open={transaction.purchaseDetails ? true : undefined}>
          <summary className="tw:cursor-pointer tw:py-2 tw:text-sm">
            Purchase details
          </summary>
          <div className="pulse-financial-form tw:py-2">
            <div className="pulse-financial-field">
              <span id="purchaseKindLabel" className="tw:text-sm">
                Purchase type
              </span>
              <FieldSelect
                labelledBy="purchaseKindLabel"
                value={purchaseKind}
                portal={portal}
                options={[
                  ...(!transaction.purchaseDetails
                    ? [{ value: "", label: "Choose receipt or retail order" }]
                    : []),
                  { value: "receipt", label: "Receipt" },
                  { value: "retail", label: "Retail order" },
                ]}
                onChange={(value) => {
                  setPurchaseKind(
                    value === "receipt" || value === "retail" ? value : "",
                  );
                  markChanged();
                }}
                disabled={saving}
              />
            </div>
            {purchaseKind && (
              <>
                <div className="pulse-financial-field">
                  <label htmlFor="purchaseReference">
                    Receipt or order reference
                  </label>
                  <input
                    id="purchaseReference"
                    maxLength={500}
                    value={purchaseReference}
                    disabled={saving}
                    onChange={(event) => {
                      setPurchaseReference(event.currentTarget.value);
                      markChanged();
                    }}
                  />
                </div>
                <div className="pulse-financial-field">
                  <label htmlFor="purchaseItems">Itemized purchase notes</label>
                  <textarea
                    id="purchaseItems"
                    rows={3}
                    maxLength={20000}
                    value={purchaseItems}
                    disabled={saving}
                    onChange={(event) => {
                      setPurchaseItems(event.currentTarget.value);
                      markChanged();
                    }}
                  />
                </div>
              </>
            )}
          </div>
        </details>
      )}
      <p id="editTxMsg" role="status" />
      {error && (
        <p
          className="tw:m-0 tw:text-negative"
          data-transaction-save-error
          role="alert"
          tabIndex={-1}
        >
          {error}
        </p>
      )}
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
