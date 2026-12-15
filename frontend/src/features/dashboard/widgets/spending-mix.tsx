import { CategoryGlyph } from "../../../components/ui/financial-identity";
import { mixChart } from "../charts/options";
import { Plot } from "../charts/presentation";
import { money } from "../reporting/format";
import type { DashboardReport } from "../types";
import { Empty, LedgerRow, Panel, type Run } from "./widget-ui";
export function SpendingMix({
  report,
  run,
}: {
  report: DashboardReport;
  run: Run;
}) {
  const { spendingGroups, spendingMonth } = report;
  const categories = [
    "Financial",
    "Food & drink",
    "Health & wellbeing",
    "Home",
    "Learning & work",
    "Lifestyle",
    "Other",
    "Shopping",
    "Transport",
  ];
  const indexFor = (label: string) => {
    const index = categories.indexOf(label);
    if (index >= 0) return index;
    const hash = [...label].reduce(
      (value, char) => Math.imul(value ^ char.charCodeAt(0), 16777619),
      2166136261,
    );
    return (hash >>> 0) % 10;
  };
  const positiveCents = spendingGroups.reduce(
    (sum, group) => sum + Math.max(0, Math.round(group.total * 100)),
    0,
  );
  const open = (label: string) =>
    run({
      type: "category",
      label,
      from: spendingMonth.start,
      to: spendingMonth.end,
    });
  return (
    <Panel id="spending" note={spendingMonth.label}>
      {spendingGroups.length === 0 ? (
        <Empty>No spending in this period.</Empty>
      ) : (
        <div className="pulse-mix tw:grid tw:items-start tw:gap-4">
          {spendingGroups.some((group) => group.total > 0) && (
            <Plot
              title="Spending mix by category"
              options={(palette) => mixChart(spendingGroups, indexFor, palette)}
              onSelect={open}
            />
          )}
          <ul aria-label="Categories">
            {spendingGroups.map(
              ({ label, total, groupColor, groupIcon, defaultGroupIcon }) => (
                <LedgerRow
                  key={label}
                  name={label}
                  detail={total < 0 ? "Net refund" : undefined}
                  value={money(total)}
                  valueDetail={
                    total > 0 && (
                      <>
                        {Math.round((total * 10_000) / positiveCents)}%
                        <span className="tw:sr-only">
                          {" "}
                          of positive spending
                        </span>
                      </>
                    )
                  }
                  icon={
                    <CategoryGlyph
                      color={groupColor}
                      iconName={groupIcon}
                      defaultGroupIcon={defaultGroupIcon}
                    />
                  }
                  open={() => open(label)}
                />
              ),
            )}
          </ul>
        </div>
      )}
    </Panel>
  );
}
