const sectionTabs = new Map([
  ["receipts", "receipt"],
  ["retail-orders", "retail"],
  ["rules", "rules"],
  ["categories", "categories"],
  ["shared", "shared"],
  ["transfers", "transfers"],
]);

function isTransactionPath(path: string) {
  const [, id] = /^\/transactions\/([^/]+)$/.exec(path) ?? [];
  return !!id && !sectionTabs.has(id);
}

export async function openLedgerRoute<Transaction>(
  path: string,
  search: string,
  actions: {
    current: () => boolean;
    enter: (tab: string) => void;
    resetInsight: () => void;
    loadLedger: () => Promise<unknown>;
    read: (id: string) => Promise<Transaction>;
    show: (record: Transaction) => Promise<void>;
    entity: (
      kind: "category" | "category-group" | "merchant",
      name: string,
      filters: Record<string, string> | null,
    ) => Promise<void>;
    error: (message: string) => void;
  },
) {
  if (!actions.current()) return;
  try {
    if (path === "/transactions") {
      actions.resetInsight();
      actions.enter("all");
      await actions.loadLedger();
      return;
    }
    const entity = /^\/transactions\/(categories|groups|merchants)\/(.+)$/.exec(
      path,
    );
    if (entity) {
      const kind =
        entity[1] === "groups"
          ? "category-group"
          : entity[1] === "categories"
            ? "category"
            : "merchant";
      await actions.entity(
        kind,
        decodeURIComponent(entity[2]),
        kind === "category-group"
          ? Object.fromEntries(new URLSearchParams(search))
          : null,
      );
      return;
    }
    const id = /^\/transactions\/([^/]+)$/.exec(path)?.[1];
    if (!id) return;
    const tab = sectionTabs.get(id);
    actions.enter(tab ?? "all");
    if (tab) return;
    const record = await actions.read(decodeURIComponent(id));
    if (actions.current()) await actions.show(record);
  } catch (error) {
    if (actions.current())
      actions.error(
        error instanceof Error ? error.message : "Unable to open Transactions.",
      );
  }
}

export function connectTransactionNavigation(
  content: HTMLElement,
  restoring: () => boolean,
) {
  let returnPath = "/transactions";
  content.addEventListener("close", () => {
    if (!restoring() && isTransactionPath(location.pathname))
      history.replaceState({}, "", returnPath);
  });
  return (id: string, alreadyOpen: boolean) => {
    if (!alreadyOpen)
      returnPath = isTransactionPath(location.pathname)
        ? "/transactions"
        : location.pathname + location.search;
    const path = `/transactions/${encodeURIComponent(id)}`;
    if (!restoring() && location.pathname !== path)
      history.pushState({}, "", path);
  };
}
