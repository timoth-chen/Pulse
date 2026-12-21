import {
  dateText,
  money,
  signedMoney,
} from "../../components/financial/format";
import type { ForecastDay, ForecastEvent } from "./types";

const amountTone = (amount: number) =>
  amount > 0
    ? "tw:text-positive"
    : amount < 0
      ? "tw:text-negative"
      : "tw:text-ink";
const valueText = (amount: number, sign?: "in" | "out" | "net") =>
  amount === 0 && (sign === "in" || sign === "out")
    ? `${sign === "in" ? "+" : "−"}${money(0)}`
    : sign
      ? signedMoney(amount)
      : money(amount);

function movementIdentity(event: ForecastEvent) {
  if (event.awaitingImport)
    return { label: event.label, detail: "Awaiting bank import" };
  if (event.scheduledTransfer)
    return { label: event.label, detail: "Scheduled transfer" };
  switch (event.kind) {
    case "Card payment":
      return {
        label: event.label.replace(/ · full statement payment$/, ""),
        detail: event.estimated
          ? "Estimated statement payment"
          : "Recorded statement amount · scheduled payment",
      };
    case "Recorded":
      return { label: event.label, detail: "Posted transaction" };
    case "Income estimate":
    case "Spending estimate":
    case "Expected incoming payment":
      return { label: event.label, detail: "Estimated" };
    case "Expected outgoing payment":
      return { label: event.label, detail: "Scheduled transfer" };
    case "Scheduled incoming bill":
    case "Bill":
      return {
        label: event.label,
        detail: event.estimated
          ? "Estimated bill payment"
          : "Scheduled bill payment",
      };
    case "Loan":
      return { label: event.label, detail: "Scheduled loan payment" };
    case "Purchase":
    case "Planned card payment":
      return { label: event.label, detail: "Simulated purchase" };
    default:
      return {
        label: event.label,
        detail: event.estimated ? "Estimated" : "Planned movement",
      };
  }
}

function financialRow(
  label: string,
  amount: number,
  {
    sign,
    detail,
    tone,
    kind,
  }: {
    sign?: "in" | "out" | "net";
    detail?: string;
    tone?: string;
    kind?: "opening" | "in" | "out" | "net" | "closing" | "movement";
  } = {},
) {
  const row = document.createElement("div");
  if (kind) row.dataset.forecastRow = kind;
  row.className =
    "tw:grid tw:grid-cols-[minmax(0,1fr)_auto] tw:items-baseline tw:gap-x-3";
  const term = document.createElement("dt");
  term.className = "tw:min-w-0 tw:wrap-anywhere";
  term.textContent = label;
  if (detail) {
    const secondary = document.createElement("span");
    secondary.className =
      "tw:block tw:text-[0.6875rem] tw:font-normal tw:text-subtle";
    secondary.dataset.movementDetail = "";
    secondary.textContent = detail;
    term.append(secondary);
  }
  const value = document.createElement("dd");
  value.className = `tw:m-0 tw:text-end tw:whitespace-nowrap ${tone ?? (sign ? amountTone(amount) : "tw:text-ink")}`;
  value.dataset.tipAmount = "";
  value.textContent = valueText(amount, sign);
  row.append(term, value);
  return row;
}

const movementRows = (
  events: ForecastEvent[],
  count: number,
  sign: "in" | "out",
) =>
  events.slice(0, count).map((event) => {
    const { label, detail } = movementIdentity(event);
    const row = financialRow(label, event.amount, {
      sign,
      detail,
      kind: "movement",
    });
    row.classList.add("tw:ps-2");
    return row;
  });

export function createDailyBreakdown({
  baseline,
  scenario,
  difference,
  buffer,
  compact = false,
}: {
  baseline: ForecastDay;
  scenario?: ForecastDay;
  difference?: number;
  buffer: number;
  compact?: boolean;
}) {
  const node = document.createElement("section");
  node.className = `pulse-dashboard-ui tw:min-w-0 tw:tabular-nums tw:whitespace-normal ${compact ? "tw:text-xs tw:leading-tight" : "tw:text-sm"}`;
  node.setAttribute(
    "aria-label",
    `Daily cash flow for ${dateText(baseline.date)}`,
  );
  const date = document.createElement("p");
  date.className = "tw:mb-1.5! tw:font-semibold tw:text-ink";
  date.textContent = dateText(baseline.date);
  node.append(date);

  const opening = document.createElement("dl");
  opening.className =
    "tw:rounded-md tw:bg-quiet tw:px-2 tw:py-1.5 tw:font-medium tw:text-ink";
  opening.append(
    financialRow(
      scenario ? "Baseline opening balance" : "Opening balance",
      baseline.openingBalance,
      { kind: "opening" },
    ),
  );
  node.append(opening);

  const movements = document.createElement("dl");
  movements.className = "tw:my-1.5! tw:grid tw:gap-y-1.5 tw:px-2";
  const incoming = baseline.events.filter((event) => event.amount > 0);
  const outgoing = baseline.events.filter((event) => event.amount <= 0);
  const moneyIn = financialRow("Money in", baseline.incoming, {
    sign: "in",
    tone: "tw:text-positive",
    kind: "in",
  });
  const moneyOut = financialRow("Money out", -baseline.outgoing, {
    sign: "out",
    tone: "tw:text-negative",
    kind: "out",
  });
  moneyIn.classList.add("tw:font-semibold", "tw:text-positive");
  moneyOut.classList.add("tw:font-semibold", "tw:text-negative");
  node.append(movements);

  const totals = document.createElement("dl");
  totals.className =
    "tw:grid tw:gap-y-1.5 tw:border-t tw:border-line tw:pt-1.5";
  const net = financialRow("Net change", baseline.netChange, {
    sign: "net",
    kind: "net",
  });
  net.classList.add("tw:px-2", "tw:font-medium");
  const risk =
    baseline.balance < 0
      ? "tw:text-negative"
      : baseline.balance < buffer
        ? "tw:text-(--dash-warning)"
        : "tw:text-ink";
  const closing = financialRow(
    scenario ? "Baseline closing balance" : "Closing balance",
    baseline.balance,
    {
      kind: "closing",
      tone: risk,
      detail:
        baseline.balance < 0
          ? "Below zero"
          : baseline.balance < buffer
            ? "Below cash buffer"
            : undefined,
    },
  );
  closing.classList.add(
    "tw:rounded-md",
    "tw:bg-quiet",
    "tw:px-2",
    "tw:py-1.5",
    "tw:text-sm",
    "tw:font-semibold",
  );
  totals.append(net, closing);
  if (
    baseline.intradayLow < Math.min(baseline.openingBalance, baseline.balance)
  ) {
    const low = financialRow("Intraday low", baseline.intradayLow);
    low.classList.add("tw:px-2");
    totals.append(low);
  }
  node.append(totals);

  if (scenario) {
    const changes = document.createElement("dl");
    changes.className =
      "tw:mt-1.5! tw:grid tw:gap-y-0.5 tw:border-t tw:border-line tw:px-2 tw:pt-1.5";
    if (!compact || scenario.openingBalance !== baseline.openingBalance)
      changes.append(
        financialRow("Simulated opening balance", scenario.openingBalance),
      );
    if (!compact || scenario.sameDayPurchaseEffect)
      changes.append(
        financialRow(
          "Purchase effect this day",
          scenario.sameDayPurchaseEffect ?? 0,
          { sign: "net" },
        ),
      );
    changes.append(
      financialRow("Simulated closing balance", scenario.balance, {
        tone:
          scenario.balance < 0
            ? "tw:text-negative"
            : scenario.balance < buffer
              ? "tw:text-(--dash-warning)"
              : "tw:text-ink",
      }),
      financialRow("Cumulative difference", difference ?? 0, { sign: "net" }),
    );
    node.append(changes);
  }

  function showMovements(
    incomingCount = incoming.length,
    outgoingCount = outgoing.length,
  ) {
    movements.replaceChildren(
      moneyIn,
      ...movementRows(incoming, incomingCount, "in"),
      moneyOut,
      ...movementRows(outgoing, outgoingCount, "out"),
    );
  }
  if (!compact) showMovements();
  return {
    node,
    showMovements,
    incoming: incoming.length,
    outgoing: outgoing.length,
  };
}
