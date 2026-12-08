import { CreditCard, Landmark, Pencil, Trash2 } from "lucide-react";
import { type FormEvent, useRef, useState } from "react";
import { Button } from "../../components/ui/button";
import { dateText, money, today } from "../dashboard/reporting/format";
import { Disclosure } from "../dashboard/widgets/widget-ui";
import type { Forecast, ForecastAccount, Purchase } from "./types";

const currencyInput = new Intl.NumberFormat("en-CA", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
type Fields = { amount: string; date: string; purchaseAccountId: string };

function parseAmount(input: string) {
  const text = input.trim().replace(/^\$\s*/, "");
  if (
    !/^(?:\d+(?:\.\d{0,2})?|\d{1,3}(?:,\d{3})+(?:\.\d{0,2})?|\.\d{1,2})$/.test(
      text,
    )
  )
    throw new Error("Enter a CAD amount with up to two decimal places.");
  const amount = Number(text.replaceAll(",", ""));
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1e10)
    throw new Error(
      "Enter a positive purchase amount within the forecast limit.",
    );
  return amount;
}

function PurchaseFields({
  fields,
  accounts,
  set,
  ids,
  disabled,
  focus,
}: {
  fields: Fields;
  accounts: ForecastAccount[];
  set: (value: Fields) => void;
  ids?: { amount: string; date: string; account: string };
  disabled?: boolean;
  focus?: React.RefObject<HTMLInputElement | null>;
}) {
  return (
    <>
      <label>
        Amount · CAD
        <input
          ref={focus}
          id={ids?.amount}
          inputMode="decimal"
          placeholder="0.00"
          value={fields.amount}
          required
          disabled={disabled}
          onChange={(event) => set({ ...fields, amount: event.target.value })}
          onFocus={() =>
            set({ ...fields, amount: fields.amount.replaceAll(",", "") })
          }
          onBlur={() => {
            try {
              set({
                ...fields,
                amount: currencyInput.format(parseAmount(fields.amount)),
              });
            } catch {
              /* Keep invalid drafts editable. */
            }
          }}
        />
      </label>
      <label>
        Purchase date
        <input
          id={ids?.date}
          type="date"
          value={fields.date}
          required
          disabled={disabled}
          onChange={(event) => set({ ...fields, date: event.target.value })}
        />
      </label>
      <label>
        Pay with
        <select
          id={ids?.account}
          value={fields.purchaseAccountId}
          required
          disabled={disabled}
          onChange={(event) =>
            set({ ...fields, purchaseAccountId: event.target.value })
          }
        >
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

export function PurchasePanel({
  accounts,
  preferred,
  purchases,
  result,
  disabled,
  advance,
  change,
}: {
  accounts: ForecastAccount[];
  preferred: string;
  purchases: Purchase[];
  result?: Forecast;
  disabled: boolean;
  advance: boolean;
  change: (purchases: Purchase[]) => void;
}) {
  const [values, setValues] = useState<Fields>({
    amount: "",
    date: today(),
    purchaseAccountId: "",
  });
  const [editing, setEditing] = useState("");
  const [editValues, setEditValues] = useState<Fields>({
    amount: "",
    date: "",
    purchaseAccountId: "",
  });
  const [error, setError] = useState("");
  const amountInput = useRef<HTMLInputElement>(null);
  const ids = advance
    ? {
        amount: "fcQuickAmount",
        date: "fcQuickPurchaseDate",
        account: "fcPurchaseAccount",
      }
    : {
        amount: "quickAmount",
        date: "dashboardFundsDate",
        account: "dashboardFundsAccount",
      };
  const defaultAccount = accounts.some(({ id }) => id === preferred)
    ? preferred
    : accounts[0]?.id || "";
  const fields = {
    ...values,
    purchaseAccountId: accounts.some(
      ({ id }) => id === values.purchaseAccountId,
    )
      ? values.purchaseAccountId
      : defaultAccount,
  };
  const entries = [...(result?.purchaseImpacts ?? [])];

  function finish(event: FormEvent, draft: Fields, id?: string) {
    event.preventDefault();
    setError("");
    try {
      const purchase = {
        id: id ?? crypto.randomUUID(),
        ...draft,
        amount: parseAmount(draft.amount),
      };
      if (
        !purchase.date ||
        !accounts.some((account) => account.id === purchase.purchaseAccountId)
      )
        throw new Error("Choose a purchase date and payment account.");
      if (!id && purchases.length >= 20)
        throw new Error("You can simulate up to 20 purchases.");
      change(
        id
          ? purchases.map((row) => (row.id === id ? purchase : row))
          : [...purchases, purchase],
      );
      setEditing("");
      if (!id) {
        setValues({ ...draft, amount: "" });
        amountInput.current?.focus();
      } else
        requestAnimationFrame(() =>
          document.getElementById(`edit-${advance}-${id}`)?.focus(),
        );
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Purchase could not be saved",
      );
    }
  }
  const total =
    purchases.reduce((sum, row) => sum + Math.round(row.amount * 100), 0) / 100;

  return (
    <section
      className="cash-purchase-panel pulse-dashboard-ui"
      aria-label="Simulate purchases"
    >
      <h3 className="cash-forecast-purchases-title">
        Simulate purchases{" "}
        <strong className="cash-purchase-total">{money(total)} total</strong>
      </h3>
      <div className="cash-purchase-list">
        {purchases.map((purchase) => {
          const account = accounts.find(
            ({ id }) => id === purchase.purchaseAccountId,
          );
          const index = entries.findIndex(
            (entry) =>
              entry.accountId === purchase.purchaseAccountId &&
              entry.purchaseDate === purchase.date &&
              entry.amount === purchase.amount,
          );
          const impact = index < 0 ? undefined : entries.splice(index, 1)[0];
          const outside =
            result &&
            (purchase.date < result.start || purchase.date > result.end);
          if (purchase.id === editing)
            return (
              <form
                key={purchase.id}
                className="cash-inline-editor"
                onSubmit={(event) => finish(event, editValues, purchase.id)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    setEditing("");
                    requestAnimationFrame(() =>
                      document
                        .getElementById(`edit-${advance}-${purchase.id}`)
                        ?.focus(),
                    );
                  }
                }}
              >
                <PurchaseFields
                  fields={editValues}
                  accounts={accounts}
                  set={setEditValues}
                  disabled={disabled}
                />
                <div className="cash-inline-actions">
                  <Button type="submit">Save</Button>
                  <Button
                    variant="ghost"
                    type="button"
                    onClick={() => {
                      setEditing("");
                      requestAnimationFrame(() =>
                        document
                          .getElementById(`edit-${advance}-${purchase.id}`)
                          ?.focus(),
                      );
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            );
          const Icon = account?.type === "credit" ? CreditCard : Landmark;
          const label =
            account?.name || impact?.account || "Payment account unavailable";
          const timing = outside
            ? "Outside forecast period"
            : impact?.date
              ? `${impact.estimated ? "Estimated cash impact" : "Cash impact"} ${dateText(impact.date)}${result && impact.date > result.end ? " · After forecast" : ""}`
              : impact?.dueDate
                ? "No additional cash payment in range"
                : result
                  ? "Payment date unavailable"
                  : "Updating impact…";
          return (
            <div key={purchase.id} className="cash-purchase-item">
              <span className="cash-purchase-tile">
                <Icon aria-hidden />
              </span>
              <span className="cash-purchase-name">
                <strong>{label}</strong>
                <small>
                  {dateText(purchase.date)} · {timing}
                </small>
              </span>
              <strong className="forecast-money">
                {money(purchase.amount)}
              </strong>
              <span className="cash-inline-actions">
                <Button
                  id={`edit-${advance}-${purchase.id}`}
                  variant="ghost"
                  size="icon"
                  title="Edit purchase"
                  aria-label={`Edit purchase on ${label}`}
                  disabled={disabled}
                  onClick={() => {
                    setEditing(purchase.id);
                    setEditValues({
                      ...purchase,
                      amount: currencyInput.format(purchase.amount),
                    });
                  }}
                >
                  <Pencil aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  title="Remove purchase"
                  aria-label={`Remove purchase on ${label}`}
                  disabled={disabled}
                  onClick={() => {
                    change(purchases.filter(({ id }) => id !== purchase.id));
                    amountInput.current?.focus();
                  }}
                >
                  <Trash2 aria-hidden />
                </Button>
              </span>
              {!!impact?.estimated && (
                <div className="pulse-purchase-details">
                  <Disclosure label="Statement and payment details">
                    {impact.statementClose && (
                      <p>Statement closes {dateText(impact.statementClose)}</p>
                    )}
                    {impact.dueDate && (
                      <p>Estimated due {dateText(impact.dueDate)}</p>
                    )}
                    {impact.cashFlows?.map((flow) => (
                      <p key={flow.date}>
                        Cash impact{" "}
                        <span className="forecast-money">
                          {money(-flow.amount)}
                        </span>{" "}
                        on {dateText(flow.date)}
                      </p>
                    ))}
                    {[
                      ...(result?.events ?? []),
                      ...(result?.afterHorizon ?? []),
                    ]
                      .filter(
                        (event) =>
                          event.cardId === impact.accountId &&
                          impact.cashFlows?.some(
                            (flow) => flow.date === event.date,
                          ),
                      )
                      .map((event) => (
                        <p key={event.id}>
                          Estimated payment{" "}
                          <span className="forecast-money">
                            {money(Math.abs(event.amount))}
                          </span>{" "}
                          on {dateText(event.date)}
                        </p>
                      ))}
                  </Disclosure>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <form
        className="cash-purchase-row pulse-purchase-form"
        onSubmit={(event) => finish(event, fields)}
      >
        <PurchaseFields
          fields={fields}
          accounts={accounts}
          set={setValues}
          ids={ids}
          disabled={disabled}
          focus={amountInput}
        />
        <div className="cash-purchase-actions">
          <Button type="submit" disabled={disabled}>
            + Add purchase
          </Button>
          <Button
            type="button"
            id={advance ? undefined : "dashboardFundsReset"}
            disabled={disabled || !purchases.length}
            variant="ghost"
            onClick={() => {
              setValues({
                amount: "",
                date: today(),
                purchaseAccountId: defaultAccount,
              });
              setEditing("");
              setError("");
              change([]);
              amountInput.current?.focus();
            }}
          >
            Reset all
          </Button>
        </div>
      </form>
      {error && (
        <p role="alert" className="tw:text-negative">
          {error}
        </p>
      )}
    </section>
  );
}
