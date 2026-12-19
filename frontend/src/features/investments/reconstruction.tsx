import { useEffect, useId, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  CurrencyInput,
  cadAmount,
} from "../../components/financial/currency-input";
import { dateText, money } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import { Checkbox } from "../../components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";
import { FieldSelect } from "../../components/ui/select";

type Mode = "incremental" | "rebuild";
type Quote = { currency: string; exchange: string };
type Inputs = {
  mode: Mode;
  openingCash: string;
  positions: Record<string, Quote>;
};
type Preview = {
  token: string;
  mode: Mode;
  errors: string[];
  warnings: string[];
  unchanged: boolean;
  throughDate?: string;
  newActivityCount: number;
  funding: { deposits: number; withdrawals: number; unresolved: number };
  beforeCash?: { valueCAD: number };
  afterCash: number;
  positions: (Quote & {
    symbol: string;
    name: string;
    beforeShares: number;
    shares: number;
  })[];
  removed: { symbol: string; shares?: number }[];
};
type Props = {
  account: {
    name: string;
    investmentActivityBaseline?: { openingCash?: number; autoUpdate?: boolean };
    investmentValuationMode?: string;
  };
  preview: (inputs: Inputs, signal: AbortSignal) => Promise<Preview>;
  apply: (
    input: Inputs & {
      token: string;
      confirmed: true;
      autoUpdate: boolean;
      useHoldingsValue: boolean;
    },
  ) => Promise<void>;
  close: () => void;
};

function cashInput(value: string) {
  if (!value.trim()) return "";
  try {
    return String(cadAmount(value));
  } catch {
    return value;
  }
}

function Reconstruction({ account, preview, apply, close }: Props) {
  const id = useId();
  const baseline = account.investmentActivityBaseline;
  const [inputs, setInputs] = useState<Inputs>({
    mode: baseline ? "incremental" : "rebuild",
    openingCash: String(baseline?.openingCash ?? 0),
    positions: {},
  });
  const [amount, setAmount] = useState(inputs.openingCash);
  const [result, setResult] = useState<{
    input: Inputs;
    plan?: Preview;
    error?: string;
  }>();
  const [confirmed, setConfirmed] = useState(false);
  const [autoUpdate, setAutoUpdate] = useState(baseline?.autoUpdate !== false);
  const [useHoldingsValue, setUseHoldingsValue] = useState(
    account.investmentValuationMode === "holdings",
  );
  const [open, setOpen] = useState(true);
  const [applying, setApplying] = useState(false);
  const [saveError, setSaveError] = useState("");
  const cash = cashInput(amount);
  const eligible = result?.input === inputs && cash === inputs.openingCash;
  const plan = eligible ? result.plan : undefined;

  useEffect(() => {
    const controller = new AbortController();
    void preview(inputs, controller.signal).then(
      (plan) => {
        if (!controller.signal.aborted) setResult({ input: inputs, plan });
      },
      (failure) => {
        if (!controller.signal.aborted)
          setResult({
            input: inputs,
            error:
              failure instanceof Error
                ? failure.message
                : "The preview could not be loaded.",
          });
      },
    );
    return () => controller.abort();
  }, [inputs, preview]);

  useEffect(() => {
    if (inputs.openingCash === cash) return;
    const debounce = window.setTimeout(() => {
      setSaveError("");
      setInputs((previous) => ({ ...previous, openingCash: cash }));
    }, 220);
    return () => window.clearTimeout(debounce);
  }, [cash, inputs.openingCash]);

  function change(changes: Partial<Inputs>) {
    setConfirmed(false);
    setSaveError("");
    setInputs((previous) => ({ ...previous, ...changes }));
  }

  async function submit() {
    if (!plan || plan.unchanged || plan.errors.length || !confirmed || applying)
      return;
    setApplying(true);
    setSaveError("");
    try {
      await apply({
        ...inputs,
        token: plan.token,
        confirmed: true,
        autoUpdate,
        useHoldingsValue,
      });
      setOpen(false);
    } catch (failure) {
      setSaveError(
        failure instanceof Error
          ? failure.message
          : "Holdings could not be saved.",
      );
      setApplying(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next, details) => {
        if (applying) details.cancel();
        else setOpen(next);
      }}
      onOpenChangeComplete={(next) => {
        if (!next) close();
      }}
    >
      <DialogContent>
        <div className="tw:pr-8">
          <DialogTitle>Reconcile imported investment activity</DialogTitle>
          <DialogDescription>
            {account.name} · Compare quantities and recorded investment cash
            before applying.
          </DialogDescription>
        </div>
        <div className="pulse-financial-form tw:flex! tw:flex-col tw:gap-3 tw:pr-1 tw:[&>*]:shrink-0">
          <div className="pulse-financial-fields">
            <div className="pulse-financial-field">
              <label htmlFor={`${id}-history`}>History to apply</label>
              <FieldSelect
                id={`${id}-history`}
                label="History to apply"
                value={inputs.mode}
                disabled={applying}
                onChange={(mode) =>
                  change({
                    mode: mode === "incremental" ? "incremental" : "rebuild",
                    openingCash: cash,
                    positions: {},
                  })
                }
                options={[
                  ...(baseline
                    ? [
                        {
                          value: "incremental",
                          label: "New activity since last confirmation",
                        },
                      ]
                    : []),
                  {
                    value: "rebuild",
                    label: "Rebuild from all imported activity",
                  },
                ]}
              />
            </div>
            {inputs.mode === "rebuild" && (
              <div className="pulse-financial-field">
                <label htmlFor={`${id}-opening`}>
                  Cash before the imported activity · CAD
                </label>
                <CurrencyInput
                  id={`${id}-opening`}
                  value={amount}
                  signed
                  disabled={applying}
                  onChange={(next) => {
                    setAmount(next);
                    setConfirmed(false);
                  }}
                />
              </div>
            )}
          </div>
          {inputs.mode === "rebuild" && (
            <p className="tw:text-sm tw:text-subtle">
              Rebuild starts with zero opening shares. Supply the missing
              activity or use a holdings snapshot if you already held shares.
            </p>
          )}
          <p role="status" className="tw:text-sm tw:text-subtle">
            {eligible
              ? (result.error ??
                (plan?.unchanged
                  ? "Already up to date."
                  : plan?.errors.length
                    ? "Resolve the issues before applying."
                    : "Preview ready for review."))
              : "Checking imported activity…"}
          </p>
          {eligible && result.error && (
            <Button type="button" variant="outline" onClick={() => change({})}>
              Retry preview
            </Button>
          )}
          {plan && (
            <>
              {plan.errors.map((error) => (
                <p key={error} className="tw:text-sm tw:text-negative">
                  {error}
                </p>
              ))}
              {plan.warnings.map((warning) => (
                <p key={warning} className="tw:text-sm tw:text-subtle">
                  {warning}
                </p>
              ))}
              <p className="tw:text-sm">
                {plan.newActivityCount}{" "}
                {plan.mode === "incremental" ? "new" : "imported"} activities
                {plan.throughDate
                  ? ` · through ${dateText(plan.throughDate)}`
                  : ""}
              </p>
              <p className="tw:text-sm tw:text-subtle">
                Identified deposits {money(plan.funding.deposits)} · withdrawals{" "}
                {money(plan.funding.withdrawals)} · {plan.funding.unresolved}{" "}
                need classification.
              </p>
              <div className="tw:min-w-0 tw:overflow-x-auto">
                <table
                  aria-label="Holdings and cash comparison"
                  className="tw:w-full tw:min-w-[30rem] tw:border-collapse tw:text-sm"
                >
                  <thead>
                    <tr className="tw:border-b tw:border-line">
                      {[
                        "Holding / cash",
                        "Saved",
                        "After applying",
                        "Quote currency",
                        "Exchange",
                      ].map((label) => (
                        <th
                          key={label}
                          scope="col"
                          className="tw:p-2 tw:text-start"
                        >
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="tw:border-b tw:border-line">
                      <th scope="row" className="tw:p-2 tw:text-start">
                        Cash · CAD
                      </th>
                      <td className="tw:p-2">
                        {plan.beforeCash
                          ? money(plan.beforeCash.valueCAD)
                          : "Not recorded"}
                      </td>
                      <td className="tw:p-2 tw:font-semibold">
                        {money(plan.afterCash)}
                      </td>
                      <td colSpan={2} className="tw:p-2">
                        CAD
                      </td>
                    </tr>
                    {plan.positions.map(
                      ({
                        symbol,
                        name,
                        beforeShares,
                        shares,
                        currency,
                        exchange,
                      }) => (
                        <tr key={symbol} className="tw:border-b tw:border-line">
                          <th
                            scope="row"
                            className="tw:p-2 tw:text-start tw:wrap-anywhere"
                          >
                            {name}
                            <small className="tw:block tw:text-subtle">
                              {symbol}
                            </small>
                          </th>
                          <td className="tw:p-2 tw:tabular-nums">
                            {beforeShares}
                          </td>
                          <td className="tw:p-2 tw:font-semibold tw:tabular-nums">
                            {shares}
                          </td>
                          <td className="tw:p-1">
                            <select
                              aria-label={`${symbol} quote currency`}
                              value={currency}
                              disabled={applying}
                              onChange={(event) =>
                                change({
                                  positions: {
                                    ...inputs.positions,
                                    [symbol]: {
                                      currency: event.currentTarget.value,
                                      exchange,
                                    },
                                  },
                                })
                              }
                            >
                              <option>CAD</option>
                              <option>USD</option>
                            </select>
                          </td>
                          <td className="tw:p-1">
                            <select
                              aria-label={`${symbol} exchange`}
                              value={exchange}
                              disabled={applying}
                              onChange={(event) =>
                                change({
                                  positions: {
                                    ...inputs.positions,
                                    [symbol]: {
                                      currency,
                                      exchange: event.currentTarget.value,
                                    },
                                  },
                                })
                              }
                            >
                              <option>TSX</option>
                              <option>NASDAQ</option>
                              <option>NYSE</option>
                            </select>
                          </td>
                        </tr>
                      ),
                    )}
                    {plan.removed.map(({ symbol, shares }) => (
                      <tr key={symbol} className="tw:border-b tw:border-line">
                        <th scope="row" className="tw:p-2 tw:text-start">
                          {symbol}
                        </th>
                        <td className="tw:p-2">
                          {shares ?? "Reported position"}
                        </td>
                        <td colSpan={3} className="tw:p-2">
                          Removed from reconstructed holdings
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="tw:text-sm tw:text-subtle">
                New holdings need current quotes. Historical trade prices are
                kept as historical evidence.
              </p>
            </>
          )}
          <label
            htmlFor={`${id}-auto`}
            className="tw:flex tw:items-start tw:gap-2 tw:text-sm"
          >
            <Checkbox
              id={`${id}-auto`}
              checked={autoUpdate}
              disabled={applying}
              onCheckedChange={setAutoUpdate}
            />
            Apply new supported activity automatically after future imports.
          </label>
          <label
            htmlFor={`${id}-value`}
            className="tw:flex tw:items-start tw:gap-2 tw:text-sm"
          >
            <Checkbox
              id={`${id}-value`}
              checked={useHoldingsValue}
              disabled={applying}
              onCheckedChange={setUseHoldingsValue}
            />
            Use holdings plus cash for the account value when all prices are
            available.
          </label>
        </div>
        <div className="tw:grid tw:gap-2">
          <label
            htmlFor={`${id}-confirm`}
            className="tw:flex tw:items-start tw:gap-2 tw:text-sm"
          >
            <Checkbox
              id={`${id}-confirm`}
              checked={confirmed}
              disabled={
                applying || !plan || !!plan.errors.length || plan.unchanged
              }
              onCheckedChange={setConfirmed}
            />
            I verified the cash, quantities and completeness of the opening
            holdings.
          </label>
          {saveError && (
            <div className="tw:grid tw:justify-items-start tw:gap-1">
              <p role="alert" className="tw:text-negative">
                {saveError}
              </p>
              <Button type="button" variant="ghost" onClick={() => change({})}>
                Refresh preview
              </Button>
            </div>
          )}
          <div className="tw:flex tw:flex-wrap tw:justify-end tw:gap-2">
            <Button
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={applying}
            >
              Cancel
            </Button>
            <Button
              disabled={
                applying ||
                !confirmed ||
                !plan ||
                !!plan.errors.length ||
                plan.unchanged
              }
              onClick={() => void submit()}
            >
              Apply holdings &amp; cash
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function openReconstruction(props: Omit<Props, "close">) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  function close() {
    if (host.isConnected) {
      root.unmount();
      host.remove();
    }
  }
  root.render(<Reconstruction {...props} close={close} />);
  return close;
}
