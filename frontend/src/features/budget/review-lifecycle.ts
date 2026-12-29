import type * as Review from "./review-dialogs";

type Reviews = typeof Review;
type Scope = { profile: string; owner: string; version: number };
type OrderRows = Parameters<Reviews["openOrderReview"]>[0]["rows"];
export type LedgerRow = {
  category: string;
  person?: string;
  targetType: string;
  planSection?: string;
  categories?: string[];
};

export function createBudgetReviewLifecycle<Transaction>({
  scope,
  view,
  month,
  today,
  status,
  read,
  write,
  update,
  refresh,
  openTransaction,
}: {
  scope: () => Scope | undefined;
  view: () => string;
  month: () => string;
  today: () => string;
  status: HTMLElement;
  read: <T>(url: string, options?: RequestInit) => Promise<T>;
  write: (url: string, body: unknown) => Promise<unknown>;
  update: (url: string, body: unknown) => Promise<unknown>;
  refresh: () => Promise<void>;
  openTransaction: (data: Transaction) => Promise<void>;
}) {
  let revision = 0;
  let dismiss: (() => void) | undefined;

  function clear() {
    revision++;
    dismiss?.();
    dismiss = undefined;
  }

  function session() {
    const selected = scope();
    const period = month();
    const route = view();
    const request = ++revision;
    const current = () => {
      const next = scope();
      return (
        !!selected &&
        next?.profile === selected.profile &&
        next?.version === selected.version &&
        period === month() &&
        route === view() &&
        request === revision
      );
    };
    const check = () => {
      if (!selected || !current())
        throw Error(
          "The budget month or owner view changed. Reopen the review.",
        );
    };
    const url = (path: string, params: Record<string, string> = {}) =>
      `${path}?${new URLSearchParams({ ...params, scopeOwner: selected?.owner ?? "" })}`;
    return {
      month: period,
      current,
      check,
      async read<T>(
        path: string,
        params?: Record<string, string>,
        signal?: AbortSignal,
      ) {
        check();
        const data = await read<T>(url(path, params), { signal });
        check();
        return data;
      },
      async save(path: string, body: unknown, method = write) {
        check();
        await method(url(path), body);
        if (current()) void refresh();
      },
    };
  }

  async function open(
    review: (module: Reviews, state: ReturnType<typeof session>) => () => void,
  ) {
    const state = session();
    try {
      const loaded = await import("./review-dialogs");
      if (!state.current()) return;
      dismiss?.();
      dismiss = review(loaded, state);
    } catch (error) {
      if (state.current())
        status.textContent =
          error instanceof Error ? error.message : String(error);
    }
  }

  return {
    clear,
    sources() {
      return open((review, session) =>
        review.openSourceReview({
          month: session.month,
          read: (employer, signal) =>
            session.read(
              "/api/budget-workspace/sources",
              { month: session.month, employer, date: today() },
              signal,
            ),
          save: (items) =>
            session.save("/api/budget-workspace/sources", {
              month: session.month,
              items,
            }),
        }),
      );
    },
    ledger(row: LedgerRow) {
      const person = row.person ?? "";
      return open((review, session) =>
        review.openBudgetLedger({
          category: row.category,
          parent: row.targetType === "parent",
          person,
          month: session.month,
          read: (signal) =>
            session.read(
              "/api/budget-workspace/transactions",
              {
                month: session.month,
                date: today(),
                category: row.category,
                level: row.targetType,
                person,
                planSection: row.planSection ?? "",
                ...(Array.isArray(row.categories)
                  ? { categories: JSON.stringify(row.categories) }
                  : {}),
              },
              signal,
            ),
          async prepareOpen(id) {
            const { transaction } = await session.read<{
              transaction: Transaction;
            }>(`/api/transactions/${encodeURIComponent(id)}`);
            return () => {
              if (session.current()) void openTransaction(transaction);
            };
          },
        }),
      );
    },
    order(rows: OrderRows) {
      return open((review, session) =>
        review.openOrderReview({
          rows,
          save: (order) =>
            session.save("/api/budget-workspace/order", { order }, update),
        }),
      );
    },
    repayments(billId?: string) {
      if (!billId) return;
      return open((review, session) =>
        review.openContributionReview({
          read: (signal) =>
            session.read(
              `/api/budget-workspace/repayments/${encodeURIComponent(billId)}`,
              {},
              signal,
            ),
          save: (link) =>
            session.save("/api/budget-workspace/repayment", {
              billId,
              ...link,
            }),
        }),
      );
    },
    remove(category: string, ids: string[]) {
      return open((review, session) =>
        review.openAllocationRemoval({
          category,
          month: session.month,
          remove: () =>
            session.save("/api/budget-workspace/remove", {
              ids,
              month: session.month,
              confirm: true,
            }),
        }),
      );
    },
  };
}
