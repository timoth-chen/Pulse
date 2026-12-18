import type { TooltipComponentOption } from "echarts/components";
import type { EChartsCoreOption } from "echarts/core";
import { useEffect, useRef } from "react";
import { init } from "./runtime";

export type ChartPalette = {
  ink: string;
  muted: string;
  line: string;
  panel: string;
  accent: string;
  income: string;
  spending: string;
  warning: string;
  categories: string[];
};

export type ChartOptions = EChartsCoreOption & {
  tooltip?: TooltipComponentOption;
};

export type ChartProps = {
  title: string;
  options: (colors: ChartPalette) => ChartOptions;
  compact?: boolean;
  onSelect?: (name: string) => void;
};

export default function Chart({
  title,
  options,
  onSelect,
  compact,
}: ChartProps) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = host.current;
    if (!node) return;
    const chart = init(node, undefined, { renderer: "svg" });
    const paint = () => {
      const style = getComputedStyle(node);
      const read = (key: string) =>
        style.getPropertyValue(`--dash-${key}`).trim();
      const colors = {
        ink: read("ink"),
        muted: read("muted"),
        line: read("line"),
        panel: read("panel"),
        accent: read("accent"),
        income: read("income"),
        spending: read("spending"),
        warning: read("warning"),
        categories: Array.from({ length: 10 }, (_, i) =>
          read(`series-${i + 1}`),
        ),
      };
      const { tooltip, ...configured } = options(colors);
      chart.setOption(
        {
          animation: false,
          useUTC: true,
          textStyle: {
            fontFamily: "Inter Variable, sans-serif",
            color: colors.muted,
          },
          tooltip: {
            renderMode: "richText",
            confine: true,
            backgroundColor: colors.panel,
            borderColor: colors.line,
            textStyle: { color: colors.ink, fontSize: 12 },
            ...tooltip,
          },
          ...configured,
        },
        { notMerge: true },
      );
    };
    chart.on("click", (event) => onSelect?.(event.name));
    paint();
    const size = new ResizeObserver(() => {
      if (node.clientWidth && node.clientHeight) chart.resize();
    });
    size.observe(node);
    const theme = new MutationObserver(paint);
    theme.observe(document.documentElement, {
      attributeFilter: ["data-theme"],
    });
    return () => {
      size.disconnect();
      theme.disconnect();
      chart.dispose();
    };
  }, [options, onSelect]);

  return (
    <div
      ref={host}
      aria-label={title}
      role="img"
      className={
        compact ? "pulse-chart tw:min-w-0 tw:h-36!" : "pulse-chart tw:min-w-0"
      }
    />
  );
}
