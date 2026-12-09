import { useQuery } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";
import { dateText, money, today } from "../dashboard/reporting/format";
import { Disclosure } from "../dashboard/widgets/widget-ui";
import { forecastRequest } from "./api";
import type { CashFlow, ForecastAccount, Setup } from "./types";

const repeats = [
  ["once", "Once"],
  ["weekly", "Weekly"],
  ["biweekly", "Every two weeks"],
  ["monthly", "Monthly"],
  ["quarterly", "Quarterly"],
  ["yearly", "Yearly"],
];

function Repeat({
  label,
  value,
  change,
}: {
  label: string;
  value: string;
  change: (value: string) => void;
}) {
  return (
    <label>
      {label}
      <select value={value} onChange={(event) => change(event.target.value)}>
        {repeats.map(([value, name]) => (
          <option value={value} key={value}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

function FlowEditor({
  values,
  charge,
  cards,
  change,
}: {
  values: CashFlow[];
  charge: boolean;
  cards: ForecastAccount[];
  change: (values: CashFlow[]) => void;
}) {
  function draft(kind: string) {
    change([
      ...values,
      {
        id: crypto.randomUUID(),
        label: "",
        amount: 0,
        date: today(),
        frequency: charge ? "monthly" : "once",
        kind,
        cardId: charge ? cards[0]?.id : undefined,
      },
    ]);
  }
  return (
    <Disclosure
      label={
        charge ? "Recurring card charges" : "Additional scheduled cash flows"
      }
    >
      <p>
        {charge
          ? "Add charges that are not already in Bills."
          : "Add transfers or recurring cash flows that are not already scheduled in Calendar."}
      </p>
      {values.map((row) => {
        function replace(update: Partial<CashFlow>) {
          change(
            values.map((entry) =>
              entry.id === row.id ? { ...entry, ...update } : entry,
            ),
          );
        }
        return (
          <fieldset className="pulse-forecast-flow" key={row.id}>
            <legend>
              {charge
                ? "Card charge"
                : row.kind === "incoming" || row.amount > 0
                  ? "Incoming cash flow"
                  : "Outgoing cash flow"}
            </legend>
            <div className="pulse-financial-fields">
              <label>
                Name
                <input
                  value={row.label}
                  maxLength={120}
                  required
                  onChange={(event) => replace({ label: event.target.value })}
                />
              </label>
              <label>
                Amount · CAD
                <input
                  type="number"
                  min=".01"
                  step=".01"
                  value={Math.abs(row.amount) || ""}
                  required
                  onChange={(event) =>
                    replace({
                      amount:
                        Number(event.target.value) *
                        (charge || row.kind === "incoming" || row.amount > 0
                          ? 1
                          : -1),
                    })
                  }
                />
              </label>
              <label>
                First date
                <input
                  type="date"
                  value={row.date}
                  required
                  onChange={(event) => replace({ date: event.target.value })}
                />
              </label>
              <Repeat
                label="Repeat"
                value={row.frequency}
                change={(frequency) => replace({ frequency })}
              />
              {charge && (
                <>
                  <label>
                    Payment card
                    <select
                      value={row.cardId}
                      required
                      onChange={(event) =>
                        replace({ cardId: event.target.value })
                      }
                    >
                      {cards.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Processing fee %
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step=".01"
                      value={row.feePercent ?? ""}
                      onChange={(event) =>
                        replace({ feePercent: Number(event.target.value) })
                      }
                    />
                  </label>
                </>
              )}
            </div>
            <Button
              variant="ghost"
              type="button"
              onClick={() => change(values.filter(({ id }) => id !== row.id))}
            >
              Remove {charge ? "card charge" : "cash flow"}
            </Button>
          </fieldset>
        );
      })}
      <div className="tw:mt-2 tw:flex tw:flex-wrap tw:gap-2">
        {charge ? (
          <Button
            variant="outline"
            type="button"
            disabled={!cards.length || values.length >= 60}
            onClick={() => draft("charge")}
          >
            Add recurring charge
          </Button>
        ) : (
          <>
            <Button
              variant="outline"
              type="button"
              disabled={values.length >= 60}
              onClick={() => draft("incoming")}
            >
              Add incoming cash
            </Button>
            <Button
              variant="outline"
              type="button"
              disabled={values.length >= 60}
              onClick={() => draft("outgoing")}
            >
              Add outgoing cash
            </Button>
          </>
        )}
      </div>
    </Disclosure>
  );
}

export function ForecastSetup({
  initial,
  accounts,
  people,
  defaultOwner,
  owner,
  save,
  close,
}: {
  initial: Setup | null;
  accounts: ForecastAccount[];
  people: string[];
  defaultOwner: string;
  owner: string;
  save: (setup: Setup) => Promise<void>;
  close: () => void;
}) {
  const checking = accounts.filter(({ type }) => type === "checking");
  const [setup, setSetup] = useState<Setup>(
    initial || {
      accountId: checking[0]?.id || "",
      days: 60,
      buffer: 0,
      incomeSource: "payroll",
      payrollOwner: defaultOwner,
      extra: [],
      charges: [],
    },
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const account = checking.find(({ id }) => id === setup.accountId);
  const cards = accounts.filter(
    (candidate) =>
      candidate.type === "credit" &&
      candidate.payFromAccountId === setup.accountId,
  );
  const payroll = useQuery({
    queryKey: [
      "payroll-estimate",
      owner,
      setup.accountId,
      setup.payrollOwner,
      setup.payrollEmployer,
      today(),
    ],
    queryFn: ({ signal }) =>
      forecastRequest<{
        amount?: number;
        nextDate?: string;
        warning?: string;
        employers?: string[];
        employer?: string;
        basis?: string;
      }>(
        `/api/funds-payroll-estimate?owner=${encodeURIComponent(setup.payrollOwner || defaultOwner)}&employer=${encodeURIComponent(setup.payrollEmployer || "")}&date=${today()}&accountId=${encodeURIComponent(setup.accountId)}`,
        owner,
        "GET",
        undefined,
        signal,
      ),
    enabled:
      setup.incomeSource === "payroll" &&
      !!(setup.payrollOwner || defaultOwner),
  });
  const schedules = useQuery({
    queryKey: ["forecast-bills", owner],
    queryFn: ({ signal }) =>
      forecastRequest<{
        items: {
          id: string;
          name: string;
          amount: number;
          payFromAccountId?: string;
        }[];
      }>("/api/bills", owner, "GET", undefined, signal),
  });
  const cardStatus = useQuery({
    queryKey: ["forecast-card-status", owner, setup.accountId],
    queryFn: ({ signal }) =>
      forecastRequest<{
        items: {
          id: string;
          cycle?: {
            statementRemaining: number;
            paymentDueDate: string;
            estimated: boolean;
          };
        }[];
      }>(
        `/api/funds-card-status?accountId=${encodeURIComponent(setup.accountId)}&date=${today()}`,
        owner,
        "GET",
        undefined,
        signal,
      ),
    enabled: !!setup.accountId,
  });
  const change = <K extends keyof Setup>(key: K, value: Setup[K]) =>
    setSetup((old) => ({ ...old, [key]: value }));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await save({
        ...setup,
        accountId: account?.id || "",
        payrollOwner: setup.payrollOwner || defaultOwner,
        cardId: setup.payWith === "credit" ? setup.cardId || cards[0]?.id : "",
        incomeFrequency: setup.incomeFrequency || "biweekly",
      });
      close();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to save forecast setup",
      );
    } finally {
      setSaving(false);
    }
  }
  const employers = [
    ...new Set([
      ...(payroll.data?.employers ?? []),
      payroll.data?.employer,
      setup.payrollEmployer,
    ]),
  ].filter((value): value is string => !!value);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) close();
      }}
    >
      <DialogContent>
        <div>
          <DialogTitle className="pulse-heading">
            Cash Forecast setup
          </DialogTitle>
          <DialogDescription className="tw:text-sm tw:text-subtle">
            Choose the chequing account, expected pay and cash buffer.
          </DialogDescription>
        </div>
        <form
          id="pulse-forecast-setup"
          className="pulse-financial-form"
          onSubmit={submit}
        >
          <div className="pulse-financial-fields">
            <label>
              Chequing account
              <select
                id="fcAccount"
                value={setup.accountId}
                required
                onChange={(event) =>
                  setSetup({
                    ...setup,
                    accountId: event.target.value,
                    cardId: "",
                    payWith: "checking",
                    dailyPayWith: "checking",
                  })
                }
              >
                {!checking.length && (
                  <option value="">No chequing account in this view</option>
                )}
                {checking.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Cash buffer · CAD
              <input
                type="number"
                min="0"
                step=".01"
                value={setup.buffer}
                onChange={(event) =>
                  change("buffer", Number(event.target.value))
                }
              />
            </label>
            <label>
              Pay estimate
              <select
                id="fcPaySource"
                value={setup.incomeSource}
                onChange={(event) =>
                  change(
                    "incomeSource",
                    event.target.value as Setup["incomeSource"],
                  )
                }
              >
                <option value="payroll">Predict from Payroll</option>
                <option value="manual">Enter expected pay</option>
                <option value="none">No expected pay</option>
              </select>
            </label>
          </div>
          {account && (
            <p>
              Last recorded{" "}
              <span className="forecast-money">{money(account.balance)}</span>
              {account.balanceAsOf
                ? ` · ${dateText(account.balanceAsOf)}`
                : " · Balance date missing"}{" "}
              ·{" "}
              <a href={`/accounts/${encodeURIComponent(account.id)}`}>
                Open account
              </a>
            </p>
          )}
          {setup.incomeSource === "payroll" && (
            <>
              <div className="pulse-financial-fields">
                <label>
                  Payroll profile
                  <select
                    value={setup.payrollOwner || defaultOwner}
                    onChange={(event) =>
                      setSetup({
                        ...setup,
                        payrollOwner: event.target.value,
                        payrollEmployer: "",
                      })
                    }
                  >
                    {people.map((name) => (
                      <option key={name}>{name}</option>
                    ))}
                  </select>
                </label>
                {!!employers.length && (
                  <label>
                    Employer
                    <select
                      value={setup.payrollEmployer || ""}
                      onChange={(event) =>
                        change("payrollEmployer", event.target.value)
                      }
                    >
                      <option value="">Choose automatically</option>
                      {employers.map((name) => (
                        <option key={name}>{name}</option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              {payroll.data?.amount ? (
                <p>
                  Expected pay{" "}
                  <span className="forecast-money">
                    {money(payroll.data.amount)}
                  </span>
                  {payroll.data.nextDate
                    ? ` · ${dateText(payroll.data.nextDate)}`
                    : ""}
                  {payroll.data.basis ? ` · ${payroll.data.basis}` : ""}
                </p>
              ) : null}
              {payroll.data?.warning && <p>{payroll.data.warning}</p>}
              {payroll.isError && <p role="alert">{payroll.error.message}</p>}
            </>
          )}
          {setup.incomeSource === "manual" && (
            <div className="pulse-financial-fields">
              <label>
                Net pay · CAD
                <input
                  type="number"
                  min="0"
                  step=".01"
                  value={setup.incomeAmount ?? ""}
                  onChange={(event) =>
                    change("incomeAmount", Number(event.target.value))
                  }
                />
              </label>
              <label>
                First expected pay date
                <input
                  type="date"
                  value={setup.incomeDate || ""}
                  required={!!setup.incomeAmount}
                  onChange={(event) => change("incomeDate", event.target.value)}
                />
              </label>
              <Repeat
                label="Pay frequency"
                value={setup.incomeFrequency || "biweekly"}
                change={(value) => change("incomeFrequency", value)}
              />
            </div>
          )}
          <Disclosure label="Default purchases and everyday spending">
            <div className="pulse-financial-fields">
              <label>
                Default payment method
                <select
                  value={setup.payWith || "checking"}
                  onChange={(event) => {
                    const payWith = event.target.value;
                    setSetup({
                      ...setup,
                      payWith,
                      cardId:
                        payWith === "credit"
                          ? setup.cardId || cards[0]?.id
                          : "",
                      dailyPayWith:
                        payWith === "checking"
                          ? "checking"
                          : setup.dailyPayWith,
                    });
                  }}
                >
                  <option value="checking">Chequing</option>
                  <option value="credit" disabled={!cards.length}>
                    Credit card
                  </option>
                </select>
              </label>
              {setup.payWith === "credit" && (
                <label>
                  Default card
                  <select
                    value={setup.cardId || cards[0]?.id}
                    required
                    onChange={(event) => change("cardId", event.target.value)}
                  >
                    {cards.map((row) => (
                      <option key={row.id} value={row.id}>
                        {row.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Additional spending per day · CAD
                <input
                  type="number"
                  min="0"
                  step=".01"
                  value={setup.dailySpend ?? ""}
                  onChange={(event) =>
                    change("dailySpend", Number(event.target.value))
                  }
                />
              </label>
              <label>
                Everyday payment method
                <select
                  value={setup.dailyPayWith || "checking"}
                  onChange={(event) =>
                    change("dailyPayWith", event.target.value)
                  }
                >
                  <option value="checking">Chequing</option>
                  <option value="credit" disabled={setup.payWith !== "credit"}>
                    Default card
                  </option>
                </select>
              </label>
            </div>
          </Disclosure>
          <Disclosure label="Cards paid from this chequing account">
            <ul>
              {cards.map((card) => {
                const cycle = cardStatus.data?.items.find(
                  ({ id }) => id === card.id,
                )?.cycle;
                return (
                  <li key={card.id}>
                    <a href={`/accounts/${encodeURIComponent(card.id)}`}>
                      {card.name}
                    </a>
                    {cycle && (
                      <>
                        {" "}
                        ·{" "}
                        <span className="forecast-money">
                          {money(cycle.statementRemaining)}
                        </span>
                        {cycle.estimated ? " estimated" : ""} · Due{" "}
                        {dateText(cycle.paymentDueDate)}
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
            {!cards.length && <p>No linked credit cards</p>}
          </Disclosure>
          <Disclosure label="Scheduled bills">
            <ul>
              {schedules.data?.items.map((bill) => (
                <li key={bill.id}>
                  {bill.name} ·{" "}
                  <span className="forecast-money">{money(bill.amount)}</span>
                  {bill.payFromAccountId ? "" : " · Payment account needed"}
                </li>
              ))}
            </ul>
          </Disclosure>
          <FlowEditor
            values={setup.extra || []}
            cards={cards}
            charge={false}
            change={(value) => change("extra", value)}
          />
          <FlowEditor
            values={setup.charges || []}
            cards={cards}
            charge
            change={(value) => change("charges", value)}
          />
          {error && (
            <p role="alert" className="tw:text-negative">
              {error}
            </p>
          )}
        </form>
        <div className="tw:flex tw:justify-end">
          <Button
            type="submit"
            form="pulse-forecast-setup"
            id="fcSaveSetup"
            disabled={saving || !account}
          >
            Save cash-flow setup
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
