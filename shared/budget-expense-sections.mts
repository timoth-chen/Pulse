const kinds = ["Fixed", "Flexible", "Non-monthly"] as const;

type PlanRow = {
  group?: string | null;
  planned?: number | null;
  actual?: number | null;
  carry?: number | null;
  unplanned?: boolean;
};

type ExpenseFamily = {
  key?: string;
  type: string;
  person?: string;
  group?: string;
  parent?: PlanRow | null;
  children?: Array<PlanRow & { category: string }>;
  planned?: number | null;
  carry?: number | null;
  unallocated?: number | null;
};

const round = (amount: number) =>
  Math.round((amount + Number.EPSILON) * 100) / 100;

export function sections<Family extends ExpenseFamily>(families: Family[]) {
  const expenses = families.filter(({ type }) => type === "expense");
  return kinds.map((kind) => {
    const fragments = expenses.flatMap((family) => {
      const parentKind = family.parent?.group || "Flexible";
      const hasCap = !!family.parent && parentKind === kind;
      const rows = family.children || [];
      const children = rows.filter((row) => (row.group || parentKind) === kind);
      const emptyFamily = kind === "Flexible" && !family.parent && !rows.length;
      if (!children.length && !hasCap && !emptyFamily) return [];

      const assigned = children.filter((row) => !row.unplanned);
      const unallocated = hasCap
        ? Math.max(0, Number(family.unallocated || 0))
        : 0;
      const planned = round(
        assigned.reduce((sum, row) => sum + Number(row.planned || 0), 0) +
          unallocated,
      );
      const actual = round(
        children.reduce((sum, row) => sum + Number(row.actual || 0), 0),
      );
      const carry = round(
        family.parent
          ? hasCap
            ? Number(family.carry || 0)
            : 0
          : assigned.reduce((sum, row) => sum + Number(row.carry || 0), 0),
      );
      const available = round(planned + carry);
      const key =
        family.key || [family.person, family.type, family.group].join("\0");
      return [
        {
          ...family,
          key: `${key}\0plan:${kind}`,
          originalKey: family.key,
          planSection: kind,
          allCategories: rows.map(({ category }) => category),
          children,
          parent: null,
          capMeta: hasCap
            ? {
                parent: family.parent,
                total: family.planned,
                group: family.group,
                person: family.person,
                type: family.type,
              }
            : null,
          planned,
          actual,
          carry,
          available,
          remaining: round(available - actual),
          unallocated,
          kind,
          hideEmpty: kind !== "Flexible" && !hasCap,
        },
      ];
    });

    const planned = round(
      fragments.reduce((sum, family) => sum + family.planned, 0),
    );
    const actual = round(
      fragments.reduce((sum, family) => sum + family.actual, 0),
    );
    const available = round(
      fragments.reduce((sum, family) => sum + family.available, 0),
    );
    return {
      kind,
      families: fragments,
      planned,
      actual,
      available,
      remaining: round(available - actual),
    };
  });
}
