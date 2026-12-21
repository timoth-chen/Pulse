export const sidebar = [
  ["dashboard", "Dashboard"],
  ["accounts", "Accounts"],
  ["transactions", "Transactions"],
  ["funds", "Cash Forecast"],
  ["budgets", "Budget"],
  ["bills", "Bills"],
  ["calendar", "Calendar"],
  ["import", "Imports"],
  ["cashflow", "Cash Flow"],
  ["payroll", "Payroll"],
  ["investments", "Investments"],
  ["goals", "Savings"],
  ["payoff", "Payoff"],
  ["reports", "Reports"],
  ["tools", "Financial tools"],
] as const;
export const dashboard = [
  ["overview", "Income & spending totals"],
  ["networth", "Net worth"],
  ["funds", "Cash Outlook"],
  ["budgets", "This month’s budget"],
  ["attention", "Action Centre"],
  ["bills", "Upcoming bills"],
  ["activity", "Recent transactions"],
  ["outlook", "Spending pace and outlook"],
  ["trend", "Income & spending trend"],
  ["spending", "Spending by category"],
  ["investments", "Investments"],
  ["savings", "Savings"],
  ["largest", "Largest expenses"],
  ["breakdown", "By person & account"],
  ["flow", "Sankey diagram"],
  ["recap", "Welcome banner"],
] as const;

const previousDashboardOrder =
  "funds,networth,budgets,bills,activity,overview,spending,trend,savings,investments,largest,breakdown,flow,recap";
const wideOnly = new Set(["funds", "flow"]);
const narrowWidgets = new Set([
  "overview",
  "networth",
  "attention",
  "bills",
  "activity",
  "spending",
  "investments",
  "savings",
  "largest",
  "recap",
]);
const reportingPresets = [
  "day",
  "week",
  "biweekly",
  "month",
  "last-month",
  "last-30",
  "quarter",
  "last-6",
  "year",
  "last-12",
] as const;
const worthPeriods = [
  "1m",
  "3m",
  "6m",
  "ytd",
  "1y",
  "all",
  "reporting",
] as const;
const viewWidgets = [
  "activity",
  "bills",
  "budgets",
  "trend",
  "largest",
  "networth",
  "investments",
] as const;
const views = ["compact", "detailed"] as const;

type Order<Id extends string> = { order: Id[]; hidden: Id[] };
type SidebarId = (typeof sidebar)[number][0];
export type WidgetId = (typeof dashboard)[number][0];
export type WidgetWidth = "normal" | "wide" | "narrow";
export type WidgetWidths = Record<WidgetId, readonly WidgetWidth[]>;
export type Layout = Order<WidgetId> & {
  sizes: Partial<Record<WidgetId, WidgetWidth>>;
  views: Partial<Record<WidgetId, (typeof views)[number]>>;
  v2Order?: boolean;
  defaultPeriod?: (typeof reportingPresets)[number];
  worthPeriod?: string;
  worthAccount?: string;
};
type Preferences = { sidebar: Order<SidebarId>; dashboard: Layout };

const dashboardIds = dashboard.map(([id]) => id);
const sidebarIds = sidebar.map(([id]) => id);
export const widths = Object.freeze(
  Object.fromEntries(
    dashboardIds.map((id) => [
      id,
      Object.freeze(
        wideOnly.has(id)
          ? ["wide"]
          : narrowWidgets.has(id)
            ? ["normal", "wide", "narrow"]
            : ["normal", "wide"],
      ),
    ]),
  ),
) as WidgetWidths;

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function member<T>(items: readonly T[], candidate: unknown): candidate is T {
  return items.some((item) => item === candidate);
}

function order<Id extends string>(
  value: unknown,
  ids: readonly Id[],
  legacy = false,
): Order<Id> {
  const valid = (list: unknown): list is Id[] =>
    Array.isArray(list) &&
    new Set(list).size === list.length &&
    list.every((item) => member(ids, item));
  if (!record(value) || !valid(value.order) || !valid(value.hidden))
    throw Error("Choose valid, unique layout items.");
  const selected =
    legacy && value.order.join(",") === previousDashboardOrder
      ? ids
      : value.order;
  return {
    order: [...selected, ...ids.filter((id) => !selected.includes(id))],
    hidden: value.hidden.slice(),
  };
}

function widgetSizes(value: unknown, strict: boolean) {
  if (!record(value)) throw Error("Choose valid widget sizes.");
  const sizes: Layout["sizes"] = {};
  for (const [id, size] of Object.entries(value)) {
    if (member(dashboardIds, id)) {
      const allowed = widths[id];
      if (member(allowed, size)) {
        sizes[id] = size;
        continue;
      }
      if (allowed.length === 1 && size === "normal") {
        sizes[id] = allowed[0];
        continue;
      }
    }
    if (strict) throw Error("Choose a supported widget size.");
  }
  return sizes;
}

export function defaults(): Preferences {
  return {
    sidebar: { order: [...sidebarIds], hidden: [] },
    dashboard: {
      order: [...dashboardIds],
      hidden: ["outlook", "largest", "breakdown", "flow", "recap"],
      sizes: {},
      views: {},
    },
  };
}

export function normalize(
  input: unknown,
  { strictWidths = false } = {},
): Preferences {
  const result = defaults();
  if (input === null || input === undefined) return result;
  if (!record(input)) throw Error("Invalid layout.");
  if (input.sidebar) {
    result.sidebar = order(input.sidebar, sidebarIds);
    result.sidebar.hidden = result.sidebar.hidden.filter(
      (id) => id !== "dashboard",
    );
  }
  const saved = input.dashboard;
  if (saved) Object.assign(result.dashboard, order(saved, dashboardIds, true));
  if (!record(saved)) return result;
  const target = result.dashboard;
  target.sizes = widgetSizes(saved.sizes ?? {}, strictWidths);
  const savedViews = saved.views || {};
  if (!record(savedViews)) throw Error("Choose a valid widget view.");
  for (const [id, view] of Object.entries(savedViews)) {
    if (!member(viewWidgets, id) || !member(views, view))
      throw Error("Choose a valid widget view.");
    target.views[id] = view;
  }
  if (saved.defaultPeriod !== undefined) {
    if (!member(reportingPresets, saved.defaultPeriod))
      throw Error("Choose a valid default period.");
    target.defaultPeriod = saved.defaultPeriod;
  }
  if (saved.worthPeriod !== undefined) {
    if (!member(worthPeriods, saved.worthPeriod))
      throw Error("Choose a valid default period.");
    target.worthPeriod = saved.worthPeriod;
  }
  if (saved.worthAccount !== undefined) {
    if (
      typeof saved.worthAccount !== "string" ||
      saved.worthAccount.length > 200
    )
      throw Error("Choose a valid default net worth account.");
    target.worthAccount = saved.worthAccount;
  }
  if (saved.v2Order === true) target.v2Order = true;
  return result;
}

export function mergeSection(
  current: unknown,
  changes: unknown,
  section: unknown,
) {
  if (section !== "sidebar" && section !== "dashboard")
    throw Error("Choose sidebar or dashboard.");
  return {
    ...normalize(current),
    [section]: normalize(changes, { strictWidths: true })[section],
  };
}

export function dashboardDefaults(owner: string) {
  const result = defaults().dashboard;
  const primary: WidgetId[] = ["overview", "networth", "attention"];
  result.order = [
    ...primary,
    ...result.order.filter((id) => !primary.includes(id)),
  ];
  if (/^Rebekah(?:\s|$)/i.test(owner)) {
    result.order = [
      "networth",
      "overview",
      ...result.order.filter((id) => id !== "networth" && id !== "overview"),
    ];
    result.hidden = result.order.slice(2);
    result.views.networth = "compact";
  }
  return result;
}
