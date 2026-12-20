import type { createLayoutLifecycle } from "../../app/shell/layout-lifecycle";
import type { openAccountForm } from "../accounts/account-editor";
import type { Bill } from "../bills/types";
import type { LedgerTransaction } from "../transactions/ledger";
import type { Action } from "./types";

type DashboardModule = typeof import("./main");
type Scope = { profile: string; owner: string; version: number };
type Account = NonNullable<Parameters<typeof openAccountForm>[0]["account"]>;
type View = Extract<Action, { type: "navigate" }>["view"] | "dashboard";

export function createDashboardLifecycle({
  host,
  forecast,
  scope,
  active,
  layout,
  read,
  navigate,
  refreshForecast,
  account,
  updateBalance,
  editBill,
  transaction,
  expense,
  review,
  category,
  goal,
  samples,
}: {
  host: HTMLElement;
  forecast: HTMLElement;
  scope: () => Scope | undefined;
  active: () => boolean;
  layout: ReturnType<typeof createLayoutLifecycle>;
  read: <T>(path: string) => Promise<T>;
  navigate: (view: View, bill?: { id: string; date: string }) => void;
  refreshForecast: () => Promise<unknown>;
  account: (id: string) => Promise<unknown>;
  updateBalance: (record: Account) => Promise<unknown>;
  editBill: (bill: Bill) => Promise<unknown>;
  transaction: (transaction: LedgerTransaction) => Promise<unknown>;
  expense: () => Promise<unknown>;
  review: () => Promise<unknown>;
  category: (
    label: string,
    filters: { from: string; to: string },
  ) => Promise<unknown>;
  goal: (id: string) => Promise<unknown>;
  samples: (action: "add" | "remove") => Promise<void>;
}) {
  let dashboard: ReturnType<DashboardModule["mountDashboard"]> | undefined;
  let loading: Promise<DashboardModule> | undefined;
  let layoutEditRequest = 0;

  function current(previous: Scope) {
    const next = scope();
    return (
      active() &&
      next?.profile === previous.profile &&
      next.owner === previous.owner &&
      next.version === previous.version
    );
  }
  async function act(action: Action) {
    const initial = scope();
    if (!initial || !active()) return;
    switch (action.type) {
      case "navigate":
        navigate(action.view);
        break;
      case "account":
        await account(action.id);
        break;
      case "update-balance": {
        const { record } = await read<{ record: Account }>(
          `/api/account-detail/account/${encodeURIComponent(action.id)}`,
        );
        if (current(initial)) await updateBalance(record);
        break;
      }
      case "statement":
        navigate("bills", { id: action.id, date: action.statementDate });
        break;
      case "bill": {
        const { items } = await read<{ items: Bill[] }>("/api/bills");
        if (!current(initial)) return;
        const bill = items.find(({ id }) => id === action.id);
        if (!bill) throw new Error("This bill is no longer available.");
        await editBill(bill);
        break;
      }
      case "transaction": {
        const result = await read<{ transaction: LedgerTransaction }>(
          `/api/transactions/${encodeURIComponent(action.id)}`,
        );
        if (current(initial)) await transaction(result.transaction);
        break;
      }
      case "expense":
        await expense();
        break;
      case "review":
        await review();
        break;
      case "category":
        await category(action.label, { from: action.from, to: action.to });
        break;
      case "goal":
        await goal(action.goal.id);
        break;
    }
  }

  function render(immediate = false) {
    const selected = scope();
    if (!dashboard || !selected) return;
    dashboard.render(
      {
        owner: selected.owner,
        profile: selected.profile,
        ...layout.dashboard(selected.owner),
        forecast,
        layoutEditRequest,
        act,
        saveLayout: layout.saveDashboard,
        async sample(action) {
          await samples(action);
          await refresh();
        },
      },
      immediate,
    );
  }

  async function refresh() {
    const selected = scope();
    if (!selected || !active()) return;
    try {
      if (!dashboard) {
        loading ||= import("./main");
        const module = await loading;
        if (!current(selected)) return;
        dashboard ||= module.mountDashboard(host);
      } else {
        void dashboard.refresh(selected.profile, selected.owner);
      }
      render();
    } catch (error) {
      loading = undefined;
      if (!current(selected)) return;
      const status = document.createElement("p");
      status.setAttribute("role", "alert");
      status.textContent = "Dashboard unavailable. Reload Pulse to try again.";
      host.replaceChildren(status);
      console.error(error);
      return;
    }
    await refreshForecast();
  }

  document.addEventListener("pulse:financial-records-changed", () => {
    const selected = scope();
    if (selected) void dashboard?.invalidateFinancialReports(selected.profile);
  });

  return {
    render,
    refresh,
    customize() {
      layoutEditRequest++;
      if (!active()) navigate("dashboard");
      else render();
    },
  };
}
