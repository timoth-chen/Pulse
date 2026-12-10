import { Badge } from "../../components/ui/badge";
import { dateText, money, signedMoney } from "../dashboard/reporting/format";
import { Disclosure } from "../dashboard/widgets/widget-ui";
import { ForecastChart } from "./chart";
import {
  Assumptions,
  CashTimeline,
  DailyBalances,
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

const bufferBadges = {
  above: { label: "Above buffer", tone: "success" },
  at: { label: "At buffer", tone: "warning" },
  below: { label: "Below buffer", tone: "warning" },
  negative: { label: "Negative balance", tone: "danger" },
  incomplete: { label: "Incomplete forecast", tone: "warning" },
} as const;

function ForecastStatus({
  result,
  compare,
}: {
  result: Forecast;
  compare: boolean;
}) {
  const status =
    result.bufferStatus?.status ??
    (result.minimum < 0 ? "negative" : "incomplete");
  const difference = result.bufferStatus?.difference;
  const badge = bufferBadges[status];
  const warnings = [
    ...(result.dataWarnings ?? []),
    ...result.unscheduledCards.map(({ name, reason }) => `${name} · ${reason}`),
    ...(result.unassignedBills
      ? ["Some recurring bills have no payment account."]
      : []),
  ];
  return (
    <div className="cash-forecast-status">
      <div className="cash-buffer-heading">
        <Badge tone={badge.tone}>
          {result.bufferStatus || status === "negative"
            ? badge.label
            : "Cash buffer status unavailable"}
        </Badge>
        {compare && <span>After purchases</span>}
        {status === "negative" && !result.complete && (
          <Badge tone="warning">Incomplete forecast</Badge>
        )}
      </div>
      {warnings.length > 0 && (
        <ul>
          {warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}
      <Disclosure label="Cash buffer details">
        <dl className="forecast-breakdown">
          <div>
            <dt>Effective buffer</dt>
            <dd className="forecast-money">{money(result.buffer)}</dd>
          </div>
          <div>
            <dt>Projected low · {dateText(result.minimumDate)}</dt>
            <dd className="forecast-money">{money(result.minimum)}</dd>
          </div>
          {difference === undefined ? (
            <div>
              <dt>Buffer status</dt>
              <dd>Refresh against the current Pulse server.</dd>
            </div>
          ) : (
            <div>
              <dt>Difference from buffer</dt>
              <dd className="forecast-money">{signedMoney(difference)}</dd>
            </div>
          )}
        </dl>
      </Disclosure>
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
      </p>
      <ForecastMetrics result={result} compare={compare} />
      <ForecastStatus result={result} compare={compare} />
      <ForecastChart result={result} compare={compare} />
      <div className="cash-forecast-notes">
        <OpeningBalance result={result} />
        <DailyBalances result={result} compare={compare} />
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
