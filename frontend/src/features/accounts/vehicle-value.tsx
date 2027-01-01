import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { type FormEvent, useId, useState } from "react";
import { createRoot } from "react-dom/client";
import { SelectField } from "../../components/financial/financial-fields";
import { dateText, money } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import { Checkbox } from "../../components/ui/checkbox";

type Profile = {
  provider: string;
  vin: string;
  odometerKm: number;
  postalCode: string;
  dealerType: string;
  isCertified: boolean;
};
type Estimate = {
  id: string;
  date: string;
  source: string;
  valueCAD: number;
  basis: string;
  sampleCount?: number;
  odometerKm: number;
};
type State = {
  configured: boolean;
  profile?: Profile | null;
  estimates: Estimate[];
  schedule?: {
    enabled: boolean;
    autoApply: boolean;
    nextCheckDate: string;
    lastError?: string;
  };
  lastAppliedEstimateId?: string;
};
type Write = Omit<Profile, "odometerKm"> & {
  odometerKm: string;
  monthly: boolean;
  autoApply: boolean;
  consent: boolean;
};
type Props = {
  account: string;
  scope: readonly [string, string];
  initialOpen: boolean;
  read: (signal: AbortSignal) => Promise<State>;
  save: (profile: Write) => Promise<State>;
  estimate: () => Promise<{ cached: boolean }>;
  apply: (id: string) => Promise<void>;
  record: () => void;
};
const client = new QueryClient({
  defaultOptions: {
    queries: { retry: false, staleTime: 15_000, gcTime: 60_000 },
  },
});

function Options({
  data,
  save,
  estimate,
  apply,
  record,
  refresh,
  setData,
}: Pick<Props, "save" | "estimate" | "apply" | "record"> & {
  data: State;
  refresh: () => Promise<unknown>;
  setData: (state: State) => void;
}) {
  const id = useId();
  const [provider, setProvider] = useState(data.profile?.provider || "cardog");
  const [dealerType, setDealerType] = useState(
    data.profile?.dealerType || "independent",
  );
  const [certified, setCertified] = useState(!!data.profile?.isCertified);
  const [monthly, setMonthly] = useState(!!data.schedule?.enabled);
  const [autoApply, setAutoApply] = useState(!!data.schedule?.autoApply);
  const [consent, setConsent] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const changed = () => {
    setDirty(true);
    setError("");
    setStatus("");
  };
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await action();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The vehicle request could not be completed.",
      );
    } finally {
      setBusy(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(async () => {
      const state = await save({
        provider,
        dealerType,
        isCertified: certified,
        monthly,
        autoApply,
        consent,
        vin: String(form.get("vin") ?? ""),
        odometerKm: String(form.get("odometerKm") ?? ""),
        postalCode: String(form.get("postalCode") ?? ""),
      });
      setData(state);
      setDirty(false);
      setConsent(false);
      setStatus(
        "Vehicle details saved. The recorded account value is unchanged.",
      );
    });
  }
  const fetchEstimate = () =>
    run(async () => {
      const result = await estimate();
      await refresh();
      setStatus(
        result.cached
          ? "Showing the saved estimate for these details from the last 24 hours."
          : "Estimate ready for review.",
      );
    });
  return (
    <div className="tw:mt-3 tw:grid tw:min-w-0 tw:gap-3">
      <p className="tw:text-sm tw:text-subtle">
        Provider estimates compare Canadian retail vehicles. Apply an estimate
        to use it as the recorded account value.
      </p>
      <p className="tw:text-sm tw:text-subtle">
        {data.configured
          ? "Selected provider connected."
          : "A provider key is required on the server before checking market value."}
        {data.schedule?.enabled &&
          ` Next monthly check ${dateText(data.schedule.nextCheckDate)}.`}
        {data.schedule?.lastError && ` Last check: ${data.schedule.lastError}.`}
      </p>
      <form
        id={id}
        className="pulse-financial-form tw:gap-3"
        onSubmit={submit}
        onChange={changed}
      >
        <div className="pulse-financial-fields">
          <SelectField
            label="Price provider"
            value={provider}
            disabled={busy}
            change={(value) => {
              setProvider(value);
              changed();
            }}
            options={[
              { value: "cardog", label: "Cardog · free allowance" },
              { value: "marketcheck", label: "MarketCheck · plan pricing" },
            ]}
          />
          <div className="pulse-financial-field">
            <label htmlFor={`${id}-vin`}>VIN</label>
            <input
              id={`${id}-vin`}
              name="vin"
              minLength={17}
              maxLength={17}
              autoComplete="off"
              defaultValue={data.profile?.vin}
              required
              disabled={busy}
            />
          </div>
          <div className="pulse-financial-field">
            <label htmlFor={`${id}-km`}>Odometer · kilometres</label>
            <input
              id={`${id}-km`}
              name="odometerKm"
              type="number"
              min="0"
              max="2000000"
              step="1"
              defaultValue={data.profile?.odometerKm}
              required
              disabled={busy}
            />
          </div>
          <div className="pulse-financial-field">
            <label htmlFor={`${id}-postal`}>
              Canadian postal code{provider === "cardog" && " (optional)"}
            </label>
            <input
              id={`${id}-postal`}
              name="postalCode"
              autoComplete="postal-code"
              maxLength={7}
              defaultValue={data.profile?.postalCode}
              required={provider !== "cardog"}
              disabled={busy}
            />
          </div>
        </div>
        <details>
          <summary className="tw:cursor-pointer tw:text-sm tw:font-medium">
            Retail comparison options
          </summary>
          <div className="pulse-financial-fields tw:mt-2">
            <SelectField
              label="Dealer comparison"
              value={dealerType}
              disabled={busy}
              change={(value) => {
                setDealerType(value);
                changed();
              }}
              options={[
                { value: "independent", label: "Independent dealer" },
                { value: "franchise", label: "Franchise dealer" },
              ]}
            />
            <label
              htmlFor={`${id}-certified`}
              className="tw:flex tw:items-center tw:gap-2 tw:text-sm"
            >
              <Checkbox
                id={`${id}-certified`}
                checked={certified}
                disabled={busy}
                onCheckedChange={(value) => {
                  setCertified(value);
                  changed();
                }}
              />
              Certified pre-owned
            </label>
          </div>
        </details>
        <label
          htmlFor={`${id}-monthly`}
          className="tw:flex tw:items-start tw:gap-2 tw:text-sm"
        >
          <Checkbox
            id={`${id}-monthly`}
            checked={monthly}
            disabled={busy}
            onCheckedChange={(value) => {
              setMonthly(value);
              changed();
            }}
          />
          Check monthly on the 1st
        </label>
        <label
          htmlFor={`${id}-auto`}
          className="tw:flex tw:items-start tw:gap-2 tw:text-sm"
        >
          <Checkbox
            id={`${id}-auto`}
            checked={autoApply}
            disabled={busy}
            onCheckedChange={(value) => {
              setAutoApply(value);
              changed();
            }}
          />
          Use monthly estimates automatically as the account value
        </label>
      </form>
      <label
        htmlFor={`${id}-consent`}
        className="tw:flex tw:items-start tw:gap-2 tw:text-sm"
      >
        <Checkbox
          id={`${id}-consent`}
          checked={consent}
          disabled={busy}
          onCheckedChange={setConsent}
        />
        Allow provider checks. Cardog receives the VIN configuration code.
        MarketCheck receives the VIN, odometer and postal code. Provider charges
        may apply.
      </label>
      <div className="tw:flex tw:flex-wrap tw:gap-2">
        <Button
          type="submit"
          form={id}
          disabled={busy || (monthly && !consent)}
        >
          Save vehicle details
        </Button>
        <Button
          variant="outline"
          disabled={
            busy || dirty || !data.configured || !data.profile || !consent
          }
          onClick={() => void fetchEstimate()}
        >
          Check market value
        </Button>
        <Button variant="link" disabled={busy} onClick={record}>
          Edit recorded value manually
        </Button>
      </div>
      {dirty && (
        <p className="tw:text-xs tw:text-subtle">
          Save changed details before checking the market. Monthly checks use
          your saved odometer.
        </p>
      )}
      {status && (
        <p role="status" className="tw:text-sm tw:text-positive">
          {status}
        </p>
      )}
      {error && (
        <p role="alert" className="tw:text-sm tw:text-negative">
          {error}
        </p>
      )}
      {!!data.estimates.length && (
        <ul className="tw:m-0 tw:min-w-0 tw:list-none tw:divide-y tw:divide-line tw:p-0">
          {data.estimates.slice(0, 5).map((row, index) => (
            <li
              key={row.id}
              className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2 tw:py-2"
            >
              <div className="tw:min-w-0 tw:wrap-anywhere">
                <p className="tw:text-sm tw:text-subtle">
                  {dateText(row.date)} · {row.source}
                </p>
                <strong className="tw:tabular-nums">
                  {money(row.valueCAD)}
                </strong>
                <p className="tw:text-xs tw:text-subtle">
                  {row.basis} · {row.odometerKm.toLocaleString("en-CA")} km
                  {row.sampleCount ? ` · ${row.sampleCount} listings` : ""}
                </p>
              </div>
              {index === 0 && (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await apply(row.id);
                      setData({ ...data, lastAppliedEstimateId: row.id });
                    })
                  }
                >
                  {row.id === data.lastAppliedEstimateId
                    ? "Apply again"
                    : "Use as account value"}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
function Vehicle(props: Props) {
  const [expanded, setExpanded] = useState(props.initialOpen);
  const key = ["vehicle-evidence", ...props.scope, props.account];
  const result = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => props.read(signal),
    enabled: expanded,
  });
  return (
    <details
      open={expanded}
      onToggle={(event) => setExpanded(event.currentTarget.open)}
      className="pulse-panel tw:min-w-0 tw:mb-3"
    >
      <summary className="tw:cursor-pointer tw:font-medium">
        Vehicle market value · CAD
      </summary>
      {expanded &&
        (result.data ? (
          <Options
            data={result.data}
            {...props}
            refresh={result.refetch}
            setData={(data) => client.setQueryData(key, data)}
          />
        ) : result.isError ? (
          <div className="tw:mt-2">
            <p role="alert">{result.error.message}</p>
            <Button variant="outline" onClick={() => void result.refetch()}>
              Retry
            </Button>
          </div>
        ) : (
          <p role="status" className="tw:mt-2 tw:text-sm tw:text-subtle">
            Loading vehicle evidence…
          </p>
        ))}
    </details>
  );
}
export function mountVehicleValue(host: HTMLElement, props: Props) {
  const root = createRoot(host);
  root.render(
    <QueryClientProvider client={client}>
      <Vehicle {...props} />
    </QueryClientProvider>,
  );
  return () => root.unmount();
}
