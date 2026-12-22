import { useLayoutEffect } from "react";

export function useHeader({
  signedIn,
  active,
  detail,
  showAccountControls,
  navigate,
}: {
  signedIn: boolean;
  active: string;
  detail: boolean;
  showAccountControls: (visible: boolean) => void;
  navigate: (view: string) => void;
}) {
  useLayoutEffect(() => {
    const header = document.querySelector("body > header");
    const context = header?.querySelector<HTMLElement>(".header-page-context");
    const local = document.getElementById("pageHeaderLocal");
    const actions =
      document.querySelector<HTMLDetailsElement>("#headerActionsMenu");
    const overview = document.getElementById("accountHeaderTools");
    const exportButton = document.getElementById("downloadTxCsv");
    const shortcut = document.getElementById("calendarOverviewShortcut");
    const search = document.querySelector<HTMLInputElement>("#searchBox");
    if (!header || !context || !local || !actions || !overview || !exportButton)
      return;

    const matches = (element: HTMLElement) =>
      signedIn && !detail && element.dataset.contextView === active;
    for (const host of header.querySelectorAll<HTMLElement>(
      "[data-context-view]",
    )) {
      host.hidden = !matches(host);
      if (!host.hidden) continue;
      for (const disclosure of host.querySelectorAll<HTMLDetailsElement>(
        "details[open]",
      ))
        disclosure.open = false;
    }

    context.hidden = !signedIn;
    local.hidden = !local.querySelector("[data-context-view]:not([hidden])");
    actions.hidden = !actions.querySelector(
      "[data-context-view]:not([hidden])",
    );
    overview.hidden = !signedIn || detail || active !== "accounts";
    showAccountControls(!overview.hidden);
    exportButton.hidden = !signedIn || detail || active !== "transactions";

    const narrow = matchMedia("(max-width: 700px)");
    const compact = matchMedia(
      active === "budgets" ? "(max-width: 1500px)" : "(max-width: 1200px)",
    );
    function updateLayout() {
      if (!actions) return;
      actions.dataset.compact = String(compact.matches);
      actions.open = !actions.hidden && !compact.matches;
      if (search)
        search.placeholder = narrow.matches ? "Search…" : "Search transactions";
    }

    const close = (event: PointerEvent) => {
      if (
        compact.matches &&
        actions.open &&
        event.target instanceof Node &&
        !actions.contains(event.target)
      )
        actions.open = false;
    };
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (
        event.key !== "Escape" ||
        event.defaultPrevented ||
        !compact.matches ||
        !actions.open ||
        actions.hidden
      )
        return;
      if (document.querySelector("dialog[open], [data-slot='dialog-content']"))
        return;
      const focused = actions.contains(document.activeElement);
      actions.open = false;
      if (focused)
        actions.querySelector("summary")?.focus({ preventScroll: true });
    };
    const goDashboard = () => navigate("dashboard");
    shortcut?.addEventListener("click", goDashboard);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", dismissOnEscape);
    compact.addEventListener("change", updateLayout);
    narrow.addEventListener("change", updateLayout);
    updateLayout();

    const measure = () =>
      document.documentElement.style.setProperty(
        "--app-header-height",
        `${Math.ceil(header.getBoundingClientRect().height)}px`,
      );
    const geometry = new ResizeObserver(measure);
    geometry.observe(header);
    measure();

    return () => {
      geometry.disconnect();
      shortcut?.removeEventListener("click", goDashboard);
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", dismissOnEscape);
      compact.removeEventListener("change", updateLayout);
      narrow.removeEventListener("change", updateLayout);
    };
  }, [signedIn, active, detail, showAccountControls, navigate]);
}
