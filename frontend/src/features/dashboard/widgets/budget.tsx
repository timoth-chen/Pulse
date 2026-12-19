import {
  DisclosedRows,
  Disclosure,
  Empty,
  LedgerRow,
} from "../../../components/financial/display";
import { CategoryGlyph } from "../../../components/financial/financial-identity";
import { FinancialMonth } from "../../../components/financial/financial-month";
import { money, today } from "../../../components/financial/format";
import type { BudgetAmounts, DashboardReport } from "../types";
import { ActionLink, Panel, type Run } from "./widget-ui";

const wholePercent = new Intl.NumberFormat("en-CA", {
  maximumFractionDigits: 0,
});

function BudgetProgress({
  label,
  figures,
  overall = false,
  detail,
  tone,
  icon,
}: {
  label: string;
  figures: BudgetAmounts;
  overall?: boolean;
  detail?: string;
  tone: "overall" | "fixed" | "flexible" | "non-monthly";
  icon?: React.ReactNode;
}) {
  const { planned, available, actual, remaining } = figures;
  const over = remaining < 0;
  const netCredit = actual < 0;
  const percent = available > 0 ? Math.round((actual / available) * 100) : null;
  return (
    <section className="pulse-budget-progress" data-overall={overall}>
      <div className="pulse-budget-heading">
        <div>
          <h3
            className={icon ? "tw:flex tw:items-center tw:gap-1.5" : undefined}
          >
            {icon}
            {label}
          </h3>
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
          data-tone={tone}
          max={100}
          value={Math.min(100, Math.max(0, percent))}
          aria-label={`${label} progress`}
          aria-valuetext={
            netCredit
              ? `0% used, ${money(-actual)} net spending credit of ${money(available)} available`
              : `${wholePercent.format(percent)}% used, ${money(actual)} spent of ${money(available)} available`
          }
        />
      )}
      <dl className="pulse-budget-values">
        <div>
          <dt>Planned</dt>
          <dd className="pulse-money">{money(planned)}</dd>
        </div>
        <div>
          <dt>{netCredit ? "Net spending credit" : "Spent"}</dt>
          <dd className="pulse-money">{money(netCredit ? -actual : actual)}</dd>
        </div>
        {available !== planned && (
          <div>
            <dt>With rollover</dt>
            <dd className="pulse-money">{money(available)}</dd>
          </div>
        )}
      </dl>
      {netCredit && (
        <p className="tw:text-subtle">Recorded credits exceeded spending.</p>
      )}
      {percent === null && (
        <p className="tw:text-subtle">No spending allocation.</p>
      )}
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
  setMonth,
}: {
  report: DashboardReport;
  compact: boolean;
  run: Run;
  setMonth: (month: string) => void;
}) {
  const {
    overall,
    fixed,
    other,
    categories,
    unallocatedSpending,
    unappliedContributions,
    configuredAllocation,
    scheduledBillAllocation,
  } = report.budgetSummary;
  const income = report.budgetIncome;
  return (
    <Panel
      id="budgets"
      action={
        <div className="pulse-widget-actions">
          <FinancialMonth
            label="Budget month"
            value={report.budgetMonth}
            onChange={setMonth}
          />
          <ActionLink run={run} view="budgets">
            Budget Workspace
          </ActionLink>
        </div>
      }
    >
      <section className="pulse-budget-income">
        <h3>Income received</h3>
        <p>
          <strong className="pulse-money">{money(income.actual)}</strong>
          {income.expected !== null && (
            <>
              {" "}
              of <span className="pulse-money">{money(income.expected)}</span>{" "}
              expected
            </>
          )}
        </p>
        {income.expected !== null && income.expected > 0 && (
          <progress
            className="pulse-progress"
            aria-label="Monthly income progress"
            data-tone="income"
            value={Math.min(Math.max(0, income.actual), income.expected)}
            max={income.expected}
          />
        )}
        {income.remaining !== null ? (
          <p>
            <span className="pulse-money">{money(income.remaining)}</span>{" "}
            expected to arrive
          </p>
        ) : (
          <p className="tw:text-subtle">
            {report.budgetMonth === today().slice(0, 7)
              ? "Expected income unavailable for this scope"
              : "Historical income plan unavailable"}
          </p>
        )}
        <dl className="pulse-budget-values">
          {income.plannedSurplus !== null && (
            <div>
              <dt>
                Planned monthly{" "}
                {income.plannedSurplus < 0 ? "deficit" : "surplus"}
              </dt>
              <dd className="pulse-money">
                {money(Math.abs(income.plannedSurplus))}
              </dd>
            </div>
          )}
          <div>
            <dt>Actual net cash flow</dt>
            <dd className="pulse-money">{money(income.actualNet)}</dd>
          </div>
        </dl>
      </section>
      {report.budgetMonth !== today().slice(0, 7) && (
        <p className="tw:text-xs tw:text-subtle">
          Historical spending plan reconstructed from saved Budget Workspace
          rules.
        </p>
      )}
      <BudgetProgress
        label="Overall budget"
        figures={overall}
        tone="overall"
        overall
      />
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
        <BudgetProgress label="Fixed expenses" figures={fixed} tone="fixed" />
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
              tone={group.kind === "Flexible" ? "flexible" : "non-monthly"}
            />
          ))}
      </div>
      {!!unappliedContributions && (
        <p className="pulse-budget-unallocated">
          <span className="pulse-money">{money(unappliedContributions)}</span>{" "}
          in unapplied shared contributions
        </p>
      )}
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
                  icon={
                    category.identity && (
                      <CategoryGlyph
                        color={category.identity.groupColor}
                        resolvedEmoji={category.identity.groupEmoji}
                      />
                    )
                  }
                  tone={
                    category.kind === "Fixed"
                      ? "fixed"
                      : category.kind === "Flexible"
                        ? "flexible"
                        : "non-monthly"
                  }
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
                          icon={
                            child.identity && (
                              <CategoryGlyph {...child.identity} />
                            )
                          }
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
