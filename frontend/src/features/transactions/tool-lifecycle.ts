import { money } from "../../components/financial/format";
import type { mountCategories } from "../categories/manager";
import type { mountManage } from "./manage-menu";
import type { mountMoneyOwed } from "./money-owed";
import type { mountPurchases } from "./purchases";
import type { mountRules } from "./rule-list";
import type { mountTransfers } from "./transfers";

const tabs = [
  "all",
  "categories",
  "rules",
  "shared",
  "transfers",
  "receipt",
  "retail",
] as const;
type Tab = (typeof tabs)[number];
type Category = Parameters<typeof mountCategories>[1][number];
type Rule = Parameters<typeof mountRules>[1][number];
type Claim = Parameters<typeof mountMoneyOwed>[1]["claims"][number];
type Transfer = Parameters<typeof mountTransfers>[1]["items"][number] & {
  kind: string;
};
type PurchasePage = Parameters<typeof mountPurchases>[2];
type Purchase = PurchasePage["transactions"][number];
type Owner = { value: string; label: string };
type Scope = { profile: string; version: number; owner: string; user: string };
type Account = { id: string; name: string; archived?: boolean };
type Incoming = {
  id: string;
  amount: number;
  pending?: boolean;
  scopePartial?: boolean;
  splits?: unknown[];
  repaymentOriginal?: unknown;
  accountOwners?: string[];
  displayName?: string;
  merchant?: string;
  date: string;
  account?: string;
};
type Read = <T>(url: string) => Promise<T>;
type Write = <T>(url: string, payload: unknown) => Promise<T>;
type Remove = (url: string) => Promise<unknown>;
type Current = () => boolean;

function validTab(value: string): value is Tab {
  return (tabs as readonly string[]).includes(value);
}

export function createTransactionToolsLifecycle({
  target,
  ledger,
  manage,
  exportButton,
  status,
  scope,
  active,
  owners,
  read,
  put,
  post,
  remove,
  parameters,
  recordTab,
  hideFilters,
  resetLedger,
  rememberLedger,
  restoreLedger,
  clearRule,
  editRule,
  previewRule,
  openTransaction,
  setCatalog,
  refreshLedger,
  refreshDashboard,
  refreshAccounts,
}: {
  target: HTMLElement;
  ledger: HTMLElement;
  manage: HTMLElement;
  exportButton: HTMLButtonElement;
  status: HTMLElement;
  scope: () => Scope | undefined;
  active: () => boolean;
  owners: () => Owner[];
  read: Read;
  put: Write;
  post: Write;
  remove: Remove;
  parameters: () => URLSearchParams;
  recordTab: (tab: Tab) => void;
  hideFilters: () => void;
  resetLedger: () => void;
  rememberLedger: () => void;
  restoreLedger: () => boolean;
  clearRule: () => void;
  editRule: (rule?: Rule) => void;
  previewRule: (id: string) => void;
  openTransaction: (record: Purchase) => void;
  setCatalog: (categories: Category[]) => void;
  refreshLedger: () => Promise<unknown>;
  refreshDashboard: () => Promise<unknown>;
  refreshAccounts: () => Promise<unknown>;
}) {
  let selected: Tab = "all";
  let request = 0;
  let stop: (() => void) | undefined;
  let paintManage: ReturnType<typeof mountManage> | undefined;
  const buttons = [
    ...document.querySelectorAll<HTMLButtonElement>("[data-tx-tab]"),
  ];

  function clear() {
    request++;
    stop?.();
    stop = undefined;
    target.replaceChildren();
  }
  function authorize(
    current: Current,
    message = "The owner or workspace changed. Reopen the editor.",
  ) {
    if (!current()) throw Error(message);
  }
  async function withTool<Data>(
    tab: Tab,
    load: () => Promise<Data>,
    mount: (data: Data, current: Current, before: Scope) => () => void,
  ) {
    const before = scope();
    if (!before) return;
    const revision = request;
    const current = () => {
      const latest = scope();
      return (
        revision === request &&
        selected === tab &&
        active() &&
        latest?.profile === before.profile &&
        latest.version === before.version
      );
    };
    target.textContent = "Loading…";
    try {
      const data = await load();
      if (!current()) return;
      target.replaceChildren();
      stop = mount(data, current, before);
    } catch (reason) {
      if (current())
        target.textContent =
          reason instanceof Error
            ? reason.message
            : "The workspace could not load.";
    }
  }

  function categories(initialEdit?: string) {
    return withTool(
      "categories",
      () =>
        Promise.all([
          import("../categories/manager"),
          read<{ categories: Category[] }>("/api/categories"),
        ]),
      ([module, { categories }], current) => {
        setCatalog(categories);
        if (
          initialEdit &&
          !categories.some((category) => category.name === initialEdit)
        )
          status.textContent = "This category is no longer available.";
        async function update(
          operation: () => Promise<{ categories: Category[] }>,
        ) {
          authorize(current);
          const { categories: saved } = await operation();
          if (current()) {
            setCatalog(saved);
            void refreshLedger();
            void refreshDashboard();
          }
          return saved;
        }
        return module.mountCategories(
          target,
          categories,
          {
            save: (draft) => update(() => put("/api/categories", draft)),
            parent: (group, identity) =>
              update(() =>
                put("/api/category-groups/color", { group, ...identity }),
              ),
            moveParent: (from, to) =>
              update(() =>
                post("/api/category-groups/move", { from, to, confirm: true }),
              ),
            async usage(name) {
              authorize(current);
              const result = await read<Record<string, number>>(
                `/api/categories/usage?name=${encodeURIComponent(name)}`,
              );
              authorize(current);
              return result;
            },
            remove: (name, replacement) =>
              update(() =>
                post("/api/categories/delete", {
                  name,
                  replacement,
                  confirm: true,
                }),
              ),
          },
          initialEdit,
        );
      },
    );
  }
  function rules() {
    return withTool(
      "rules",
      () =>
        Promise.all([
          import("./rule-list"),
          read<{ rules: Rule[] }>("/api/transaction-rules"),
        ]),
      ([module, { rules }], current) =>
        module.mountRules(target, rules, {
          edit: (rule) => {
            if (current()) editRule(rule);
          },
          preview: (id) => {
            if (current()) previewRule(id);
          },
          async toggle(rule) {
            authorize(current);
            await put(`/api/transaction-rules/${encodeURIComponent(rule.id)}`, {
              ...rule,
              enabled: !rule.enabled,
            });
          },
          async remove(id) {
            authorize(current);
            await remove(`/api/transaction-rules/${encodeURIComponent(id)}`);
          },
        }),
    );
  }
  function shared() {
    const claims = () => read<{ claims: Claim[] }>("/api/reimbursements");
    return withTool(
      "shared",
      () =>
        Promise.all([
          import("./money-owed"),
          claims(),
          read<{ categories: Category[] }>("/api/categories"),
        ]),
      ([module, { claims: initial }, { categories }], current, before) => {
        const route = (id: string) =>
          `/api/reimbursements/${encodeURIComponent(id)}`;
        const check = () =>
          authorize(current, "The owner view changed. Open Money owed again.");
        const safe = async (operation: () => Promise<unknown>) => {
          check();
          await operation();
        };
        return module.mountMoneyOwed(target, {
          claims: initial,
          user: before.user,
          people: owners().filter(
            ({ value }) => value && !value.startsWith("__"),
          ),
          categories: categories.filter((item) => item.type === "expense"),
          actions: {
            async refresh() {
              check();
              const data = await claims();
              check();
              return data.claims;
            },
            record: (expense) =>
              safe(() => post("/api/reimbursements/outside-expense", expense)),
            adjust: (id, adjustment) =>
              safe(() => post(`${route(id)}/adjustments`, adjustment)),
            proposeOffset: (id, proposal) =>
              safe(() => post(`${route(id)}/offsets`, proposal)),
            decideOffset: (id, offset, decision) =>
              safe(() =>
                post(`${route(id)}/offsets/${encodeURIComponent(offset)}`, {
                  decision,
                }),
              ),
            async incoming(creditor) {
              check();
              const { transactions } = await read<{ transactions: Incoming[] }>(
                "/api/transactions?limit=2000&sort=date-desc",
              );
              check();
              return transactions
                .filter(
                  (row) =>
                    row.amount > 0 &&
                    !row.pending &&
                    !row.scopePartial &&
                    (!row.splits?.length || row.repaymentOriginal) &&
                    (!row.accountOwners?.length ||
                      row.accountOwners.includes(creditor)),
                )
                .map((row) => ({
                  value: row.id,
                  label: [
                    row.displayName || row.merchant,
                    row.date,
                    money(row.amount),
                    row.account,
                  ].join(" · "),
                }));
            },
            settle: (id, payment) =>
              safe(() => post(`${route(id)}/settle`, payment)),
            unlink: (id, allocation) =>
              safe(() =>
                remove(
                  `${route(id)}/settlements/${encodeURIComponent(allocation)}`,
                ),
              ),
            remove: (id) => safe(() => remove(route(id))),
          },
        });
      },
    );
  }
  function transfers() {
    const readTransfers = async () =>
      (await read<{ items: Transfer[] }>("/api/transfers")).items.filter(
        (item) => item.kind === "account",
      );
    return withTool(
      "transfers",
      () =>
        Promise.all([
          import("./transfers"),
          read<{ items: Account[] }>("/api/accounts"),
          readTransfers(),
        ]),
      ([module, { items: accounts }, items], current, before) => {
        async function change(operation: () => Promise<unknown>) {
          authorize(
            current,
            "The owner view changed. Open Account transfers again.",
          );
          await operation();
          if (!current()) return [];
          await refreshAccounts();
          if (!current()) return [];
          void refreshDashboard();
          return readTransfers();
        }
        const query = `?scopeOwner=${encodeURIComponent(before.owner)}`;
        return module.mountTransfers(target, {
          accounts: accounts
            .filter((account) => !account.archived)
            .map((account) => ({ value: account.id, label: account.name })),
          items,
          save: (draft) =>
            change(() =>
              post(`/api/transfers${query}`, { kind: "account", ...draft }),
            ),
          remove: (id) =>
            change(() =>
              remove(`/api/transfers/${encodeURIComponent(id)}${query}`),
            ),
        });
      },
    );
  }
  function purchases(tab: "receipt" | "retail") {
    const page = (offset: number) =>
      read<PurchasePage>(
        `/api/transactions?${new URLSearchParams({ purchaseKind: tab, limit: "50", offset: String(offset) })}`,
      );
    return withTool(
      tab,
      () => Promise.all([import("./purchases"), page(0)]),
      ([module, initial], current) =>
        module.mountPurchases(target, tab, initial, {
          async read(offset) {
            authorize(current, "The owner view changed. Reopen purchases.");
            const data = await page(offset);
            authorize(current, "The owner view changed. Reopen purchases.");
            return data;
          },
          open(record) {
            if (current()) openTransaction(record);
          },
        }),
    );
  }
  function userSelect(tab: string) {
    if (tab !== "all" && selected === "all") rememberLedger();
    const returning = tab === "all" && selected !== "all";
    if (tab === "all" && !returning) resetLedger();
    const result = select(tab);
    if (returning && !restoreLedger()) resetLedger();
    void result;
  }
  function render(initialEdit?: string) {
    clear();
    recordTab(selected);
    for (const button of buttons)
      button.setAttribute(
        "aria-current",
        button.dataset.txTab === selected ? "page" : "false",
      );
    if (selected !== "all") hideFilters();
    target.classList.toggle("hidden", selected === "all");
    ledger.classList.toggle("hidden", selected !== "all");
    void import("./manage-menu")
      .then(({ mountManage }) => {
        if (!active()) return;
        paintManage ??= mountManage(manage);
        paintManage(selected, userSelect);
      })
      .catch((reason) => {
        if (active())
          status.textContent =
            reason instanceof Error
              ? reason.message
              : "Transaction tools could not load.";
      });
    switch (selected) {
      case "categories":
        return categories(initialEdit);
      case "rules":
        return rules();
      case "shared":
        return shared();
      case "transfers":
        return transfers();
      case "receipt":
      case "retail":
        return purchases(selected);
      case "all":
        return Promise.resolve();
    }
  }
  function select(tab: string, initialEdit?: string) {
    if (!validTab(tab)) return Promise.resolve();
    if (selected !== tab) clearRule();
    selected = tab;
    return render(initialEdit);
  }
  for (const button of buttons)
    button.onclick = () => userSelect(button.dataset.txTab || "all");
  exportButton.onclick = async () => {
    const before = scope();
    if (!before) return;
    try {
      const params = parameters();
      params.set("format", "csv");
      const { csv } = await read<{ csv: string }>(
        `/api/transactions?${params}`,
      );
      if (
        scope()?.version !== before.version ||
        scope()?.profile !== before.profile ||
        !active()
      )
        return;
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "pulse-transactions.csv";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (reason) {
      if (scope()?.version === before.version)
        status.textContent =
          reason instanceof Error
            ? reason.message
            : "The export could not complete.";
    }
  };
  return {
    get selected() {
      return selected;
    },
    select,
    refresh: () => render(),
    clear,
  };
}
