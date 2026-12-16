import { dateText, money } from "../reporting/format";
import type { DashboardReport } from "../types";
import type { ChartOptions, ChartPalette } from "./chart";

const compactCurrency = new Intl.NumberFormat("en-CA", {
  style: "currency",
  currency: "CAD",
  notation: "compact",
  maximumFractionDigits: 1,
});
const axisMoney = (value: number) => compactCurrency.format(value);
const historyCurrency = new Intl.NumberFormat("en-CA", {
  style: "currency",
  currency: "CAD",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const utcDate = (value: string) => Date.parse(`${value}T00:00:00Z`);
const axisDate = (value: number) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  }).format(value);
const tipMoney = (value: unknown) =>
  typeof value === "number" ? money(value) : "—";

const grid = {
  top: 12,
  left: 4,
  right: 16,
  bottom: 4,
  outerBoundsMode: "same",
  outerBoundsContain: "axisLabel",
};
const amountAxis = (color: ChartPalette) => ({
  type: "value",
  splitNumber: 4,
  axisLabel: { formatter: axisMoney, color: color.muted, hideOverlap: true },
  splitLine: { lineStyle: { color: color.line } },
});
const dateAxis = (color: ChartPalette) => ({
  type: "time",
  minInterval: 86_400_000,
  splitNumber: 5,
  axisLine: { lineStyle: { color: color.line } },
  axisLabel: { color: color.muted, formatter: axisDate, hideOverlap: true },
});
const seriesLine = (
  name: string,
  color: string,
  data: (string | number | null)[][],
  type = "solid",
) => ({
  name,
  type: "line",
  data,
  showSymbol: false,
  symbol: "circle",
  symbolSize: 6,
  lineStyle: { color, type, width: 2 },
  itemStyle: { color },
});
const axisTip = {
  trigger: "axis" as const,
  valueFormatter: tipMoney,
};

export function datedMoneyChart(
  series: {
    label: string;
    colour: string;
    points: [number, number | null][];
    mode?: "line" | "area" | "bars";
    reference?: boolean;
  }[],
  palette: ChartPalette,
): ChartOptions {
  return {
    grid,
    xAxis: dateAxis(palette),
    yAxis: {
      ...amountAxis(palette),
      axisLabel: {
        color: palette.muted,
        formatter: historyCurrency.format,
        hideOverlap: true,
      },
      scale: series.every(({ mode }) => mode !== "bars"),
    },
    tooltip: {
      ...axisTip,
      valueFormatter: (value: unknown) =>
        tipMoney(Array.isArray(value) ? value[1] : value),
    },
    series: series.map(({ label, colour, points, mode, reference }) =>
      mode === "bars"
        ? {
            name: label,
            type: "bar",
            data: points,
            itemStyle: { color: colour },
            barMaxWidth: 18,
          }
        : {
            ...seriesLine(
              label,
              colour,
              points,
              reference ? "dashed" : "solid",
            ),
            showSymbol:
              points.filter(([, amount]) => amount !== null).length <= 1,
            areaStyle:
              mode === "area" ? { color: colour, opacity: 0.12 } : undefined,
          },
    ),
  };
}

export function valueHistoryChart(
  history: { date: string; value: number }[],
  label: string,
  palette: ChartPalette,
): ChartOptions {
  const axis = amountAxis(palette);
  return {
    grid,
    xAxis: dateAxis(palette),
    yAxis: {
      ...axis,
      scale: true,
      splitNumber: 3,
      axisLabel: { ...axis.axisLabel, formatter: historyCurrency.format },
    },
    tooltip: {
      ...axisTip,
      trigger: "axis",
      valueFormatter: (value: unknown) =>
        Array.isArray(value) && typeof value[0] === "number"
          ? `${dateText(new Date(value[0]).toISOString().slice(0, 10))} · ${tipMoney(value[1])}`
          : tipMoney(value),
    },
    series: [
      seriesLine(
        label,
        palette.accent,
        history.map(({ date, value }) => [utcDate(date), value]),
      ),
    ],
  };
}

const monthAxis = new Intl.DateTimeFormat("en-CA", {
  month: "short",
  year: "2-digit",
  timeZone: "UTC",
});

export function trendChart(
  report: DashboardReport,
  palette: ChartPalette,
): ChartOptions {
  return {
    grid,
    color: [palette.income, palette.spending],
    xAxis: {
      type: "category",
      data: report.trend.map((row) => row.label),
      axisLabel: {
        color: palette.muted,
        hideOverlap: true,
        formatter: (label: string) =>
          label.length === 10
            ? axisDate(Date.parse(label))
            : label.length === 7
              ? monthAxis.format(new Date(`${label}-01T12:00:00Z`))
              : label,
      },
      axisLine: { lineStyle: { color: palette.line } },
    },
    yAxis: amountAxis(palette),
    tooltip: { ...axisTip, axisPointer: { type: "shadow" } },
    series: [
      {
        name: "Income",
        type: "bar",
        data: report.trend.map((row) => (row.hasRecords ? row.income : null)),
        barMaxWidth: 18,
      },
      {
        name: "Spending",
        type: "bar",
        data: report.trend.map((row) => (row.hasRecords ? row.spending : null)),
        barMaxWidth: 18,
      },
    ],
  };
}

export function paceChart(
  report: DashboardReport,
  palette: ChartPalette,
): ChartOptions {
  const points = report.monthlyOutlook.spendingPace;
  return {
    grid,
    xAxis: dateAxis(palette),
    yAxis: amountAxis(palette),
    tooltip: {
      ...axisTip,
      valueFormatter: (value: unknown) =>
        tipMoney(Array.isArray(value) ? value[1] : value),
    },
    series: [
      seriesLine(
        "Recorded",
        palette.accent,
        points.map((p) => [utcDate(p.date), p.actual]),
      ),
      seriesLine(
        "Projected",
        palette.warning,
        points.map((p) => [utcDate(p.date), p.projected]),
        "dashed",
      ),
      seriesLine(
        "Budget target",
        palette.muted,
        points.map((p) => [utcDate(p.date), p.target]),
        "dotted",
      ),
    ],
  };
}

export function stackedBalanceChart(
  data: {
    dates: string[];
    labelFor: (date: string) => string;
    series: { label: string; colour: string; values: number[] }[];
    netWorth: number[];
  },
  palette: ChartPalette,
): ChartOptions {
  return {
    grid,
    xAxis: {
      type: "category",
      data: data.dates,
      axisLabel: {
        color: palette.muted,
        formatter: data.labelFor,
        hideOverlap: true,
      },
    },
    yAxis: amountAxis(palette),
    tooltip: { ...axisTip, axisPointer: { type: "shadow" } },
    series: [
      ...data.series.map(({ label, colour, values }) => ({
        name: label,
        type: "bar",
        stack: "balance",
        data: values,
        itemStyle: { color: colour },
        barMaxWidth: 48,
      })),
      {
        ...seriesLine(
          "Net worth",
          palette.ink,
          data.dates.map((date, index) => [date, data.netWorth[index]]),
        ),
        z: 3,
      },
    ],
  };
}

export function mixChart(
  groups: DashboardReport["spendingGroups"],
  indexFor: (label: string) => number,
  palette: ChartPalette,
  labelFor: (key: string) => string = (key) => key,
): ChartOptions {
  return {
    tooltip: { trigger: "item", valueFormatter: tipMoney },
    series: [
      {
        type: "pie",
        radius: ["60%", "88%"],
        avoidLabelOverlap: true,
        label: { show: false },
        labelLine: { show: false },
        data: groups
          .filter((group) => group.total > 0)
          .map(({ label, total, groupColor }) => ({
            name: labelFor(label),
            value: total,
            itemStyle: {
              color: groupColor ?? palette.categories[indexFor(label)],
              borderColor: palette.panel,
              borderWidth: 2,
            },
          })),
      },
    ],
  };
}

export function flowChart(
  sankey: DashboardReport["sankey"],
  palette: ChartPalette,
): ChartOptions {
  const sources = [
    ...sankey.sources,
    ...(sankey.deficit > 0
      ? [{ label: "Deficit", total: sankey.deficit }]
      : []),
  ];
  const nodes = [
    { name: "Household", depth: 1, itemStyle: { color: palette.accent } },
    ...sources.map(({ label }, index) => ({
      name: `source:${index}:${label}`,
      depth: 0,
      itemStyle: { color: palette.income },
    })),
    ...sankey.destinations.map(({ label }, index) => ({
      name: `destination:${index}:${label}`,
      depth: 2,
      itemStyle: { color: palette.spending },
    })),
  ];
  return {
    tooltip: { show: false },
    series: [
      {
        type: "sankey",
        data: nodes,
        draggable: false,
        nodeAlign: "justify",
        nodeWidth: 12,
        left: "17%",
        right: "19%",
        top: 10,
        bottom: 10,
        label: {
          color: palette.ink,
          fontSize: 11,
          width: 100,
          overflow: "truncate",
          formatter: ({ name }: { name: string }) =>
            name.includes(":") ? name.split(":").slice(2).join(":") : name,
        },
        lineStyle: { color: "source", opacity: 0.36 },
        emphasis: { focus: "adjacency" },
        links: [
          ...sources.map(({ label, total }, index) => ({
            source: `source:${index}:${label}`,
            target: "Household",
            value: total,
          })),
          ...sankey.destinations.map(({ label, total }, index) => ({
            source: "Household",
            target: `destination:${index}:${label}`,
            value: total,
          })),
        ],
      },
    ],
  };
}
