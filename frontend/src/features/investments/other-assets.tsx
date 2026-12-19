import { type FormEvent, useId, useState } from "react";
import { createRoot } from "react-dom/client";
import { cadAmount } from "../../components/financial/currency-input";
import { FinancialDate } from "../../components/financial/financial-date";
import {
  AmountField,
  SelectField,
} from "../../components/financial/financial-fields";
import {
  dateText,
  money,
  signedMoney,
  today,
} from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import { Checkbox } from "../../components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";

type Common = {
  id: string;
  name: string;
  person: string;
  marketValueCAD: number | null;
  canInclude: boolean;
  includeInOverview: boolean;
  valuationDate?: string;
};
type Silver = Common & {
  kind: "silver";
  quantity: number;
  weightTroyOzPerUnit: number | null;
  costBasisCAD: number | null;
  gainCAD: number | null;
  purchaseDate?: string;
  autoSpot?: boolean;
  spotQuote?: { priceCADPerOz: number };
};
type Pension = Common & {
  kind: "pension";
  payrollEmployer?: string;
  annualPensionCAD: number | null;
  monthlyPensionCAD: number | null;
  statementDate?: string;
  payroll: {
    needsEmployer: boolean;
    employers: string[];
    employeeCurrent: number | null;
    employeeYTD: number | null;
    employeeLow: number | null;
    employeeHigh: number | null;
    employerYTD: number | null;
    employerCurrent: number | null;
    lastPayDate?: string;
  };
};
type Item = Silver | Pension;
type Inputs = Record<string, string | number | null | boolean>;
type Props = {
  scope: string;
  items: Item[];
  save: (id: string, body: Inputs) => Promise<void>;
  spot: (id: string) => Promise<void>;
  payroll: (owner: string) => void;
};
const recorded = (value?: number | null) =>
  value == null ? "—" : money(value);
const errText = (error: unknown) =>
  error instanceof Error
    ? error.message
    : "The request could not be completed.";
function Edit({
  item,
  value,
  save,
  close,
}: {
  item: Item;
  value: boolean;
  save: Props["save"];
  close: () => void;
}) {
  const id = useId();
  const [market, setMarket] = useState(item.marketValueCAD?.toString() || "");
  const [annual, setAnnual] = useState(
    item.kind === "pension" ? item.annualPensionCAD?.toString() || "" : "",
  );
  const [cost, setCost] = useState(
    item.kind === "silver" ? item.costBasisCAD?.toString() || "" : "",
  );
  const [date, setDate] = useState(
    item.kind === "pension"
      ? item.statementDate || ""
      : value
        ? today()
        : item.purchaseDate || "",
  );
  const [employer, setEmployer] = useState(
    item.kind === "pension" ? item.payrollEmployer || "" : "",
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const optional = (amount: string) =>
    amount.trim() ? cadAmount(amount) : null;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setError("");
    setBusy(true);
    try {
      let body: Inputs;
      if (item.kind === "pension") {
        if (item.payroll.employers.length > 1 && !employer)
          throw Error("Choose the payroll employer.");
        body = {
          annualPensionCAD: optional(annual),
          marketValueCAD: optional(market),
          payrollEmployer: employer,
          statementDate: date,
        };
      } else if (value) {
        body = { marketValueCAD: cadAmount(market), valuationDate: date };
      } else {
        body = {
          quantity: Number(fields.get("quantity")),
          costBasisCAD: optional(cost),
          weightTroyOzPerUnit: fields.get("weight")
            ? Number(fields.get("weight"))
            : null,
          purchaseDate: date,
        };
      }
      await save(item.id, body);
      close();
    } catch (error) {
      setError(errText(error));
      setBusy(false);
    }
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
          <DialogTitle>
            {item.kind === "pension"
              ? "Pension statement"
              : value
                ? "Update silver value"
                : "Edit silver holding"}
          </DialogTitle>
          <DialogDescription>
            {item.name} · {item.person}
          </DialogDescription>
        </div>
        <form
          className="pulse-financial-form tw:min-h-0 tw:overflow-y-auto tw:pr-1"
          onSubmit={(event) => void submit(event)}
        >
          <div className="pulse-financial-fields">
            {item.kind === "pension" ? (
              <>
                {item.payroll.employers.length > 1 && (
                  <SelectField
                    label="Payroll employer"
                    value={employer}
                    options={[
                      { value: "", label: "Choose employer" },
                      ...item.payroll.employers.map((name) => ({
                        value: name,
                        label: name,
                      })),
                    ]}
                    change={setEmployer}
                    disabled={busy}
                  />
                )}
                <AmountField
                  label="Statement capital or transfer value · CAD"
                  value={market}
                  change={setMarket}
                  disabled={busy}
                />
                <AmountField
                  label="Annual pension estimate · CAD"
                  value={annual}
                  change={setAnnual}
                  disabled={busy}
                />
                <FinancialDate
                  label="Statement date"
                  required={!!annual.trim() || !!market.trim()}
                  value={date}
                  onChange={setDate}
                  disabled={busy}
                />
              </>
            ) : value ? (
              <>
                <AmountField
                  label="Market value · CAD"
                  value={market}
                  change={setMarket}
                  disabled={busy}
                  required
                />
                <FinancialDate
                  label="Valuation date"
                  value={date}
                  onChange={setDate}
                  disabled={busy}
                  required
                />
              </>
            ) : (
              <>
                <div className="pulse-financial-field">
                  <label htmlFor={`${id}-qty`}>Coins owned</label>
                  <input
                    name="quantity"
                    id={`${id}-qty`}
                    type="number"
                    min="1"
                    step="1"
                    required
                    defaultValue={item.quantity}
                    disabled={busy}
                  />
                </div>
                <AmountField
                  label="Total book cost · CAD"
                  value={cost}
                  change={setCost}
                  disabled={busy}
                />
                <div className="pulse-financial-field">
                  <label htmlFor={`${id}-weight`}>
                    Fine silver per coin · troy oz
                  </label>
                  <input
                    name="weight"
                    id={`${id}-weight`}
                    type="number"
                    min=".000001"
                    step="any"
                    defaultValue={item.weightTroyOzPerUnit ?? ""}
                    disabled={busy}
                  />
                </div>
                <FinancialDate
                  label="Purchase date"
                  value={date}
                  onChange={setDate}
                  disabled={busy}
                />
              </>
            )}
          </div>
          {item.kind === "pension" && (
            <p className="tw:text-sm tw:text-subtle">
              Only the dated capital or transfer value can be included in net
              worth. The annual estimate describes retirement income.
            </p>
          )}
          {error && (
            <p role="alert" className="tw:text-negative">
              {error}
            </p>
          )}
          <div className="tw:flex tw:justify-end tw:gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={close}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              Save
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
function AssetCard({
  item,
  save,
  spot,
  payroll,
}: { item: Item } & Pick<Props, "save" | "spot" | "payroll">) {
  const id = useId();
  const [editor, setEditor] = useState<"value" | "holding">();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function apply(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (error) {
      setError(errText(error));
    } finally {
      setBusy(false);
    }
  }
  const values =
    item.kind === "silver"
      ? [
          ["Book cost", recorded(item.costBasisCAD)],
          [
            item.autoSpot ? "Spot estimate" : "Market value",
            item.marketValueCAD == null
              ? "Not valued"
              : money(item.marketValueCAD),
          ],
          [
            "Gain / loss",
            item.gainCAD == null ? "—" : signedMoney(item.gainCAD),
          ],
        ]
      : [
          [
            "Your contribution this pay",
            recorded(item.payroll.employeeCurrent),
          ],
          ["Your contributions YTD", recorded(item.payroll.employeeYTD)],
          ["Employer contributions YTD", recorded(item.payroll.employerYTD)],
        ];
  return (
    <article className="pulse-panel tw:min-w-0 tw:grid tw:content-start tw:gap-3">
      <div className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-2">
        <div className="tw:min-w-0">
          <h4 className="tw:m-0 tw:text-base tw:wrap-anywhere">{item.name}</h4>
          <p className="tw:m-0 tw:text-sm tw:text-subtle">
            {item.person} ·{" "}
            {item.kind === "silver"
              ? item.quantity +
                " coins" +
                (item.weightTroyOzPerUnit
                  ? " · " +
                    Number(
                      (item.quantity * item.weightTroyOzPerUnit).toFixed(6),
                    ) +
                    " troy oz"
                  : "")
              : "Defined benefit pension"}
          </p>
        </div>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => setEditor("holding")}
        >
          {item.kind === "silver"
            ? "Edit holding"
            : item.payroll.needsEmployer
              ? "Link payroll"
              : "Statement estimate"}
        </Button>
      </div>
      <dl className="tw:m-0 tw:grid tw:grid-cols-3 tw:gap-2">
        {values.map(([label, amount]) => (
          <div key={label} className="tw:min-w-0">
            <dt className="tw:text-xs tw:text-subtle">{label}</dt>
            <dd className="tw:m-0 tw:font-semibold tw:tabular-nums tw:wrap-anywhere">
              {amount}
            </dd>
          </div>
        ))}
      </dl>
      {item.kind === "silver" ? (
        <>
          <p className="tw:m-0 tw:text-sm tw:text-subtle">
            {item.autoSpot &&
              item.spotQuote &&
              `Kitco · ${money(item.spotQuote.priceCADPerOz)}/oz · `}
            {item.valuationDate
              ? `Valued ${dateText(item.valuationDate)}`
              : "A dated valuation is needed for net worth."}
          </p>
          <div className="tw:flex tw:flex-wrap tw:gap-2">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setEditor("value")}
            >
              Update value
            </Button>
            {!!item.weightTroyOzPerUnit && (
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => void apply(() => spot(item.id))}
              >
                Refresh spot
              </Button>
            )}
          </div>
        </>
      ) : (
        <>
          <p className="tw:m-0 tw:text-sm tw:text-subtle">
            {item.payroll.needsEmployer
              ? "Choose the pension payroll employer."
              : item.payroll.lastPayDate
                ? `Paystub · ${dateText(item.payroll.lastPayDate)}`
                : "No paystub imported."}
          </p>
          <div>
            <Button variant="outline" onClick={() => payroll(item.person)}>
              Upload paystub
            </Button>
          </div>
          <details className="tw:text-sm">
            <summary className="tw:cursor-pointer tw:font-medium">
              Pension details
            </summary>
            {item.payroll.employeeLow != null &&
              item.payroll.employeeHigh != null && (
                <p>
                  Employee deduction · low {money(item.payroll.employeeLow)} +
                  high {money(item.payroll.employeeHigh)}
                </p>
              )}
            {item.payroll.employerCurrent != null && (
              <p>Employer this pay · {money(item.payroll.employerCurrent)}</p>
            )}
            {item.monthlyPensionCAD != null && (
              <p>
                Estimated pension per month · {money(item.monthlyPensionCAD)}
              </p>
            )}
            {item.statementDate && (
              <p>Statement · {dateText(item.statementDate)}</p>
            )}
            <p className="tw:text-subtle">
              Employee deductions come from the payslip. A pension statement
              supplies the retirement income estimate.
            </p>
          </details>
        </>
      )}
      <label
        htmlFor={id}
        className="tw:flex tw:items-start tw:gap-2 tw:text-sm"
      >
        <Checkbox
          id={id}
          checked={item.includeInOverview}
          disabled={!item.canInclude || busy}
          onCheckedChange={(checked) =>
            void apply(() => save(item.id, { includeInOverview: checked }))
          }
        />
        Include in net worth {item.canInclude ? "" : "· dated value required"}
      </label>
      {error && (
        <p role="alert" className="tw:m-0 tw:text-sm tw:text-negative">
          {error}
        </p>
      )}
      {editor && (
        <Edit
          item={item}
          value={editor === "value"}
          save={save}
          close={() => setEditor(undefined)}
        />
      )}
    </article>
  );
}
export function mountOtherAssets(host: HTMLElement) {
  const root = createRoot(host);
  return (props: Props | null) =>
    root.render(
      props?.items.length ? (
        <section
          className="tw:mt-4 tw:grid tw:gap-3"
          aria-label="Other investments"
          key={props.scope}
        >
          <h3 className="tw:m-0 tw:text-lg">Other investments</h3>
          <div className="tw:grid tw:min-w-0 tw:gap-3 tw:xl:grid-cols-2">
            {props.items.map((item) => (
              <AssetCard
                key={item.id}
                item={item}
                save={props.save}
                spot={props.spot}
                payroll={props.payroll}
              />
            ))}
          </div>
        </section>
      ) : null,
    );
}
