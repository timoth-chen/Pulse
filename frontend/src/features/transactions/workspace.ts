import { QueryClient } from "@tanstack/react-query";

type Row = { id: string };
type Page<T> = { transactions: T[]; offset: number; total: number };
type Match<T> = { transaction: T | null; position: number };
type EditField = "displayName" | "category" | "account" | "person" | "amount";

export function createLedgerWorkspace<
  T extends Row & Partial<Record<EditField | "merchant", string | number>>,
  Result extends Page<T>,
>(read: (query: string) => Promise<Result>) {
  const queries = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  const initialState = () => ({
    rows: [] as T[],
    total: 0,
    nextOffset: 0,
    limit: 2000,
    loading: false,
    appendFailed: false,
  });
  let state = initialState();
  let lastPage: { scope: string; filters: string; page: Result } | undefined;
  let revision = 0;
  let writeRevision = 0;
  const returnKey = ["ledger-return"];
  queries.setQueryDefaults(returnKey, { gcTime: Infinity });
  type ReturnView = {
    top: number;
    width: number;
    anchor?: { id: string; top: number };
    summaryOpen: boolean;
  };
  type Snapshot = NonNullable<typeof lastPage> & {
    state: ReturnType<typeof initialState>;
    view: ReturnView;
  };

  return {
    get state() {
      return state;
    },
    clear() {
      revision++;
      writeRevision++;
      state = initialState();
      lastPage = undefined;
      queries.clear();
    },
    remember(scope: string, filters: string, view: ReturnView) {
      if (!lastPage || lastPage.scope !== scope || lastPage.filters !== filters)
        return;
      queries.setQueryData<Snapshot>(returnKey, {
        ...lastPage,
        view,
        state: { ...state, rows: [...state.rows], loading: false },
      });
    },
    restore(scope: string) {
      const saved = queries.getQueryData<Snapshot>(returnKey);
      if (!saved || saved.scope !== scope) return;
      revision++;
      lastPage = saved;
      state = { ...saved.state, rows: [...saved.state.rows] };
      return saved;
    },
    invalidateReturn() {
      lastPage = undefined;
      queries.removeQueries({ queryKey: returnKey, exact: true });
    },
    forgetChangedFilters(scope: string, filters: string) {
      const saved = queries.getQueryData<Snapshot>(returnKey);
      if (saved && (saved.scope !== scope || saved.filters !== filters))
        queries.removeQueries({ queryKey: returnKey, exact: true });
    },
    async load(
      filters: URLSearchParams,
      append: boolean,
      scope: string,
      inScope: () => boolean,
      show: (page: Result, current: () => boolean) => Promise<void>,
      fail: (error: unknown) => void,
    ) {
      if (append && state.loading) return;
      const request = ++revision;
      const current = () => revision === request && inScope();
      if (!append) state.limit = initialState().limit;
      const query = new URLSearchParams(filters);
      query.set("offset", String(append ? state.nextOffset : 0));
      query.set("limit", "200");
      state.loading = true;
      state.appendFailed = false;
      try {
        const result = await queries.fetchQuery({
          queryKey: ["ledger", scope, query.toString(), request],
          queryFn: () => read(query.toString()),
        });
        if (!current()) return;
        const existing = new Set(state.rows.map(({ id }) => id));
        state.rows = append
          ? [
              ...state.rows,
              ...result.transactions.filter(({ id }) => !existing.has(id)),
            ]
          : result.transactions;
        state.total = result.total;
        state.nextOffset = result.offset + result.transactions.length;
        lastPage = { scope, filters: filters.toString(), page: result };
        await show(result, current);
      } catch (error) {
        if (!current()) return;
        state.appendFailed = append;
        fail(error);
      } finally {
        if (current()) state.loading = false;
      }
    },
    reconcile(id: string, { transaction, position }: Match<T>) {
      const index = state.rows.findIndex((row) => row.id === id);
      if (index < 0) return { changed: false, removed: false };
      const size = state.rows.length;
      state.rows.splice(index, 1);
      if (transaction && position >= 0 && position < size) {
        state.rows.splice(position, 0, transaction);
        return { changed: true, removed: false };
      }
      state.nextOffset = Math.max(0, state.nextOffset - 1);
      return { changed: true, removed: true };
    },
    async edit<Response extends Match<T> & { total: number }>(
      id: string,
      field: EditField,
      value: string | number,
      {
        authorized,
        visible,
        filters,
        write,
        match,
        onRow,
        onSummary,
        onReadFailure,
      }: {
        authorized: () => boolean;
        visible: () => boolean;
        filters: () => URLSearchParams;
        write: (
          id: string,
          update: Partial<Record<EditField, string | number>>,
        ) => Promise<unknown>;
        match: (query: URLSearchParams) => Promise<Response>;
        onRow: (removed: boolean) => void;
        onSummary: (response: Response, previous: T) => void;
        onReadFailure: () => void;
      },
    ) {
      if (!authorized()) throw new Error("The owner view changed.");
      const previous = state.rows.find((row) => row.id === id);
      if (!previous) throw new Error("The transaction is no longer loaded.");
      const before =
        field === "displayName"
          ? previous.displayName || previous.merchant
          : (previous[field] ?? "");
      if (before === value) return;
      await write(id, { [field]: value });
      if (!authorized() || !visible()) return;
      const currentWrite = ++writeRevision;
      const query = filters();
      const signature = query.toString();
      const current = () =>
        authorized() && visible() && filters().toString() === signature;
      query.set("matchingId", id);
      try {
        const response = await match(query);
        if (!current()) return;
        const { changed, removed } = this.reconcile(id, response);
        if (changed) onRow(removed);
        if (currentWrite === writeRevision) {
          state.total = response.total;
          if (lastPage)
            lastPage = { ...lastPage, page: { ...lastPage.page, ...response } };
          onSummary(response, previous);
        }
      } catch {
        if (current()) onReadFailure();
      }
    },
  };
}
