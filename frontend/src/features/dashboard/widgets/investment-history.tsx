import { useState } from "react";
import { valueHistoryChart } from "../../../components/charts/options";
import { Plot, ValuesTable } from "../../../components/charts/presentation";
import { Disclosure, Empty } from "../../../components/financial/display";
import { dateText, money } from "../../../components/financial/format";
import { FieldSelect } from "../../../components/ui/select";
import { useInvestmentHistory } from "../reporting/queries";
import { historyPeriods } from "./summaries";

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
      <div className="pulse-widget-period">
        <span aria-hidden>Portfolio history</span>
        <FieldSelect
          label="Portfolio history"
          compact
          options={historyPeriods}
          value={period}
          onChange={setPeriod}
        />
      </div>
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
