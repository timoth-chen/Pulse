import type { pagePaths } from "./routes";

type Page = keyof typeof pagePaths;

export function createHeaderControls(
  navigate: (view: Page) => void,
  showAccountControls: (visible: boolean) => void,
) {
  function element<T extends HTMLElement = HTMLElement>(selector: string) {
    const node = document.querySelector<T>(selector);
    if (!node)
      throw new Error(`Missing application header control ${selector}.`);
    return node;
  }
  const header = element("body > header");
  const topbar = element(".topbar");
  const ownerSwitcher = element("#ownerSwitcher");
  const heading = element(".page-heading");
  const generalActions = element(".page-actions");
  const context = element(".header-page-context");
  const local = element("#pageHeaderLocal");
  const actions = element("#pageHeaderActions");
  const menu = element<HTMLDetailsElement>("#headerActionsMenu");
  const menuContent = element("#headerActionsMenu .header-actions-content");
  const transactionTabs = element("#view-transactions > .workspace-tabs");
  const transactionsHome = document.createComment("Transaction tabs");
  transactionTabs.before(transactionsHome);

  const entries: {
    view: Page;
    node: HTMLElement;
    home: Comment;
    destination: HTMLElement;
  }[] = [];
  const register = (view: Page, selector: string, destination = local) => {
    const node = element(selector);
    const home = document.createComment("Page control home");
    node.before(home);
    entries.push({ view, node, home, destination });
  };
  register("budgets", "#budgetMonthSlot");
  register("budgets", "#budgetActions", actions);
  register("payroll", ".payroll-toolbar > .toolbar-actions:first-child");
  register("investments", ".investment-toolbar", actions);
  register("accounts", "#downloadAccounts", actions);
  register("tools", "#financialToolNavigation");
  register("payoff", "#loanHeaderActions", actions);
  register("calendar", "#cashCalendarNavigation");
  register("calendar", "#calendarOverviewShortcut", actions);
  register("calendar", "#addCalendarTransfer", actions);
  register("calendar", "#exportCashCalendar", actions);
  element("#calendarOverviewShortcut").addEventListener("click", () =>
    navigate("dashboard"),
  );

  const accountTools = element("#accountHeaderTools");
  const search = element<HTMLInputElement>("#searchBox");

  function layoutActions() {
    const hasActions = actions.children.length > 0;
    let compact =
      hasActions && window.matchMedia("(max-width: 1200px)").matches;
    if (hasActions && !compact) {
      if (actions.parentElement !== topbar) topbar.insertBefore(actions, menu);
      menu.classList.add("hidden");
      topbar.classList.add("measuring-page-actions");
      compact = topbar.scrollWidth > topbar.clientWidth + 1;
      topbar.classList.remove("measuring-page-actions");
      // A flex row can wrap without reporting horizontal overflow. Move
      // secondary actions into their existing menu when the profile choice
      // would otherwise fall onto another desktop row.
      if (!compact) {
        const profile = ownerSwitcher.getBoundingClientRect();
        const actionBounds = actions.getBoundingClientRect();
        compact =
          profile.height > 0 &&
          actionBounds.height > 0 &&
          (profile.top >= actionBounds.bottom ||
            profile.bottom <= actionBounds.top);
      }
    }
    menu.classList.toggle("hidden", !compact);
    if (compact) {
      if (actions.parentElement !== menuContent) menuContent.append(actions);
    } else {
      if (actions.parentElement !== topbar) topbar.insertBefore(actions, menu);
      menu.open = false;
    }
  }

  let frame: number | undefined;
  function updateGeometry() {
    frame = undefined;
    layoutActions();
    document.documentElement.style.setProperty(
      "--app-header-height",
      `${Math.ceil(header.getBoundingClientRect().height)}px`,
    );
    const narrow = window.innerWidth <= 700;
    search.placeholder = narrow ? "Search…" : "Search transactions";
  }
  const scheduleGeometry = () => {
    if (frame === undefined) frame = requestAnimationFrame(updateGeometry);
  };
  const surfaces = new Map(
    entries.map(({ view }) => [view, element(`#view-${view}`)]),
  );
  surfaces.set("transactions", element("#view-transactions"));
  const visible = (view: Page) =>
    !surfaces.get(view)?.classList.contains("hidden");

  function position() {
    const signed = document.body.classList.contains("signed-in");
    const ledger = signed && visible("transactions");
    context.classList.toggle("compact-header-hidden", !signed);
    generalActions.classList.toggle(
      "compact-header-hidden",
      !signed || heading.classList.contains("hidden"),
    );
    if (ledger && transactionTabs.parentElement !== context)
      context.append(transactionTabs);
    else if (!ledger && transactionTabs.parentElement === context)
      transactionsHome.after(transactionTabs);
    const accountOverview = signed && visible("accounts");
    accountTools.classList.toggle("hidden", !accountOverview);
    showAccountControls(accountOverview);
    for (const { view, node, home, destination } of entries) {
      if (signed && visible(view)) {
        if (node.parentElement !== destination) destination.append(node);
      } else if (node.parentElement === destination) {
        node
          .querySelectorAll<HTMLDetailsElement>("details[open]")
          .forEach((details) => {
            details.open = false;
          });
        if (node instanceof HTMLDetailsElement) node.open = false;
        home.after(node);
        if (destination === actions) menu.open = false;
      }
    }
    local.classList.toggle("hidden", !local.children.length);
    actions.classList.toggle("hidden", !actions.children.length);
    scheduleGeometry();
  }

  window.addEventListener("resize", scheduleGeometry);
  const geometry = new ResizeObserver(scheduleGeometry);
  geometry.observe(header);
  geometry.observe(actions);
  document.addEventListener("pointerdown", (event) => {
    if (
      menu.open &&
      event.target instanceof Node &&
      !menu.contains(event.target)
    )
      menu.open = false;
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") menu.open = false;
  });
  position();
  return { position, topbar };
}
