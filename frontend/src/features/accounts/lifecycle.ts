import { dateText, money } from "../../components/financial/format";
import type { mountWorthAttribution } from "../dashboard/main";
import type { openAccountForm } from "./account-editor";
import type * as Balance from "./balance-history";
import type * as Views from "./overview";
import type { mountAccountControls } from "./overview-controls";

type Reader = <T>(path: string, options?: RequestInit) => Promise<T>;
type Scope = {
  profile: string;
  owner: string;
  person: string;
  version: number;
};
type Choice = { value: string; label: string };
type Account = NonNullable<Parameters<typeof openAccountForm>[0]["account"]> & {
  person?: string;
};
type Chart = Parameters<typeof Balance.renderBalanceChart>[1];
type History = Parameters<typeof Balance.renderAccountHistory>[1];
type Groups = Parameters<
  ReturnType<typeof Views.mountAccountsOverview>["render"]
>[0]["groups"];
type Summary = NonNullable<
  Parameters<ReturnType<typeof Views.mountAccountsSummary>>[0]
>;
type Attribution = Parameters<ReturnType<typeof mountWorthAttribution>>[0];
type Breakdown = Parameters<typeof Balance.renderAccountBreakdown>[1];

type Overview = Summary & {
  groups: (Omit<Groups[number], "items"> & {
    items: (Groups[number]["items"][number] & { balanceRecordedAt?: string })[];
  })[];
  accountOptions: { value: string; label: string }[];
  change: number | null;
  changePercent: number | null;
  history: Chart["points"];
  attribution?: Attribution;
  breakdown?: Breakdown["points"];
  frequency: string;
};

export const accountTypeNames: Record<string, string> = {
  checking: "Chequing",
  savings: "Savings",
  cash: "Cash",
  investment: "Investment",
  credit: "Credit card",
  other: "Other asset",
  loan: "Loan",
};

export function accountOwnerLabel(row: { owners?: string[]; person?: string }) {
  return row.owners?.length
    ? row.owners.join(", ")
    : row.person || "Owner not set";
}

function element<T extends HTMLElement = HTMLElement>(id: string) {
  const node = document.getElementById(id);
  if (!node) throw Error(`Accounts control ${id} is unavailable.`);
  return node as T;
}

export function createAccountsLifecycle({
  scope,
  view,
  read,
  write,
  update,
  remove,
  controls,
  accounts,
  owners,
  changeOwnerChoices,
  refreshAccounts,
  openDetail,
  currentDetail,
  refreshDetail,
  refreshDashboard,
  navigate,
}: {
  scope: () => Scope | undefined;
  view: () => string;
  read: Reader;
  write: (path: string, body: unknown) => Promise<unknown>;
  update: (path: string, body: unknown) => Promise<unknown>;
  remove: (path: string) => Promise<unknown>;
  controls: ReturnType<typeof mountAccountControls>;
  accounts: () => { id: string; type?: string; name: string }[];
  owners: () => Choice[];
  changeOwnerChoices: () => Promise<unknown>;
  refreshAccounts: () => Promise<void>;
  openDetail: (id: string) => Promise<void>;
  currentDetail: () => string | null;
  refreshDetail: () => Promise<void>;
  refreshDashboard: () => Promise<void>;
  navigate: (view: "accounts") => void;
}) {
  const message = element("accountsMsg");
  const range = element<HTMLSelectElement>("accountsRange");
  const frequency = element<HTMLSelectElement>("accountsFrequency");
  const chartMode = element<HTMLSelectElement>("accountsChartMode");
  const chartControls = element("accountsChartControls");
  let mountedTabs = false;
  let overview: Overview | undefined;
  let version = 0;
  let editorVersion = 0;
  let closeEditor: (() => void) | undefined;
  let balanceViews: typeof Balance | undefined;
  let roster: ReturnType<typeof Views.mountAccountsOverview> | undefined;
  let summary: ReturnType<typeof Views.mountAccountsSummary> | undefined;
  let attribution: ReturnType<typeof mountWorthAttribution> | undefined;
  const generations = new WeakMap<HTMLElement, number>();

  const parts = () => import("./overview");
  const messageText = (error: unknown) =>
    error instanceof Error ? error.message : String(error);

  function session() {
    const before = scope();
    if (!before) return undefined;
    const path = location.pathname;
    return {
      ...before,
      current() {
        const next = scope();
        return (
          before.profile === next?.profile &&
          before.owner === next.owner &&
          before.version === next.version
        );
      },
      samePage: () => path === location.pathname,
    };
  }

  async function scopedRead<Response>(url: string) {
    const captured = scope();
    if (!captured) throw Error("An active profile is required.");
    const { readAccounts } = await parts();
    return readAccounts<Response>({
      profile: captured.profile,
      owner: captured.owner,
      url,
      get: read,
    });
  }

  function disposeBalance(host: HTMLElement | null) {
    if (!host) return;
    generations.set(host, (generations.get(host) ?? 0) + 1);
    balanceViews?.disposeBalanceView(host);
  }

  async function showBalance(
    host: HTMLElement,
    render: (views: typeof Balance) => void,
  ) {
    const generation = (generations.get(host) ?? 0) + 1;
    generations.set(host, generation);
    const current = () =>
      host.isConnected && generations.get(host) === generation;
    try {
      balanceViews ??= await import("./balance-history");
      if (current()) render(balanceViews);
    } catch (error) {
      if (current()) host.textContent = messageText(error);
    }
  }

  function chart(host: HTMLElement, model: Chart) {
    return showBalance(host, (views) => views.renderBalanceChart(host, model));
  }

  function history(host: HTMLElement, model: History) {
    return showBalance(host, (views) =>
      views.renderAccountHistory(host, model),
    );
  }

  function clear() {
    version++;
    editorVersion++;
    closeEditor?.();
    closeEditor = undefined;
    disposeBalance(document.getElementById("accountsChart"));
    disposeBalance(document.getElementById("accountsHistoryPanel"));
    overview = undefined;
    element("accountsNetWorth").textContent = "—";
    element("accountsChange").textContent = "";
    roster?.clear();
    summary?.(null);
    attribution?.(null);
  }

  function paintChart() {
    const data = overview;
    if (!data) return;
    element("accountsAssets").textContent = money(data.totalAssets);
    element("accountsLiabilities").textContent = money(data.totalLiabilities);
    element("accountsDebtRatio").textContent =
      data.totalAssets > 0
        ? `${((data.totalLiabilities / data.totalAssets) * 100).toFixed(1)}%`
        : "—";
    const mode = chartMode.value;
    frequency.classList.toggle("hidden", mode !== "breakdown");
    range.disabled = mode === "allocation";
    element("accountsChartHelp").textContent =
      mode === "allocation" ? "Select an account type to filter the list." : "";
    const host = element("accountsChart");
    if (mode === "performance")
      return chart(host, { points: data.history, label: "Net worth" });
    const filter = controls.filterGroup;
    return showBalance(host, (views) => {
      if (mode === "breakdown")
        views.renderAccountBreakdown(host, {
          points: data.breakdown || [],
          frequency: data.frequency,
          filter,
        });
      else views.renderAccountAllocation(host, { data, filter });
    });
  }

  async function setVisibility(key: string, visible: boolean) {
    const [kind, id] = key.split(":");
    await update(
      `/api/${kind === "loan" ? "loans" : "accounts"}/${encodeURIComponent(id)}`,
      { includeInOverview: visible },
    );
  }

  function paintRoster() {
    const data = overview;
    const current = session();
    if (!data || !roster || !current) return;
    roster.render({
      scope: JSON.stringify([current.profile, current.owner]),
      groups: data.groups,
      search: controls.filters.q,
      sort: controls.sort,
      open: (id) => void openDetail(id),
      async show(key, visible) {
        if (!current.current()) return;
        try {
          await setVisibility(key, visible);
          if (current.current()) {
            await load();
            void refreshDashboard();
          }
        } catch (error) {
          if (current.current()) message.textContent = messageText(error);
        }
      },
    });
  }

  async function load() {
    const captured = session();
    if (!captured) return;
    const request = ++version;
    const current = () => request === version && captured.current();
    const query = new URLSearchParams({
      period: range.value,
      frequency: frequency.value,
      ...controls.filters,
    });
    const destination = new URLSearchParams(location.search);
    const evidence = destination.get("evidence") === "movements";
    if (evidence) {
      for (const key of ["period", "from", "to", "account"]) {
        const value = destination.get(key);
        if (value) query.set(key, value);
      }
      if (query.get("period") !== "reporting")
        range.value = query.get("period") || range.value;
    }
    try {
      const [data, module] = await Promise.all([
        scopedRead<Overview>(`/api/accounts-overview?${query}`),
        parts(),
      ]);
      if (!current()) return;
      if (!mountedTabs) {
        const { mountBalanceTabs } = await import("./balance-tabs");
        if (!current()) return;
        mountBalanceTabs(element("accountsBalanceTabs"), (showHistory) => {
          chartControls.classList.toggle("hidden", showHistory);
          if (!showHistory) void paintChart();
        });
        mountedTabs = true;
      }
      overview = data;
      controls.setOptions(data.accountOptions);
      element("accountsNetWorth").textContent = money(data.netWorth);
      const percent =
        data.changePercent === null
          ? ""
          : ` (${data.changePercent > 0 ? "+" : ""}${data.changePercent}%)`;
      const since = data.history[0]?.date;
      element("accountsChange").textContent =
        data.change === null || !since
          ? "No earlier balance available for this period."
          : `${data.change >= 0 ? "+" : "−"}${money(Math.abs(data.change))}${percent} since ${dateText(since)}`;
      void history(element("accountsHistoryPanel"), {
        points: data.history,
        label: "Net worth",
      });
      void paintChart();
      const host = element("accountList");
      host.classList.add("pulse-dashboard-ui");
      roster ??= module.mountAccountsOverview(host);
      paintRoster();
      summary ??= module.mountAccountsSummary(element("accountsSummary"));
      summary(data);
      message.textContent = "";
      if (data.attribution) {
        const { mountWorthAttribution } = await import("../dashboard/main");
        if (current()) {
          attribution ??= mountWorthAttribution(element("accountsAttribution"));
          attribution(data.attribution, evidence);
          if (evidence) {
            const host = element("accountsAttribution");
            const observer = new MutationObserver(() => {
              const section = Array.from(host.querySelectorAll("details")).find(
                (item) =>
                  item
                    .querySelector("summary")
                    ?.textContent?.includes("What changed net worth"),
              );
              if (!section) return;
              observer.disconnect();
              section.open = true;
              section.scrollIntoView({ block: "start" });
              section.querySelector("summary")?.focus({ preventScroll: true });
            });
            observer.observe(host, { childList: true, subtree: true });
            window.setTimeout(() => observer.disconnect(), 1500);
          }
        }
      } else attribution?.(null);
    } catch (error) {
      if (current()) message.textContent = messageText(error);
    }
  }

  async function edit(
    account?: Account,
    { updateBalance = false, statement = false } = {},
  ) {
    const captured = session();
    if (!captured || (updateBalance && !account)) return;
    const request = ++editorVersion;
    const current = () =>
      request === editorVersion && captured.current() && captured.samePage();
    const check = () => {
      if (!current())
        throw Error("The owner view changed. Reopen the account.");
    };
    const endpoint = account
      ? `/api/accounts/${encodeURIComponent(account.id)}?${new URLSearchParams({ scopeOwner: captured.owner })}`
      : "/api/accounts";
    function fail(error: unknown) {
      if (current()) message.textContent = messageText(error);
    }
    async function afterSave(removed = false) {
      if (!current()) return;
      if (!updateBalance) await changeOwnerChoices();
      if (!current()) return;
      await refreshAccounts();
      if (!current()) return;
      if (removed && account && currentDetail() === `account:${account.id}`) {
        navigate("accounts");
        return;
      }
      if (!updateBalance || view() === "accounts") await load();
      await refreshDetail();
      if (current()) void refreshDashboard();
    }
    try {
      if (updateBalance && account) {
        const { openObservedBalance } = await import("./observed-balance");
        if (!current()) return;
        closeEditor?.();
        closeEditor = openObservedBalance({
          account,
          async save(values) {
            check();
            await update(endpoint, values);
            void afterSave().catch(fail);
          },
        });
        return;
      }
      const { openAccountForm } = await import("./account-editor");
      if (!current()) return;
      closeEditor?.();
      const ownerChoices = owners();
      const names = ownerChoices.map(({ value }) => value);
      const person = account ? account.person : captured.person;
      const initialOwners = account?.owners?.length
        ? account.owners.filter((name) => names.includes(name))
        : person === "Household / Joint"
          ? names
          : person && names.includes(person)
            ? [person]
            : [];
      const fundingAccounts = [
        { value: "", label: "Not set" },
        ...accounts()
          .filter(
            (item) =>
              item.type &&
              ["checking", "savings", "cash"].includes(item.type) &&
              item.id !== account?.id,
          )
          .map((item) => ({ value: item.id, label: item.name })),
      ];
      if (
        account?.payFromAccountId &&
        !fundingAccounts.some(({ value }) => value === account.payFromAccountId)
      )
        fundingAccounts.push({
          value: account.payFromAccountId,
          label: "Current payment account",
        });
      closeEditor = openAccountForm({
        account,
        initialOwners,
        ownerChoices,
        fundingAccounts,
        statement,
        async save(values) {
          check();
          await (account ? update(endpoint, values) : write(endpoint, values));
          void afterSave().catch(fail);
        },
        remove: account
          ? async () => {
              check();
              await remove(endpoint);
              void afterSave(true).catch(fail);
            }
          : null,
      });
    } catch (error) {
      fail(error);
    }
  }

  range.onchange = () => {
    if (new URLSearchParams(location.search).has("evidence"))
      window.history.replaceState(window.history.state, "", location.pathname);
    void load();
  };
  frequency.onchange = load;
  chartMode.onchange = paintChart;
  element("downloadAccounts").onclick = () => {
    if (!overview) return;
    // Escape formula prefixes as well as CSV quotation marks.
    const text = (value?: string) => {
      const content = value ?? "";
      const safe = /^\s*[=+@-]/.test(content) ? `'${content}` : content;
      return `"${safe.replaceAll('"', '""')}"`;
    };
    const rows = [
      [
        "Name",
        "Type",
        "Institution",
        "Owner",
        "Balance (CAD)",
        "Balance recorded at",
      ]
        .map(text)
        .join(","),
    ];
    for (const group of overview.groups)
      for (const account of group.items)
        rows.push(
          [
            text(account.name),
            text(accountTypeNames[account.type ?? ""]),
            text(account.institution),
            text(accountOwnerLabel(account)),
            account.balance.toFixed(2),
            text(account.balanceRecordedAt),
          ].join(","),
        );
    const url = URL.createObjectURL(
      new Blob([`\uFEFF${rows.join("\r\n")}`], {
        type: "text/csv;charset=utf-8",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "pulse-accounts.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return {
    load,
    paintRoster,
    edit,
    clear,
    scopedRead,
    chart,
    history,
    disposeBalance,
    setVisibility,
    typeNames: accountTypeNames,
    ownerLabel: accountOwnerLabel,
  };
}
