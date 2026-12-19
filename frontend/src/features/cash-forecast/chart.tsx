import type { EChartsOption, LineSeriesOption, SeriesOption } from "echarts";
import { useEffect, useRef } from "react";
import { init } from "../../components/charts/runtime";
import {
  dateText,
  money,
  signedMoney,
} from "../../components/financial/format";
import { type ChartDay, fundsChartData } from "./chart-data.mjs";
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

function tooltip(row: ChartDay, compare: boolean) {
  const node = document.createElement("div");
  node.className = "cash-outlook-tooltip";
  const date = document.createElement("b");
  date.textContent = dateText(row.date);
  node.append(date);
  let group: HTMLElement = node;
  function section() {
    group = document.createElement("div");
    group.className = "tw:block tw:mt-[0.45rem]";
    node.append(group);
  }
  function item(
    label: string,
    amount: number,
    signed = false,
    closing = false,
  ) {
    const line = document.createElement("div");
    const description = document.createElement("span");
    const value = document.createElement("strong");
    description.textContent = label;
    value.textContent = signed ? signedMoney(amount) : money(amount);
    line.append(description, value);
    if (closing) line.className = "tw:text-sm tw:font-[650]";
    group.append(line);
  }
  const base = row.baselineDay;
  if (!base.events.length && !row.events.length && !row.sameDayPurchaseEffect) {
    if (compare && row.difference) {
      item("Baseline closing balance", base.balance);
      item("Simulated closing balance", row.balance, false, true);
      item("Cumulative difference", row.difference, true);
    } else {
      item("Closing balance", row.balance, false, true);
    }
    return node;
  }
  item(
    compare ? "Baseline opening balance" : "Opening balance",
    base.openingBalance,
  );
  if (base.events.length) section();
  for (const event of base.events.slice(0, 4)) {
    const status =
      event.estimated ||
      /estimate|expected|awaiting/i.test(`${event.kind} ${event.label}`)
        ? " · estimated"
        : event.kind === "Recorded"
          ? " · posted"
          : "";
    item(event.label + status, event.amount, true);
  }
  if (base.events.length > 4) {
    const hint = document.createElement("p");
    hint.textContent = `See Daily balances for all ${base.events.length} movements.`;
    group.append(hint);
  }
  section();
  item("Total incoming", base.incoming, true);
  item("Total outgoing", -base.outgoing, true);
  item("Net change", base.netChange, true);
  item(
    compare ? "Baseline closing balance" : "Closing balance",
    base.balance,
    false,
    true,
  );
  if (base.intradayLow < Math.min(base.openingBalance, base.balance))
    item("Intraday low", base.intradayLow);
  if (compare) {
    section();
    if (row.openingBalance !== base.openingBalance)
      item("Simulated opening balance", row.openingBalance);
    if (row.sameDayPurchaseEffect)
      item("Purchase effect this day", row.sameDayPurchaseEffect, true);
    item("Simulated closing balance", row.balance, false, true);
    item("Cumulative difference", row.difference, true);
  }
  return node;
}

function options(
  element: HTMLElement,
  forecast: Forecast,
  rows: ChartDay[],
  compare: boolean,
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
      confine: true,
      enterable: true,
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
        return row ? tooltip(row, compare) : "";
      },
    },
    series,
  };
}

export function ForecastChart({
  result,
  compare,
}: {
  result: Forecast;
  compare: boolean;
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
      chart.setOption(options(element, result, rows, compare), true);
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
    render();
    select(0, false);
    size.observe(element);
    theme.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    element.addEventListener("keydown", onKey);
    element.addEventListener("focus", onFocus);
    element.addEventListener("blur", hide);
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
      element.removeEventListener("blur", hide);
      chart.dispose();
    };
  }, [result, compare]);
  return (
    <div
      ref={host}
      className="cash-outlook-chart"
      tabIndex={0}
      role="slider"
      aria-label="Forecast date. Use arrow keys for days or Page Up and Page Down for purchases"
      aria-valuemin={1}
      aria-valuemax={result.timeline.length}
      aria-valuenow={1}
    />
  );
}
