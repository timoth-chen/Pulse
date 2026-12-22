import { type FormEvent, useId, useState } from "react";
import { createRoot } from "react-dom/client";
import { FinancialDate } from "../../components/financial/financial-date";
import { today } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import { Checkbox } from "../../components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";
import { FieldSelect, type SelectOption } from "../../components/ui/select";

const selections = {
  mode: [
    { value: "shares", label: "Shares / units × price" },
    { value: "snapshot", label: "Manually reported value" },
  ],
  broker: ["Wealthsimple", "IBKR", "Sun Life", "Other"],
  assetType: ["Stock", "ETF", "Mutual fund", "Bond / GIC", "Other"],
  currency: ["CAD", "USD"],
  exchange: ["NASDAQ", "NYSE", "TSX"],
};

type HoldingFields = {
  accountId: string;
  person: string;
  name: string;
  mode: string;
  broker: string;
  assetType: string;
  currency: string;
  asOf: string;
  symbol: string;
  exchange: string;
  shares: string;
  lastPrice: string;
  averageCost: string;
  purchaseFx: string;
  nativeValue: string;
  fxRate: string;
  costBasis: string;
  providerSymbol: string;
};

type Holding = Partial<{
  [Key in keyof HoldingFields]: HoldingFields[Key] | number | null;
}> & {
  id?: string;
  account?: string;
  currentValue?: number | null;
  autoQuote?: boolean;
};

type Props = {
  holding: Holding;
  accounts: { id: string; name: string }[];
  owners: string[];
  owner: string;
  trigger?: HTMLElement;
  save: (
    values: HoldingFields & { id?: string; autoQuote: boolean },
  ) => Promise<void>;
  close: () => void;
};

function HoldingEditor({
  holding,
  accounts,
  owners,
  owner,
  trigger,
  save,
  close,
}: Props) {
  const [fields, setFields] = useState<HoldingFields>(() => ({
    accountId: String(
      holding.accountId ||
        accounts.find((account) => account.name === holding.account)?.id ||
        accounts[0].id,
    ),
    person: String(holding.person || owner),
    name: String(holding.name || ""),
    mode: holding.id && holding.mode !== "shares" ? "snapshot" : "shares",
    broker: String(holding.broker || "Wealthsimple"),
    assetType: String(holding.assetType || "Stock"),
    currency: String(holding.currency || "CAD"),
    asOf: String(holding.asOf || today()),
    symbol: String(holding.symbol || ""),
    exchange: String(holding.exchange || "NASDAQ"),
    shares: String(holding.shares ?? ""),
    lastPrice: String(holding.lastPrice ?? ""),
    averageCost: String(holding.averageCost ?? ""),
    purchaseFx: String(holding.purchaseFx ?? ""),
    nativeValue: String(
      holding.nativeValue ??
        (holding.currency === "USD" ? "" : (holding.currentValue ?? "")),
    ),
    fxRate: String(holding.fxRate ?? ""),
    costBasis: String(holding.costBasis ?? ""),
    providerSymbol: String(holding.providerSymbol || ""),
  }));
  const [autoQuote, setAutoQuote] = useState(
    holding.id ? !!holding.autoQuote : true,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(true);
  const formId = useId();
  const shares = fields.mode === "shares";
  const usd = fields.currency === "USD";
  const canQuote = shares && ["Stock", "ETF"].includes(fields.assetType);
  const triggerMenu = trigger?.closest("details");

  function setField(key: keyof HoldingFields, value: string) {
    setFields((current) => ({ ...current, [key]: value }));
  }

  function input(
    key: keyof HoldingFields,
    label: string,
    step?: number | "any",
    required = false,
  ) {
    const id = `${formId}-${key}`;
    return (
      <div className="pulse-financial-field">
        <label htmlFor={id}>{label}</label>
        <input
          id={id}
          type={step ? "number" : "text"}
          step={step}
          min={step ? 0 : undefined}
          required={required}
          disabled={saving}
          value={fields[key]}
          onChange={(event) => setField(key, event.currentTarget.value)}
        />
      </div>
    );
  }

  function select(
    key: keyof HoldingFields,
    label: string,
    options: (string | SelectOption)[],
  ) {
    const id = `${formId}-${key}`;
    const items = options.map((option) =>
      typeof option === "string" ? { value: option, label: option } : option,
    );
    const value = fields[key];
    const choices =
      value && !items.some((item) => item.value === value)
        ? [{ value, label: value }, ...items]
        : items;
    return (
      <div className="pulse-financial-field">
        <label htmlFor={id}>{label}</label>
        <FieldSelect
          id={id}
          label={label}
          value={value}
          options={choices}
          disabled={saving}
          onChange={(next) => setField(key, next)}
        />
      </div>
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setError("");
    setSaving(true);
    try {
      await save({
        ...fields,
        purchaseFx: shares && usd ? fields.purchaseFx : "",
        autoQuote: canQuote && autoQuote,
        id: holding.id,
      });
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The holding could not be saved.",
      );
      setSaving(false);
      return;
    }
    setOpen(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next, event) => {
        if (saving) event.cancel();
        else setOpen(next);
      }}
      onOpenChangeComplete={(next) => {
        if (!next) close();
      }}
    >
      <DialogContent
        finalFocus={() =>
          triggerMenu && !triggerMenu.open
            ? triggerMenu.querySelector("summary") || true
            : trigger?.isConnected
              ? trigger
              : true
        }
      >
        <div className="tw:pr-9">
          <DialogTitle>
            {holding.id ? "Edit holding" : "Add holding"}
          </DialogTitle>
          <DialogDescription>
            Record a position or dated valuation within an investment account.
          </DialogDescription>
        </div>
        <form
          id={formId}
          className="pulse-financial-form tw:pr-1"
          onSubmit={submit}
        >
          <div className="pulse-financial-fields">
            {select(
              "accountId",
              "Account",
              accounts.map(({ id, name }) => ({ value: id, label: name })),
            )}
            {select("person", "Owner", [
              ...new Set([...owners, "Household / Joint"]),
            ])}
            {input("name", "Name", undefined, true)}
            {select("broker", "Broker / provider", selections.broker)}
            {select("mode", "Valuation", selections.mode)}
            {select("assetType", "Type", selections.assetType)}
            {select("currency", "Quote currency", selections.currency)}
            <FinancialDate
              label="Value / price date"
              value={fields.asOf}
              disabled={saving}
              onChange={(date) => setField("asOf", date)}
              required
            />
            {shares ? (
              <>
                {input("symbol", "Symbol")}
                {select("exchange", "Exchange", selections.exchange)}
                {input("shares", "Quantity", "any", true)}
                {input("lastPrice", "Current share price", "any")}
                {input("averageCost", "Average purchase price", "any")}
                {usd && input("purchaseFx", "Purchase CAD per USD", "any")}
              </>
            ) : (
              input(
                "nativeValue",
                `Reported value · ${fields.currency}`,
                0.01,
                true,
              )
            )}
            {usd && input("fxRate", "Current CAD per USD", "any")}
            {input("costBasis", "Total cost · CAD", 0.01)}
          </div>
          {shares && (
            <details className="tw:rounded-md tw:border tw:border-line tw:px-3 tw:py-2">
              <summary className="tw:cursor-pointer tw:text-sm tw:font-medium">
                Quote options
              </summary>
              <div className="tw:mt-2 tw:grid tw:gap-2">
                {input("providerSymbol", "Provider symbol override")}
                {canQuote && (
                  <label
                    htmlFor={`${formId}-auto-quote`}
                    className="tw:flex tw:items-center tw:gap-2 tw:text-sm"
                  >
                    <Checkbox
                      id={`${formId}-auto-quote`}
                      checked={autoQuote}
                      disabled={saving}
                      onCheckedChange={setAutoQuote}
                    />
                    Refresh stock or ETF quotes daily
                  </label>
                )}
              </div>
            </details>
          )}
        </form>
        <div className="tw:grid tw:gap-2">
          {error && (
            <p role="alert" className="tw:text-negative">
              {error}
            </p>
          )}
          <div className="tw:flex tw:flex-wrap tw:justify-end tw:gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" form={formId} disabled={saving}>
              Save holding
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function openInvestmentHoldingEditor(props: Omit<Props, "close">) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  function close() {
    if (!host.isConnected) return;
    root.unmount();
    host.remove();
  }
  root.render(<HoldingEditor {...props} close={close} />);
  return close;
}
