import type { Breakdown, Kind } from "./category-breakdown";
import type { Mode, Selector } from "./report-model";

export type FlowNode = {
  label: string;
  group: string;
  cents: number;
  selectors: Selector[];
  colour?: string;
  children?: FlowNode[];
};
export function cashMovements(data: Breakdown, mode: Mode) {
  const grouping = data.grouping === "both" ? "category" : data.grouping;
  function movements(kind: Kind, negative: boolean) {
    return data[kind]
      .filter((row) => (negative ? row.total < 0 : row.total > 0))
      .map((row) => ({
        label:
          row.label +
          (negative ? (kind === "income" ? " reversals" : " refunds") : ""),
        group: row.group || "Other",
        cents: Math.round(Math.abs(row.total) * 100),
        colour: row.identity?.identityColor,
        selectors: [{ label: row.label, grouping, kind }],
      }));
  }
  const sources: FlowNode[] = [
    ...(mode === "spending" ? [] : movements("income", false)),
    ...(mode === "income" ? [] : movements("expense", true)),
  ];
  const destinations: FlowNode[] = [
    ...(mode === "income" ? [] : movements("expense", false)),
    ...(mode === "spending" ? [] : movements("income", true)),
  ];
  const total = (rows: FlowNode[]) =>
    rows.reduce((sum, row) => sum + row.cents, 0);
  const delta = total(sources) - total(destinations);
  if (delta < 0) {
    const label = mode === "spending" ? "Funding" : "From existing funds";
    sources.push({ label, group: label, cents: -delta, selectors: [] });
  } else if (delta > 0) {
    const label = mode === "income" ? "Reported income" : "Net savings";
    destinations.push({ label, group: label, cents: delta, selectors: [] });
  }
  const merge = (label: string, rows: FlowNode[]): FlowNode => ({
    label,
    group: label,
    cents: total(rows),
    selectors: rows.flatMap((row) => row.selectors),
  });
  function organize(rows: FlowNode[], label: string) {
    const sorted = [...rows].sort((a, b) => b.cents - a.cents);
    if (data.grouping !== "both")
      return sorted.length > 12
        ? [...sorted.slice(0, 11), merge(label, sorted.slice(11))]
        : sorted;
    const top = new Set(sorted.slice(0, 12));
    const groups = new Map<string, FlowNode[]>();
    for (const row of sorted) {
      const entries = groups.get(row.group) || [];
      entries.push(row);
      groups.set(row.group, entries);
    }
    return [...groups]
      .map(([group, entries]) => {
        const ranked = entries.filter((row) => top.has(row));
        const remaining = entries.filter((row) => !top.has(row));
        return {
          ...merge(group, entries),
          children: remaining.length
            ? [...ranked, merge(`Other ${group}`, remaining)]
            : ranked,
        };
      })
      .sort((a, b) => b.cents - a.cents);
  }
  return {
    sources: organize(sources, "Other sources"),
    destinations: organize(destinations, "Other uses"),
    total: total(sources),
  };
}
