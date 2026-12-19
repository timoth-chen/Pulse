import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { LedgerRow } from "../../components/financial/display";
import { dateText } from "../../components/financial/format";
import { Button } from "../../components/ui/button";

const labels: Record<string, string> = {
  investments: "Investment document",
  transactions: "Transactions CSV",
  balances: "Balance history",
  payroll: "Pay stub",
  screenshot: "Transaction screenshot",
  receipt: "Receipt / document",
  "payroll-draft": "Pay-stub draft",
};

type HistoryItem = {
  id: string;
  kind: string;
  name: string;
  status: string;
  date?: string;
  owner?: string;
  transactionId?: string;
};

type Context = {
  profile: string;
  owner: string;
  open: (item: HistoryItem) => Promise<void>;
};

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 15_000 } },
});
const queryKey = (profile: string, owner: string) =>
  ["upload-history", profile, owner] as const;

async function load(owner: string, signal: AbortSignal) {
  const params = new URLSearchParams({ scopeOwner: owner });
  const response = await fetch(`/api/import-history?${params}`, { signal });
  const result = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(
      result?.error ?? `Could not load upload history (${response.status}).`,
    );
  return result.items as HistoryItem[];
}

function History({ profile, owner, open }: Context) {
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const history = useQuery({
    queryKey: queryKey(profile, owner),
    queryFn: ({ signal }) => load(owner, signal),
  });
  async function openItem(item: HistoryItem) {
    setError("");
    setPending(item.id);
    try {
      await open(item);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Could not open this upload.",
      );
    } finally {
      setPending("");
    }
  }
  return (
    <div className="pulse-dashboard-ui tw:grid tw:gap-3">
      <div className="tw:flex tw:items-center tw:justify-between">
        <Button
          variant="outline"
          disabled={history.isFetching}
          onClick={() => history.refetch()}
        >
          <RefreshCw aria-hidden />
          Refresh history
        </Button>
        {history.isPending && <p role="status">Loading upload history…</p>}
      </div>
      {(error || history.error) && (
        <p role="alert" className="tw:text-negative">
          {error || history.error?.message}
        </p>
      )}
      {history.data?.length === 0 && (
        <p className="tw:text-sm tw:text-subtle">
          Your upload drafts and saved files will appear here.
        </p>
      )}
      {history.data && history.data.length > 0 && (
        <ul aria-label="Upload history">
          {history.data.map((item) => {
            const action = item.status === "Review draft" ? "Review" : "View";
            return (
              <LedgerRow
                key={`${item.kind}/${item.id}`}
                name={item.name}
                detail={[
                  labels[item.kind] || item.kind,
                  item.status,
                  item.date && dateText(item.date.slice(0, 10)),
                  item.owner,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                action={
                  <Button
                    variant="outline"
                    disabled={!!pending}
                    aria-label={`${action} ${item.name}`}
                    onClick={() => openItem(item)}
                  >
                    {pending === item.id ? "Opening…" : action}
                  </Button>
                }
              />
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function mountUploadHistory(element: HTMLElement) {
  const root = createRoot(element);
  return {
    render(context: Context) {
      flushSync(() =>
        root.render(
          <QueryClientProvider client={queryClient}>
            <History
              key={JSON.stringify([context.profile, context.owner])}
              {...context}
            />
          </QueryClientProvider>,
        ),
      );
      return queryClient.invalidateQueries({
        queryKey: queryKey(context.profile, context.owner),
      });
    },
    clear() {
      flushSync(() => root.render(null));
    },
  };
}
