import { useCallback, useRef, useState } from "react";
import { Disclosure } from "../../components/financial/display";
import {
  dateText,
  money,
  signedMoney,
} from "../../components/financial/format";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { ForecastChart } from "./chart";
import { CashTimeline, ForecastDetails, PayrollExceptions } from "./details";
import { ForecastMetrics } from "./metrics";
import type { Forecast } from "./types";

type Props = {
  result: Forecast;
  compare: boolean;
  advanced: boolean;
  scopeLabel: string;
  updatePayroll: (date: string, skip: boolean) => Promise<void>;
  editBill: (id: string) => Promise<void>;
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
  editBill,
}: {
  result: Forecast;
  compare: boolean;
  editBill: Props["editBill"];
}) {
  const [billError, setBillError] = useState("");
  const bills = result.unassignedBillDetails ?? [];
  const status =
    Math.round(result.minimum * 100) < 0
      ? "negative"
      : (result.bufferStatus?.status ?? "incomplete");
  const difference = result.bufferStatus?.difference;
  const badge = bufferBadges[status];
  const warnings = [
    ...(result.dataWarnings ?? []),
    ...result.unscheduledCards.map(({ name, reason }) => `${name} · ${reason}`),
    ...(result.unassignedBills && !bills.length
      ? ["Some recurring bills have no payment account."]
      : []),
  ];
  return (
    <div className="cash-forecast-status">
      <div className="cash-buffer-heading tw:flex tw:flex-wrap tw:items-center tw:gap-x-2.5 tw:gap-y-1.5">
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
      {bills.length > 0 && (
        <Disclosure
          label={`Missing payment account · ${bills.length} ${bills.length === 1 ? "bill" : "bills"}`}
        >
          <p className="tw:my-2">
            These payments are outside the projection until you assign a funding
            account.
          </p>
          <ul>
            {bills.map(({ id, name, owner, paymentMethod, upcoming }) => (
              <li
                key={id}
                className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-2 tw:border-t tw:py-2"
              >
                <div className="tw:min-w-0">
                  <strong className="tw:text-ink">{name}</strong>
                  <div>
                    {owner || "Owner unassigned"} · {paymentMethod}
                  </div>
                  {upcoming.map(({ date, amount }) => (
                    <div key={date}>
                      {dateText(date)} ·{" "}
                      <span className="pulse-money">{money(amount)}</span>
                    </div>
                  ))}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="compact"
                  aria-label={`Edit payment account for ${name}`}
                  onClick={() => {
                    setBillError("");
                    void editBill(id).catch((error: unknown) =>
                      setBillError(
                        error instanceof Error
                          ? error.message
                          : "Could not open the bill. Try again.",
                      ),
                    );
                  }}
                >
                  Edit payment account
                </Button>
              </li>
            ))}
          </ul>
          {billError && <p role="alert">{billError}</p>}
        </Disclosure>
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
  editBill,
}: Props) {
  const [details, setDetails] = useState<string[]>([]);
  const [date, setDate] = useState("");
  const detailsHost = useRef<HTMLDivElement>(null);
  const openDay = useCallback((selected: string) => {
    setDate(selected);
    setDetails(["Daily balances"]);
    requestAnimationFrame(() =>
      detailsHost.current
        ?.querySelector<HTMLElement>('[role="combobox"]')
        ?.focus(),
    );
  }, []);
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
      <ForecastStatus result={result} compare={compare} editBill={editBill} />
      <ForecastChart result={result} compare={compare} openDay={openDay} />
      <div className="cash-forecast-notes tw:border-0!">
        <div ref={detailsHost}>
          <ForecastDetails
            result={result}
            compare={compare}
            active={details}
            setActive={setDetails}
            date={date}
            setDate={setDate}
          />
        </div>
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
