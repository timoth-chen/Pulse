import { openLedgerRoute } from "../../features/transactions/navigation";
import {
  accountPath,
  pagePaths,
  resolveRoute,
  transactionEntityPath,
  transactionPath,
} from "./routes";

type Page = keyof typeof pagePaths;
type BillTarget = { id: string; date: string };
type LedgerActions<Transaction> = Parameters<
  typeof openLedgerRoute<Transaction>
>[2];
type RouteContext<Transaction> = {
  signedIn: () => boolean;
  scopeVersion: () => number;
  closeDetail: () => void;
  renderNavigation: () => void;
  onSwitch: () => void;
  closeAccountDetail: () => void;
  resetLedger: () => void;
  rememberLedger: () => void;
  restoreLedger: () => boolean;
  features: Record<
    Page,
    {
      enter: (target?: BillTarget) => undefined | Promise<unknown>;
      scopeRefresh?: () => undefined | Promise<unknown>;
      leave?: (next: Page) => void;
    }
  >;
  openAccount: (key: string) => Promise<void>;
  ledger: Omit<LedgerActions<Transaction>, "current">;
};

export function createRouteController<Transaction>(
  context: RouteContext<Transaction>,
) {
  let revision = 0;
  let restoring = false;
  let suppressHistory = 0;
  let activeView: Page = "dashboard";
  let deferred = false;

  function deferIfOffline() {
    deferred = !navigator.onLine;
    return deferred;
  }

  function record(path: string) {
    if (
      !restoring &&
      !suppressHistory &&
      `${location.pathname}${location.search}` !== path
    )
      history.pushState({}, "", path);
  }

  function enter(
    view: Page,
    target?: BillTarget,
    load = true,
    returnToLedger = false,
  ) {
    const previous = activeView;
    if (previous !== view) {
      context.onSwitch();
      context.features[previous].leave?.(view);
    }
    activeView = view;
    document.body.dataset.activeView = view;
    if (view === "transactions") {
      if (location.pathname === "/transactions")
        history.scrollRestoration = "manual";
      const summary = document.querySelector<HTMLDetailsElement>(
        ".transaction-statistics",
      );
      if (summary) summary.open = true;
      if (returnToLedger || (!restoring && !suppressHistory))
        context.resetLedger();
    }
    for (const id of [...Object.keys(pagePaths), "account-detail"])
      document
        .getElementById(`view-${id}`)
        ?.classList.toggle("hidden", id !== view);
    document.querySelector(".page-heading")?.removeAttribute("hidden");
    context.closeAccountDetail();
    context.renderNavigation();
    if (returnToLedger && context.restoreLedger()) return;
    const result = load ? context.features[view].enter(target) : undefined;
    window.scrollTo({ top: 0, behavior: "instant" });
    return result;
  }

  async function restore() {
    const version = ++revision;
    if (deferIfOffline()) return;
    if (document.readyState !== "complete")
      await new Promise<void>((resolve) =>
        window.addEventListener("load", () => resolve(), { once: true }),
      );
    if (version !== revision) return;
    restoring = true;
    try {
      context.closeDetail();
      const route = resolveRoute(location.pathname);
      if (route.kind === "ledger" && route.path === "/transactions") {
        await enter("transactions", undefined, true, true);
      } else if (route.kind === "ledger") {
        const scope = context.scopeVersion();
        await openLedgerRoute(route.path, location.search, {
          ...context.ledger,
          current: () =>
            version === revision && scope === context.scopeVersion(),
        });
      } else if (route.kind === "account") {
        enter("accounts", undefined, false);
        await context.openAccount(route.key);
      } else {
        if ("canonical" in route) history.replaceState({}, "", route.canonical);
        await enter(route.id);
      }
    } finally {
      if (version === revision) restoring = false;
    }
  }

  window.addEventListener("popstate", () => {
    if (context.signedIn()) void restore();
  });

  return {
    restore,
    get view() {
      return activeView;
    },
    get restoring() {
      return restoring || suppressHistory > 0;
    },
    navigate(view: string, target?: BillTarget) {
      if (!Object.hasOwn(pagePaths, view)) return;
      // An explicit navigation supersedes any delayed deep-link read.
      revision++;
      restoring = false;
      context.closeDetail();
      const page = view as Page;
      record(pagePaths[page]);
      if (deferIfOffline()) return;
      return enter(
        page,
        target,
        true,
        page === "transactions" && activeView !== page,
      );
    },
    refreshScope() {
      const feature = context.features[activeView];
      return feature.scopeRefresh ? feature.scopeRefresh() : feature.enter();
    },
    resumeDeferredRoute() {
      if (deferred) return restore();
    },
    navigateLedgerTool(tab: string) {
      revision++;
      restoring = false;
      context.closeDetail();
      if (tab !== "all") context.rememberLedger();
      context.ledger.enter(tab);
    },
    enterLedger() {
      enter("transactions", undefined, false);
    },
    withEntityRoute(fromHistory: boolean, configure: () => void) {
      if (!fromHistory) {
        revision++;
        restoring = false;
        context.closeDetail();
      }
      suppressHistory++;
      try {
        enter("transactions", undefined, false);
        configure();
      } finally {
        suppressHistory--;
      }
    },
    recordAccount(key: string) {
      if (activeView !== "accounts") enter("accounts", undefined, false);
      const path = accountPath(key);
      if (location.pathname !== path) record(path);
    },
    recordEntity(
      kind: Parameters<typeof transactionEntityPath>[0],
      name: string,
      filters?: Parameters<typeof transactionEntityPath>[2],
    ) {
      record(transactionEntityPath(kind, name, filters));
    },
    recordTransactionTab(tab: string) {
      if (
        !document
          .getElementById("view-transactions")
          ?.classList.contains("hidden")
      )
        record(transactionPath(tab));
    },
  };
}
