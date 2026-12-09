import { useState } from "react";
import { Button } from "../../components/ui/button";
import { dateText, money } from "../dashboard/reporting/format";
import { Disclosure } from "../dashboard/widgets/widget-ui";
import type { Forecast, PayrollOccurrence } from "./types";

export function OpeningBalance({ result }: { result: Forecast }) {
  const rows: [string, number][] = [
    ["Last verified balance", result.recordedBalance],
    ["Posted activity since verification", result.activitySinceBalance],
    ["Recorded cash", result.recordedCash],
    ["Unmatched expected income", result.estimatedIncome],
    ["Unmatched expected expenses", -result.estimatedExpenses],
    ["Estimated cash at forecast start", result.startingBalance],
  ];
  return (
    <Disclosure label="Opening balance breakdown">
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
    </Disclosure>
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
    <Disclosure label="Forecast assumptions">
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
    </Disclosure>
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
