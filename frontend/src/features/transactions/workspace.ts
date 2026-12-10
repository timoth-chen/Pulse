import { QueryClient } from "@tanstack/react-query";

type Row = { id: string };
type Page<T> = { transactions: T[]; offset: number; total: number };
type Match<T> = { transaction: T | null; position: number };

export function createLedgerWorkspace<T extends Row, Result extends Page<T>>(
  read: (query: string) => Promise<Result>,
) {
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
  let revision = 0;

  return {
    get state() {
      return state;
    },
    clear() {
      revision++;
      state = initialState();
      queries.clear();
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
  };
}
