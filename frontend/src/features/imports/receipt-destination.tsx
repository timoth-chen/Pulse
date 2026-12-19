import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { dateText, money } from "../../components/financial/format";
import { Button } from "../../components/ui/button";

type Transaction = {
  id: string;
  date: string;
  merchant: string;
  displayName?: string;
  account?: string;
  amount: number;
  scopePartial?: boolean;
};
type Props = {
  scope: string;
  account: string;
  preset?: Transaction;
  selected: string;
  disabled: boolean;
  select: (id: string) => void;
  read: (
    filters: { account: string; query: string },
    signal: AbortSignal,
  ) => Promise<Transaction[]>;
};
const client = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 10_000, gcTime: 60_000, retry: false },
  },
});
function ReceiptDestination({
  scope,
  account,
  preset,
  selected,
  disabled,
  select,
  read,
}: Props) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Transaction | undefined>();
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search.trim()), 220);
    return () => window.clearTimeout(timer);
  }, [search]);
  const result = useQuery({
    queryKey: ["receipt-destination", scope, account, query],
    queryFn: ({ signal }) => read({ account, query }, signal),
  });
  const current =
    picked?.id === selected
      ? picked
      : preset?.id === selected
        ? preset
        : undefined;
  const transactions = (result.data ?? []).filter(
    ({ scopePartial }) => !scopePartial,
  );
  const choices =
    current &&
    !current.scopePartial &&
    !transactions.some(({ id }) => id === current.id)
      ? [current, ...transactions]
      : transactions;
  return (
    <div className="pulse-financial-form tw:gap-2">
      <div className="pulse-financial-fields">
        <div className="pulse-financial-field">
          <label htmlFor="receiptTransactionSearch">
            Find the existing transaction
          </label>
          <input
            id="receiptTransactionSearch"
            type="search"
            value={search}
            disabled={disabled}
            onChange={(event) => setSearch(event.currentTarget.value)}
          />
        </div>
        <div className="pulse-financial-field">
          <label htmlFor="receiptTransactionSelect">Attach to</label>
          <select
            id="receiptTransactionSelect"
            value={selected}
            disabled={disabled || (!choices.length && result.isFetching)}
            onChange={(event) => {
              const id = event.currentTarget.value;
              setPicked(choices.find((row) => row.id === id));
              select(id);
            }}
          >
            <option value="">Choose a transaction</option>
            {choices.map(
              ({ id, date, merchant, displayName, amount, account }) => (
                <option key={id} value={id}>
                  {dateText(date)} · {displayName || merchant} · {money(amount)}{" "}
                  · {account || "No account"}
                </option>
              ),
            )}
          </select>
        </div>
      </div>
      {result.isFetching ? (
        <p role="status" className="tw:text-sm tw:text-subtle">
          Finding transactions…
        </p>
      ) : result.isError ? (
        <p role="alert" className="tw:text-sm tw:text-negative">
          {result.error.message}{" "}
          <Button
            size="compact"
            variant="link"
            onClick={() => void result.refetch()}
          >
            Retry
          </Button>
        </p>
      ) : (
        !choices.length && (
          <p role="status" className="tw:text-sm tw:text-subtle">
            No matching transactions in this owner view.
          </p>
        )
      )}
    </div>
  );
}

export function mountReceiptDestination(host: HTMLElement) {
  const root = createRoot(host);
  return (props?: Props) =>
    root.render(
      props && (
        <QueryClientProvider client={client}>
          <ReceiptDestination
            key={JSON.stringify([props.scope, props.account])}
            {...props}
          />
        </QueryClientProvider>
      ),
    );
}
