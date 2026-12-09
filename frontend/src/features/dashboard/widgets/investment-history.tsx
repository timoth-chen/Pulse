import { useState } from "react";
import { valueHistoryChart } from "../charts/options";
import { Plot, ValuesTable } from "../charts/presentation";
import { dateText, money } from "../reporting/format";
import { useInvestmentHistory } from "../reporting/queries";
import { Disclosure, Empty } from "./widget-ui";

export function InvestmentHistory({
  profile,
  owner,
}: {
  profile: string;
  owner: string;
}) {
  const [period, setPeriod] = useState("3m");
  const values = useInvestmentHistory(profile, owner, period);
  return (
    <>
      <label className="pulse-widget-period">
        Portfolio history
        <select
          className="pulse-field"
          value={period}
          onChange={(event) => setPeriod(event.target.value)}
        >
          {Object.entries({
            "1m": "1M",
            "3m": "3M",
            "6m": "6M",
            ytd: "YTD",
            "1y": "1Y",
            all: "All",
          }).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {values.isPending && <p role="status">Loading recorded values…</p>}
      {values.isError && <p role="alert">{values.error.message}</p>}
      {values.data &&
        (values.data.history.length < 2 ? (
          <Empty>More recorded balances are needed for a trend.</Empty>
        ) : (
          <>
            <p className="tw:text-xs tw:text-subtle">
              Recorded portfolio value includes cash flows and coverage changes.
            </p>
            {!!(values.data.coverage.added || values.data.coverage.removed) && (
              <p className="tw:text-xs tw:text-subtle">
                Account coverage changed during this period.
              </p>
            )}
            <Plot
              title="Recorded portfolio value"
              options={(palette) =>
                valueHistoryChart(
                  values.data.history,
                  "Portfolio value",
                  palette,
                )
              }
            />
            <Disclosure label="Recorded portfolio values by date">
              <ValuesTable
                columns={["Date", "Portfolio value"]}
                rows={values.data.history.map(({ date, value }) => [
                  dateText(date),
                  money(value),
                ])}
              />
            </Disclosure>
          </>
        ))}
    </>
  );
}
