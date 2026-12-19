import type { Layout, WidgetId } from "../types";
export const widgets: Record<WidgetId, string> = {
  overview: "Income & spending",
  networth: "Net worth",
  funds: "Cash Outlook",
  budgets: "Budget",
  attention: "Action Centre",
  bills: "Upcoming bills",
  activity: "Recent activity",
  outlook: "Spending pace and outlook",
  trend: "Income & spending over time",
  spending: "Spending mix",
  investments: "Investments",
  savings: "Savings",
  largest: "Largest expenses",
  breakdown: "By person & account",
  flow: "Follow the money",
  recap: "Getting started",
};

export const variableDetail = new Set<WidgetId>([
  "activity",
  "bills",
  "budgets",
  "trend",
  "largest",
  "networth",
  "investments",
]);

const compositions: { name: string; widgets: WidgetId[] }[] = [
  { name: "overview", widgets: ["overview", "networth", "attention"] },
  {
    name: "commitments",
    widgets: ["budgets", "attention", "bills", "activity"],
  },
  { name: "trends", widgets: ["outlook", "trend"] },
  { name: "balances", widgets: ["spending", "investments", "savings"] },
];

export function widgetSections(layout: Layout) {
  const order = layout.order.filter(
    (id) => id === "funds" || !layout.hidden.includes(id),
  );
  const sections: { name?: string; widgets: WidgetId[] }[] = [];
  for (let index = 0; index < order.length; ) {
    const composition = compositions.find(({ widgets }) =>
      widgets.every(
        (id, position) => id === order[index + position] && !layout.sizes[id],
      ),
    );
    const section = composition ?? { widgets: [order[index]] };
    sections.push(section);
    index += section.widgets.length;
  }
  return sections;
}
