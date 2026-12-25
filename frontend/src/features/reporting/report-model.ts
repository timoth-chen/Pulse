import type { Breakdown, Kind } from "./category-breakdown";

export type Mode = "cashflow" | "income" | "spending";
export type View = "cashflow" | "reports";
export type Filters = {
  from: string;
  to: string;
  account: string;
  category: string;
};
export type Settings = Filters & {
  period: string;
  grouping: string;
  preset: string;
  visual: string;
  mode: Mode;
};
export type Period = {
  key: string;
  income: number;
  spending: number;
  net: number;
  count: number;
};
export type Summary = Omit<Period, "key"> & { savingsRate: number | null };
type Coverage = Breakdown & {
  timeline: Period[];
  accounts: { id: string; name: string }[];
};
export type CashFlow = Coverage & {
  coverage: string;
  selected: Summary & { key: string };
};
export type Report = Coverage & { summary: Summary; categories: string[] };
export type Saved = {
  id: string;
  name: string;
  config: Partial<Settings>;
  revision?: number;
};
export type Selector = { label: string; grouping: string; kind: Kind };
export type Detail = {
  title: string;
  filters: Filters;
  selectors: Selector[];
  kind?: Kind;
};
export type Evidence = {
  count: number;
  rows: {
    id?: string;
    date: string;
    merchant?: string;
    category: string;
    account?: string;
    amount: number;
  }[];
};

export function periodLabel(key: string) {
  if (key.includes("-Q")) return key.replace("-", " · ");
  if (key.length === 7) {
    return new Intl.DateTimeFormat("en-CA", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${key}-15T12:00:00Z`));
  }
  return key;
}
export function periodFilters(key: string, filters: Filters): Filters {
  if (!key) return filters;
  const year = Number(key.slice(0, 4));
  const quarter = key.includes("-Q");
  const yearly = key.length === 4;
  const month = quarter
    ? (Number(key.at(-1)) - 1) * 3
    : yearly
      ? 0
      : Number(key.slice(5)) - 1;
  const first = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
  const last = new Date(
    Date.UTC(year, month + (quarter ? 3 : yearly ? 12 : 1), 0),
  )
    .toISOString()
    .slice(0, 10);
  return {
    ...filters,
    // biome-ignore lint/complexity/useMathMinMax: ISO date strings are ordered lexically.
    from: filters.from > first ? filters.from : first,
    to: filters.to && filters.to < last ? filters.to : last,
  };
}

export function datePreset(preset: string, currentDate: string) {
  if (preset === "all") return { from: "", to: "" };
  const [year, month] = currentDate.split("-").map(Number);
  const firstMonth =
    preset === "ytd"
      ? 0
      : preset === "previous"
        ? month - 2
        : preset === "month"
          ? month - 1
          : month - 12;
  return {
    from: new Date(Date.UTC(year, firstMonth, 1)).toISOString().slice(0, 10),
    to:
      preset === "previous"
        ? new Date(Date.UTC(year, month - 1, 0)).toISOString().slice(0, 10)
        : currentDate,
  };
}
