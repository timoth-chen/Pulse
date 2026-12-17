let activePulseView = "dashboard";
let shellModule;
let paintShell;
let shellEditRequest = 0;

async function initApplicationShell() {
  shellModule ||= import("/dashboard-assets/shell.js").catch((error) => {
    shellModule = undefined;
    throw error;
  });
  const routes = await shellModule;
  configurePulseRoutes(routes);
  const { mountApplicationShell } = routes;
  paintShell ||= mountApplicationShell($("shellRoot"));
  renderApplicationShell();
}

function renderApplicationShell() {
  if (!paintShell) return;
  const signedIn = document.body.classList.contains("signed-in");
  const themeHost = $("shellTheme");
  const themeParent = signedIn ? $("shellSidebarTheme") : compactTopbar;
  if (themeHost.parentElement !== themeParent)
    themeParent.insertBefore(themeHost, signedIn ? null : $("ownerSwitcher"));
  const links = [...PulseLayout.sidebar, ["settings", "Settings"], ["forecast", "Forecast"]]
    .map(([id, label]) => ({ id, label, href: pagePaths[id] }));
  paintShell({
    signedIn,
    active: activePulseView,
    links,
    layout: personalLayout.sidebar,
    profile: { owner: selectedOwner, scopes: scopeOwners, onSelect: (owner) => void setOwnerScope(owner) },
    editRequest: shellEditRequest,
    navigate: goView,
    saveSidebar: async (sidebar) => {
      const saved = await put("/api/preferences/layout", { section: "sidebar", layout: { sidebar } });
      applyPersonalLayout(saved.layout, saved);
    },
  });
}

function requestSidebarEditor() {
  shellEditRequest++;
  renderApplicationShell();
}

const compactPageHeading = document.querySelector(".page-heading");
const compactPageActions = document.querySelector(".page-actions");
const compactHeaderContext = document.querySelector(".header-page-context");
const compactTopbar = document.querySelector(".topbar");
const compactTransactionTabs = document.querySelector("#view-transactions>.workspace-tabs");
const compactTabsHome = document.createComment("Transaction tools stay with the legacy ledger outside its route");
compactTransactionTabs.before(compactTabsHome);

function positionLegacyPageControls() {
  const signed = document.body.classList.contains("signed-in");
  const transactions = signed && !$("view-transactions").classList.contains("hidden");
  compactHeaderContext.classList.toggle("compact-header-hidden", !signed);
  compactPageActions.classList.toggle("compact-header-hidden", !signed || compactPageHeading.classList.contains("hidden"));
  if (transactions && compactTransactionTabs.parentNode !== compactHeaderContext)
    compactHeaderContext.append(compactTransactionTabs);
  else if (!transactions && compactTransactionTabs.parentNode === compactHeaderContext)
    compactTabsHome.after(compactTransactionTabs);
}

const shellCompatibilityObserver = new MutationObserver(positionLegacyPageControls);
for (const node of [document.body, $("view-transactions"), compactPageHeading])
  shellCompatibilityObserver.observe(node, { attributes: true, attributeFilter: ["class"] });
positionLegacyPageControls();
