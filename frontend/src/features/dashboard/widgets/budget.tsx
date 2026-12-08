import { money, monthText } from "../reporting/format";
import type { BudgetAmounts, DashboardReport } from "../types";
import {
  ActionLink,
  DisclosedRows,
  Disclosure,
  Empty,
  LedgerRow,
  Panel,
  type Run,
} from "./widget-ui";

const wholePercent = new Intl.NumberFormat("en-CA", {
  maximumFractionDigits: 0,
});

function BudgetProgress({
  label,
  figures,
  overall = false,
  detail,
}: {
  label: string;
  figures: BudgetAmounts;
  overall?: boolean;
  detail?: string;
}) {
  const { planned, available, actual, remaining } = figures;
  const over = remaining < 0;
  const percent = available > 0 ? Math.round((actual / available) * 100) : null;
  return (
    <section className="pulse-budget-progress" data-overall={overall}>
      <div className="pulse-budget-heading">
        <div>
          <h3>{label}</h3>
          {detail && <p className="tw:text-xs tw:text-subtle">{detail}</p>}
        </div>
        <p className={over ? "tw:text-negative" : undefined}>
          <strong className="pulse-money">{money(Math.abs(remaining))}</strong>{" "}
          <span>{over ? "over budget" : "remaining"}</span>
        </p>
      </div>
      {percent !== null && (
        <progress
          className="pulse-progress"
          data-over={over}
          max={100}
          value={Math.min(100, Math.max(0, percent))}
          aria-label={`${label} progress`}
          aria-valuetext={`${wholePercent.format(percent)}% used, ${money(actual)} spent of ${money(available)} available`}
        />
      )}
      <dl className="pulse-budget-values">
        <div>
          <dt>Planned</dt>
          <dd className="pulse-money">{money(planned)}</dd>
        </div>
        <div>
          <dt>Spent</dt>
          <dd className="pulse-money">{money(actual)}</dd>
        </div>
        {available !== planned && (
          <div>
            <dt>With rollover</dt>
            <dd className="pulse-money">{money(available)}</dd>
          </div>
        )}
      </dl>
    </section>
  );
}

const coverageLabels = {
  category: "Category allocation",
  group: "Group budget",
  allowance: "Flexible allowance",
  unallocated: "Unallocated spending",
};

export function BudgetWidget({
  report,
  compact,
  run,
}: {
  report: DashboardReport;
  compact: boolean;
  run: Run;
}) {
  const {
    overall,
    fixed,
    other,
    categories,
    unallocatedSpending,
    configuredAllocation,
    scheduledBillAllocation,
  } = report.budgetSummary;
  return (
    <Panel
      id="budgets"
      note={monthText(report.budgetMonth)}
      action={
        <ActionLink run={run} view="budgets">
          Budget
        </ActionLink>
      }
    >
      <BudgetProgress label="Overall budget" figures={overall} overall />
      {scheduledBillAllocation > 0 && (
        <p className="pulse-budget-unallocated">
          <span className="pulse-money">{money(configuredAllocation)}</span>{" "}
          configured
          {" · "}
          <span className="pulse-money">{money(scheduledBillAllocation)}</span>{" "}
          from scheduled bills
        </p>
      )}
      <div className="pulse-budget-groups">
        <BudgetProgress label="Fixed expenses" figures={fixed} />
        {other
          .filter(
            (group) =>
              group.kind === "Flexible" ||
              group.planned ||
              group.available ||
              group.actual,
          )
          .map((group) => (
            <BudgetProgress
              key={group.kind}
              label={
                group.kind === "Flexible"
                  ? "Flexible expenses"
                  : "Non-monthly expenses"
              }
              figures={group}
            />
          ))}
      </div>
      {unallocatedSpending !== 0 && (
        <p className="pulse-budget-unallocated">
          <span className="pulse-money">{money(unallocatedSpending)}</span>{" "}
          unallocated, included in total spent
        </p>
      )}
      {categories.length ? (
        <Disclosure
          label={`Spending by category · ${categories.length} ${categories.length === 1 ? "group" : "groups"}`}
        >
          <DisclosedRows
            rows={categories}
            visibleCount={compact ? 3 : 5}
            label="category groups"
            singular="category group"
            render={(category) => (
              <li key={category.id} className="pulse-budget-category">
                <BudgetProgress
                  label={category.name}
                  figures={category}
                  detail={`${category.kind} · ${category.owner || "Shared"}`}
                />
                {!!category.children.length && (
                  <Disclosure
                    label={`${category.children.length} ${category.children.length === 1 ? "subcategory" : "subcategories"}`}
                  >
                    <ul>
                      {category.children.map((child) => (
                        <LedgerRow
                          key={child.name}
                          name={child.name}
                          detail={
                            child.planned
                              ? `${money(child.planned)} ${child.scheduled ? "from scheduled bills" : "allocated"}`
                              : coverageLabels[child.coverage]
                          }
                          value={money(child.actual)}
                        />
                      ))}
                    </ul>
                  </Disclosure>
                )}
              </li>
            )}
          />
        </Disclosure>
      ) : (
        <Empty>No expense activity or allocations for this month.</Empty>
      )}
    </Panel>
  );
}
