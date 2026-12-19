import {
  dateText,
  money,
  signedMoney,
} from "../../components/financial/format";
import type { Forecast } from "./types";

type Milestone = { value: number; date: string };

function Amount({ value }: { value: number }) {
  return <strong className="forecast-money">{money(value)}</strong>;
}

function ForecastMetric({
  label,
  after,
  before,
}: {
  label: string;
  after: Milestone;
  before?: Milestone;
}) {
  const splitDates = before && before.date !== after.date;
  const difference = before
    ? (Math.round(after.value * 100) - Math.round(before.value * 100)) / 100
    : 0;
  return (
    <div>
      <span>{label}</span>
      {before ? (
        <dl className="forecast-comparison">
          <div>
            <dt>Before purchases</dt>
            <dd>
              <Amount value={before.value} />
              {splitDates && <small>{dateText(before.date)}</small>}
            </dd>
          </div>
          <div>
            <dt>After purchases</dt>
            <dd>
              <Amount value={after.value} />
              {splitDates && <small>{dateText(after.date)}</small>}
            </dd>
          </div>
          <div>
            <dt>Difference</dt>
            <dd
              className="forecast-money"
              data-direction={Math.sign(difference)}
            >
              {signedMoney(difference)}
            </dd>
          </div>
        </dl>
      ) : (
        <Amount value={after.value} />
      )}
      {!splitDates && <small>{dateText(after.date)}</small>}
    </div>
  );
}

export function ForecastMetrics({
  result,
  compare,
}: {
  result: Forecast;
  compare: boolean;
}) {
  const before = compare ? result.baseline : undefined;
  const firstDay = result.timeline[0];
  return (
    <div className="dashboard-funds-metrics">
      <ForecastMetric
        label={
          result.balanceDate && result.openingEstimates.length === 0
            ? "Recorded cash at start"
            : "Estimated cash at start"
        }
        after={{ date: result.start, value: result.startingBalance }}
      />
      {firstDay?.events.length > 0 && (
        <ForecastMetric
          label="After today’s activity"
          before={
            before && { date: result.start, value: before.timeline[0].balance }
          }
          after={{ date: result.start, value: firstDay.balance }}
        />
      )}
      <ForecastMetric
        label="Projected low"
        before={before && { date: before.minimumDate, value: before.minimum }}
        after={{ date: result.minimumDate, value: result.minimum }}
      />
      <ForecastMetric
        label="Projected ending balance"
        before={before && { date: result.end, value: before.endBalance }}
        after={{ date: result.end, value: result.endBalance }}
      />
    </div>
  );
}
