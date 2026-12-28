import { Plot, ValuesTable } from "../../../components/charts/presentation";
import {
  Disclosure,
  Empty,
  LedgerRow,
} from "../../../components/financial/display";
import { CategoryGlyph } from "../../../components/financial/financial-identity";
import { dateText, money } from "../../../components/financial/format";
import { flowChart } from "../charts/options";
import type { DashboardReport, WidgetId } from "../types";
import { BudgetWidget } from "./budget";
import { SpendingMix } from "./spending-mix";
import { Overview, Worth } from "./summaries";
import { Outlook, Trend } from "./trends";
import { Panel, type Run } from "./widget-ui";
export function ReportWidget({
  id,
  report,
  compact,
  run,
  grouping,
  setGrouping,
  setBudgetMonth,
  setWorthPeriod,
  setWorthAccount,
  worthPending,
}: {
  id: WidgetId;
  report: DashboardReport;
  compact: boolean;
  run: Run;
  grouping: string;
  setGrouping: (grouping: string) => void;
  setBudgetMonth: (month: string) => void;
  setWorthPeriod: (period: string) => void;
  setWorthAccount: (account: string) => void;
  worthPending: boolean;
}) {
  switch (id) {
    case "overview":
      return <Overview report={report} />;
    case "networth":
      if (worthPending)
        return (
          <Panel id="networth">
            <p role="status">Loading account balances…</p>
          </Panel>
        );
      return (
        <Worth
          report={report}
          compact={compact}
          run={run}
          setPeriod={setWorthPeriod}
          setAccount={setWorthAccount}
        />
      );
    case "outlook":
      return <Outlook report={report} run={run} />;
    case "trend":
      return (
        <Trend
          report={report}
          compact={compact}
          grouping={grouping}
          setGrouping={setGrouping}
        />
      );
    case "spending":
      return <SpendingMix report={report} run={run} />;
    case "budgets":
      return (
        <BudgetWidget
          report={report}
          compact={compact}
          run={run}
          setMonth={setBudgetMonth}
        />
      );
    case "largest":
      return (
        <Panel id={id} note={report.period.label}>
          {report.largest.length ? (
            <ul>
              {report.largest.slice(0, compact ? 3 : 5).map((t) => (
                <LedgerRow
                  key={t.id}
                  name={t.merchant}
                  icon={<CategoryGlyph {...t.categoryIdentity} />}
                  value={money(t.amount)}
                  detail={`${t.category} · ${dateText(t.date)}`}
                  open={() => run({ type: "transaction", id: t.id })}
                />
              ))}
            </ul>
          ) : (
            <Empty>No expenses in this period.</Empty>
          )}
        </Panel>
      );
    case "breakdown": {
      const income = new Map(
        report.incomeByPerson.map(({ label, total }) => [label, total]),
      );
      const spending = new Map(
        report.spendingByPerson.map(({ label, total }) => [label, total]),
      );
      const people = [...new Set([...income.keys(), ...spending.keys()])];
      return (
        <Panel id={id} note={report.period.label}>
          {people.length ? (
            <ValuesTable
              columns={["Person", "Income", "Spending"]}
              rows={people.map((name) => [
                name,
                money(income.get(name) ?? 0),
                money(spending.get(name) ?? 0),
              ])}
            />
          ) : (
            <Empty>No income or spending by person.</Empty>
          )}
          {report.byAccount.length > 0 && (
            <Disclosure label="Transaction volume by account">
              <ValuesTable
                columns={["Account", "Volume"]}
                rows={report.byAccount.map((row) => [
                  row.label,
                  money(row.total),
                ])}
              />
            </Disclosure>
          )}
        </Panel>
      );
    }
    case "flow":
      return (
        <Panel id={id} note={report.period.label}>
          {report.sankey.destinations.length ? (
            <>
              <Plot
                title="Flow from income sources to spending and savings"
                options={(palette) => flowChart(report.sankey, palette)}
              />
              <Disclosure label="Sources and destinations">
                <ValuesTable
                  columns={["Source", "Amount"]}
                  rows={[
                    ...report.sankey.sources.map((row) => [
                      row.label,
                      money(row.total),
                    ]),
                    ...(report.sankey.deficit > 0
                      ? [["Deficit", money(report.sankey.deficit)]]
                      : []),
                  ]}
                />
                <ValuesTable
                  columns={["Destination", "Amount"]}
                  rows={report.sankey.destinations.map((row) => [
                    row.label,
                    money(row.total),
                  ])}
                />
              </Disclosure>
            </>
          ) : (
            <Empty>No income or spending flow in this period.</Empty>
          )}
        </Panel>
      );
    default:
      return null;
  }
}
