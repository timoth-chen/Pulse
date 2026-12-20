import {
  dateText,
  money,
  signedMoney,
} from "../../components/financial/format";
import type { ChartDay } from "./chart-data.mjs";

// ECharts accepts a DOM node for its HTML tooltip. Measure the compact rows
// inside the actual chart before handing them to ECharts' confined placement.
export function forecastTooltip(
  chart: HTMLElement,
  row: ChartDay,
  compare: boolean,
  openDay: (date: string) => void,
) {
  const node = document.createElement("div");
  node.className =
    "cash-outlook-tooltip pulse-dashboard-ui tw:grid tw:gap-1 tw:text-xs tw:leading-tight tw:tabular-nums tw:whitespace-normal";
  node.style.width = `${Math.min(360, Math.max(0, chart.clientWidth - 24))}px`;
  const date = document.createElement("strong");
  date.className = "tw:font-semibold tw:text-ink";
  date.textContent = dateText(row.date);
  node.append(date);

  function item(
    label: string,
    amount: number,
    signed = false,
    prominent = false,
  ) {
    const line = document.createElement("div");
    line.className = `tw:grid tw:grid-cols-[minmax(0,1fr)_auto] tw:items-baseline tw:gap-2 ${prominent ? "tw:font-semibold tw:text-ink" : ""}`;
    const description = document.createElement("span");
    description.className = "tw:min-w-0 tw:wrap-anywhere";
    description.textContent = label;
    const value = document.createElement("span");
    value.className = "tw:text-end tw:whitespace-nowrap tw:font-medium";
    value.dataset.tipAmount = "";
    value.textContent = signed ? signedMoney(amount) : money(amount);
    line.append(description, value);
    return line;
  }

  const base = row.baselineDay;
  node.append(
    item(
      compare ? "Baseline opening balance" : "Opening balance",
      base.openingBalance,
      false,
      true,
    ),
  );
  const movements = document.createElement("div");
  movements.className = "tw:grid tw:gap-1";
  const eventRows = base.events.slice(0, 4).map((event) => {
    const status =
      event.estimated ||
      /estimate|expected|awaiting/i.test(`${event.kind} ${event.label}`)
        ? " · estimated"
        : event.kind === "Recorded"
          ? " · posted"
          : "";
    return item(event.label + status, event.amount, true);
  });
  movements.append(...eventRows);
  node.append(movements);
  const totals = document.createElement("div");
  totals.className = "tw:grid tw:gap-0.5 tw:border-t tw:border-line tw:pt-1";
  totals.append(
    item("Total incoming", base.incoming, true),
    item("Total outgoing", -base.outgoing, true),
    item("Net change", base.netChange, true),
    item(
      compare ? "Baseline closing balance" : "Closing balance",
      base.balance,
      false,
      true,
    ),
  );
  if (base.intradayLow < Math.min(base.openingBalance, base.balance))
    totals.append(item("Intraday low", base.intradayLow));
  node.append(totals);
  if (compare) {
    const scenario = document.createElement("div");
    scenario.className =
      "tw:grid tw:gap-0.5 tw:border-t tw:border-line tw:pt-1";
    if (row.openingBalance !== base.openingBalance)
      scenario.append(item("Simulated opening balance", row.openingBalance));
    if (row.sameDayPurchaseEffect)
      scenario.append(
        item("Purchase effect this day", row.sameDayPurchaseEffect, true),
      );
    scenario.append(
      item("Simulated closing balance", row.balance, false, true),
      item("Cumulative difference", row.difference, true),
    );
    node.append(scenario);
  }

  const more = document.createElement("div");
  more.className =
    "tw:flex tw:flex-wrap tw:items-baseline tw:justify-between tw:gap-x-2 tw:gap-y-0.5";
  const count = document.createElement("span");
  count.className = "tw:text-subtle";
  const details = document.createElement("button");
  details.type = "button";
  details.className =
    "tw:cursor-pointer tw:rounded-sm tw:border-0 tw:bg-transparent tw:p-0 tw:text-xs tw:font-medium tw:text-link tw:underline tw:underline-offset-2 tw:focus-visible:outline";
  details.textContent = "View day details";
  details.onclick = () => openDay(row.date);
  more.append(count, details);
  function updateMore() {
    const omitted = base.events.length - movements.childElementCount;
    if (omitted > 0) {
      count.textContent = `${omitted} more ${omitted === 1 ? "movement" : "movements"}`;
      movements.append(more);
    } else {
      more.remove();
    }
    movements.hidden = !movements.childElementCount;
  }
  // Keep the full financial totals, and reduce only the movement preview if
  // wrapping or a dense day would exceed the chart's available height.
  let shown = eventRows.length;
  updateMore();
  node.style.position = "absolute";
  node.style.visibility = "hidden";
  node.style.pointerEvents = "none";
  chart.append(node);
  while (shown && node.offsetHeight > chart.clientHeight - 18) {
    eventRows[--shown].remove();
    more.remove();
    updateMore();
  }
  node.remove();
  node.style.removeProperty("position");
  node.style.removeProperty("visibility");
  node.style.removeProperty("pointer-events");
  return node;
}
