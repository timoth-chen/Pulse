import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";
import { useId, useState } from "react";
import { Disclosure } from "../../components/financial/display";
import {
  dateText,
  money,
  signedMoney,
} from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import { FieldSelect } from "../../components/ui/select";
import type { Forecast, PayrollOccurrence } from "./types";

export function OpeningBalance({ result }: { result: Forecast }) {
  const rows: [string, number][] = [
    [
      result.balanceDate
        ? "Last verified balance"
        : "Balance without a verified date",
      result.recordedBalance,
    ],
    ["Posted activity since verification", result.activitySinceBalance],
    ["Recorded cash", result.recordedCash],
  ];
  if (Math.round(result.estimatedIncome * 100))
    rows.push(["Unmatched expected income", result.estimatedIncome]);
  if (Math.round(result.estimatedExpenses * 100))
    rows.push(["Unmatched expected expenses", -result.estimatedExpenses]);
  return (
    <div className="tw:grid tw:max-w-2xl tw:gap-2">
      <div>
        <p className="tw:text-sm tw:text-subtle">
          Estimated cash at forecast start
        </p>
        <strong className="forecast-money tw:text-2xl tw:font-semibold">
          {money(result.startingBalance)}
        </strong>
      </div>
      {result.balanceDate && (
        <p>
          Verified {dateText(result.verifiedCutoff || result.balanceDate)}
          {result.includedThrough && (
            <> · Posted through {dateText(result.includedThrough)}</>
          )}
        </p>
      )}
      <dl className="forecast-breakdown">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd className="forecast-money">{money(value)}</dd>
          </div>
        ))}
      </dl>
      {result.openingEstimates.length > 0 && (
        <ul className="tw:mt-2 tw:grid tw:gap-1">
          {result.openingEstimates.map(({ id, date, label, amount }) => (
            <li key={id ?? `${date}/${label}`}>
              {label} · <span className="forecast-money">{money(amount)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="tw:mt-2">
        Scheduled card payments are applied in the timeline after the opening
        balance.
      </p>
      {!!result.snapshotDifference && (
        <p>
          The latest balance changed by{" "}
          <span className="forecast-money">
            {money(result.snapshotDifference)}
          </span>{" "}
          beyond recorded activity.
        </p>
      )}
    </div>
  );
}

export function DailyBalances({
  result,
  compare,
  date,
  setDate,
}: {
  result: Forecast;
  compare: boolean;
  date: string;
  setDate: (date: string) => void;
}) {
  const current =
    result.timeline.find((row) => row.date === date) ?? result.timeline[0];
  if (!current) return null;
  const baseline =
    (compare &&
      result.baseline.timeline.find((row) => row.date === current.date)) ||
    current;
  return (
    <div className="tw:max-w-2xl">
      <div className="pulse-financial-field tw:max-w-64">
        <span className="tw:text-sm tw:text-subtle">Forecast date</span>
        <FieldSelect
          label="Forecast date"
          value={current.date}
          onChange={setDate}
          options={result.timeline.map((row) => ({
            value: row.date,
            label: dateText(row.date),
          }))}
        />
      </div>
      <dl className="forecast-breakdown">
        <div>
          <dt>{compare ? "Baseline opening balance" : "Opening balance"}</dt>
          <dd>{money(baseline.openingBalance)}</dd>
        </div>
        {baseline.events.map((event) => (
          <div key={event.id}>
            <dt>{event.label}</dt>
            <dd>{signedMoney(event.amount)}</dd>
          </div>
        ))}
        <div>
          <dt>Total incoming</dt>
          <dd>{signedMoney(baseline.incoming)}</dd>
        </div>
        <div>
          <dt>Total outgoing</dt>
          <dd>{signedMoney(-baseline.outgoing)}</dd>
        </div>
        <div>
          <dt>Net change</dt>
          <dd>{signedMoney(baseline.netChange)}</dd>
        </div>
        <div>
          <dt>{compare ? "Baseline closing balance" : "Closing balance"}</dt>
          <dd>{money(baseline.balance)}</dd>
        </div>
        {baseline.intradayLow <
          Math.min(baseline.openingBalance, baseline.balance) && (
          <div>
            <dt>Intraday low</dt>
            <dd>{money(baseline.intradayLow)}</dd>
          </div>
        )}
        {compare && (
          <>
            <div>
              <dt>Simulated opening balance</dt>
              <dd>{money(current.openingBalance)}</dd>
            </div>
            <div>
              <dt>Purchase effect this day</dt>
              <dd>{signedMoney(current.sameDayPurchaseEffect ?? 0)}</dd>
            </div>
            <div>
              <dt>Simulated closing balance</dt>
              <dd>{money(current.balance)}</dd>
            </div>
            <div>
              <dt>Cumulative difference</dt>
              <dd>
                {signedMoney(
                  (Math.round(current.balance * 100) -
                    Math.round(baseline.balance * 100)) /
                    100,
                )}
              </dd>
            </div>
          </>
        )}
      </dl>
    </div>
  );
}

export function Assumptions({ result }: { result: Forecast }) {
  const payday = result.timeline.findIndex(
    (row, index) =>
      index > 0 &&
      row.events.some(({ label }) =>
        /payday|paycheque|take-home pay/i.test(label),
      ),
  );
  const until =
    payday >= 0 ? result.timeline.slice(0, payday + 1) : result.timeline;
  const low = Math.min(
    result.startingBalance,
    ...until.flatMap((row) => [
      row.balance,
      ...row.events.map(({ balance }) => balance),
    ]),
  );
  return (
    <div className="tw:max-w-2xl">
      <p>
        Pulse projects full card statement payments. The timeline distinguishes
        scheduled or posted activity from estimates.
      </p>
      <dl className="forecast-breakdown">
        <div>
          <dt>Cash buffer</dt>
          <dd className="forecast-money">{money(result.buffer)}</dd>
        </div>
        <div>
          <dt>Reserved after forecast</dt>
          <dd className="forecast-money">{money(result.reservedForLater)}</dd>
        </div>
        {result.complete && (
          <div>
            <dt>
              Above buffer until {payday >= 0 ? "next payday" : "forecast end"}
            </dt>
            <dd className="forecast-money">
              {money(Math.max(0, low - result.buffer))}
            </dd>
          </div>
        )}
      </dl>
      {!!result.unscheduledObligations?.length && (
        <section aria-label="Amounts without a projected cash date">
          <h3>Unscheduled obligations</h3>
          <p>
            Incoming amounts are excluded from affordability. Outstanding
            outgoing amounts are reserved.
          </p>
          <ul>
            {result.unscheduledObligations.map(
              ({ id, label, amount, dueDate }) => (
                <li key={id}>
                  {label} · {money(amount)}
                  {dueDate && ` · Due ${dateText(dueDate)}`}
                </li>
              ),
            )}
          </ul>
        </section>
      )}
      {result.payrollPrediction?.amount && (
        <p>
          Expected pay · {money(result.payrollPrediction.amount)} ·{" "}
          {result.payrollPrediction.frequency}
          {result.payrollPrediction.basis
            ? ` · ${result.payrollPrediction.basis}`
            : ""}
        </p>
      )}
      {result.confirmedForecasts?.length ? (
        <ul>
          {result.confirmedForecasts.map((row) => (
            <li key={`${row.id}/${row.transactionId}`}>
              {row.transactionId ? (
                <a
                  href={`/transactions/${encodeURIComponent(row.transactionId)}`}
                >
                  {row.label}
                </a>
              ) : (
                row.label
              )}{" "}
              · {dateText(row.date)}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

const detailOptions = [
  "Opening balance breakdown",
  "Daily balances",
  "Forecast assumptions",
];

export function ForecastDetails({
  result,
  compare,
  active,
  setActive,
  date,
  setDate,
}: {
  result: Forecast;
  compare: boolean;
  active: string[];
  setActive: (values: string[]) => void;
  date: string;
  setDate: (date: string) => void;
}) {
  const id = useId();
  return (
    <div className="tw:grid tw:gap-3">
      <ToggleGroup
        aria-label="Forecast details"
        value={active}
        onValueChange={setActive}
        className="tw:flex tw:flex-wrap tw:gap-1"
      >
        {detailOptions.map((label) => (
          <Toggle
            key={label}
            value={label}
            aria-controls={id}
            render={
              <Button
                type="button"
                variant="ghost"
                size="compact"
                className="tw:aria-pressed:bg-quiet tw:aria-pressed:text-link"
              />
            }
          >
            {label}
          </Toggle>
        ))}
      </ToggleGroup>
      <section
        id={id}
        aria-label={active[0] || "Forecast details"}
        hidden={!active.length}
      >
        {active[0] === detailOptions[0] && <OpeningBalance result={result} />}
        {active[0] === detailOptions[1] && (
          <DailyBalances
            result={result}
            compare={compare}
            date={date}
            setDate={setDate}
          />
        )}
        {active[0] === detailOptions[2] && <Assumptions result={result} />}
      </section>
    </div>
  );
}

export function CashTimeline({ result }: { result: Forecast }) {
  return (
    <Disclosure label="Cash timeline">
      <div className="payroll-table-scroll">
        <table className="pulse-values">
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Event</th>
              <th scope="col">Status</th>
              <th scope="col">Amount</th>
            </tr>
          </thead>
          <tbody>
            {result.events.map((event) => (
              <tr key={event.id}>
                <td>{dateText(event.date)}</td>
                <td>
                  {event.label}
                  {event.parts?.length ? (
                    <Disclosure label="Statement breakdown">
                      {event.parts.map((part, index) => (
                        // biome-ignore lint/suspicious/noArrayIndexKey: Statement parts are an ordered, read-only API projection with no row identifiers.
                        <p key={`${part.label}/${index}`}>
                          {part.label} ·{" "}
                          <span className="forecast-money">
                            {money(part.amount)}
                          </span>
                        </p>
                      ))}
                    </Disclosure>
                  ) : null}
                </td>
                <td>
                  {event.estimated ||
                  /estimate|expected|awaiting/i.test(
                    `${event.kind} ${event.label}`,
                  )
                    ? "Estimated"
                    : "Recorded or scheduled"}
                </td>
                <td className="forecast-money">{money(event.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Disclosure>
  );
}

const occurrenceLabels = {
  recorded: "Recorded",
  scheduled: "Scheduled",
  estimated: "Awaiting posted pay",
  skipped: "Skipped",
};

export function PayrollExceptions({
  occurrences,
  update,
}: {
  occurrences: PayrollOccurrence[];
  update: (date: string, skip: boolean) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  async function change(row: PayrollOccurrence) {
    const skip = row.status !== "skipped";
    setBusy(true);
    setError("");
    try {
      await update(row.date, skip);
      setAnnouncement(skip ? "Paycheque skipped" : "Paycheque restored");
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Paycheque update failed",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Disclosure label="Individual paycheques">
      <ul className="tw:divide-y tw:divide-line">
        {occurrences.map((row) => (
          <li
            className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2 tw:py-1"
            key={row.date}
          >
            <span>
              {dateText(row.date)} ·{" "}
              <span className="forecast-money">
                {money(row.actualAmount ?? row.amount)}
              </span>{" "}
              · {occurrenceLabels[row.status]}
            </span>
            {row.status !== "recorded" && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => change(row)}
                aria-label={`${row.status === "skipped" ? "Restore" : "Skip"} paycheque for ${dateText(row.date)}`}
              >
                {row.status === "skipped"
                  ? "Restore paycheque"
                  : "Skip paycheque"}
              </Button>
            )}
          </li>
        ))}
      </ul>
      <p className="tw:sr-only" role="status">
        {announcement}
      </p>
      {error && <p role="alert">{error}</p>}
    </Disclosure>
  );
}
