import type { CategoryIdentity } from "../../components/financial/financial-identity";
import type { InsightProps, mountEntityInsight } from "./entity-insight";

type Kind = "category" | "category-group" | "merchant";
type Entity = { kind: Kind; name: string };
type Filters = { from?: string; to?: string; account?: string };
type Catalog = CategoryIdentity & {
  group?: string;
  groupColor?: string;
  groupEmoji?: string;
};
type Scope = { profile: string; owner: string; version: number };
type Read = <T>(path: string, options?: { signal: AbortSignal }) => Promise<T>;

export function createEntityInsightLifecycle({
  scope,
  active,
  read,
  catalog,
  merchant,
  resetFacets,
  activateLedger,
  withRoute,
  record,
  backToLedger,
  refreshLedger,
  openAccount,
  editCategory,
}: {
  scope: () => Scope | undefined;
  active: () => boolean;
  read: Read;
  catalog: () => Catalog[];
  merchant: (value: string) => void;
  resetFacets: () => void;
  activateLedger: () => void;
  withRoute: (restore: boolean, configure: () => void) => void;
  record: (kind: Kind, name: string, filters?: Filters | null) => void;
  backToLedger: () => void;
  refreshLedger: () => Promise<unknown>;
  openAccount: (id: string) => Promise<void>;
  editCategory: (name: string) => Promise<unknown>;
}) {
  function element<T extends HTMLElement = HTMLElement>(id: string) {
    const node = document.getElementById(id);
    if (!node) throw new Error(`The reporting insight is missing ${id}.`);
    return node as T;
  }
  const panel = element("transactionInsight");
  const ledger = element("view-transactions");
  const root = element("entityInsightRoot");
  const status = element("entityInsightStatus");
  const message = element("transactionMsg");
  const categoryField = element<HTMLSelectElement>("fCategory");
  const accountField = element<HTMLSelectElement>("fAccount");
  let module: Promise<typeof import("./entity-insight")> | undefined;
  let workspace: ReturnType<typeof mountEntityInsight> | undefined;
  let entity: Entity | null = null;
  let range: InsightProps["range"] = null;
  let grain: InsightProps["grain"] = "monthly";
  let revision = 0;
  let pending: AbortController | undefined;

  function selectCategory(name: string) {
    if (![...categoryField.options].some((option) => option.value === name))
      categoryField.add(new Option(name, name));
    categoryField.value = name;
  }
  function cancel() {
    revision++;
    pending?.abort();
    workspace?.(null);
    status.textContent = "";
    panel.setAttribute("aria-busy", "false");
    panel.classList.add("hidden");
    ledger.classList.remove("has-entity-insight");
  }
  function clear() {
    if (entity?.kind === "category" && categoryField.value === entity.name)
      categoryField.value = "";
    entity = null;
    range = null;
    merchant("");
    cancel();
  }

  async function open(
    kind: Kind | "account",
    name: string,
    id?: string | null,
    restore = false,
    filters?: Filters | null,
  ) {
    if (kind === "account") {
      if (!id) {
        message.textContent =
          "This account is not available in the selected owner view.";
        return;
      }
      await openAccount(id);
      return;
    }
    clear();
    withRoute(restore, () => {
      entity = { kind, name };
      if (filters || restore) {
        element<HTMLInputElement>("txFrom").value = filters?.from || "";
        element<HTMLInputElement>("txTo").value = filters?.to || "";
      }
      merchant(kind === "merchant" ? name : "");
      element<HTMLInputElement>("searchBox").value = "";
      categoryField.value = "";
      accountField.value = "";
      element<HTMLSelectElement>("fPerson").value = "";
      if (
        filters?.account &&
        [...accountField.options].some(
          (option) => option.value === filters.account,
        )
      )
        accountField.value = filters.account;
      resetFacets();
      if (kind === "category") selectCategory(name);
      activateLedger();
    });
    if (!restore) record(kind, name, filters);
    await refreshLedger();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function prepare(filters: URLSearchParams) {
    const context = scope();
    const selected = entity;
    if (!context || !selected || !active()) {
      panel.classList.add("hidden");
      return;
    }
    const request = ++revision;
    pending?.abort();
    const controller = new AbortController();
    pending = controller;
    const current = () =>
      request === revision &&
      selected === entity &&
      active() &&
      scope()?.version === context.version &&
      scope()?.profile === context.profile;
    panel.classList.remove("hidden");
    ledger.classList.add("has-entity-insight");
    panel.setAttribute("aria-busy", "true");
    status.textContent = "Loading transaction insight…";
    const params = new URLSearchParams(filters);
    params.delete("chartFrom");
    params.delete("chartTo");
    params.set("period", grain);
    module ??= import("./entity-insight").catch((reason) => {
      module = undefined;
      throw reason;
    });
    // Begin the evidence read alongside the ledger. Commit its presentation
    // after the ledger has reconciled the current scoped category catalogue.
    const ready = Promise.all([
      module,
      read<{ timeline: InsightProps["timeline"] }>(
        `/api/transaction-insight?${params}`,
        { signal: controller.signal },
      ),
    ]).catch((reason) => {
      if (current() && !controller.signal.aborted) {
        panel.setAttribute("aria-busy", "false");
        status.textContent =
          reason instanceof Error
            ? reason.message
            : "The transaction insight could not load.";
      }
      return null;
    });
    const render = async () => {
      const result = await ready;
      if (!result || !current()) return;
      const [{ mountEntityInsight }, data] = result;
      try {
        workspace ??= mountEntityInsight(root);
        const child =
          selected.kind === "category-group"
            ? catalog().find((row) => row.group === selected.name)
            : undefined;
        const identity =
          selected.kind === "category"
            ? catalog().find((row) => row.name === selected.name)
            : child
              ? {
                  name: selected.name,
                  identityColor: child.groupColor,
                  resolvedEmoji: child.groupEmoji,
                }
              : undefined;
        status.textContent = "";
        panel.setAttribute("aria-busy", "false");
        workspace({
          identity: JSON.stringify([
            context.profile,
            context.owner,
            selected.kind,
            selected.name,
          ]),
          ...selected,
          category: identity,
          grain,
          range,
          timeline: data.timeline,
          filter(value) {
            if (!current()) return;
            range = value;
            void refreshLedger();
          },
          change(value) {
            if (!current()) return;
            grain = value;
            range = null;
            void refreshLedger();
          },
          back() {
            if (!current()) return;
            clear();
            backToLedger();
            void refreshLedger();
          },
          edit() {
            if (!current()) return;
            clear();
            void editCategory(selected.name);
          },
        });
      } catch (reason) {
        if (current() && !controller.signal.aborted) {
          panel.setAttribute("aria-busy", "false");
          status.textContent =
            reason instanceof Error
              ? reason.message
              : "The transaction insight could not load.";
        }
      }
    };
    return {
      render,
      discard() {
        if (current()) cancel();
      },
    };
  }

  return {
    get context() {
      return entity;
    },
    get range() {
      return range;
    },
    setRange(value: InsightProps["range"]) {
      range = value;
    },
    clear,
    open,
    prepare,
    scopeChanged() {
      cancel();
      if (active() && entity?.kind === "category") selectCategory(entity.name);
    },
  };
}
