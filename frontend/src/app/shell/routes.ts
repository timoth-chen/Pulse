export const pagePaths = {
  dashboard: "/dashboard",
  accounts: "/accounts",
  transactions: "/transactions",
  cashflow: "/cash-flow",
  reports: "/reports",
  payroll: "/payroll",
  tools: "/tools",
  forecast: "/forecast",
  funds: "/funds-check",
  calendar: "/calendar",
  budgets: "/budget",
  goals: "/savings",
  bills: "/recurring",
  payoff: "/payoff",
  investments: "/investments",
  import: "/import",
  settings: "/settings",
} as const;
type Page = keyof typeof pagePaths;

const transactionTabs = {
  all: "",
  receipt: "/receipts",
  retail: "/retail-orders",
  rules: "/rules",
  categories: "/categories",
  shared: "/shared",
  transfers: "/transfers",
} as const;
type Tab = keyof typeof transactionTabs;

export function transactionPath(tab: string) {
  return pagePaths.transactions + (transactionTabs[tab as Tab] ?? "");
}

export function transactionEntityPath(
  kind: "category" | "category-group" | "merchant",
  name: string,
  filters?: { from?: string; to?: string; account?: string } | null,
) {
  const section =
    kind === "category-group"
      ? "groups"
      : kind === "category"
        ? "categories"
        : "merchants";
  const query = new URLSearchParams(
    Object.entries(filters ?? {}).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
  return `${pagePaths.transactions}/${section}/${encodeURIComponent(name)}${query.size ? `?${query}` : ""}`;
}

export function accountPath(
  key: string,
  period?: string,
  dates?: { start: string; end: string },
) {
  const [kind, id] = key.split(":");
  const query = new URLSearchParams();
  if (period) query.set("period", period);
  if (period === "reporting" && dates) {
    query.set("from", dates.start);
    query.set("to", dates.end);
  }
  return `${pagePaths.accounts}/${kind === "loan" ? "loans/" : ""}${encodeURIComponent(id)}${query.size ? `?${query}` : ""}`;
}

const byPath = new Map<string, Page>(
  Object.entries(pagePaths).map(([page, path]) => [path, page as Page]),
);

export function resolveRoute(pathname: string) {
  const path = pathname.replace(/\/$/, "") || "/";
  if (path === "/goals")
    return { kind: "page", id: "goals", canonical: pagePaths.goals } as const;
  if (
    path === pagePaths.transactions ||
    /^\/transactions\/(?:(?:categories|groups|merchants)\/.+|[^/]+)$/.test(path)
  )
    return { kind: "ledger", path } as const;
  const page = byPath.get(path);
  if (page) return { kind: "page", id: page } as const;
  const account = path.match(/^\/accounts\/(loans\/)?([^/]+)$/);
  if (account) {
    try {
      return {
        kind: "account",
        key: `${account[1] ? "loan" : "account"}:${decodeURIComponent(account[2])}`,
      } as const;
    } catch {
      // Malformed links fall back to the familiar starting page.
    }
  }
  return {
    kind: "page",
    id: "dashboard",
    canonical: pagePaths.dashboard,
  } as const;
}
