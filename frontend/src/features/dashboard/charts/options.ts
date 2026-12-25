import type {
  ChartOptions,
  ChartPalette,
} from "../../../components/charts/chart";
import {
  amountAxis,
  axisDate,
  axisTip,
  dateAxis,
  grid,
  seriesLine,
  tipMoney,
  utcDate,
} from "../../../components/charts/options";
import { dateText } from "../../../components/financial/format";
import type { DashboardReport } from "../types";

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
    tooltip: {
      ...axisTip,
      axisPointer: { type: "shadow" },
      formatter: (params) => {
        const points = Array.isArray(params) ? params : [params];
        const row = report.trend[points[0]?.dataIndex];
        if (!row?.hasRecords) return "No records";
        const dates =
          row.start === row.end
            ? dateText(row.start)
            : `${dateText(row.start)} – ${dateText(row.end)}`;
        const spend = row.spending < 0 ? "Net recovery" : "Net spending";
        return [
          dates,
          `Income ${tipMoney(row.income)}`,
          `${spend} ${tipMoney(Math.abs(row.spending))}`,
          ...(row.expenseRefunds
            ? [`Expense credits ${tipMoney(row.expenseRefunds)}`]
            : []),
        ].join("<br>");
      },
    },
    series: [
      {
        name: "Income",
        type: "bar",
        data: report.trend.map((row) => (row.hasRecords ? row.income : null)),
        barMaxWidth: 36,
      },
      {
        name: "Net spending",
        type: "bar",
        data: report.trend.map((row) => (row.hasRecords ? row.spending : null)),
        barMaxWidth: 36,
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
