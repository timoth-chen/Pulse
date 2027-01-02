import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { type FormEvent, useId, useState } from "react";
import { createRoot } from "react-dom/client";
import { dateText, timestampDateText } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import { Checkbox } from "../../components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";

type Account = { id: string; name: string };
type Connection = {
  accountId: string;
  queryId: string;
  tokenSaved: boolean;
  enabled: boolean;
  lastAttemptAt?: string;
  lastSuccessAt?: string;
  lastReportDate?: string;
  lastError?: string;
  sourceAvailable?: boolean;
};
type Pending = { id: string; accountId: string; date: string; start: string };
type Input = { queryId: string; token: string; enabled: boolean };
type Props = {
  scope: string;
  accounts: Account[];
  configured: boolean;
  read: (
    signal: AbortSignal,
  ) => Promise<{ connections: Connection[]; pending: Pending[] }>;
  save: (
    accountId: string,
    input: Input,
  ) => Promise<{ connection: Connection }>;
  sync: (accountId: string) => Promise<string>;
  remove: (accountId: string) => Promise<void>;
  quotes: () => Promise<string>;
  review: (id: string) => Promise<void>;
  close: () => void;
};
const client = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 0, gcTime: 0 } },
});
const detail = (error: unknown) =>
  error instanceof Error ? error.message : "The request failed. Try again.";

function Settings({
  scope,
  accounts,
  configured,
  read,
  save,
  sync,
  remove,
  quotes,
  review,
  close,
}: Props) {
  const id = useId();
  const data = useQuery({
    queryKey: ["ibkr-connections", scope],
    queryFn: ({ signal }) => read(signal),
    enabled: accounts.length > 0,
  });
  const [selection, setSelection] = useState<Account>();
  const [savedConnection, setSavedConnection] = useState<Connection>();
  const [enabled, setEnabled] = useState(true);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  function edit(account: Account, connection?: Connection) {
    setSelection(account);
    setSavedConnection(connection);
    setEnabled(connection?.enabled !== false);
    setConfirm(false);
    setStatus("");
    setError("");
  }
  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await task();
    } catch (error) {
      setError(detail(error));
    } finally {
      setBusy(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    if (!selection) return;
    const account = selection;
    void run(async () => {
      const result = await save(account.id, {
        queryId: String(fields.get("queryId") ?? ""),
        token: String(fields.get("token") ?? ""),
        enabled,
      });
      const input = form.elements.namedItem("token");
      if (input instanceof HTMLInputElement) input.value = "";
      setSavedConnection(result.connection);
      setStatus("Connection saved.");
      await data.refetch();
      setSelection(undefined);
    });
  }
  return (
    <Dialog
      open
      onOpenChange={(open, event) => {
        if (busy) event.cancel();
        else if (!open) close();
      }}
    >
      <DialogContent>
        <div className="tw:pr-8">
          <DialogTitle>Investment settings</DialogTitle>
          <DialogDescription>
            Market quotes and IBKR connections.
          </DialogDescription>
        </div>
        <div className="tw:grid tw:min-h-0 tw:content-start tw:gap-4 tw:overflow-y-auto tw:pr-1">
          {!selection ? (
            <>
              <section className="tw:grid tw:justify-items-start tw:gap-2">
                <h3 className="tw:m-0 tw:text-base">Market data</h3>
                <p className="tw:m-0 tw:text-sm tw:text-subtle">
                  {configured
                    ? "Daily quotes configured. Quotes already checked today are reused."
                    : "Set ALPHAVANTAGE_API_KEY on the server for daily quotes. Statements and recorded prices are available independently."}
                </p>
                <p className="tw:m-0 tw:text-sm tw:text-subtle">
                  Closing prices and Bank of Canada exchange rates are dated.
                  Shares and cash come from verified account activity or a
                  holdings snapshot.
                </p>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => setStatus(await quotes()))
                  }
                >
                  Refresh prices
                </Button>
              </section>
              {!!accounts.length && (
                <section className="tw:grid tw:gap-2">
                  <h3 className="tw:m-0 tw:text-base">IBKR Flex</h3>
                  <p className="tw:m-0 tw:text-sm tw:text-subtle">
                    Review each report before updating the account.
                  </p>
                  {data.error ? (
                    <div className="tw:grid tw:justify-items-start tw:gap-2">
                      <p role="alert" className="tw:text-negative">
                        {detail(data.error)}
                      </p>
                      <Button
                        variant="outline"
                        onClick={() => void data.refetch()}
                      >
                        Retry
                      </Button>
                    </div>
                  ) : !data.data ? (
                    <p role="status" className="tw:text-sm tw:text-subtle">
                      Checking IBKR connections…
                    </p>
                  ) : (
                    <ul className="tw:m-0 tw:list-none tw:divide-y tw:divide-line tw:p-0">
                      {accounts.map((account) => {
                        const pending = data.data.pending.filter(
                          (row) => row.accountId === account.id,
                        );
                        const connection = data.data.connections.find(
                          (row) => row.accountId === account.id,
                        );
                        return (
                          <li
                            key={account.id}
                            className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-2 tw:py-2"
                          >
                            <div className="tw:min-w-0">
                              <strong className="tw:wrap-anywhere">
                                {account.name}
                              </strong>
                              <p className="tw:m-0 tw:text-sm tw:text-subtle">
                                {connection
                                  ? connection.enabled
                                    ? "Nightly retrieval on"
                                    : "Nightly retrieval paused"
                                  : "Disconnected"}
                                {connection?.lastReportDate
                                  ? " · Report " +
                                    dateText(connection.lastReportDate) +
                                    (connection.sourceAvailable
                                      ? " · Original XML archived"
                                      : "")
                                  : ""}
                              </p>
                              {connection && (
                                <p className="tw:m-0 tw:text-sm tw:text-subtle tw:wrap-anywhere">
                                  {connection.tokenSaved
                                    ? "Connected"
                                    : "Token required"}{" "}
                                  · Query {connection.queryId} ·{" "}
                                  {connection.lastSuccessAt
                                    ? "Last retrieval " +
                                      timestampDateText(
                                        connection.lastSuccessAt,
                                      )
                                    : "No successful retrieval yet"}
                                </p>
                              )}
                              {!!pending.length && (
                                <ul
                                  aria-label={`Pending Flex reports for ${account.name}`}
                                  className="tw:mt-2 tw:grid tw:list-none tw:gap-1 tw:p-0"
                                >
                                  {pending.map((draft) => (
                                    <li key={draft.id}>
                                      <Button
                                        variant="link"
                                        disabled={busy}
                                        onClick={() =>
                                          void run(() => review(draft.id))
                                        }
                                      >
                                        Review {dateText(draft.date)}
                                      </Button>
                                    </li>
                                  ))}
                                </ul>
                              )}
                              {connection?.lastError && (
                                <p className="tw:m-0 tw:text-sm tw:text-negative tw:wrap-anywhere">
                                  {connection.lastAttemptAt
                                    ? `Retrieval failed on ${timestampDateText(connection.lastAttemptAt)}. `
                                    : ""}
                                  {connection.lastError}
                                </p>
                              )}
                            </div>
                            <div className="tw:flex tw:gap-2">
                              {connection && (
                                <Button
                                  variant="outline"
                                  disabled={busy}
                                  onClick={() =>
                                    void run(async () => {
                                      try {
                                        setStatus(await sync(account.id));
                                      } finally {
                                        await data.refetch();
                                      }
                                    })
                                  }
                                >
                                  Retrieve report
                                </Button>
                              )}
                              <Button
                                variant="outline"
                                disabled={busy}
                                onClick={() => edit(account, connection)}
                              >
                                {connection
                                  ? "Manage connection"
                                  : "Connect Flex"}
                              </Button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              )}
            </>
          ) : (
            <form
              className="pulse-financial-form"
              onSubmit={submit}
              key={selection.id}
            >
              <h3 className="tw:m-0 tw:text-base tw:wrap-anywhere">
                {selection.name}
              </h3>
              <p className="tw:m-0 tw:text-sm tw:text-subtle">
                In IBKR, open Performance &amp; Reports → Flex Queries. Use an
                XML query set to Last 365 Calendar Days and generate a token in
                Flex Web Service Configuration.
              </p>
              <div className="pulse-financial-fields">
                <div className="pulse-financial-field">
                  <label htmlFor={`${id}-query`}>Flex Query ID</label>
                  <input
                    id={`${id}-query`}
                    name="queryId"
                    inputMode="numeric"
                    pattern="[0-9]+"
                    maxLength={20}
                    required
                    defaultValue={savedConnection?.queryId || ""}
                    autoComplete="off"
                    disabled={busy || confirm}
                  />
                </div>
                <div className="pulse-financial-field">
                  <label htmlFor={`${id}-token`}>Flex Web Service token</label>
                  <input
                    id={`${id}-token`}
                    name="token"
                    type="password"
                    inputMode="numeric"
                    autoComplete="new-password"
                    pattern="[0-9]{8,100}"
                    maxLength={100}
                    required={!savedConnection?.tokenSaved}
                    placeholder={
                      savedConnection?.tokenSaved
                        ? "Saved · leave blank to keep"
                        : "Enter token"
                    }
                    disabled={busy || confirm}
                  />
                </div>
              </div>
              <label
                htmlFor={`${id}-sync`}
                className="tw:flex tw:items-start tw:gap-2 tw:text-sm"
              >
                <Checkbox
                  id={`${id}-sync`}
                  disabled={busy || confirm}
                  checked={enabled}
                  onCheckedChange={setEnabled}
                />
                Update nightly at 2 a.m. Toronto time
              </label>
              <p className="tw:m-0 tw:text-sm tw:text-subtle">
                Pulse stores the token on the server and excludes it from
                financial exports. Sync imports dated prices, holdings and
                activity while retaining older history.
              </p>
              {confirm ? (
                <div className="tw:grid tw:justify-items-start tw:gap-2">
                  <p className="tw:m-0 tw:text-sm">
                    Disconnect Flex and stop scheduled retrieval? Reports
                    already retrieved will remain available for review. Imported
                    records are retained.
                  </p>
                  <div className="tw:flex tw:flex-wrap tw:gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      onClick={() => setConfirm(false)}
                    >
                      Keep connection
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="tw:text-negative"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await remove(selection.id);
                          setSelection(undefined);
                          setStatus("IBKR disconnected.");
                          await data.refetch();
                        })
                      }
                    >
                      Confirm disconnect
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="tw:flex tw:flex-wrap tw:gap-2">
                  <Button
                    variant="outline"
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setSelection(undefined);
                      setError("");
                      setStatus("");
                    }}
                  >
                    Back to settings
                  </Button>
                  {savedConnection && (
                    <Button
                      variant="outline"
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirm(true)}
                    >
                      Disconnect
                    </Button>
                  )}
                  <Button type="submit" disabled={busy}>
                    Save connection
                  </Button>
                </div>
              )}
            </form>
          )}
          {busy && !status && (
            <p role="status" className="tw:m-0 tw:text-sm tw:text-subtle">
              Working…
            </p>
          )}
          {status && (
            <p role="status" className="tw:m-0 tw:text-sm tw:text-subtle">
              {status}
            </p>
          )}
          {error && (
            <p role="alert" className="tw:m-0 tw:text-sm tw:text-negative">
              {error}
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
export function openMarketSettings(props: Omit<Props, "close">) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const close = () => {
    if (!host.isConnected) return;
    root.unmount();
    host.remove();
  };
  root.render(
    <QueryClientProvider client={client}>
      <Settings {...props} close={close} />
    </QueryClientProvider>,
  );
  return close;
}
