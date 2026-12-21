import { mountTransactionBulk } from "./bulk-actions";
import { mountTransactionDates } from "./date-filter";
import { mountTransactionFacets } from "./facet-filter";
import { mountTransactionLedger } from "./ledger";
import { connectLedgerFilters } from "./ledger-filters";
import { transactionPresentation } from "./presentation.mjs";
import { mountTransactionSummary } from "./summary";
import { createLedgerWorkspace } from "./workspace";

type LedgerProps = Parameters<
  ReturnType<typeof mountTransactionLedger>["render"]
>[0];
type Transaction = LedgerProps["rows"][number];
type Catalog = LedgerProps["edits"]["categories"];
type Summary = Omit<
  Parameters<ReturnType<typeof mountTransactionSummary>["render"]>[0],
  "total"
>;
type RawTransaction = Omit<
  Transaction,
  "name" | "owner" | "accountLabel" | "flagged" | "annotations"
> & {
  displayName?: string;
  merchant?: string;
  personResolved?: string;
  transferLinkId?: string;
  repaymentOriginal?: string;
  sharedClaimId?: string;
};
type Page = {
  transactions: RawTransaction[];
  total: number;
  offset: number;
  summary: Summary;
  categoryCatalog?: Catalog;
  categories: string[];
  persons: string[];
  accounts: string[];
};
type Match = Pick<Page, "total" | "summary"> & {
  transaction: RawTransaction | null;
  position: number;
};
type Context = {
  scopeVersion: () => number;
  profile: () => string;
  owner: () => string;
  owners: () => LedgerProps["edits"]["owners"];
  listVisible: () => boolean;
  get: <Response>(path: string) => Promise<Response>;
  put: (path: string, body: unknown) => Promise<unknown>;
  post: (path: string, body: Record<string, unknown>) => Promise<unknown>;
  remove: (path: string) => Promise<unknown>;
  hasInsight: () => boolean;
  setFacets: (facets: Record<string, string[]>) => void;
  accounts: () => {
    id: string;
    name: string;
    type?: string;
    archived?: boolean;
  }[];
  catalog: () => Catalog;
  setCatalog: (catalog: Catalog) => void;
  filters: Parameters<typeof connectLedgerFilters>[3];
  openDetail: (row: RawTransaction) => void;
  openImport: () => void;
  refreshAfterEdit: () => Promise<void>;
  suggestRule: (
    before: RawTransaction,
    changes: Record<string, string | number>,
  ) => void;
  prepareInsight: (
    params: URLSearchParams,
  ) => { render: () => Promise<void>; discard: () => void } | undefined;
};

function element<T extends HTMLElement = HTMLElement>(id: string) {
  const result = document.getElementById(id);
  if (!result) throw new Error(`The transaction workspace is missing ${id}.`);
  return result as T;
}

function updateFilterChoices(page: Page) {
  const choices = [
    ["fCategory", page.categories, "All categories"],
    ["fPerson", page.persons, "All people"],
    ["fAccount", page.accounts, "All accounts"],
  ] as const;
  for (const [id, values, label] of choices) {
    const control = element<HTMLSelectElement>(id);
    const current = control.value;
    const available =
      current && !values.includes(current) ? [current, ...values] : values;
    control.replaceChildren(
      new Option(label, ""),
      ...available.map((value) => new Option(value, value)),
    );
    control.value = current;
  }
}

export function connectTransactionLedger(context: Context) {
  const table = element("txTable");
  const bulkHost = element("transactionBulk");
  const sentinel = element("transactionScrollSentinel");
  const more = element<HTMLButtonElement>("continueTransactionScroll");
  const retry = element<HTMLButtonElement>("retryTransactionScroll");
  const status = element("transactionScrollStatus");
  const message = element("transactionMsg");
  const sort = element<HTMLSelectElement>("txSort");
  const title = document.querySelector<HTMLElement>(".list-controls-title");
  const request = <Response>(query: string) =>
    context.get<Response>(`/api/transactions?${query}`);
  const filters = connectLedgerFilters(
    element("activeTxFilters"),
    element("txFilterCount"),
    element("showReviewTransactions"),
    context.filters,
  );
  const field = (id: string) =>
    element<HTMLInputElement | HTMLSelectElement>(id);
  const dates = mountTransactionDates(
    element("transactionDateHost"),
    ({ from, to }) => {
      context.filters.clearRange();
      field("txFrom").value = from;
      field("txTo").value = to;
      void load();
    },
  );
  type FacetActions = Parameters<typeof mountTransactionFacets>[1];
  type SavedViews = Awaited<ReturnType<FacetActions["saved"]["list"]>>;
  const listSaved = async () =>
    (await context.get<{ views: SavedViews }>("/api/saved-views")).views;
  const facetFields = [
    ["categories", "fCategory"],
    ["accounts", "fAccount"],
    ["owners", "fPerson"],
  ] as const;
  const extraFields = [
    ["min", "txMinAmount"],
    ["max", "txMaxAmount"],
    ["review", "txReview"],
    ["status", "txStatus"],
  ] as const;
  const facets = mountTransactionFacets(element("transactionFacetsHost"), {
    current() {
      const selected = structuredClone(context.filters.readContext().facets);
      for (const [key, id] of facetFields) {
        if (key === "categories" && context.hasInsight()) continue;
        const value = field(id).value;
        if (value)
          selected[key] = [...new Set([...(selected[key] || []), value])];
      }
      return {
        facets: selected,
        extra: {
          min: field("txMinAmount").value,
          max: field("txMaxAmount").value,
          review: field("txReview").value,
          status: field("txStatus").value,
        },
      };
    },
    options: () => context.get("/api/transaction-options"),
    apply({ facets, extra }) {
      context.setFacets(facets);
      for (const [key, id] of facetFields) {
        if (key === "categories" && context.hasInsight()) continue;
        field(id).value = "";
      }
      for (const [key, id] of extraFields) field(id).value = extra[key];
      void load();
    },
    saved: {
      list: listSaved,
      async save(name) {
        await context.post("/api/saved-views", {
          name,
          filters: Object.fromEntries(filters.params()),
        });
        return listSaved();
      },
      async remove(id) {
        await context.remove(`/api/saved-views/${encodeURIComponent(id)}`);
        return listSaved();
      },
      apply: filters.applySaved,
    },
  });
  function renderControls() {
    if (!context.listVisible()) return;
    dates.render({ from: field("txFrom").value, to: field("txTo").value });
    facets.render(element("txFilterCount").textContent || "");
  }
  function renderFilterChips() {
    filters.render();
    renderControls();
  }
  function hideFilters() {
    dates.clear();
    facets.clear();
  }
  element<HTMLButtonElement>("showReviewTransactions").onclick = () => {
    const review = field("txReview");
    review.value = review.value === "needs-review" ? "" : "needs-review";
    void load();
  };
  element<HTMLButtonElement>("applyTxFilters").onclick = () => {
    element("applyTxFilters").closest("details")?.removeAttribute("open");
  };
  const model = createLedgerWorkspace<RawTransaction, Page>(request);
  const ledger = mountTransactionLedger(table, element("transactionColumns"));
  const summary = mountTransactionSummary(element("transactionStats"));
  const selection = new Set<string>();
  let version = 0;
  let frame = 0;
  let sentinelNear = false;

  function renderBulk() {
    bulkHost.classList.toggle("hidden", selection.size === 0);
    bulk.render([...selection]);
  }

  function select(ids: string[]) {
    selection.clear();
    for (const id of ids) selection.add(id);
    renderBulk();
  }

  async function editMany(action: string, ids: string[], data: object) {
    if (!ids.length || ids.some((id) => !selection.has(id))) {
      throw new Error("The selection changed. Select the transactions again.");
    }
    const scope = context.scopeVersion();
    await context.post(
      `/api/transactions/${action}?scopeOwner=${encodeURIComponent(context.owner())}`,
      { ...data, ids },
    );
    if (scope === context.scopeVersion()) await context.refreshAfterEdit();
  }

  const bulk = mountTransactionBulk(bulkHost, {
    clear() {
      select([]);
      ledger.clearSelection();
    },
    review: (ids) => editMany("review", ids, { reviewed: true }),
    edit: (ids, changes) => editMany("bulk-edit", ids, { changes }),
  });

  function renderSummary(page: Pick<Page, "summary" | "total">) {
    if (title)
      title.textContent = `${page.total.toLocaleString()} transactions`;
    summary.render({ ...page.summary, total: page.total });
  }

  function renderRows(scope: number) {
    const categories = context.catalog();
    const accounts = context.accounts();
    const accountsById = new Map(
      accounts.map((account) => [account.id, account]),
    );
    const accountsByName = new Map(
      accounts.map((account) => [account.name, account]),
    );
    const categoryTypes = new Map(
      categories.map((category) => [category.name, category.type]),
    );
    const authorized = () => scope === context.scopeVersion();
    ledger.render({
      rows: model.state.rows.map((row) => ({
        ...row,
        ...transactionPresentation(row),
        name: row.displayName || row.merchant || "Unknown",
        owner: row.personResolved || "Account owner",
        accountLabel: row.account || "No account",
        accountType: (
          accountsById.get(row.accountId) ?? accountsByName.get(row.account)
        )?.type,
        categoryType: categoryTypes.get(row.category),
        locked: Boolean(
          row.transferLinkId || row.repaymentOriginal || row.sharedClaimId,
        ),
      })),
      categories,
      selected: [...selection],
      groupDates: sort.value.startsWith("date"),
      onImport: context.openImport,
      onSelection: select,
      onOpen(id) {
        const row = model.state.rows.find((item) => item.id === id);
        if (row && authorized()) context.openDetail(row);
      },
      async onReview(id, flagged) {
        if (!authorized())
          throw new Error("The owner view changed. Reopen the transaction.");
        await context.put(`/api/transactions/${encodeURIComponent(id)}`, {
          reviewRequired: !flagged,
          reviewed: flagged,
        });
        if (authorized()) await context.refreshAfterEdit();
      },
      edits: {
        profile: context.profile(),
        scope: context.owner(),
        owners: context.owners(),
        categories,
        async readOptions() {
          type Options = Awaited<
            ReturnType<LedgerProps["edits"]["readOptions"]>
          >;
          type OptionAccount = Options["accounts"][number] & {
            archived?: boolean;
          };
          const [options, { items }] = await Promise.all([
            context.get<Omit<Options, "accounts">>("/api/transaction-options"),
            context.get<{ items: OptionAccount[] }>("/api/accounts"),
          ]);
          if (!authorized()) throw new Error("The owner view changed.");
          return {
            ...options,
            accounts: items.filter((account) => !account.archived),
          };
        },
        save: (id, field, value) =>
          model.edit<Match>(id, field, value, {
            authorized,
            visible: context.listVisible,
            filters: filters.params,
            write: (rowId, changes) =>
              context.put(
                `/api/transactions/${encodeURIComponent(rowId)}`,
                changes,
              ),
            match: (query) => request(query.toString()),
            onRow(removed) {
              if (removed) selection.delete(id);
              renderRows(scope);
              renderBulk();
            },
            onSummary(result, previous) {
              renderSummary(result);
              message.textContent = result.transaction
                ? "Transaction updated."
                : "Transaction updated and removed from this view.";
              updateScroll();
              if (field === "category" || field === "displayName")
                context.suggestRule(previous, { [field]: value });
            },
            onReadFailure() {
              message.textContent =
                "Transaction saved. Refresh the results to verify this view.";
            },
          }),
      },
    });
  }

  async function load(append = false) {
    if (append && model.state.loading) return;
    if (!append) renderControls();
    const scope = context.scopeVersion();
    const requestVersion = version;
    const current = () =>
      scope === context.scopeVersion() && version === requestVersion;
    const params = filters.params();
    const showInsight = append ? undefined : context.prepareInsight(params);
    table.setAttribute("aria-busy", "true");
    await model.load(
      params,
      append,
      JSON.stringify([context.profile(), scope]),
      current,
      async (page) => {
        const scroll = window.scrollY;
        if (page.categoryCatalog) context.setCatalog(page.categoryCatalog);
        if (!append) select([]);
        updateFilterChoices(page);
        renderRows(scope);
        renderSummary(page);
        message.textContent = page.total
          ? `${model.state.rows.length.toLocaleString()} of ${page.total.toLocaleString()} transactions loaded`
          : "0 transactions";
        renderFilterChips();
        window.scrollTo({ top: scroll, behavior: "instant" });
        if (showInsight) await showInsight.render();
      },
      (error) => {
        showInsight?.discard();
        message.textContent =
          error instanceof Error ? error.message : String(error);
      },
    );
    if (current() && !model.state.loading) {
      table.setAttribute("aria-busy", "false");
      updateScroll();
    }
  }

  function loadMore() {
    const { loading, appendFailed, nextOffset, total, rows, limit } =
      model.state;
    if (
      loading ||
      appendFailed ||
      nextOffset >= total ||
      rows.length >= limit ||
      !context.listVisible()
    )
      return;
    if (
      document.querySelector(
        ".pulse-transaction-cell-editor[data-open], .pulse-choice-popup[data-open]",
      )
    )
      return;
    void load(true);
  }

  function scheduleScrollCheck() {
    if (!sentinelNear || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const { top, bottom } = sentinel.getBoundingClientRect();
      if (top < innerHeight + 600 && bottom > 0) loadMore();
    });
  }

  function updateScroll() {
    const { loading, appendFailed, nextOffset, total, rows, limit } =
      model.state;
    const remaining = nextOffset < total;
    const capped = rows.length >= limit;
    more.classList.toggle("hidden", !remaining || !capped || appendFailed);
    retry.classList.toggle("hidden", !appendFailed);
    status.textContent = loading
      ? "Loading transactions…"
      : appendFailed
        ? "Could not load the next batch."
        : !remaining
          ? rows.length
            ? "All matching transactions loaded."
            : ""
          : capped
            ? `${rows.length.toLocaleString()} loaded. Continue loading or narrow the dates to keep this view responsive.`
            : "Scroll to load more";
    if (!loading) scheduleScrollCheck();
  }

  more.onclick = () => {
    model.state.limit += 2000;
    loadMore();
  };
  retry.onclick = () => {
    model.state.appendFailed = false;
    loadMore();
  };
  new IntersectionObserver(
    (entries) => {
      sentinelNear = entries.some(({ isIntersecting }) => isIntersecting);
      if (sentinelNear) loadMore();
    },
    { rootMargin: "600px" },
  ).observe(sentinel);
  window.addEventListener("scroll", scheduleScrollCheck, { passive: true });

  for (const id of [
    "fCategory",
    "fPerson",
    "fAccount",
    "txSort",
    "txMinAmount",
    "txMaxAmount",
    "txFrom",
    "txTo",
    "txReview",
    "txStatus",
    "summaryIncludePending",
  ]) {
    element(id).onchange = () => {
      void load();
    };
  }
  element("searchBox").oninput = () => {
    context.filters.clearMerchant();
    void load();
  };
  for (const id of ["txMinAmount", "txMaxAmount"]) {
    const input = element<HTMLInputElement>(id);
    input.addEventListener("blur", () => formatDecimalInput(input));
  }

  return {
    load,
    rows: () => model.state.rows,
    params: filters.params,
    renderFilterChips,
    hideFilters,
    clear() {
      version++;
      hideFilters();
      model.clear();
      selection.clear();
      ledger.clear();
      summary.clear();
      bulk.clear();
      bulkHost.classList.add("hidden");
      table.setAttribute("aria-busy", "false");
      message.textContent = "";
      if (title) title.textContent = "Transactions";
      updateScroll();
    },
  };
}

import { formatDecimalInput } from "../../components/financial/decimal-input";
