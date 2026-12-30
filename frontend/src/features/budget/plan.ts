import { sections } from "../../../../shared/budget-expense-sections.mjs";
import { money } from "../../components/financial/format";
import type { Plan, Row } from "./category-rows";
import { describe } from "./progress-model.mjs";
import type { BudgetCategory } from "./quick-allocation";
import type { BudgetSummary } from "./workspace";

type SharedCap = {
  id: string;
  person: string;
  amount: number;
  rollover: boolean;
};

export type BudgetEntry = {
  category: string;
  person?: string;
  amount: number;
  targetType: "pool" | "parent" | "category";
  budgetType: string;
  group: string;
  ids?: string[];
  planSection?: string;
  rollover?: boolean;
  sharedCap?: SharedCap;
  householdAmount?: boolean;
  unplanned?: boolean;
};

export type RowIdentity = Pick<
  BudgetEntry,
  "category" | "person" | "budgetType" | "group"
>;

type Totals = {
  planned: number;
  actual: number;
  available: number;
  remaining: number;
};
type SourceRow = Partial<Totals> & {
  category: string;
  group?: string;
  person?: string;
  carry?: number;
  ids?: string[];
  rollover?: boolean;
  estimated?: boolean;
  estimateLabel?: string;
  unplanned?: boolean;
  sharedCap?: SharedCap;
};

type Family = Totals & {
  key: string;
  type: string;
  person: string;
  group: string;
  kind: string;
  children: SourceRow[];
  parent?: SourceRow | null;
  carry: number;
  unallocated: number;
  originalKey?: string;
  planSection?: string;
  allCategories?: string[];
  capMeta?: unknown;
  hideEmpty?: boolean;
};

type Pool = Totals & {
  person?: string;
  ids?: string[];
  allocated: number;
  unallocatedSpent: number;
};
type SharedBill = {
  id: string;
  name: string;
  category: string;
  group: string;
  shared: boolean;
  shares: Record<string, number>;
  amount: number;
  funding?: { paid: number; charged: number; overpaid: number };
  utility?: {
    due: string;
    expected: number;
    billed?: number;
    paid?: number;
    outstanding?: number;
    partial?: boolean;
    awaitingMatch?: boolean;
  };
  postedShare?: {
    payer: string;
    charged: number;
    shares: Record<string, number>;
    received: number;
    outstanding: number;
  };
};

export type BudgetSnapshot = BudgetSummary & {
  catalog: BudgetCategory[];
  order: string[];
  families: Family[];
  flexPools?: Pool[];
  flexPoolSummary?: Pool;
  sharedBills: SharedBill[];
  cardShares?: Record<string, { own: number; unreimbursed: number }>;
};

const rank = (kind = "") =>
  ({ Fixed: 0, Mixed: 1, Flexible: 2, "Non-monthly": 3 })[kind] ?? 2;
const totalFields = [
  "actual",
  "planned",
  "available",
  "carry",
  "remaining",
] as const;
const emptyAmounts = {
  actual: 0,
  planned: 0,
  available: 0,
  carry: 0,
  remaining: 0,
};
const add = (a: number, b = 0) => Math.round((a + Number(b || 0)) * 100) / 100;

function familyOrder(families: Family[], order: string[]) {
  const positions = new Map(order.map((key, index) => [key, index]));
  const position = (family: Family) =>
    positions.get(family.key) ??
    positions.get(family.originalKey ?? "") ??
    10000;
  return [...families].sort(
    (a, b) =>
      rank(a.parent?.group || a.kind) - rank(b.parent?.group || b.kind) ||
      position(a) - position(b) ||
      a.group.localeCompare(b.group) ||
      a.person.localeCompare(b.person),
  );
}

export function orderRows(data: BudgetSnapshot) {
  return [
    ...familyOrder(
      data.families.filter((family) => family.type === "income"),
      data.order,
    ),
    ...sections(data.families).flatMap((section) =>
      familyOrder(section.families, data.order),
    ),
  ].map((row) => {
    const kind = row.parent?.group || row.kind;
    return {
      key: row.key,
      name: row.group,
      person: row.person,
      kind,
      section: `${row.type}:${rank(kind)}`,
    };
  });
}

// Household totals merge uncapped groups and keep each parent cap editable at its source.
function combined(families: Family[]) {
  const groups = new Map<string, Family>();
  const capped: Family[] = [];
  for (const family of families) {
    if (family.parent) {
      capped.push(family);
      continue;
    }
    const key = `${family.type}\0${family.group}`;
    let merged = groups.get(key);
    if (!merged) {
      merged = {
        ...family,
        ...emptyAmounts,
        key: `combined\0${key}`,
        person: "",
        children: [],
        unallocated: 0,
      };
      groups.set(key, merged);
    }
    for (const field of totalFields)
      merged[field] = add(merged[field], family[field]);
    merged.unallocated = add(merged.unallocated, family.unallocated);
    for (const child of family.children) {
      let row = merged.children.find(
        ({ category, group }) =>
          category === child.category && group === child.group,
      );
      if (!row) {
        row = { ...child, ...emptyAmounts, person: "", ids: [] };
        merged.children.push(row);
      }
      for (const field of totalFields)
        row[field] = add(row[field] ?? 0, child[field]);
      row.ids?.push(...(child.ids || []));
      row.unplanned = row.unplanned && child.unplanned;
    }
  }
  return [...groups.values(), ...capped];
}

export function sameRow(a: RowIdentity, b: RowIdentity) {
  return (
    a.category === b.category &&
    a.person === b.person &&
    a.budgetType === b.budgetType &&
    a.group === b.group
  );
}

export function sharedCapEntry(row: BudgetEntry): BudgetEntry {
  const cap = row.sharedCap;
  return cap
    ? {
        ...row,
        person: cap.person,
        amount: cap.amount,
        rollover: cap.rollover,
        ids: [cap.id],
        householdAmount: true,
      }
    : row;
}

export function ownerForAllocation(owner: string, person: string) {
  return owner === "__joint__" ? "Household / Joint" : person;
}

export function planEntries(
  data: BudgetSnapshot,
  row: BudgetEntry,
  owner: string,
  person: string,
  people: string[],
) {
  if (row.sharedCap) return [sharedCapEntry(row)];
  if (row.targetType === "pool") {
    const owners =
      !owner && !data.flexPools?.some((pool) => !pool.person) && people.length
        ? people
        : [ownerForAllocation(owner, person)];
    return owners.map((name) => {
      const pool = data.flexPools?.find(({ person }) => person === name);
      return {
        ...row,
        person: name,
        amount: pool?.planned ?? 0,
        ids: pool?.ids || [],
      };
    });
  }
  if (owner || row.person || row.targetType !== "category") return [row];
  const entries = data.families.flatMap((family) =>
    family.children
      .filter(
        (child) =>
          child.category === row.category &&
          child.group === row.group &&
          (!child.unplanned || child.actual),
      )
      .map((child) => ({
        ...row,
        person: family.person,
        amount: child.planned ?? 0,
        ids: child.ids || [],
        unplanned: child.unplanned,
      })),
  );
  const planned = entries.filter(({ unplanned }) => !unplanned);
  const eligible = planned.length ? planned : entries;
  const owners = eligible.filter(
    (entry, index) =>
      eligible.findIndex(({ person }) => person === entry.person) === index,
  );
  return owners.length ? owners : [row];
}

export function billsForRow(
  data: BudgetSnapshot,
  category: string,
  person: string,
  kind: string,
) {
  return data.sharedBills.filter((bill) => {
    if (bill.category !== category) return false;
    const fixed =
      bill.group === "Flexible" &&
      data.families.some(
        (family) =>
          (!person || !family.person || family.person === person) &&
          family.children.some(
            (child) =>
              child.category === category &&
              child.group === "Fixed" &&
              (child.ids?.length || child.sharedCap),
          ),
      );
    return kind === (fixed ? "Fixed" : bill.group);
  });
}

function actualTone(actual: number, available: number, income: boolean) {
  if (income) return actual > 0 ? "amount-pos" : actual < 0 ? "amount-neg" : "";
  if (actual < 0) return "amount-pos";
  return available > 0 && Math.round(actual * 100) > Math.round(available * 100)
    ? "amount-neg"
    : "";
}

function fundingNote({ name, funding }: SharedBill) {
  if (!funding) return [];
  const unapplied = funding.overpaid
    ? ` · ${money(funding.overpaid)} unapplied`
    : "";
  return [
    `${name} · ${money(funding.paid)} contributed · ${money(funding.charged)} charged${unapplied}`,
  ];
}

function billShare(
  bill: SharedBill,
  person: string,
  owners: string[],
  evidence?: { own: number; unreimbursed: number },
) {
  const shares = Object.entries(bill.shares);
  const names = [...new Set([...Object.keys(bill.shares), ...owners])];
  const rate =
    person && bill.shares[person] != null
      ? `${bill.shares[person]}%`
      : shares.map(([, percent]) => `${percent}%`).join(" / ");
  const pending = evidence?.unreimbursed
    ? ` · ${money(evidence.unreimbursed)} awaiting repayment`
    : "";
  return {
    id: bill.id,
    label: `Edit split for ${bill.name}: ${rate}`,
    description: `${bill.name} · ${shares.map(([name, percent]) => `${name} ${percent}%`).join(", ")}`,
    rate,
    amount: bill.amount,
    people: names.map((name) => ({ name, value: bill.shares[name] ?? 0 })),
    previous: bill.shares,
    evidence: evidence
      ? `Your card share ${money(evidence.own)}${pending}`
      : "",
  };
}

export function modelPlan(
  data: BudgetSnapshot,
  options: {
    owner: string;
    profile: string;
    person: string;
    people: string[];
    showEmpty: boolean;
    hidden: RowIdentity[];
    collapsed: Set<string>;
    openSections: Record<string, boolean>;
  },
): Pick<Plan, "income" | "sections" | "catalogue" | "canRestoreIncome"> {
  const { owner, person, people, hidden, showEmpty, collapsed, openSections } =
    options;
  const source = person ? [...data.families] : combined(data.families);
  if (showEmpty) {
    for (const { group, type } of data.catalog) {
      if (
        type !== "transfer" &&
        !source.some(
          (row) =>
            row.group === group && row.type === type && row.person === person,
        )
      )
        source.push({
          ...emptyAmounts,
          key: JSON.stringify([group, type, person]),
          group,
          type,
          person,
          children: [],
          kind: "Flexible",
          unallocated: 0,
        });
    }
  }

  function rowFor(
    row: SourceRow,
    family: Family,
    parent = false,
  ): Row | undefined {
    const category = parent ? family.group : row.category;
    const actual = parent ? family.actual : row.actual || 0;
    const planned = parent ? family.planned : row.planned || 0;
    const available = parent ? family.available : (row.available ?? planned);
    const income = family.type === "income";
    const remaining = income
      ? parent
        ? family.remaining
        : (row.remaining ?? Math.max(0, available - actual))
      : available - actual;
    const kind = parent
      ? family.parent?.group ||
        (family.kind === "Mixed" ? "Flexible" : family.kind)
      : row.group || family.parent?.group || "Flexible";
    const entry: BudgetEntry = {
      category,
      planSection: family.planSection,
      targetType: parent ? "parent" : "category",
      budgetType: family.type,
      person: family.person,
      amount: planned,
      group: kind,
      rollover: parent ? family.parent?.rollover : row.rollover,
      ids: (parent ? family.parent?.ids : row.ids) || [],
      sharedCap: row.sharedCap,
    };
    if (hidden.some((saved) => sameRow(saved, entry))) return;
    const pool =
      (!family.person && !person && data.flexPoolSummary) ||
      data.flexPools?.find((item) => !item.person) ||
      data.flexPools?.find((item) => item.person === family.person);
    const pooled = !income && kind === "Flexible" && !!pool && planned === 0;
    const bills = parent
      ? []
      : billsForRow(data, category, family.person, kind);
    const credits =
      parent || income || actual >= 0
        ? []
        : data.sharedBills.filter(
            (bill) => bill.shared && bill.category === category,
          );
    return {
      category,
      key: encodeURIComponent(JSON.stringify(entry)),
      entry,
      parent,
      income,
      kind,
      planned,
      actual,
      remaining,
      pooled,
      usesParent:
        !parent && !!row.unplanned && !!(family.parent || family.capMeta),
      actualTone: actualTone(actual, pooled ? 0 : available, income),
      progress: describe(actual, available, family.type),
      estimate: row.estimated
        ? row.estimateLabel || "Estimate from scheduled bills or payroll"
        : undefined,
      reviewCredit: credits.length === 1 ? credits[0].id : undefined,
      funding: bills.flatMap((bill) => {
        const posted = bill.postedShare;
        return [
          ...fundingNote(bill),
          ...(posted
            ? [
                `${posted.payer} paid ${money(posted.charged)} · ${Object.entries(
                  posted.shares,
                )
                  .map(([name, value]) => `${name} ${money(value)}`)
                  .join(
                    " · ",
                  )} · Received ${money(posted.received)} · Outstanding ${money(posted.outstanding)}`,
              ]
            : []),
        ];
      }),
      utilities: bills.flatMap((bill) =>
        bill.utility ? [{ ...bill.utility, id: bill.id, name: bill.name }] : [],
      ),
      shares: bills
        .filter(({ shared }) => shared)
        .map((bill) =>
          billShare(bill, family.person, people, data.cardShares?.[bill.id]),
        ),
    };
  }

  function familyFor(family: Family) {
    const children = family.children
      .filter((row) => row.planned || row.actual || !row.unplanned)
      .sort(
        (a, b) =>
          rank(a.group) - rank(b.group) || a.category.localeCompare(b.category),
      );
    const original = family.capMeta
      ? data.families.find(({ key }) => key === family.originalKey)
      : family;
    const parent = original?.parent
      ? rowFor(original.parent, original, true)
      : undefined;
    const empty = family.hideEmpty
      ? []
      : data.catalog.filter(
          (row) =>
            row.group === family.group &&
            row.type === family.type &&
            !children.some(({ category }) => category === row.name) &&
            !family.allCategories?.includes(row.name),
        );
    const key = JSON.stringify([options.profile, owner, family.key]);
    const context =
      parent && original?.unallocated
        ? [
            `${money(original.unallocated)} planned for other ${family.group.toLowerCase()} · ${money(original.unallocated - original.children.filter(({ unplanned }) => unplanned).reduce((total, child) => total + Number(child.actual || 0), 0))} remaining`,
          ]
        : [];
    return {
      key,
      title: `${family.group} group`,
      name: family.group,
      person: family.person,
      planned: family.planned,
      actual: family.actual,
      transactions: {
        category: family.group,
        targetType: "parent",
        person: family.person,
        ...(family.planSection
          ? {
              categories: family.children.map(({ category }) => category),
              planSection: family.planSection,
            }
          : {}),
      },
      open: !!(family.planned || family.actual) && !collapsed.has(key),
      rows: [parent, ...children.map((row) => rowFor(row, family))].filter(
        (row) => row !== undefined,
      ),
      empty: empty
        .map(({ name }) =>
          rowFor(
            {
              category: name,
              planned: 0,
              actual: 0,
              group: family.planSection || family.parent?.group || "Flexible",
            },
            family,
          ),
        )
        .filter((row) => row !== undefined),
      context,
    };
  }

  function allowance() {
    const pool = data.flexPoolSummary;
    if (!pool) return;
    const entry: BudgetEntry = {
      category: "Flexible",
      targetType: "pool",
      budgetType: "expense",
      person,
      group: "Flexible",
      amount: 0,
    };
    const row: Row = {
      category: "Flexible allowance",
      key: encodeURIComponent(JSON.stringify(entry)),
      entry,
      parent: false,
      income: false,
      kind: "Flexible",
      planned: pool.planned,
      actual: pool.actual,
      remaining: pool.remaining,
      actualTone: actualTone(pool.actual, pool.available, false),
      pooled: false,
      usesParent: false,
      progress: describe(pool.actual, pool.available),
      funding: [],
      shares: [],
    };
    const reserved = Math.max(0, pool.available - pool.allocated);
    return {
      row,
      reserved,
      spent: pool.unallocatedSpent,
      remaining: reserved - pool.unallocatedSpent,
    };
  }

  return {
    catalogue: data.catalog,
    income: familyOrder(
      source.filter((family) => family.type === "income"),
      data.order,
    ).map(familyFor),
    sections: sections(person ? source : combined(source)).map((section) => {
      const flexible = section.kind === "Flexible";
      const totals =
        flexible && data.flexPoolSummary ? data.flexPoolSummary : section;
      return {
        ...totals,
        kind: section.kind,
        open: openSections[section.kind] === true,
        progress: describe(totals.actual, totals.available),
        canRestore: hidden.some(
          (row) => row.budgetType === "expense" && row.group === section.kind,
        ),
        families: familyOrder(section.families, data.order).map(familyFor),
        pool: flexible ? allowance() : undefined,
      };
    }),
    canRestoreIncome: hidden.some((row) => row.budgetType === "income"),
  };
}
