import { createPortal, flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";
import {
  type CategoryIdentity,
  CategoryLabel,
} from "../../components/ui/financial-identity";
import { money, signedMoney } from "../dashboard/reporting/format";

type DetailLayout = {
  name: string;
  account?: string;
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

export function mountTransactionDetailLayout(
  host: HTMLElement,
  footer: HTMLElement,
  {
    name,
    account,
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
        <section className="tw:grid tw:gap-1 tw:pb-4">
          <div id="transactionSheetActions" />
          <label className="tw:sr-only" htmlFor="editTxMerchant">
            Display name
          </label>
          <input
            id="editTxMerchant"
            className="tw:w-full tw:text-2xl! tw:font-semibold"
            defaultValue={name}
            readOnly={partial}
          />
          <p className="tw:text-sm tw:text-subtle">
            {account || "No account"}
            {pending && " · Pending"}
            {hidden && " · Excluded"}
          </p>
          <div className="tw:flex tw:flex-wrap tw:gap-2">
            <Button
              id="createTransactionRule"
              type="button"
              variant="link"
              size="compact"
              disabled={partial}
            >
              Create rule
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
        </section>
        {partial && (
          <p className="tw:mb-3 tw:text-sm tw:text-subtle">
            {scopeReimbursement
              ? "Paid for someone else and tracked under Shared spending."
              : `Selected portion: ${money(amount)}. Choose Everyone and clear category filters to edit the full purchase.`}
          </p>
        )}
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
                <CategoryLabel {...catalog.get(category)} name={category} />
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
        <details className="tw:mt-3 tw:text-sm">
          <summary className="tw:cursor-pointer tw:py-2">
            Original statement
          </summary>
          <p className="tw:wrap-anywhere">{original}</p>
          <Button
            id="copyOriginalStatement"
            type="button"
            variant="link"
            size="compact"
          >
            Copy original statement
          </Button>
        </details>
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
