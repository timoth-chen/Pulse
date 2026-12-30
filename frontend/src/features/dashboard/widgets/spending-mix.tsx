import { mixChart } from "../../../components/charts/options";
import { Plot } from "../../../components/charts/presentation";
import { Empty } from "../../../components/financial/display";
import { CategoryGlyph } from "../../../components/financial/financial-identity";
import { money } from "../../../components/financial/format";
import type { DashboardReport } from "../types";
import { ActionLink, Panel, type Run } from "./widget-ui";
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
    <Panel
      id="spending"
      note={spendingMonth.label}
      action={
        spendingGroups.length > 5 ? (
          <ActionLink run={run} view="transactions">
            All transactions
          </ActionLink>
        ) : undefined
      }
    >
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
            {spendingGroups
              .slice(0, 5)
              .map(({ label, total, groupColor, groupEmoji }) => (
                <li key={label}>
                  <button
                    aria-label={`${label} · ${money(total)}`}
                    type="button"
                    onClick={() => open(label)}
                    className="tw:flex tw:items-center tw:gap-2 tw:w-full tw:min-h-10 tw:text-start tw:text-sm tw:border-0! tw:p-0! tw:bg-transparent! tw:shadow-none! tw:hover:text-primary tw:focus-visible:outline-2 tw:focus-visible:outline-primary"
                  >
                    <CategoryGlyph
                      color={groupColor}
                      resolvedEmoji={groupEmoji}
                    />
                    <span className="tw:flex-1 tw:min-w-0 tw:wrap-anywhere">
                      {label}
                    </span>
                    <span className="tw:text-right tw:whitespace-nowrap tw:tabular-nums">
                      <strong>{money(total)}</strong>
                      <small className="tw:block tw:text-subtle">
                        {total < 0
                          ? "Net refund"
                          : positiveCents
                            ? `${Math.round((total * 10000) / positiveCents)}%`
                            : "—"}
                      </small>
                    </span>
                  </button>
                </li>
              ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}
