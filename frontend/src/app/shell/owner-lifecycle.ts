import type { LayoutPreferences } from "./layout-lifecycle";

type Owner = { value: string; label: string };
type Profile = { id: string; name: string };
type Preference = LayoutPreferences & { defaultView: "me" | "everyone" };
type State = {
  owner: string;
  version: number;
  owners: Owner[];
  profile: Profile | null;
  defaultView: Preference["defaultView"];
};
type Read = <T>(path: string) => Promise<T>;

const ownerName = (owner: string) =>
  owner === "__joint__" ? "Joint" : owner === "__unassigned__" ? "" : owner;
const scopeLabel = (state: State) =>
  state.owners.find((row) => row.value === state.owner)?.label || "Everyone";
const message = (reason: unknown) =>
  reason instanceof Error ? reason.message : "Try again.";

export function createOwnerLifecycle({
  state,
  bumpVersion,
  selectOwner,
  setOwners,
  setDefault,
  read,
  applyPreferences,
  renderShell,
  closeEditors,
  clearWorkspaces,
  resetEntityScope,
  refreshDashboard,
  refreshForecast,
  refreshAccounts,
  refreshView,
  accountOverview,
  refreshSettings,
}: {
  state: () => State;
  bumpVersion: () => number;
  selectOwner: (owner: string) => void;
  setOwners: (owners: Owner[]) => void;
  setDefault: (view: Preference["defaultView"]) => void;
  read: Read;
  applyPreferences: (values: Preference) => void;
  renderShell: () => void;
  closeEditors: () => void;
  clearWorkspaces: () => void;
  resetEntityScope: () => void;
  refreshDashboard: () => Promise<unknown> | undefined;
  refreshForecast: () => Promise<unknown> | undefined;
  refreshAccounts: () => Promise<unknown>;
  refreshView: () => Promise<unknown> | undefined;
  accountOverview: () => Promise<unknown> | undefined;
  refreshSettings: () => void;
}) {
  function node<T extends HTMLElement = HTMLElement>(id: string) {
    const result = document.getElementById(id);
    if (!result) throw new Error(`The application is missing ${id}.`);
    return result as T;
  }
  const app = node("appView");
  const feedback = node("scopeFeedback");
  const status = node("scopeStatus");
  const retryButton = node<HTMLButtonElement>("retryOwnerScope");
  const ownerControl = node("ownerSwitcher");
  const exportLink = node<HTMLAnchorElement>("scopedExport");
  const headerControls = [
    ".header-page-context",
    ".page-actions",
    "#dashboardHeaderActions",
    "#billsHeaderActions",
    "#quickExpense",
    "#quickExpenseHost",
    "#dashboardReportingAction",
    "#pageHeaderLocal",
    ".header-page-context > .workspace-tabs",
    "#pageHeaderActions",
    "#headerActionsMenu",
    "#accountHeaderTools",
  ];

  function render() {
    const current = state();
    status.textContent = current.owner
      ? `Viewing ${scopeLabel(current)} across Pulse`
      : "Viewing everyone across Pulse";
    status.dataset.owner = current.owner;
    exportLink.href = `/api/export${current.owner ? `?scopeOwner=${encodeURIComponent(current.owner)}` : ""}`;
    renderShell();
  }
  function showFeedback(text: string, error = false) {
    const masked = Boolean(text);
    app.classList.toggle("scope-loading", masked);
    app.setAttribute("aria-busy", String(masked && !error));
    app
      .querySelectorAll<HTMLElement>(":scope > [id^='view-'], :scope > nav")
      .forEach((surface) => {
        surface.inert =
          masked ||
          (surface.id === "mainNavigation" &&
            matchMedia("(max-width: 900px)").matches &&
            !document.body.classList.contains("sidebar-open"));
        if (surface.id === "mainNavigation")
          surface.classList.toggle("tw:opacity-50", masked);
      });
    for (const selector of headerControls) {
      const control = document.querySelector<HTMLElement>(selector);
      if (control) {
        control.inert = masked;
        if (selector !== ".header-page-context")
          control.classList.toggle("tw:opacity-50", masked);
      }
    }
    feedback.hidden = !masked;
    const label = feedback.querySelector("p");
    if (label) label.textContent = text;
    retryButton.hidden = !error;
    if (masked) status.textContent = text;
  }
  function updateFormOwners(previous: string) {
    const owner = ownerName(state().owner);
    for (const id of ["txPerson", "hPerson"]) {
      const control = document.getElementById(id) as
        | HTMLInputElement
        | HTMLSelectElement
        | null;
      if (control && (!control.value || control.value === previous))
        control.value = owner;
    }
  }

  async function initialize() {
    const before = state();
    const version = bumpVersion();
    const [owners, preferences] = await Promise.all([
      read<{ items: Owner[] }>("/api/owners"),
      read<Preference>("/api/preferences"),
    ]);
    if (
      state().version !== version ||
      state().profile?.id !== before.profile?.id
    )
      return;
    const choices = owners.items.filter(
      (row) => row.value !== "__unassigned__",
    );
    setOwners(choices);
    applyPreferences(preferences);
    setDefault(preferences.defaultView);
    let owner =
      preferences.defaultView === "everyone" ? "" : before.profile?.name || "";
    if (owner && !choices.some((row) => row.value === owner)) {
      owner = "";
      try {
        localStorage.removeItem("pulse-owner");
      } catch {}
    }
    selectOwner(owner);
    render();
    updateFormOwners(ownerName(before.owner));
  }

  async function change(
    owner: string,
    { retry = false }: { retry?: boolean } = {},
  ) {
    const before = state();
    if (owner === before.owner && !retry) return;
    const version = bumpVersion();
    const label =
      before.owners.find((row) => row.value === owner)?.label || "Everyone";
    const current = () =>
      state().version === version && state().profile?.id === before.profile?.id;
    showFeedback(`Loading ${label}…`);
    try {
      closeEditors();
      document
        .querySelectorAll<HTMLDialogElement>("dialog[open]")
        .forEach((dialog) => {
          dialog.close();
        });
      selectOwner(owner);
      clearWorkspaces();
      for (const id of [
        "fPerson",
        "fAccount",
        "fCategory",
        "accountsSpecific",
      ]) {
        const control = document.getElementById(id) as
          | HTMLInputElement
          | HTMLSelectElement
          | null;
        if (control) control.value = "";
      }
      resetEntityScope();
      updateFormOwners(ownerName(before.owner));
      render();
      status.textContent = `Loading ${label}…`;
      await refreshAccounts();
      if (!current()) return;
      const detail = node("view-account-detail");
      const workspace = detail.classList.contains("hidden")
        ? refreshView()
        : accountOverview();
      await Promise.all([refreshDashboard(), refreshForecast(), workspace]);
      if (!current()) return;
      showFeedback("");
      status.textContent = `Viewing ${label} across Pulse`;
    } catch (reason) {
      if (current())
        showFeedback(`Could not load ${label}. ${message(reason)}`, true);
    }
  }

  retryButton.onclick = () => {
    const choice = [
      ...ownerControl.querySelectorAll<HTMLElement>(
        "[aria-pressed=true], #activeProfile",
      ),
    ].find((element) => element.getClientRects().length);
    choice?.focus({ preventScroll: true });
    return change(state().owner, { retry: true });
  };

  return {
    initialize,
    change,
    async refreshChoices() {
      const profile = state().profile?.id;
      const [owners, me] = await Promise.all([
        read<{ items: Owner[] }>("/api/owners"),
        read<{ householdUsers: Profile[] }>("/api/me"),
      ]);
      if (profile !== state().profile?.id) return;
      setOwners(owners.items.filter((row) => row.value !== "__unassigned__"));
      node("logoutBtn").classList.toggle(
        "hidden",
        me.householdUsers.length < 2,
      );
      render();
      refreshSettings();
    },
  };
}
