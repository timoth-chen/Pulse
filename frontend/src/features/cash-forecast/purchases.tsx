import { CreditCard, Landmark, Pencil, Trash2 } from "lucide-react";
import { type FormEvent, useId, useRef, useState } from "react";
import {
  CurrencyInput,
  positiveCad,
} from "../../components/financial/currency-input";
import { Disclosure } from "../../components/financial/display";
import { FinancialDate } from "../../components/financial/financial-date";
import { dateText, money, today } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import { FieldSelect } from "../../components/ui/select";
import type { Forecast, ForecastAccount, Purchase } from "./types";

type Fields = { amount: string; date: string; purchaseAccountId: string };

function parseAmount(input: string) {
  const amount = positiveCad(input);
  if (amount > 1e10)
    throw new Error("Enter a purchase amount within the forecast limit.");
  return amount;
}

const toInputAmount = (amount: number) => amount.toFixed(2);
const purchaseFormClass =
  "pulse-purchase-form tw:mt-2.5 tw:grid tw:grid-cols-2 tw:items-end tw:gap-2.5 tw:[&>:nth-child(3)]:col-span-full tw:[&>.cash-purchase-actions]:col-span-full tw:[&>.cash-inline-actions]:col-span-full tw:@max-[23rem]:grid-cols-[minmax(0,1fr)_minmax(10.5rem,1.2fr)] tw:@max-[18rem]:grid-cols-1 tw:@min-[33rem]:grid-cols-[minmax(8rem,0.8fr)_minmax(10rem,1fr)_minmax(10rem,1.35fr)] tw:@min-[33rem]:[&>:nth-child(3)]:col-auto tw:@min-[50rem]:grid-cols-[minmax(8rem,0.8fr)_minmax(10rem,1fr)_minmax(10rem,1.35fr)_auto] tw:@min-[50rem]:[&>.cash-purchase-actions]:col-auto tw:@min-[50rem]:[&>.cash-inline-actions]:col-auto";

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
  const generated = useId();
  const amountId = ids?.amount ?? generated;
  const accountId = ids?.account ?? `${generated}-account`;
  return (
    <>
      <div className="pulse-financial-field">
        <label htmlFor={amountId}>Amount</label>
        <CurrencyInput
          inputRef={focus}
          id={amountId}
          value={fields.amount}
          disabled={disabled}
          onChange={(amount) => set({ ...fields, amount })}
        />
      </div>
      <FinancialDate
        label="Purchase date"
        id={ids?.date}
        value={fields.date}
        required
        disabled={disabled}
        onChange={(date) => set({ ...fields, date })}
      />
      <div className="pulse-financial-field">
        <label htmlFor={accountId} id={`${accountId}-label`}>
          Pay with
        </label>
        <FieldSelect
          id={accountId}
          labelledBy={`${accountId}-label`}
          options={accounts.map(({ id, name }) => ({ value: id, label: name }))}
          value={fields.purchaseAccountId}
          required
          disabled={disabled}
          onChange={(purchaseAccountId) =>
            set({ ...fields, purchaseAccountId })
          }
        />
      </div>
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
        label: id ? purchases.find((row) => row.id === id)?.label : undefined,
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
      className="cash-purchase-panel pulse-dashboard-ui tw:mt-3! tw:block! tw:border-0! tw:bg-transparent! tw:p-0!"
      aria-label="Simulate purchases"
    >
      <h3 className="cash-forecast-purchases-title">
        Simulate purchases{" "}
        <strong className="cash-purchase-total">{money(total)} total</strong>
      </h3>
      <div className="cash-purchase-list tw:[&>.cash-purchase-item:last-child]:border-0!">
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
                className={purchaseFormClass}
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
                <strong>{purchase.label || label}</strong>
                <small>
                  {purchase.label ? `${label} · ` : ""}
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
                      amount: toInputAmount(purchase.amount),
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
                <div className="tw:col-start-2 tw:col-end-[-1] tw:min-w-0">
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
        className={purchaseFormClass}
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
        <div className="cash-purchase-actions tw:m-0! tw:justify-self-end">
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
