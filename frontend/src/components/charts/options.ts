import { dateText, money } from "../financial/format";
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
export const utcDate = (value: string) => Date.parse(`${value}T00:00:00Z`);
export const axisDate = (value: number) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  }).format(value);
export const tipMoney = (value: unknown) =>
  typeof value === "number" ? money(value) : "—";

export const grid = {
  top: 12,
  left: 4,
  right: 16,
  bottom: 4,
  outerBoundsMode: "same",
  outerBoundsContain: "axisLabel",
};
export const amountAxis = (color: ChartPalette) => ({
  type: "value",
  splitNumber: 4,
  axisLabel: { formatter: axisMoney, color: color.muted, hideOverlap: true },
  splitLine: { lineStyle: { color: color.line } },
});
export const dateAxis = (color: ChartPalette) => ({
  type: "time",
  minInterval: 86_400_000,
  splitNumber: 5,
  axisLine: { lineStyle: { color: color.line } },
  axisLabel: { color: color.muted, formatter: axisDate, hideOverlap: true },
});
export const seriesLine = (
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
export const axisTip = {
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
  groups: { label: string; total: number; groupColor?: string }[],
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
