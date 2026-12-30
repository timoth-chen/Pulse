import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import { widgets } from "../layout/widgets";
import type { Action, WidgetId } from "../types";
export type Run = (action: Action) => void;
export function Panel({
  id,
  action,
  children,
  note,
}: {
  id: WidgetId;
  action?: ReactNode;
  children: ReactNode;
  note?: string;
}) {
  return (
    <section
      aria-labelledby={`dash-${id}`}
      className={id === "trend" ? "pulse-panel tw:pb-6!" : "pulse-panel"}
    >
      <div className="pulse-widget-header">
        <div>
          <h2 id={`dash-${id}`} className="pulse-heading">
            {widgets[id]}
          </h2>
          {note && <p className="tw:text-xs tw:text-subtle">{note}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

const dashboardPaths = {
  accounts: "/accounts",
  bills: "/recurring",
  budgets: "/budget",
  investments: "/investments",
  goals: "/savings",
  transactions: "/transactions",
  calendar: "/calendar",
  import: "/import",
};

export function ActionLink({
  run,
  view,
  children,
}: {
  run: Run;
  view: Extract<Action, { type: "navigate" }>["view"];
  children: ReactNode;
}) {
  return (
    <a
      className="pulse-context-link"
      href={dashboardPaths[view]}
      onClick={(event) => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
          return;
        event.preventDefault();
        run({ type: "navigate", view });
      }}
    >
      {children}
      <ArrowUpRight aria-hidden size={14} />
    </a>
  );
}
