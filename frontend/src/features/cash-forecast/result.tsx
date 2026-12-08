import { dateText, money } from "../dashboard/reporting/format";
import { ForecastChart } from "./chart";
import {
  Assumptions,
  CashTimeline,
  OpeningBalance,
  PayrollExceptions,
} from "./details";
import { ForecastMetrics } from "./metrics";
import type { Forecast } from "./types";

type Props = {
  result: Forecast;
  compare: boolean;
  advanced: boolean;
  scopeLabel: string;
  updatePayroll: (date: string, skip: boolean) => Promise<void>;
};

function ForecastStatus({ result }: { result: Forecast }) {
  const failure = result.firstAtOrBelowZero;
  const warnings = [
    ...(result.dataWarnings ?? []),
    ...result.unscheduledCards.map(({ name, reason }) => `${name} · ${reason}`),
    ...(result.unassignedBills
      ? ["Some recurring bills have no payment account."]
      : []),
  ];
  const status =
    failure?.label === "Starting balance" && result.startingBalance < 0
      ? "Starting cash is below zero"
      : failure
        ? `Cash reaches zero on ${dateText(failure.date)}`
        : !result.complete
          ? "Forecast incomplete"
          : result.minimum < result.buffer
            ? "Below your cash buffer"
            : result.minimum > result.buffer
              ? "Above your cash buffer"
              : "At your cash buffer";
  return (
    <div
      className={`cash-forecast-status ${failure ? "short" : result.complete && result.minimum > result.buffer ? "covered" : "review"}`}
    >
      <strong>{status}</strong>
      {warnings.length > 0 && (
        <ul>
          {warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ForecastResult({
  result,
  compare,
  advanced,
  scopeLabel,
  updatePayroll,
}: Props) {
  return (
    <section
      className="funds-forecast-panel pulse-dashboard-ui"
      aria-label="Projected chequing balance"
    >
      <p className="cash-forecast-range">
        <strong>{result.account.name}</strong> · {scopeLabel}
        <br />
        {dateText(result.start)} – {dateText(result.end)}
        {result.balanceDate && (
          <>
            {" "}
            · Verified balance{" "}
            <span className="forecast-money">
              {money(result.recordedBalance)}
            </span>{" "}
            on {dateText(result.verifiedCutoff || result.balanceDate)}
          </>
        )}
        {result.includedThrough &&
          result.includedThrough !== result.verifiedCutoff && (
            <> · Posted through {dateText(result.includedThrough)}</>
          )}
      </p>
      <ForecastMetrics result={result} compare={compare} />
      <ForecastStatus result={result} />
      <ForecastChart result={result} compare={compare} />
      <div className="cash-forecast-notes">
        <OpeningBalance result={result} />
        <Assumptions result={result} />
        {advanced && (
          <>
            <CashTimeline result={result} />
            {!!result.payrollOccurrences?.length && (
              <PayrollExceptions
                occurrences={result.payrollOccurrences}
                update={updatePayroll}
              />
            )}
          </>
        )}
      </div>
    </section>
  );
}
