import { createRoot } from "react-dom/client";
import { datedMoneyChart } from "../../components/charts/options";
import { Plot, SeriesKey } from "../../components/charts/presentation";
import { dateText, money } from "../../components/financial/format";

type Schedule = {
  owner: string;
  employer: string;
  nextDate: string;
  amount: number;
  basis: string;
  warning?: string;
};
export type Statement = {
  id: string;
  payDate: string;
  employer: string;
  person: string;
  transactionId?: string;
  current: { gross: number; net: number };
};
type Insights = { schedules: Schedule[]; statements: Statement[] };

function PayrollInsights({ schedules, statements }: Insights) {
  const next = schedules
    .filter((schedule) => schedule.nextDate && schedule.amount > 0)
    .sort((a, b) => a.nextDate.localeCompare(b.nextDate));
  const latestMatch = statements.find((statement) => statement.transactionId);
  const latest = latestMatch ?? statements[0];
  return (
    <div className="pulse-dashboard-ui tw:mb-4 tw:grid tw:gap-3 tw:sm:grid-cols-2">
      <section className="pulse-panel">
        <h3 className="pulse-heading">Next expected pay</h3>
        {next.length ? (
          <ul className="tw:m-0 tw:list-none tw:divide-y tw:divide-line tw:p-0">
            {next.map((schedule) => (
              <li
                key={JSON.stringify([schedule.owner, schedule.employer])}
                className="tw:grid tw:grid-cols-[minmax(0,1fr)_auto] tw:items-start tw:gap-2 tw:py-2"
              >
                <span className="tw:min-w-0 tw:wrap-anywhere">
                  <strong>{dateText(schedule.nextDate)}</strong>
                  <span className="tw:block tw:text-sm tw:text-subtle">
                    {schedule.employer} · {schedule.owner}
                  </span>
                  {schedule.warning && (
                    <small className="tw:text-(--finance-warning)">
                      {schedule.warning}
                    </small>
                  )}
                </span>
                <span className="tw:text-end">
                  <strong className="tw:block tw:text-lg tw:text-(--finance-income) tw:tabular-nums">
                    {money(schedule.amount)}
                  </strong>
                  <small className="tw:text-subtle">{schedule.basis}</small>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="tw:text-sm tw:text-subtle">
            No pay estimate for these filters.
          </p>
        )}
      </section>
      <section className="pulse-panel">
        <h3 className="pulse-heading">
          {latestMatch ? "Latest matched pay" : "Latest pay statement"}
        </h3>
        {latest ? (
          <div className="tw:grid tw:gap-1 tw:py-2">
            <strong className="tw:text-2xl tw:tabular-nums">
              {money(latest.current.net)}
            </strong>
            <span className="tw:text-sm">
              {dateText(latest.payDate)} · {latest.employer} · {latest.person}
            </span>
            {latest.transactionId ? (
              <a
                className="pulse-context-link"
                href={`/transactions/${encodeURIComponent(latest.transactionId)}`}
              >
                View posted deposit
              </a>
            ) : (
              <span className="tw:text-sm tw:text-subtle">
                Bank deposit not matched
              </span>
            )}
          </div>
        ) : (
          <p className="tw:text-sm tw:text-subtle">
            No reviewed statements for these filters.
          </p>
        )}
      </section>
    </div>
  );
}

function PayrollHistory({ statements }: Pick<Insights, "statements">) {
  if (statements.length < 2) return null;
  const rows = [...statements].reverse();
  return (
    <section className="pulse-dashboard-ui pulse-panel">
      <h3 className="pulse-heading">Gross and take-home pay</h3>
      <Plot
        title="Gross and take-home pay by statement"
        options={(palette) =>
          datedMoneyChart(
            [
              {
                label: "Take-home",
                colour: palette.income,
                points: rows.map(({ payDate, current }) => [
                  Date.parse(payDate),
                  current.net,
                ]),
              },
              {
                label: "Gross",
                colour: palette.accent,
                points: rows.map(({ payDate, current }) => [
                  Date.parse(payDate),
                  current.gross,
                ]),
              },
            ],
            palette,
          )
        }
      />
      <SeriesKey
        series={[
          { label: "Take-home", color: "var(--dash-income)" },
          { label: "Gross", color: "var(--dash-accent)" },
        ]}
      />
    </section>
  );
}

export function mountPayrollInsights(
  overview: HTMLElement,
  history: HTMLElement,
) {
  const overviewRoot = createRoot(overview);
  const historyRoot = createRoot(history);
  return (data?: Insights) => {
    overviewRoot.render(data ? <PayrollInsights {...data} /> : null);
    historyRoot.render(
      data ? <PayrollHistory statements={data.statements} /> : null,
    );
  };
}

export const loadDepositMatch = () => import("./deposit-match");

export const loadStatementEditor = () => import("./statement-editor");

export const loadStatementLists = () => import("./statement-lists");

export const loadPayrollOverview = () => import("./overview");
export const loadManualPayroll = () => import("./manual-intake");
