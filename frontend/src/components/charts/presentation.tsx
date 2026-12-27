import { lazy, Suspense } from "react";
import { Empty } from "../financial/display";
import type { ChartProps } from "./chart";

const Chart = lazy(() =>
  import("./chart").catch(() => ({
    default: () => (
      <Empty>Chart unavailable. Financial values are listed below.</Empty>
    ),
  })),
);

export function Plot(props: ChartProps) {
  return (
    <Suspense
      fallback={
        <p
          role="status"
          className="pulse-chart tw:grid tw:place-items-center tw:text-sm tw:text-subtle"
        >
          Loading chart…
        </p>
      }
    >
      <Chart {...props} />
    </Suspense>
  );
}

export function SeriesKey({
  series,
}: {
  series: {
    label: string;
    color: string;
    style?: "solid" | "dashed" | "dotted";
  }[];
}) {
  return (
    <ul
      aria-label="Chart legend"
      className="tw:my-3 tw:flex tw:flex-wrap tw:gap-x-5 tw:gap-y-2 tw:text-xs tw:text-subtle"
    >
      {series.map(({ label, color, style }) => (
        <li className="tw:inline-flex tw:items-center tw:gap-2" key={label}>
          <span
            aria-hidden
            className="tw:w-4 tw:border-t-2"
            style={{ borderColor: color, borderTopStyle: style }}
          />
          {label}
        </li>
      ))}
    </ul>
  );
}

export function ValuesTable({
  columns,
  rows,
  rowKeys,
}: {
  columns: string[];
  rows: string[][];
  rowKeys?: string[];
}) {
  return (
    <div className="tw:overflow-x-auto">
      <table className="pulse-values tw:w-full tw:text-sm">
        <thead>
          <tr>
            {columns.map((column) => (
              <th scope="col" key={column}>
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, ...values], index) => (
            <tr key={rowKeys?.[index] ?? label}>
              <th scope="row">{label}</th>
              {values.map((value, i) => (
                <td key={columns[i + 1]}>{value}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
