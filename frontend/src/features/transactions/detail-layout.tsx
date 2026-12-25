import { Copy } from "lucide-react";
import { useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import {
  type CategoryIdentity,
  CategoryLabel,
} from "../../components/financial/financial-identity";
import {
  dateText,
  money,
  signedMoney,
} from "../../components/financial/format";
import { Button } from "../../components/ui/button";

type DetailLayout = {
  name: string;
  account?: string;
  date: string;
  flow?: string;
  category: string;
  activeSplit: boolean;
  amount: number;
  hidden?: boolean;
  pending?: boolean;
  original: string;
  partial: boolean;
  scopeReimbursement?: boolean;
  attachable: boolean;
  contribution: boolean;
  splits?: { category: string; amount: number }[];
  categories: CategoryIdentity[];
};

function OriginalStatement({ value }: { value: string }) {
  const [message, setMessage] = useState("");
  return (
    <div className="tw:mt-2 tw:rounded-lg tw:bg-quiet tw:p-3 tw:grid tw:grid-cols-[minmax(0,1fr)_auto] tw:items-start tw:gap-x-2">
      <div>
        <h3 className="tw:m-0 tw:text-xs tw:font-medium tw:text-subtle">
          Original statement
        </h3>
        <p className="tw:m-0 tw:select-text tw:text-sm tw:whitespace-pre-wrap tw:wrap-anywhere">
          {value || "No original statement was recorded."}
        </p>
      </div>
      {value && (
        <Button
          id="copyOriginalStatement"
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Copy original statement"
          title="Copy original statement"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              setMessage("Original statement copied.");
            } catch {
              setMessage("Select the original statement text to copy it.");
            }
          }}
        >
          <Copy aria-hidden />
        </Button>
      )}
      <p
        className="tw:col-span-2 tw:m-0 tw:text-xs tw:text-subtle"
        role="status"
      >
        {message}
      </p>
    </div>
  );
}

export function mountTransactionDetailLayout(
  host: HTMLElement,
  footer: HTMLElement,
  {
    name,
    account,
    date,
    flow,
    category,
    activeSplit,
    amount,
    hidden,
    pending,
    original,
    partial,
    scopeReimbursement,
    attachable,
    contribution,
    splits,
    categories,
  }: DetailLayout,
) {
  const root = createRoot(host);
  const catalog = new Map(
    categories.map((category) => [category.name, category]),
  );
  flushSync(() =>
    root.render(
      <>
        <section className="tw:grid tw:gap-1 tw:pb-2">
          <div id="transactionSheetActions" />
          <label className="tw:sr-only" htmlFor="editTxMerchant">
            Display name
          </label>
          <input
            id="editTxMerchant"
            className="tw:w-full tw:border-transparent! tw:bg-transparent! tw:px-0! tw:text-lg! tw:font-semibold tw:hover:border-control! tw:focus:border-control!"
            defaultValue={name}
            readOnly={partial}
          />
          <div className="tw:flex tw:flex-wrap tw:items-baseline tw:gap-2">
            <strong
              className={`tw:text-3xl tw:font-semibold tw:tabular-nums ${amount > 0 ? "tw:text-positive" : amount < 0 ? "tw:text-negative" : ""}`}
            >
              {signedMoney(amount)}
            </strong>
            <span className="tw:text-sm tw:text-subtle">
              {amount > 0
                ? "Money in"
                : amount < 0
                  ? "Money out"
                  : "No movement"}
              {flow === "transfer"
                ? " · Transfer"
                : flow === "expense" && amount > 0
                  ? " · Expense credit"
                  : flow === "income"
                    ? " · Income"
                    : ""}
            </span>
          </div>
          <p className="tw:m-0 tw:wrap-anywhere tw:text-sm tw:text-subtle">
            {account || "No account"} · {dateText(date)}
            {pending && " · Pending"}
            {hidden && " · Excluded"}
          </p>
          {!activeSplit && category && (
            <div>
              <CategoryLabel
                presentation="plain"
                {...catalog.get(category)}
                name={category}
              />
            </div>
          )}
          <OriginalStatement value={original} />
        </section>
        {partial && (
          <p className="tw:mb-3 tw:text-sm tw:text-subtle">
            {scopeReimbursement
              ? "Paid for someone else and tracked under Shared spending."
              : `Selected portion: ${money(amount)}. Choose Everyone and clear category filters to edit the full purchase.`}
          </p>
        )}
        <div className="tw:mt-2 tw:flex tw:flex-wrap tw:gap-2">
          <Button
            id="createTransactionRule"
            type="button"
            variant="outline"
            size="compact"
            disabled={partial}
          >
            Create rule from transaction
          </Button>
          <Button
            id="viewMerchantTransactions"
            type="button"
            variant="link"
            size="compact"
          >
            View merchant transactions
          </Button>
        </div>
        <h3 className="tw:mt-4 tw:mb-3 tw:border-t tw:border-line tw:pt-3 tw:text-sm tw:font-semibold">
          Transaction information
        </h3>
        <div id="transactionEditorFields" />
        {!!splits?.length && (
          <ul
            aria-label="Split allocations"
            className="tw:my-3 tw:grid tw:gap-2"
          >
            {splits.map(({ category, amount }, index) => (
              <li
                key={JSON.stringify([category, index])}
                className="tw:flex tw:items-start tw:justify-between tw:gap-3"
              >
                <CategoryLabel
                  presentation="plain"
                  {...catalog.get(category)}
                  name={category}
                />
                <strong className="tw:shrink-0 tw:tabular-nums">
                  {signedMoney(amount)}
                </strong>
              </li>
            ))}
          </ul>
        )}
        <div id="moneyMovementPanel" className="hidden" />
        {attachable && <div id="drawerAttachmentHost" />}
        {contribution && <div id="drawerContributionHost" />}
        <div id="txDeleteConfirm" className="hidden">
          <p>Delete this transaction?</p>
          <div className="tw:flex tw:flex-wrap tw:gap-2">
            <Button id="keepTransaction" type="button" variant="outline">
              Keep it
            </Button>
            <Button
              id="confirmDeleteTransaction"
              type="button"
              variant="outline"
              className="tw:text-negative"
            >
              Delete transaction
            </Button>
          </div>
        </div>
        {createPortal(
          <Button
            id="saveTransaction"
            type="submit"
            form="transactionEditForm"
            disabled={partial}
          >
            Save changes
          </Button>,
          footer,
        )}
      </>,
    ),
  );
  return () => root.unmount();
}
