import { ChevronRight, FileText, ReceiptText } from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { dateText, signedMoney } from "../../components/financial/format";
import { Button } from "../../components/ui/button";

type Purchase = {
  id: string;
  date: string;
  amount: number;
  category: string;
  merchant?: string;
  displayName?: string;
  account?: string;
  scopePartial?: boolean;
  attachmentCount?: number;
  purchaseDetails?: {
    kind: "receipt" | "retail";
    reference: string;
    items: string;
  };
};
type Page = {
  transactions: Purchase[];
  total: number;
  offset: number;
  limit: number;
};
type Actions = {
  read: (offset: number) => Promise<Page>;
  open: (record: Purchase) => void;
};
function Purchases({
  kind,
  initial,
  actions,
}: {
  kind: string;
  initial: Page;
  actions: Actions;
}) {
  const [data, setData] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function page(offset: number) {
    setBusy(true);
    setError("");
    try {
      setData(await actions.read(offset));
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Could not load purchase evidence.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="pulse-dashboard-ui tw:grid tw:gap-3">
      <div>
        <h3 className="tw:m-0 tw:text-lg">
          {kind === "receipt" ? "Receipts" : "Retail orders"}
        </h3>
        <p className="tw:m-0 tw:text-sm tw:text-subtle">
          Open a transaction to review its purchase notes, order reference and
          attached documents.
        </p>
      </div>
      {data.transactions.length ? (
        <ul className="tw:m-0 tw:list-none tw:divide-y tw:divide-line tw:p-0">
          {data.transactions.map((record) => {
            const name = record.displayName || record.merchant || "Purchase";
            const Icon = kind === "receipt" ? ReceiptText : FileText;
            return (
              <li key={record.id} className="tw:py-1">
                <div className="tw:flex tw:min-w-0 tw:items-start tw:gap-2 tw:py-2">
                  <Icon
                    className="tw:mt-1 tw:size-5 tw:shrink-0 tw:text-accent"
                    aria-hidden
                  />
                  <div className="tw:min-w-0 tw:flex-1">
                    <strong className="tw:block tw:wrap-anywhere">
                      {name}
                    </strong>
                    <p className="tw:m-0 tw:text-xs tw:text-subtle tw:wrap-anywhere">
                      {dateText(record.date)}
                      {record.account ? ` · ${record.account}` : ""}
                    </p>
                    {record.scopePartial ? (
                      <p className="tw:m-0 tw:text-sm tw:text-subtle">
                        Choose Everyone to review full purchase evidence.
                      </p>
                    ) : (
                      <>
                        {record.purchaseDetails?.reference && (
                          <p className="tw:my-1 tw:text-sm tw:wrap-anywhere">
                            {record.purchaseDetails.reference}
                          </p>
                        )}
                        {record.purchaseDetails?.items && (
                          <p className="tw:my-1 tw:text-sm tw:whitespace-pre-wrap tw:wrap-anywhere">
                            {record.purchaseDetails.items}
                          </p>
                        )}
                        {!!record.attachmentCount && (
                          <p className="tw:m-0 tw:text-xs tw:text-subtle">
                            {record.attachmentCount} attached{" "}
                            {record.attachmentCount === 1
                              ? "document"
                              : "documents"}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                  <div className="tw:grid tw:justify-items-end tw:gap-1">
                    <strong className="tw:whitespace-nowrap tw:tabular-nums">
                      {signedMoney(record.amount)}
                    </strong>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Open ${name} transaction`}
                      onClick={() => actions.open(record)}
                    >
                      <ChevronRight aria-hidden />
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="tw:text-sm tw:text-subtle">
          No linked purchases in this owner view yet. Add details or an
          attachment from a transaction.
        </p>
      )}
      {data.total > data.limit && (
        <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2">
          <span className="tw:text-sm tw:text-subtle">
            {data.offset + 1}–{Math.min(data.offset + data.limit, data.total)}{" "}
            of {data.total}
          </span>
          <div className="tw:flex tw:gap-2">
            <Button
              variant="outline"
              disabled={busy || !data.offset}
              onClick={() => void page(Math.max(0, data.offset - data.limit))}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              disabled={busy || data.offset + data.limit >= data.total}
              onClick={() => void page(data.offset + data.limit)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="tw:text-negative">
          {error}
        </p>
      )}
    </section>
  );
}
export function mountPurchases(
  host: HTMLElement,
  kind: string,
  initial: Page,
  actions: Actions,
) {
  const root = createRoot(host);
  root.render(<Purchases kind={kind} initial={initial} actions={actions} />);
  return () => root.unmount();
}
