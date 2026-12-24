import type { createEntityInsightLifecycle } from "../reporting/entity-lifecycle";
import type { connectTransactionSheetHost } from "./detail-host";
import type { connectDirectTransactionEntry } from "./direct-entry";
import type { connectTransactionLedger } from "./ledger-host";

type Ledger = ReturnType<typeof connectTransactionLedger>;
type Detail = ReturnType<typeof connectTransactionSheetHost>;
type LedgerContext = Parameters<typeof connectTransactionLedger>[0];
type DetailContext = Parameters<typeof connectTransactionSheetHost>[0];
type Entry = ReturnType<typeof connectDirectTransactionEntry>;
type Catalog = ReturnType<LedgerContext["catalog"]>;
type Options = Pick<
  LedgerContext,
  | "get"
  | "put"
  | "remove"
  | "accounts"
  | "profile"
  | "owner"
  | "owners"
  | "scopeVersion"
  | "listVisible"
  | "openImport"
> &
  Pick<
    DetailContext,
    | "view"
    | "restoring"
    | "editBill"
    | "editRule"
    | "openRepayments"
    | "refreshTransactionAfterEdit"
  > & {
    post: DetailContext["send"];
    today: () => string;
    person: () => string;
    entity: () => ReturnType<typeof createEntityInsightLifecycle>;
    suggestRule: LedgerContext["suggestRule"] & DetailContext["suggestRule"];
    refreshAccounts: () => Promise<void>;
    clearRelated: () => void;
  };

const filterFields = [
  "searchBox",
  "fCategory",
  "fPerson",
  "fAccount",
  "txMinAmount",
  "txMaxAmount",
  "txFrom",
  "txTo",
  "txReview",
  "txStatus",
];

function element<T extends HTMLElement>(id: string) {
  const node = document.getElementById(id);
  if (!node) throw new Error(`The transaction workspace is missing ${id}.`);
  return node as T;
}

export function createTransactionLifecycle(options: Options) {
  const message = element("transactionMsg");
  const dialog = element("newTxDialog");
  const filter = (id: string) =>
    element<HTMLInputElement | HTMLSelectElement>(id);
  let facets: Record<string, string[]> = {};
  let merchant = "";
  let catalog: Catalog = [];
  let ledger: Ledger | undefined;
  let loadingLedger: Promise<Ledger> | undefined;
  let detail: Detail | undefined;
  let openEntry: Entry | undefined;
  let detailRequest = 0;
  let entryRequest = 0;
  let returningFromSheet = false;

  function setCatalog(value: Catalog) {
    catalog = value;
  }

  function closeInsight(replace = false) {
    options.entity().clear();
    if (replace && options.restoring()) return;
    if (replace) history.replaceState({}, "", "/transactions");
    else history.pushState({}, "", "/transactions");
  }

  function resetFilters() {
    if (options.entity().context) closeInsight();
    merchant = "";
    options.entity().setRange(null);
    facets = {};
    for (const id of filterFields) filter(id).value = "";
    filter("txSort").value = "date-desc";
    void load();
  }

  const status = (error: unknown) => {
    message.textContent =
      error instanceof Error ? error.message : String(error);
  };

  async function load() {
    const scope = options.scopeVersion();
    try {
      loadingLedger ??= import("./ledger-host")
        .then(({ connectTransactionLedger }) => {
          ledger = connectTransactionLedger({
            ...options,
            hasInsight: () => Boolean(options.entity().context),
            setFacets: (value) => {
              facets = value;
            },
            catalog: () => catalog,
            setCatalog,
            openDetail,
            refreshAfterEdit: options.refreshTransactionAfterEdit,
            prepareInsight: (parameters) =>
              options.entity().prepare(parameters),
            filters: {
              readContext() {
                const entity = options.entity();
                return {
                  facets,
                  merchant,
                  range: entity.range,
                  categoryGroup:
                    entity.context?.kind === "category-group"
                      ? entity.context.name
                      : "",
                };
              },
              applySavedContext(context) {
                merchant = context.merchant;
                options
                  .entity()
                  .setRange(
                    context.range ? { ...context.range, key: "" } : null,
                  );
                facets = context.facets;
              },
              closeInsight: () => closeInsight(true),
              clearMerchant: () => {
                merchant = "";
              },
              clearRange: () => options.entity().setRange(null),
              clearFacet: (key, value) => {
                facets[key] = (facets[key] ?? []).filter(
                  (item) => item !== value,
                );
              },
              clearCategoryInsight: () => {
                if (options.entity().context?.kind === "category")
                  closeInsight();
              },
              refresh: load,
              reset: resetFilters,
            },
          });
          return ledger;
        })
        .catch((error: unknown) => {
          loadingLedger = undefined;
          throw error;
        });
      const host = await loadingLedger;
      if (scope === options.scopeVersion()) await host.load();
    } catch (error) {
      if (scope === options.scopeVersion()) status(error);
    }
  }

  function closeDetail() {
    detailRequest++;
    detail?.close();
  }

  async function openDetail(record: Parameters<Detail["open"]>[0] | undefined) {
    if (!record) return;
    const request = ++detailRequest;
    const scope = options.scopeVersion();
    const view = options.view();
    if (view === "transactions") ledger?.remember();
    const current = () =>
      request === detailRequest &&
      scope === options.scopeVersion() &&
      view === options.view();
    try {
      if (!detail) {
        const { connectTransactionSheetHost } = await import("./detail-host");
        if (!current()) return;
        detail ??= connectTransactionSheetHost({
          ...options,
          read: options.get,
          send: options.post,
          change: options.put,
          catalog: () => catalog,
          setCatalog,
          openEntity: (kind, value, id) => {
            returningFromSheet = options.view() === "transactions";
            void options.entity().open(kind, value, id);
          },
          viewMerchant(name) {
            for (const id of filterFields) filter(id).value = "";
            filter("searchBox").value = name;
            merchant = name;
            void load();
          },
        });
      }
      await detail.open(record);
    } catch (error) {
      if (current()) status(error);
    }
  }

  async function openNew(defaults: { account?: string; person?: string } = {}) {
    if (openEntry?.isOpen()) return;
    const request = ++entryRequest;
    const scope = options.scopeVersion();
    const view = options.view();
    const current = () =>
      request === entryRequest &&
      scope === options.scopeVersion() &&
      view === options.view();
    try {
      const [{ connectDirectTransactionEntry }, { categories }] =
        await Promise.all([
          import("./direct-entry"),
          options.get<{
            categories: Parameters<Entry["open"]>[0]["categories"];
          }>("/api/categories"),
        ]);
      if (!current()) return;
      openEntry ??= connectDirectTransactionEntry(
        dialog,
        (entry) => {
          const owner = options.owner();
          return options.post(
            `/api/transactions${owner ? `?scopeOwner=${encodeURIComponent(owner)}` : ""}`,
            entry,
          );
        },
        async () => {
          await options.refreshAccounts();
          await options.refreshTransactionAfterEdit();
        },
      );
      openEntry.open({
        today: options.today(),
        account: defaults.account ?? "",
        person: defaults.person ?? options.person(),
        accounts: options.accounts(),
        categories,
        current,
      });
    } catch (error) {
      if (current()) status(error);
    }
  }

  return {
    load,
    openNew,
    openDetail,
    closeDetail,
    setCatalog,
    catalog: () => catalog,
    isDetailOpen: () => detail?.isOpen() ?? false,
    params: () => ledger?.params() ?? new URLSearchParams(),
    hideFilters: () => ledger?.hideFilters(),
    remember() {
      if (!returningFromSheet) ledger?.remember();
      returningFromSheet = false;
    },
    restore: () => ledger?.restore() ?? false,
    resetFilters,
    setMerchant: (value: string) => {
      merchant = value;
    },
    resetFacets: () => {
      facets = {};
    },
    preserveFilters() {
      const snapshot = [...filterFields, "txSort"].map(
        (id) => [id, filter(id).value] as const,
      );
      const savedFacets = structuredClone(facets);
      const savedMerchant = merchant;
      const scope = options.scopeVersion();
      return () => {
        if (scope !== options.scopeVersion()) return;
        for (const [id, value] of snapshot) {
          const field = filter(id);
          if (
            field instanceof HTMLSelectElement &&
            value &&
            !Array.from(field.options).some((option) => option.value === value)
          ) {
            field.add(new Option(value, value));
          }
          field.value = value;
        }
        facets = savedFacets;
        merchant = savedMerchant;
        ledger?.renderFilterChips();
      };
    },
    clear() {
      returningFromSheet = false;
      ledger?.clear();
      options.clearRelated();
      entryRequest++;
      openEntry?.close();
      closeDetail();
    },
  };
}
