const { sections } = require("../../../../public/budget-expense-sections");
const { workspace } = require("../../../../lib/budget-workspace");
const { parentIdentity } = require("../../../../lib/category-identity");

const cents = (amount) => Math.round(amount * 100);
function sum(rows, key) {
  return rows.reduce((total, row) => total + cents(row[key]), 0) / 100;
}

function summarize(planned, available, actual) {
  return {
    planned,
    available,
    actual,
    remaining: (cents(available) - cents(actual)) / 100,
  };
}

function dashboardBudget(data, month, today) {
  const { catalog, families, flexPoolSummary, flexPools, totals } = workspace(
    data,
    month,
    today,
  );
  const identities = new Map(
    catalog.map((category) => [category.name, category]),
  );
  const expenseSections = sections(families).map((section) =>
    section.kind === "Flexible" && flexPoolSummary
      ? { ...section, ...flexPoolSummary }
      : section,
  );
  const parts = expenseSections.map(({ kind, planned, available, actual }) => ({
    kind,
    ...summarize(planned, available, actual),
  }));
  const fixed = parts.find((part) => part.kind === "Fixed");
  const other = parts.filter((part) => part.kind !== "Fixed");
  const hasFlexibleAllowance = (owner) =>
    flexPools.some((pool) => !pool.person || pool.person === owner);
  const cappedFamilies = new Set(
    families.filter((family) => family.parent).map((family) => family.key),
  );
  const scheduledBillCents = expenseSections.reduce(
    (total, { kind, families: fragments }) =>
      total +
      fragments.reduce((subtotal, family) => {
        if (
          cappedFamilies.has(family.originalKey) ||
          (kind === "Flexible" && hasFlexibleAllowance(family.person))
        ) {
          return subtotal;
        }
        return (
          subtotal +
          family.children
            .filter(
              (child) => child.estimated && child.source === "bill-schedule",
            )
            .reduce((amount, child) => amount + cents(child.planned), 0)
        );
      }, 0),
    0,
  );
  const categories = expenseSections.flatMap(({ kind, families: fragments }) =>
    fragments
      .filter(
        (family) =>
          family.planned || family.available || family.actual || family.capMeta,
      )
      .map((family) => ({
        id: family.key,
        name: family.group,
        identity: parentIdentity(family.group, data.categories || []),
        owner: family.person,
        kind,
        ...summarize(family.planned, family.available, family.actual),
        children: family.children.map((child) => ({
          name: child.category,
          identity: identities.get(child.category),
          actual: child.actual,
          planned: child.planned,
          scheduled: child.estimated && child.source === "bill-schedule",
          coverage: !child.unplanned
            ? "category"
            : cappedFamilies.has(family.originalKey)
              ? "group"
              : kind === "Flexible" && hasFlexibleAllowance(family.person)
                ? "allowance"
                : "unallocated",
        })),
      })),
  );
  const legacyRows = flexPoolSummary
    ? expenseSections.map((section) => ({
        ...section,
        key: section.kind,
        group: section.kind,
      }))
    : families.filter((family) => family.type === "expense");

  return {
    overall: summarize(
      totals.plannedExpenses,
      (cents(totals.plannedExpenses) +
        cents(sum(parts, "available")) -
        cents(sum(parts, "planned"))) /
        100,
      totals.actualExpenses,
    ),
    fixed,
    nonFixed: summarize(
      sum(other, "planned"),
      sum(other, "available"),
      sum(other, "actual"),
    ),
    other,
    categories,
    configuredAllocation:
      (cents(totals.plannedExpenses) - scheduledBillCents) / 100,
    scheduledBillAllocation: scheduledBillCents / 100,
    unallocatedSpending: totals.unplannedSpending,
    unappliedContributions: sum(
      (data.budgetContributions || []).filter(
        ({ date }) => date.startsWith(month) && date <= today,
      ),
      "amount",
    ),
    legacy: legacyRows.map((family) => ({
      id: family.key,
      category: family.group,
      planned: family.planned,
      available: family.available,
      spent: family.actual,
      remaining: family.remaining,
      person: family.person,
      monthlyLimit: family.available,
      over: family.actual > family.available,
    })),
  };
}

module.exports = { dashboardBudget };
