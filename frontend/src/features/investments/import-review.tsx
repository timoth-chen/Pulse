import { type FormEvent, useId, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  CurrencyInput,
  cadAmount,
} from "../../components/financial/currency-input";
import { FinancialDate } from "../../components/financial/financial-date";
import { dateText, money } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import { Checkbox } from "../../components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";

type Position = {
  symbol: string;
  name: string;
  sourceAccount?: string;
  shares: number;
  lastPrice: number | null;
  currency: string;
  averageCost?: number;
  nativeCostBasis?: number;
};
type Stage = {
  name: string;
  owner?: string;
  extractionError?: string;
  status?: string;
} & (
  | {
      kind: "positions";
      positions: Position[];
      evidenceSections?: string[];
      statementDate?: string;
      brokerStatement?: { closing: number; cashCAD: number; accrued: number };
    }
  | { kind: "snapshot"; text?: string }
  | {
      kind: "flex";
      flex: {
        account: string;
        date: string;
        start: string;
        positions: number;
        activities: number;
        valueCAD: number;
        cashCAD: number;
        stockCAD: number;
        accruedCAD: number;
        closingPositions?: {
          id: string;
          symbol: string;
          shares: number;
          price: number;
          currency: string;
          fxRate: number;
          bookCost: number | null;
        }[];
        closingCash?: { currency: string; amount: number }[];
        activityCounts?: Record<string, number>;
        valuationApplied?: boolean;
        pendingActivity?: number;
      };
    }
);
type Review =
  | { verified: true }
  | {
      date: string;
      verified: true;
      valueCAD: number;
      contributions?: number;
    }
  | {
      date: string;
      verified: true;
      complete: boolean;
      confirmBrokerStatement?: boolean;
      fxRate: string;
      positions: (Omit<Position, "shares" | "lastPrice"> & {
        shares: string;
        lastPrice: string;
        exchange: string;
      })[];
    };

type Props = {
  stage: Stage;
  sourceUrl: string;
  save: (review: Review) => Promise<void>;
  close: () => void;
  dismiss?: () => Promise<void>;
};

function InvestmentImportReview({
  stage,
  sourceUrl,
  save,
  close,
  dismiss,
}: Props) {
  const id = useId();
  const sourceDate =
    stage.kind === "positions" ? stage.statementDate : undefined;
  const [date, setDate] = useState(sourceDate ?? "");
  const [amount, setAmount] = useState("");
  const [contributions, setContributions] = useState("");
  const [verified, setVerified] = useState(false);
  const [complete, setComplete] = useState(false);
  const [confirmBrokerStatement, setConfirmBrokerStatement] = useState(false);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(true);
  const [error, setError] = useState("");
  const [confirmDismiss, setConfirmDismiss] = useState(false);
  const readOnly =
    stage.kind === "flex" &&
    (stage.status === "discarded" || stage.status === "saved");
  async function discard() {
    setSaving(true);
    setError("");
    try {
      await dismiss?.();
      setOpen(false);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Could not dismiss the report.",
      );
      setSaving(false);
    }
  }
  const positions = stage.kind === "positions";
  const title =
    stage.kind === "flex"
      ? "IBKR Flex report"
      : positions
        ? "investment positions"
        : "investment account snapshot";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!verified || saving) return;
    const fields = new FormData(event.currentTarget);
    setError("");
    setSaving(true);
    try {
      if (stage.kind === "flex") {
        await save({ verified: true });
      } else if (stage.kind === "positions") {
        const next = stage.positions.map((position, index) => {
          const currency = String(fields.get(`currency-${index}`) ?? "");
          return {
            ...position,
            currency,
            shares: String(fields.get(`shares-${index}`) ?? ""),
            lastPrice: String(fields.get(`price-${index}`) ?? ""),
            exchange: currency === "CAD" ? "TSX" : "NASDAQ",
          };
        });
        await save({
          date,
          verified: true,
          complete,
          confirmBrokerStatement,
          fxRate: String(fields.get("fxRate") ?? ""),
          positions: next,
        });
      } else {
        const valueCAD = cadAmount(amount);
        if (valueCAD < 0)
          throw new Error("Enter a nonnegative CAD account value.");
        await save({
          date,
          verified: true,
          valueCAD,
          contributions: contributions.trim()
            ? cadAmount(contributions)
            : undefined,
        });
      }
      setOpen(false);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The investment review could not be saved.",
      );
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next, details) => {
        if (saving) details.cancel();
        else setOpen(next);
      }}
      onOpenChangeComplete={(next) => {
        if (!next) close();
      }}
    >
      <DialogContent>
        <div className="tw:min-w-0 tw:pr-8">
          <DialogTitle>Review {title}</DialogTitle>
          <DialogDescription className="tw:wrap-anywhere">
            {stage.name} · {stage.owner || "Account owner"}{" "}
            <a
              className="pulse-context-link"
              href={sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              {stage.kind === "flex" ? "Download original" : "View original"}
            </a>
          </DialogDescription>
        </div>
        <form
          className="pulse-financial-form tw:flex! tw:flex-col tw:gap-3 tw:pr-1 tw:[&>*]:shrink-0"
          id={id}
          onSubmit={submit}
        >
          {stage.extractionError && (
            <p role="status" className="tw:text-sm tw:text-subtle">
              {stage.extractionError} Review the original and enter the verified
              total.
            </p>
          )}
          {stage.kind === "flex" ? (
            <div className="tw:grid tw:gap-2">
              <p className="tw:m-0 tw:font-semibold tw:wrap-anywhere">
                {stage.flex.account}
              </p>
              <p className="tw:m-0 tw:text-sm tw:text-subtle">
                {dateText(stage.flex.start)} to {dateText(stage.flex.date)}
              </p>
              {!readOnly && stage.flex.valuationApplied && (
                <p className="tw:m-0 tw:text-sm tw:text-subtle">
                  The closing valuation is recorded. Review the remaining{" "}
                  {stage.flex.pendingActivity ?? 0} activities before posting.
                </p>
              )}
              <dl className="tw:m-0 tw:grid tw:gap-1 tw:text-sm">
                {[
                  ["Account value", `${money(stage.flex.valueCAD)} CAD`],
                  ["Stocks and ETFs", `${money(stage.flex.stockCAD)} CAD`],
                  ["Cash", `${money(stage.flex.cashCAD)} CAD`],
                  ...(stage.flex.accruedCAD
                    ? [
                        [
                          "Interest and dividend accruals",
                          `${money(stage.flex.accruedCAD)} CAD`,
                        ],
                      ]
                    : []),
                  ["Closing positions", stage.flex.positions],
                  ["Activity in report", stage.flex.activities],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    className="tw:flex tw:flex-wrap tw:justify-between tw:gap-x-2"
                  >
                    <dt>{label}</dt>
                    <dd className="tw:m-0 tw:whitespace-nowrap tw:tabular-nums">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
              {stage.flex.closingPositions && (
                <details>
                  <summary className="tw:cursor-pointer tw:text-sm tw:font-medium">
                    Positions and native prices
                  </summary>
                  <ul className="tw:my-1 tw:grid tw:gap-1 tw:ps-4 tw:text-sm">
                    {stage.flex.closingPositions.map((row) => (
                      <li key={row.id} className="tw:wrap-anywhere">
                        {row.symbol} · {row.shares} shares · {row.price}{" "}
                        {row.currency} per share
                        {row.currency !== "CAD" &&
                          ` · ${row.fxRate} CAD per ${row.currency}`}
                        {row.bookCost === null
                          ? " · Book cost unavailable"
                          : ` · Book cost ${money(row.bookCost)} ${row.currency}`}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {stage.flex.closingCash?.map(({ currency, amount }) => (
                <p className="tw:m-0 tw:text-sm" key={currency}>
                  Closing cash · {money(amount)} {currency}
                </p>
              ))}
              {stage.flex.activityCounts && !!stage.flex.activities && (
                <details>
                  <summary className="tw:cursor-pointer tw:text-sm tw:font-medium">
                    Activity by type
                  </summary>
                  <ul className="tw:my-1 tw:grid tw:gap-1 tw:ps-4 tw:text-sm">
                    {Object.entries(stage.flex.activityCounts).map(
                      ([type, count]) => (
                        <li key={type}>
                          {type} · {count}
                        </li>
                      ),
                    )}
                  </ul>
                </details>
              )}
              <p className="tw:m-0 tw:text-sm tw:text-subtle">
                {readOnly
                  ? stage.status === "saved"
                    ? "This report was approved."
                    : "This report was dismissed."
                  : stage.flex.valuationApplied
                    ? "Approval records the outstanding activity and preserves newer valuations."
                    : "Approval updates the linked account from this closing statement. Confirm the account before posting. Correct the broker mapping in Accounts if it is wrong."}
              </p>
            </div>
          ) : (
            <div className="pulse-financial-fields">
              <FinancialDate
                label="Statement date"
                value={date}
                onChange={setDate}
                required
                disabled={saving || !!sourceDate}
              />
              {positions ? (
                <div className="pulse-financial-field">
                  <label htmlFor={`${id}-fx`}>CAD per USD · optional</label>
                  <input
                    id={`${id}-fx`}
                    name="fxRate"
                    type="number"
                    min="0"
                    step="any"
                    disabled={saving || confirmBrokerStatement}
                  />
                </div>
              ) : (
                <>
                  <div className="pulse-financial-field">
                    <label htmlFor={`${id}-total`}>Account value · CAD</label>
                    <CurrencyInput
                      id={`${id}-total`}
                      value={amount}
                      onChange={setAmount}
                      signed
                      disabled={saving}
                    />
                  </div>
                  <div className="pulse-financial-field">
                    <label htmlFor={`${id}-contributions`}>
                      Net contributions · CAD, optional
                    </label>
                    <CurrencyInput
                      id={`${id}-contributions`}
                      value={contributions}
                      onChange={setContributions}
                      signed
                      required={false}
                      disabled={saving}
                    />
                  </div>
                </>
              )}
            </div>
          )}
          {stage.kind === "positions" ? (
            <>
              {!!stage.evidenceSections?.length && (
                <div className="tw:text-sm tw:text-subtle tw:wrap-anywhere">
                  {stage.brokerStatement ? (
                    <p className="tw:m-0">
                      Closing NAV {money(stage.brokerStatement.closing)} CAD ·
                      Cash {money(stage.brokerStatement.cashCAD)} CAD · Accruals{" "}
                      {money(stage.brokerStatement.accrued)} CAD.
                    </p>
                  ) : (
                    <p className="tw:m-0">
                      Review Open Positions. Use IBKR Activity Flex XML to
                      import supported trade and cash activity.
                    </p>
                  )}
                  <details className="tw:mt-1">
                    <summary>Other sections in the original file</summary>
                    <p className="tw:m-0">
                      {stage.evidenceSections.join(", ")}
                    </p>
                  </details>
                </div>
              )}
              <p className="tw:text-sm tw:text-subtle">
                Quantities replace matching positions. Confirm currency and any
                complete snapshot against the source.
              </p>
              <div className="tw:min-w-0 tw:overflow-x-auto">
                <table
                  aria-label="Positions to import"
                  className="tw:w-full tw:min-w-[29rem] tw:border-collapse tw:text-sm"
                >
                  <thead>
                    <tr className="tw:border-b tw:border-line tw:text-start">
                      <th scope="col" className="tw:p-2 tw:text-start">
                        Symbol
                      </th>
                      <th scope="col" className="tw:p-2 tw:text-start">
                        Quantity
                      </th>
                      <th scope="col" className="tw:p-2 tw:text-start">
                        Price
                      </th>
                      <th scope="col" className="tw:p-2 tw:text-start">
                        Currency
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {stage.positions.map(
                      (
                        {
                          symbol,
                          currency,
                          sourceAccount,
                          shares,
                          lastPrice,
                          averageCost,
                          nativeCostBasis,
                        },
                        index,
                      ) => (
                        <tr
                          key={`${symbol}/${currency}`}
                          className="tw:border-b tw:border-line"
                        >
                          <th
                            scope="row"
                            className="tw:p-2 tw:text-start tw:wrap-anywhere"
                          >
                            {symbol}
                            {sourceAccount && (
                              <small className="tw:block tw:font-normal tw:text-subtle">
                                {sourceAccount}
                              </small>
                            )}
                            {nativeCostBasis != null && averageCost != null && (
                              <small className="tw:block tw:font-normal tw:text-subtle">
                                Broker basis {money(nativeCostBasis)} {currency}{" "}
                                · Average {money(averageCost)} per share
                              </small>
                            )}
                          </th>
                          <td className="tw:p-1">
                            <input
                              aria-label={`Quantity for ${symbol}`}
                              name={`shares-${index}`}
                              defaultValue={shares}
                              type="number"
                              min="0"
                              step="any"
                              required
                              disabled={saving}
                            />
                          </td>
                          <td className="tw:p-1">
                            <input
                              aria-label={`Price for ${symbol}`}
                              name={`price-${index}`}
                              defaultValue={lastPrice ?? ""}
                              type="number"
                              min="0"
                              step="any"
                              disabled={saving}
                            />
                          </td>
                          <td className="tw:p-1">
                            <select
                              aria-label={`Currency for ${symbol}`}
                              name={`currency-${index}`}
                              defaultValue={currency}
                              disabled={saving}
                              required
                            >
                              <option value="">Choose</option>
                              <option value="CAD">CAD</option>
                              <option value="USD">USD</option>
                            </select>
                          </td>
                        </tr>
                      ),
                    )}
                  </tbody>
                </table>
              </div>
              <label
                htmlFor={`${id}-complete`}
                className="tw:flex tw:items-start tw:gap-2 tw:text-sm"
              >
                <Checkbox
                  id={`${id}-complete`}
                  checked={complete}
                  disabled={saving}
                  onCheckedChange={(value) => {
                    setComplete(value);
                    if (!value) setConfirmBrokerStatement(false);
                  }}
                />
                This file lists every current holding. Remove any position
                missing from it.
              </label>
              {stage.brokerStatement && (
                <label
                  htmlFor={`${id}-broker`}
                  className="tw:flex tw:items-start tw:gap-2 tw:text-sm"
                >
                  <Checkbox
                    id={`${id}-broker`}
                    checked={confirmBrokerStatement}
                    disabled={saving || !complete}
                    onCheckedChange={setConfirmBrokerStatement}
                  />
                  Save broker NAV, cash and native cost basis. Historical
                  statements leave newer holdings and balances in place.
                </label>
              )}
            </>
          ) : stage.kind === "snapshot" ? (
            <>
              <p className="tw:text-sm tw:text-subtle">
                Enter signed net contributions since the previous snapshot.
                Deposits are positive and withdrawals are negative.
              </p>
              <details>
                <summary className="tw:cursor-pointer tw:text-sm tw:font-medium">
                  Locally extracted text
                </summary>
                <pre className="tw:max-h-60 tw:overflow-auto tw:wrap-anywhere tw:whitespace-pre-wrap tw:text-xs">
                  {stage.text || "No text extracted. Review the original."}
                </pre>
              </details>
            </>
          ) : null}
        </form>
        <div className="tw:grid tw:gap-3">
          {!readOnly && !confirmDismiss && (
            <label
              htmlFor={`${id}-verified`}
              className="tw:flex tw:items-start tw:gap-2 tw:text-sm"
            >
              <Checkbox
                id={`${id}-verified`}
                checked={verified}
                disabled={saving}
                onCheckedChange={setVerified}
              />
              I checked the account, date, values and currency against the
              source.
            </label>
          )}
          {error && (
            <p role="alert" className="tw:text-negative">
              {error}
            </p>
          )}
          {confirmDismiss && (
            <p className="tw:m-0 tw:text-sm">
              Dismiss this draft? Its source remains in import history and the
              portfolio stays unchanged.
            </p>
          )}
          <div className="tw:flex tw:flex-wrap tw:justify-end tw:gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() =>
                confirmDismiss ? setConfirmDismiss(false) : setOpen(false)
              }
            >
              {readOnly ? "Close" : "Cancel"}
            </Button>
            {!readOnly && stage.kind === "flex" && dismiss && (
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() =>
                  confirmDismiss ? void discard() : setConfirmDismiss(true)
                }
              >
                {confirmDismiss ? "Confirm dismissal" : "Dismiss draft"}
              </Button>
            )}
            {!readOnly && !confirmDismiss && (
              <Button type="submit" form={id} disabled={!verified || saving}>
                {stage.kind === "flex"
                  ? "Approve Flex report"
                  : positions
                    ? "Save reviewed positions"
                    : "Save reviewed snapshot"}
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function openInvestmentImportReview(props: Omit<Props, "close">) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  function close() {
    if (!host.isConnected) return;
    root.unmount();
    host.remove();
  }
  root.render(<InvestmentImportReview {...props} close={close} />);
  return close;
}
