import type { EChartsOption, LineSeriesOption, SeriesOption } from "echarts";
import { useEffect, useRef } from "react";
import { init } from "../../components/charts/runtime";
import { dateText, money } from "../../components/financial/format";
import { type ChartDay, fundsChartData } from "./chart-data.mjs";
import { forecastTooltip } from "./chart-tooltip";
import type { Forecast } from "./types";

const shortDate = new Intl.DateTimeFormat("en-CA", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const compact = new Intl.NumberFormat("en-CA", {
  style: "currency",
  currency: "CAD",
  notation: "compact",
  maximumFractionDigits: 1,
});
const before = "Before purchases";
const after = "After purchases";
const impact = "Purchase impact";
const zero = "Zero balance";

function options(
  element: HTMLElement,
  forecast: Forecast,
  rows: ChartDay[],
  compare: boolean,
  openDay: (date: string) => void,
): EChartsOption {
  const css = getComputedStyle(element);
  const token = (name: string) => css.getPropertyValue(name).trim();
  const baseline = compare ? before : "Projected balance";
  const indigo = token("--accent"),
    amber = token("--cash-outlook-amber"),
    muted = token("--text-2");
  const surface = token("--surface-elevated");
  const narrow = element.clientWidth < 540;
  const byTime = new Map(rows.map((row) => [row.time, row]));
  const markerRows = rows.filter((row) => row.impacts.length);
  const firstChange = rows.findIndex((row) => row.difference !== 0);
  const line = (
    name: string,
    color: string,
    data: [number, number | null][],
    type: "solid" | "dashed" = "solid",
  ): LineSeriesOption => ({
    name,
    type: "line",
    step: "end",
    showSymbol: false,
    symbol: "none",
    emphasis: { disabled: true },
    lineStyle: { color, width: 2.5, type },
    itemStyle: { color },
    data,
  });
  const series: SeriesOption[] = [
    {
      ...line(
        baseline,
        indigo,
        rows.map((row) => [row.time, row.baseline]),
      ),
      markLine: {
        silent: true,
        symbol: "none",
        lineStyle: { type: "dashed", width: 1 },
        data:
          forecast.buffer > 0
            ? [
                {
                  yAxis: forecast.buffer,
                  lineStyle: { color: token("--close") },
                  label: {
                    show: !narrow,
                    formatter: "Cash buffer",
                    position: "insideEndTop",
                    color: muted,
                    fontSize: 10,
                  },
                },
              ]
            : [],
      },
    },
    {
      ...line(
        zero,
        token("--danger"),
        [
          [rows[0].time, 0],
          [rows.at(-1)?.time ?? rows[0].time, 0],
        ],
        "dashed",
      ),
      lineStyle: { color: token("--danger"), type: "dashed", width: 1 },
      silent: true,
      tooltip: { show: false },
    },
  ];
  if (compare && firstChange >= 0) {
    const shading: LineSeriesOption = {
      type: "line",
      step: "end",
      showSymbol: false,
      silent: true,
      stack: "purchase-gap",
      stackStrategy: "all",
      lineStyle: { opacity: 0 },
      tooltip: { show: false },
      emphasis: { disabled: true },
      z: 1,
    };
    series.push(
      { ...shading, data: rows.map((row) => [row.time, row.balance]) },
      {
        ...shading,
        areaStyle: { color: amber, opacity: 0.1 },
        data: rows.map((row) => [row.time, -row.difference]),
      },
      line(
        after,
        amber,
        rows.map((row, index) => [
          row.time,
          index >= firstChange - 1 ? row.balance : null,
        ]),
        "dashed",
      ),
    );
  }
  if (markerRows.length)
    series.push({
      name: impact,
      type: "scatter",
      symbol: "diamond",
      symbolSize: 15,
      z: 12,
      itemStyle: {
        color: amber,
        opacity: 1,
        borderColor: surface,
        borderWidth: 1.5,
      },
      markLine: {
        silent: true,
        symbol: "none",
        label: { show: false },
        lineStyle: { color: amber, type: "dashed", width: 1 },
        data: markerRows.map((row) => [
          { coord: [row.time, 0] },
          { coord: [row.time, row.balance] },
        ]),
      },
      data: markerRows.map((row) => [row.time, row.balance]),
    });
  return {
    useUTC: true,
    animation: false,
    textStyle: { fontFamily: css.fontFamily, color: muted },
    grid: {
      left: narrow ? 58 : 72,
      right: narrow ? 18 : 32,
      top: narrow ? 58 : 44,
      bottom: 30,
    },
    legend: {
      top: 3,
      left: 12,
      selectedMode: false,
      textStyle: { color: muted, fontSize: 12 },
      data: [
        { name: baseline, icon: "path://M0 0h24v2H0z" },
        ...(firstChange >= 0
          ? [
              {
                name: after,
                icon: "path://M0 0h6v2H0zM9 0h6v2H9zM18 0h6v2h-6z",
              },
            ]
          : []),
        ...(markerRows.length ? [{ name: impact, icon: "diamond" }] : []),
        { name: zero, icon: "path://M0 0h5v1H0zM9 0h5v1H9zM18 0h5v1h-5z" },
      ],
    },
    xAxis: {
      type: "time",
      min: rows[0].time,
      max: rows.at(-1)?.time,
      splitNumber: narrow ? 3 : 7,
      minInterval: (rows.length >= 45 ? (narrow ? 14 : 7) : 1) * 86_400_000,
      axisLabel: {
        hideOverlap: true,
        color: muted,
        formatter: (value: number) => shortDate.format(value),
      },
      axisLine: { lineStyle: { color: token("--border-strong") } },
      axisTick: { show: false },
    },
    yAxis: {
      type: "value",
      scale: false,
      max:
        forecast.buffer >
        Math.max(0, ...rows.flatMap((row) => [row.balance, row.baseline]))
          ? forecast.buffer
          : undefined,
      splitNumber: 4,
      axisLabel: {
        color: muted,
        formatter: (value: number) =>
          Math.abs(value) >= 1000 ? compact.format(value) : money(value),
      },
      splitLine: { lineStyle: { color: token("--border") } },
    },
    tooltip: {
      trigger: "axis",
      triggerOn: "mousemove|click|mousewheel",
      confine: false,
      position(
        point,
        _parameters,
        _tooltip,
        _bounds,
        { contentSize, viewSize },
      ) {
        const [width, height] = contentSize;
        const elementBounds = element.getBoundingClientRect();
        const headerBottom =
          document.querySelector("body > header")?.getBoundingClientRect()
            .bottom ?? 0;
        const viewportTop = Math.max(0, headerBottom) + 4 - elementBounds.top;
        const viewportBottom = innerHeight - 4 - elementBounds.top;
        const visibleTop = Math.max(4, viewportTop);
        const visibleBottom = Math.min(viewSize[1] - 4, viewportBottom);
        const fitsChart = visibleBottom - visibleTop >= height;
        const minY = fitsChart ? visibleTop : viewportTop;
        const maxY = (fitsChart ? visibleBottom : viewportBottom) - height;
        const toRight = point[0] + 10;
        const x =
          toRight + width <= viewSize[0] ? toRight : point[0] - width - 10;
        return [
          Math.max(2, Math.min(viewSize[0] - width - 2, x)),
          Math.max(minY, Math.min(maxY, point[1] - height / 2)),
        ];
      },
      enterable: true,
      padding: [7, 10],
      transitionDuration: 0,
      backgroundColor: surface,
      borderColor: token("--border"),
      textStyle: { color: token("--text-1"), fontSize: 12 },
      axisPointer: {
        type: "line",
        snap: true,
        lineStyle: { color: token("--text-3"), type: "dashed" },
      },
      formatter: (params) => {
        const first = Array.isArray(params) ? params[0] : params;
        const value = first?.value;
        const row = Array.isArray(value)
          ? byTime.get(Number(value[0]))
          : undefined;
        return row
          ? forecastTooltip(element, row, compare, forecast.buffer, openDay)
          : "";
      },
    },
    series,
  };
}

export function ForecastChart({
  result,
  compare,
  openDay,
}: {
  result: Forecast;
  compare: boolean;
  openDay: (date: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = host.current;
    if (!element || !result.timeline.length) return;
    const rows = fundsChartData(result, compare);
    const chart = init(element, undefined, { renderer: "svg" });
    const purchaseDays = rows.flatMap((row, index) =>
      row.impacts.length ? [index] : [],
    );
    let narrow = element.clientWidth < 540;
    let index = 0;
    const render = () => {
      narrow = element.clientWidth < 540;
      chart.setOption(
        options(element, result, rows, compare, (date) => {
          hide();
          openDay(date);
        }),
        true,
      );
    };
    const size = new ResizeObserver(() => {
      chart.resize();
      if (narrow !== element.clientWidth < 540) render();
    });
    const theme = new MutationObserver(render);
    const hide = () => {
      chart.dispatchAction({ type: "hideTip" });
    };
    function select(next: number, show: boolean) {
      if (!element) return;
      index = Math.max(0, Math.min(rows.length - 1, next));
      const row = rows[index];
      const description = [
        dateText(row.date),
        `${compare ? before : "Projected balance"} ${money(row.baseline)}`,
      ];
      if (compare)
        description.push(
          `${after} ${money(row.balance)}`,
          `difference ${money(row.difference)}`,
        );
      for (const purchase of row.impacts)
        description.push(`${purchase.account} ${money(-purchase.amount)}`);
      element.setAttribute("aria-valuenow", String(index + 1));
      element.setAttribute("aria-valuetext", description.join(", "));
      if (show) {
        const point = chart.convertToPixel({ gridIndex: 0 }, [
          row.time,
          row.baseline,
        ]);
        if (Array.isArray(point))
          chart.dispatchAction({
            type: "updateAxisPointer",
            x: point[0],
            y: point[1],
          });
        chart.dispatchAction({
          type: "showTip",
          seriesIndex: 0,
          dataIndex: index,
        });
      }
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Enter" && event.target === element) {
        event.preventDefault();
        hide();
        openDay(rows[index].date);
        return;
      }
      if (event.key === "Escape") {
        hide();
        return;
      }
      const next = {
        ArrowUp: index + 1,
        ArrowRight: index + 1,
        ArrowDown: index - 1,
        ArrowLeft: index - 1,
        Home: 0,
        End: rows.length - 1,
        PageUp: purchaseDays.findLast((day) => day < index),
        PageDown: purchaseDays.find((day) => day > index),
      }[event.key];
      if (next !== undefined) {
        event.preventDefault();
        select(next, true);
      }
    };
    const onFocus = () => select(index, element.matches(":focus-visible"));
    const onBlur = (event: FocusEvent) => {
      if (
        !(event.relatedTarget instanceof Node) ||
        !element.contains(event.relatedTarget)
      )
        hide();
    };
    render();
    select(0, false);
    size.observe(element);
    theme.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    element.addEventListener("keydown", onKey);
    element.addEventListener("focus", onFocus);
    element.addEventListener("blur", onBlur);
    chart.on("click", { seriesName: impact }, ({ value }) => {
      if (!Array.isArray(value)) return;
      const point = rows.findIndex((row) => row.time === value[0]);
      if (point >= 0) select(point, true);
    });
    return () => {
      size.disconnect();
      theme.disconnect();
      element.removeEventListener("keydown", onKey);
      element.removeEventListener("focus", onFocus);
      element.removeEventListener("blur", onBlur);
      chart.dispose();
    };
  }, [result, compare, openDay]);
  return (
    <div
      ref={host}
      className={`cash-outlook-chart ${compare ? "tw:h-84!" : "tw:h-72!"}`}
      tabIndex={0}
      role="slider"
      aria-label="Forecast date. Use arrow keys for days, Page Up and Page Down for purchases, or Enter for day details"
      aria-valuemin={1}
      aria-valuemax={result.timeline.length}
      aria-valuenow={1}
    />
  );
}
