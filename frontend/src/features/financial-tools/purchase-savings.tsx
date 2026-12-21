import { type FormEvent, useEffect, useId, useState } from "react";
import { createRoot } from "react-dom/client";
import { cadAmount } from "../../components/financial/currency-input";
import { DecimalInput } from "../../components/financial/decimal-input";
import { AmountField } from "../../components/financial/financial-fields";
import { money, today } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import { Checkbox } from "../../components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";

type Goal = {
  name: string;
  targetDate: string;
  targetAmount: number;
  currentAmount: number;
  monthlyContribution: number;
};
type Props = {
  scope: string;
  active: boolean;
  save: (goal: Goal) => Promise<void>;
};
const round = (value: number) => Math.round(value * 100) / 100;
function targetDate(months: number) {
  const [year, month, day] = today().split("-").map(Number);
  const days = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, days)))
    .toISOString()
    .slice(0, 10);
}
function Purchase({ save, active }: Props) {
  const id = useId();
  const [price, setPrice] = useState("");
  const [included, setIncluded] = useState(true);
  const [tax, setTax] = useState("13");
  const [saved, setSaved] = useState("0");
  const [months, setMonths] = useState("3");
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  useEffect(() => {
    if (!active) setCreating(false);
  }, [active]);
  const count = Number(months);
  let result:
    | { total: number; saved: number; remaining: number; perMonth: number }
    | undefined;
  try {
    const base = cadAmount(price),
      earlier = cadAmount(saved),
      rate = Number(tax);
    if (
      base >= 0 &&
      earlier >= 0 &&
      Number.isFinite(rate) &&
      rate >= 0 &&
      rate <= 100 &&
      Number.isInteger(count) &&
      count >= 1 &&
      count <= 120
    ) {
      const total = round(base * (included ? 1 : 1 + rate / 100));
      const remaining = round(Math.max(0, total - earlier));
      result = {
        total,
        saved: earlier,
        remaining,
        perMonth: remaining / count,
      };
    }
  } catch {}
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!result?.total) return;
    const name = String(
      new FormData(event.currentTarget).get("name") || "",
    ).trim();
    if (!name) {
      setError("Enter a goal name.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await save({
        name,
        targetDate: targetDate(count),
        targetAmount: result.total,
        currentAmount: result.saved,
        monthlyContribution: round(result.perMonth),
      });
      setStatus("Goal added to Savings.");
      setCreating(false);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Could not create the goal.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="pulse-panel tw:grid tw:min-w-0 tw:gap-3">
      <h3 className="tw:m-0 tw:text-base">Save for a purchase</h3>
      <div className="pulse-financial-form">
        <div className="pulse-financial-fields">
          <AmountField
            label="Purchase price · CAD"
            value={price}
            change={setPrice}
          />
          <AmountField
            label="Already saved · CAD"
            value={saved}
            change={setSaved}
          />
          <div className="pulse-financial-field">
            <label htmlFor={`${id}-months`}>Months to save</label>
            <input
              id={`${id}-months`}
              type="number"
              min="1"
              max="120"
              value={months}
              onChange={(event) => setMonths(event.currentTarget.value)}
            />
          </div>
          <div className="pulse-financial-field">
            <label htmlFor={`${id}-tax`}>Tax rate (%)</label>
            <DecimalInput
              id={`${id}-tax`}
              min="0"
              max="100"
              disabled={included}
              value={tax}
              onChange={(event) => setTax(event.currentTarget.value)}
            />
          </div>
        </div>
        <label
          htmlFor={`${id}-included`}
          className="tw:flex tw:items-center tw:gap-2 tw:text-sm"
        >
          <Checkbox
            id={`${id}-included`}
            checked={included}
            onCheckedChange={setIncluded}
          />
          Price already includes tax
        </label>
      </div>
      {result ? (
        <div className="tw:grid tw:gap-3">
          <div>
            <p className="tw:m-0 tw:text-sm tw:text-subtle">Save each month</p>
            <strong className="tw:text-xl tw:tabular-nums">
              {money(result.perMonth)}
            </strong>
          </div>
          <dl className="tw:m-0 tw:grid tw:grid-cols-2 tw:gap-3 tw:sm:grid-cols-4">
            {[
              ["Total purchase cost", money(result.total)],
              ["Already saved", money(result.saved)],
              ["Still needed", money(result.remaining)],
              [
                "Each week (average)",
                money(result.remaining / ((count * 52) / 12)),
              ],
            ].map(([label, value]) => (
              <div className="tw:min-w-0" key={label}>
                <dt className="tw:text-sm tw:text-subtle">{label}</dt>
                <dd className="tw:m-0 tw:tabular-nums tw:wrap-anywhere">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
          <div>
            <Button
              disabled={!result.total}
              onClick={() => {
                setStatus("");
                setError("");
                setCreating(true);
              }}
            >
              Use as a savings goal
            </Button>
          </div>
        </div>
      ) : (
        <p className="tw:m-0 tw:text-sm tw:text-subtle">
          Enter a purchase price and savings timeline.
        </p>
      )}
      {status && (
        <p role="status" className="tw:m-0 tw:text-sm tw:text-positive">
          {status}
        </p>
      )}
      {creating && (
        <Dialog
          open
          onOpenChange={(open, event) => {
            if (busy) event.cancel();
            else if (!open) setCreating(false);
          }}
        >
          <DialogContent>
            <div className="tw:pr-8">
              <DialogTitle>Track purchase savings</DialogTitle>
              <DialogDescription>
                {result ? `${money(result.total)} target` : ""}
              </DialogDescription>
            </div>
            <form
              className="pulse-financial-form"
              onSubmit={(event) => void create(event)}
            >
              <div className="pulse-financial-field">
                <label htmlFor={`${id}-name`}>Goal name</label>
                <input
                  id={`${id}-name`}
                  required
                  maxLength={200}
                  name="name"
                  disabled={busy}
                />
              </div>
              {error && (
                <p role="alert" className="tw:text-negative">
                  {error}
                </p>
              )}
              <div className="tw:flex tw:flex-wrap tw:justify-end tw:gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setCreating(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={busy}>
                  Create goal
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
export function mountPurchaseSavings(host: HTMLElement) {
  const root = createRoot(host);
  return (props: Props | null) =>
    root.render(props ? <Purchase key={props.scope} {...props} /> : null);
}
