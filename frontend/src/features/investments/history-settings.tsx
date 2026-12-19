import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useId, useState } from "react";
import { createRoot } from "react-dom/client";
import { FinancialDate } from "../../components/financial/financial-date";
import { SelectField } from "../../components/financial/financial-fields";
import { dateText, today } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import { Checkbox } from "../../components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";

type Mapping = {
  symbol: string;
  providerSymbol: string;
  currency: string;
  multiplier?: number | string;
  from?: string;
  to?: string;
};
type Setup = {
  activityCount: number;
  firstDate?: string;
  lastActivityDate?: string;
  targetEnd?: string;
  quoteKeyConfigured: boolean;
  baselineConfirmed: boolean;
  symbols: { symbol: string; names: string[] }[];
  mappings: Mapping[];
  run?: { end: string; frequency: string };
  cached: { key: string; points: number; from: string; to: string }[];
};
type Props = {
  account: { id: string; name: string };
  scope: string;
  read: (signal?: AbortSignal) => Promise<Setup>;
  send: <T>(action: string, body: Record<string, unknown>) => Promise<T>;
  refresh: (message: string) => Promise<void>;
  close: () => void;
  closed: () => void;
};
const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 0, gcTime: 0 } },
});
const errText = (error: unknown) =>
  error instanceof Error
    ? error.message
    : "Historical evidence could not be updated.";
const keyFor = (row: Mapping) =>
  `${row.providerSymbol.trim().toUpperCase()}|${row.currency}`;
const blank = (symbol: string): Mapping => ({
  symbol,
  providerSymbol: "",
  currency: "",
  from: "",
  to: "",
});

function SettingsForm({ setup, props }: { setup: Setup; props: Props }) {
  const id = useId();
  const query = useQueryClient();
  const [advanced, setAdvanced] = useState(false);
  const [mappings, setMappings] = useState(() =>
    (setup.mappings.length
      ? setup.mappings
      : setup.symbols.map((item) => blank(item.symbol))
    ).map((row, index) => ({ ...row, key: String(index) })),
  );
  const [nextKey, setNextKey] = useState(mappings.length);
  const [end, setEnd] = useState(setup.targetEnd || setup.run?.end || today());
  const [frequency, setFrequency] = useState(setup.run?.frequency || "daily");
  const [coverage, setCoverage] = useState("weekly");
  const [series, setSeries] = useState("");
  const [file, setFile] = useState<File>();
  const [unadjusted, setUnadjusted] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const payload = {
    end,
    frequency,
    mappings: mappings.map(({ key: _, ...row }) => ({
      ...row,
      providerSymbol: row.providerSymbol.trim().toUpperCase(),
    })),
  };
  const quotes = [
    ...new Map(
      payload.mappings
        .filter((row) => row.providerSymbol && row.currency)
        .map((row) => [keyFor(row), row]),
    ).values(),
  ];
  const cached = setup.cached.filter((row) =>
    quotes.some((mapping) => keyFor(mapping) === row.key),
  );
  const sync = () =>
    query.invalidateQueries({
      queryKey: ["investment-history-setup", props.scope, props.account.id],
    });
  function edit(key: string, patch: Partial<Mapping>) {
    setMappings((rows) =>
      rows.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
    setConfirm(false);
  }
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await action();
    } catch (error) {
      setError(errText(error));
    } finally {
      setBusy(false);
    }
  }
  const save = () => props.send("config", payload);
  async function finish(completeDays: number, missingDays: number) {
    await props.refresh(
      `History rebuilt with ${completeDays} valued days and ${missingDays} missing days.`,
    );
    props.close();
  }
  return (
    <>
      <div className="tw:min-h-0 tw:overflow-y-auto tw:pr-1 tw:grid tw:gap-3">
        <p className="tw:m-0 tw:text-sm tw:text-subtle">
          {setup.activityCount} imported activities
          {setup.firstDate ? ` · since ${dateText(setup.firstDate)}` : ""}.
        </p>
        {!setup.baselineConfirmed && (
          <p className="tw:m-0 tw:text-sm tw:text-subtle">
            Reconcile activity first to confirm opening shares and cash.
          </p>
        )}
        {!advanced ? (
          <>
            <p className="tw:m-0 tw:text-sm">
              Historical values use recorded activity and dated prices. Missing
              prices leave gaps in the chart.
            </p>
            <label
              htmlFor={`${id}-consent`}
              className="tw:flex tw:items-start tw:gap-2 tw:text-sm"
            >
              <Checkbox
                id={`${id}-consent`}
                checked={consent}
                disabled={busy || !setup.baselineConfirmed}
                onCheckedChange={setConsent}
              />
              Allow Yahoo Finance to look up tickers and company names.
            </label>
            <div className="tw:flex tw:flex-wrap tw:gap-2">
              <Button
                disabled={busy || !consent || !setup.baselineConfirmed}
                onClick={() =>
                  void run(async () => {
                    const data = await props.send<{
                      completeDays: number;
                      missingDays: number;
                    }>("automatic", { sourceConsent: true });
                    await finish(data.completeDays, data.missingDays);
                  })
                }
              >
                Update chart
              </Button>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => setAdvanced(true)}
              >
                Ticker and price settings
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="tw:m-0 tw:text-sm tw:text-subtle">
              Confirm the ticker, currency and trading period for each series.
              Rebuilding uses cached closes and leaves current holdings and cash
              unchanged.
            </p>
            <div className="pulse-financial-form">
              <div className="pulse-financial-fields">
                <FinancialDate
                  label="Activity complete through"
                  value={end}
                  min={setup.lastActivityDate}
                  disabled={busy}
                  onChange={(value) => {
                    setEnd(value);
                    setConfirm(false);
                  }}
                />
                <SelectField
                  label="Chart observations"
                  value={frequency}
                  disabled={busy}
                  options={[
                    { value: "daily", label: "Daily" },
                    { value: "weekly", label: "Weekly" },
                  ]}
                  change={(value) => {
                    setFrequency(value);
                    setConfirm(false);
                  }}
                />
              </div>
              {mappings.map((row, index) => (
                <fieldset
                  className="tw:m-0 tw:min-w-0 tw:rounded-lg tw:border tw:border-line tw:p-2"
                  key={row.key}
                >
                  <legend className="tw:px-1 tw:text-sm tw:font-medium">
                    {row.symbol} · mapping {index + 1}
                  </legend>
                  <div className="pulse-financial-fields">
                    <div className="pulse-financial-field">
                      <label htmlFor={`${id + row.key}-ticker`}>
                        Historical ticker for {row.symbol}
                      </label>
                      <input
                        id={`${id + row.key}-ticker`}
                        value={row.providerSymbol}
                        disabled={busy}
                        onChange={(event) =>
                          edit(row.key, {
                            providerSymbol: event.currentTarget.value,
                          })
                        }
                      />
                    </div>
                    <SelectField
                      label="Quote currency"
                      value={row.currency}
                      disabled={busy}
                      options={[
                        { value: "", label: "Choose currency" },
                        { value: "CAD", label: "CAD" },
                        { value: "USD", label: "USD" },
                      ]}
                      change={(currency) => edit(row.key, { currency })}
                    />
                    <FinancialDate
                      label="Mapping begins"
                      value={row.from || ""}
                      disabled={busy}
                      onChange={(from) => edit(row.key, { from })}
                    />
                    <FinancialDate
                      label="Mapping ends"
                      value={row.to || ""}
                      disabled={busy}
                      onChange={(to) => edit(row.key, { to })}
                    />
                    <div className="pulse-financial-field">
                      <label htmlFor={`${id + row.key}-contract`}>
                        Option contract multiplier
                      </label>
                      <input
                        id={`${id + row.key}-contract`}
                        value={row.multiplier ?? ""}
                        disabled={busy}
                        type="number"
                        min=".000001"
                        step="any"
                        onChange={(event) =>
                          edit(row.key, {
                            multiplier: event.currentTarget.value,
                          })
                        }
                      />
                    </div>
                  </div>
                  <div className="tw:mt-2 tw:flex tw:flex-wrap tw:gap-2">
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => {
                        setMappings((current) => [
                          ...current,
                          { ...blank(row.symbol), key: String(nextKey) },
                        ]);
                        setNextKey(nextKey + 1);
                        setConfirm(false);
                      }}
                    >
                      Add mapping period
                    </Button>
                    {mappings.filter((item) => item.symbol === row.symbol)
                      .length > 1 && (
                      <Button
                        variant="ghost"
                        disabled={busy}
                        onClick={() => {
                          setMappings((current) =>
                            current.filter((item) => item.key !== row.key),
                          );
                          setConfirm(false);
                        }}
                      >
                        Remove mapping period
                      </Button>
                    )}
                  </div>
                </fieldset>
              ))}
              <div className="pulse-financial-fields">
                <SelectField
                  label="Historical price coverage"
                  value={coverage}
                  disabled={busy}
                  options={[
                    { value: "weekly", label: "Full weekly history" },
                    { value: "compact", label: "Recent 100 trading days" },
                    { value: "full", label: "Full daily history · premium" },
                  ]}
                  change={setCoverage}
                />
              </div>
            </div>
            <div className="tw:flex tw:flex-wrap tw:gap-2">
              <Button
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await save();
                    setStatus("Ticker setup saved.");
                  })
                }
              >
                Save ticker setup
              </Button>
              <Button
                variant="outline"
                disabled={busy || !quotes.length || !setup.quoteKeyConfigured}
                onClick={() =>
                  void run(async () => {
                    await save();
                    for (const quote of quotes) {
                      setStatus(`Caching ${quote.providerSymbol}…`);
                      await props.send("prices", {
                        ...payload,
                        ...quote,
                        size: coverage,
                      });
                    }
                    if (quotes.some((row) => row.currency === "USD"))
                      await props.send("fx", payload);
                    if (coverage === "weekly") {
                      setFrequency("weekly");
                      setConfirm(false);
                    }
                    await sync();
                    setStatus("Price cache ready.");
                  })
                }
              >
                Fetch and cache prices
              </Button>
            </div>
            {!setup.quoteKeyConfigured && (
              <p className="tw:m-0 tw:text-sm tw:text-subtle">
                Provider downloads require a configured Alpha Vantage key. Price
                CSV import is available independently.
              </p>
            )}
            <details className="tw:rounded-lg tw:border tw:border-line tw:p-2">
              <summary className="tw:cursor-pointer tw:text-sm tw:font-medium">
                Import historical prices
              </summary>
              <div className="pulse-financial-form tw:mt-2">
                <p className="tw:m-0 tw:text-sm tw:text-subtle">
                  Use one ticker per CSV with Date and Close columns. Corporate
                  actions are recorded in the activity history.
                </p>
                <div className="pulse-financial-fields">
                  <SelectField
                    label="Quote series"
                    value={series}
                    disabled={busy}
                    options={[
                      { value: "", label: "Choose quote series" },
                      ...quotes.map((row) => ({
                        value: keyFor(row),
                        label: `${row.providerSymbol} · ${row.currency}`,
                      })),
                    ]}
                    change={setSeries}
                  />
                  <div className="pulse-financial-field">
                    <label htmlFor={`${id}-csv`}>Price CSV</label>
                    <input
                      id={`${id}-csv`}
                      type="file"
                      accept=".csv,text/csv"
                      disabled={busy}
                      onChange={(event) => {
                        setFile(event.currentTarget.files?.[0]);
                        setUnadjusted(false);
                      }}
                    />
                  </div>
                </div>
                <label
                  htmlFor={`${id}-raw`}
                  className="tw:flex tw:items-start tw:gap-2 tw:text-sm"
                >
                  <Checkbox
                    id={`${id}-raw`}
                    checked={unadjusted}
                    disabled={busy}
                    onCheckedChange={setUnadjusted}
                  />
                  These are unadjusted, as-traded closing prices.
                </label>
                <div>
                  <Button
                    variant="outline"
                    disabled={busy || !file || !series || !unadjusted}
                    onClick={() =>
                      void run(async () => {
                        const quote = quotes.find(
                          (row) => keyFor(row) === series,
                        );
                        if (!file || !quote)
                          throw Error(
                            "Choose a mapped quote series and a CSV.",
                          );
                        if (file.size > 8_000_000)
                          throw Error("Choose a CSV up to 8 MB.");
                        await save();
                        const result = await props.send<{
                          count: number;
                          from: string;
                          to: string;
                        }>("price-csv", {
                          ...payload,
                          ...quote,
                          csvText: await file.text(),
                          unadjusted: true,
                        });
                        if (quotes.some((row) => row.currency === "USD"))
                          await props.send("fx", payload);
                        await sync();
                        setStatus(
                          `Cached ${result.count} prices from ${dateText(result.from)} to ${dateText(result.to)}.`,
                        );
                      })
                    }
                  >
                    Cache price CSV
                  </Button>
                </div>
              </div>
            </details>
            <div className="tw:text-sm tw:text-subtle">
              {cached.length ? (
                <ul className="tw:m-0 tw:list-none tw:p-0">
                  {cached.map((row) => (
                    <li key={row.key}>
                      {row.key} · {row.points} prices · {dateText(row.from)} –{" "}
                      {dateText(row.to)}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="tw:m-0">
                  No mapped historical price series are cached.
                </p>
              )}
            </div>
            <label
              htmlFor={`${id}-confirm`}
              className="tw:flex tw:items-start tw:gap-2 tw:text-sm"
            >
              <Checkbox
                id={`${id}-confirm`}
                checked={confirm}
                disabled={busy}
                onCheckedChange={setConfirm}
              />
              Activity is complete through the chosen date. Tickers and
              currencies are verified.
            </label>
            <div className="tw:flex tw:flex-wrap tw:gap-2">
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => setAdvanced(false)}
              >
                Back
              </Button>
              <Button
                disabled={busy || !confirm || !setup.baselineConfirmed}
                onClick={() =>
                  void run(async () => {
                    const { run } = await props.send<{
                      run: { completeDays: number; missingDays: number };
                    }>("build", { ...payload, confirmed: true });
                    await finish(run.completeDays, run.missingDays);
                  })
                }
              >
                Rebuild charts from cache
              </Button>
            </div>
          </>
        )}
      </div>
      <div>
        {error && (
          <p role="alert" className="tw:m-0 tw:text-sm tw:text-negative">
            {error}
          </p>
        )}
        {(status || busy) && (
          <p role="status" className="tw:m-0 tw:text-sm tw:text-subtle">
            {status || "Updating historical evidence…"}
          </p>
        )}
      </div>
    </>
  );
}

function HistorySettings(props: Props) {
  const setup = useQuery({
    queryKey: ["investment-history-setup", props.scope, props.account.id],
    queryFn: ({ signal }) => props.read(signal),
  });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) props.close();
      }}
    >
      <DialogContent>
        <div className="tw:pr-8">
          <DialogTitle>Investment price history</DialogTitle>
          <DialogDescription>{props.account.name}</DialogDescription>
        </div>
        {setup.data ? (
          <SettingsForm setup={setup.data} props={props} />
        ) : setup.error ? (
          <div className="tw:grid tw:justify-items-start tw:gap-2">
            <p role="alert" className="tw:m-0 tw:text-negative">
              {errText(setup.error)}
            </p>
            <Button variant="outline" onClick={() => void setup.refetch()}>
              Retry
            </Button>
          </div>
        ) : (
          <p role="status" className="tw:m-0 tw:text-sm tw:text-subtle">
            Loading activity and price cache…
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
export function openPriceHistory(props: Omit<Props, "close">) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  function close() {
    if (host.isConnected) {
      root.unmount();
      host.remove();
      props.closed();
    }
  }
  root.render(
    <QueryClientProvider client={queryClient}>
      <HistorySettings {...props} close={close} />
    </QueryClientProvider>,
  );
  return close;
}
