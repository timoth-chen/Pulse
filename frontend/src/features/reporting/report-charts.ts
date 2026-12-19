import type { ChartOptions, ChartPalette } from "../../components/charts/chart";
import { categoryBar } from "../../components/financial/financial-colour";
import { money } from "../../components/financial/format";
import type { cashMovements, FlowNode } from "./flow-model.mjs";
import { type Mode, type Period, periodLabel } from "./report-model";

export function history(
  rows: Period[],
  mode: Mode,
  palette: ChartPalette,
): ChartOptions {
  const series = [];
  if (mode !== "spending")
    series.push({
      name: "Income",
      type: "bar",
      itemStyle: { color: palette.income },
      data: rows.map((row) => (row.count ? row.income : null)),
    });
  if (mode !== "income")
    series.push({
      name: "Spending",
      type: "bar",
      itemStyle: { color: palette.spending },
      data: rows.map((row) => (row.count ? -row.spending : null)),
    });
  if (mode === "cashflow")
    series.push({
      name: "Net cash flow",
      type: "line",
      showSymbol: false,
      lineStyle: { color: palette.accent },
      data: rows.map((row) => (row.count ? row.net : null)),
    });
  return {
    grid: { left: 58, right: 18, top: 16, bottom: 30 },
    tooltip: {
      trigger: "axis",
      valueFormatter: (value) =>
        typeof value === "number" ? money(value) : "No imported activity",
    },
    xAxis: {
      type: "category",
      data: rows.map((row) => row.key),
      axisLabel: {
        color: palette.muted,
        hideOverlap: true,
        formatter: periodLabel,
      },
    },
    yAxis: {
      type: "value",
      axisLabel: {
        color: palette.muted,
        formatter: (n: number) =>
          Math.abs(n) >= 1000 ? `$${n / 1000}k` : `$${n}`,
      },
      splitLine: { lineStyle: { color: palette.line } },
    },
    series,
  };
}

export function movementChart(
  model: ReturnType<typeof cashMovements>,
  palette: ChartPalette,
) {
  const hierarchy = [...model.sources, ...model.destinations].some(
    (row) => row.children,
  );
  const nodes = [
    {
      name: "cash",
      depth: hierarchy ? 2 : 1,
      itemStyle: { color: palette.accent },
    },
  ];
  const names: Record<string, string> = { cash: "Cash flow" };
  const links: { source: string; target: string; value: number }[] = [];
  function add(
    row: FlowNode,
    id: string,
    parent: string,
    source: boolean,
    depth: number,
  ) {
    names[id] = row.label;
    nodes.push({
      name: id,
      depth,
      itemStyle: {
        color: row.colour
          ? categoryBar(row.colour)
          : row.label === "Net savings" || row.label === "Reported income"
            ? palette.income
            : source
              ? palette.income
              : palette.spending,
      },
    });
    links.push({
      source: source ? id : parent,
      target: source ? parent : id,
      value: row.cents / 100,
    });
    row.children?.forEach((child, i) => {
      if (row.selectors.length || child.label !== row.label) {
        add(child, `${id}:${i}`, id, source, depth + (source ? -1 : 1));
      }
    });
  }
  model.sources.forEach((row, i) => {
    add(row, `s${i}`, "cash", true, row.children ? 1 : 0);
  });
  model.destinations.forEach((row, i) => {
    add(row, `d${i}`, "cash", false, row.children ? 3 : 2);
  });
  return {
    tooltip: {
      trigger: "item",
      formatter: (arg: unknown) => {
        const item = arg as { name: string; value: number };
        return `${names[item.name] || "Cash movement"} · ${money(item.value)}`;
      },
    },
    series: [
      {
        type: "sankey",
        data: nodes,
        links,
        left: "16%",
        right: "19%",
        top: 12,
        bottom: 12,
        draggable: false,
        nodeGap: 8,
        nodeWidth: 9,
        lineStyle: { color: "source", opacity: 0.4 },
        label: {
          color: palette.ink,
          width: 74,
          overflow: "truncate",
          formatter: ({ name }: { name: string }) => names[name],
        },
      },
    ],
  } satisfies ChartOptions;
}
