import type { ChartDay } from "./chart-data.mjs";
import { createDailyBreakdown } from "./daily-breakdown";

// ECharts measures the returned DOM itself. Fit the movement preview to the
// actual chart before passing it to the confined placement engine.
export function forecastTooltip(
  chart: HTMLElement,
  row: ChartDay,
  compare: boolean,
  buffer: number,
  openDay: (date: string) => void,
) {
  const view = createDailyBreakdown({
    baseline: row.baselineDay,
    scenario: compare ? row : undefined,
    difference: row.difference,
    buffer,
    compact: true,
  });
  const { node } = view;
  node.classList.add("cash-outlook-tooltip");
  node.style.width = `${Math.min(350, Math.max(0, chart.clientWidth - 26))}px`;
  const more = document.createElement("div");
  more.className =
    "tw:mt-1.5 tw:flex tw:flex-wrap tw:items-baseline tw:justify-between tw:gap-x-2 tw:px-2";
  const count = document.createElement("span");
  count.className = "tw:text-subtle";
  const details = document.createElement("button");
  details.type = "button";
  details.className =
    "tw:cursor-pointer tw:rounded-sm tw:border-0 tw:bg-transparent tw:p-0 tw:text-xs tw:font-medium tw:text-link tw:underline tw:underline-offset-2 tw:focus-visible:outline";
  details.textContent = "View day details";
  details.onclick = () => openDay(row.date);
  more.append(count, details);

  let incoming = Math.min(view.incoming, 2);
  let outgoing = Math.min(view.outgoing, Math.max(2, 4 - incoming));
  function draw() {
    view.showMovements(incoming, outgoing);
    const omitted = view.incoming + view.outgoing - incoming - outgoing;
    if (omitted) {
      count.textContent = `${omitted} more ${omitted === 1 ? "movement" : "movements"}`;
      node.append(more);
    } else more.remove();
  }
  draw();
  Object.assign(node.style, {
    position: "absolute",
    visibility: "hidden",
    pointerEvents: "none",
  });
  chart.append(node);
  while (
    (incoming || outgoing) &&
    node.offsetHeight > chart.clientHeight - 16
  ) {
    if (outgoing >= incoming) outgoing--;
    else incoming--;
    draw();
  }
  node.remove();
  for (const key of ["position", "visibility", "pointer-events"])
    node.style.removeProperty(key);
  return node;
}
