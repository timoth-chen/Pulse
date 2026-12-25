import type { mountReporting } from "./workspace";

type MountedReporting = ReturnType<typeof mountReporting>;
type Host = NonNullable<Parameters<MountedReporting>[0]>;

export function createReportingLifecycle<Transaction>({
  element,
  container,
  error,
  scope,
  activeView,
  read,
  save,
  remove,
  openTransaction,
  entity,
  taxDocuments,
}: {
  element: HTMLElement;
  container: HTMLElement;
  error: HTMLElement;
  scope: () => Host["scope"] | undefined;
  activeView: () => Host["view"] | undefined;
  read: <T>(path: string, options?: { signal: AbortSignal }) => Promise<T>;
  save: Host["save"];
  remove: Host["remove"];
  openTransaction: (transaction: Transaction) => void;
  entity: Host["entity"];
  taxDocuments: Host["taxDocuments"];
}) {
  let pending: Promise<typeof import("./workspace")> | undefined;
  let workspace: MountedReporting | undefined;
  let revision = 0;
  let evidence: AbortController | undefined;

  async function enter(view: Host["view"]) {
    const context = scope();
    const surface = document.getElementById(`view-${view}`);
    if (!context || !surface || activeView() !== view) return;
    const request = ++revision;
    evidence?.abort();
    const current = () => {
      const latest = scope();
      return (
        request === revision &&
        activeView() === view &&
        latest?.[0] === context[0] &&
        latest[1] === context[1]
      );
    };
    const check = () => {
      if (!current())
        throw new Error("The owner view changed. Reopen the report.");
    };
    const showError = (reason: unknown) => {
      if (current())
        error.textContent =
          reason instanceof Error
            ? reason.message
            : "The report could not load. Try again.";
    };
    surface.append(container);
    try {
      pending ??= import("./workspace").catch((reason) => {
        pending = undefined;
        throw reason;
      });
      const { mountReporting } = await pending;
      if (!current()) return;
      workspace ??= mountReporting(element);
      workspace({
        view,
        scope: context,
        taxDocuments,
        async read<T>(
          path: string,
          params: Record<string, string>,
          signal: AbortSignal,
        ) {
          check();
          const data = await read<T>(
            `${path}?${new URLSearchParams({ ...params, scopeOwner: context[1] })}`,
            { signal },
          );
          check();
          return data;
        },
        async save(body, target) {
          check();
          const result = await save(body, target);
          check();
          return result;
        },
        async remove(target) {
          check();
          await remove(target);
          check();
        },
        async transaction(id) {
          try {
            check();
            evidence?.abort();
            const controller = new AbortController();
            evidence = controller;
            const result = await read<{ transaction: Transaction }>(
              `/api/transactions/${encodeURIComponent(id)}`,
              { signal: controller.signal },
            );
            if (controller.signal.aborted) return;
            check();
            openTransaction(result.transaction);
          } catch (reason) {
            if (
              !(reason instanceof DOMException && reason.name === "AbortError")
            )
              showError(reason);
          }
        },
        entity(kind, name, filters) {
          if (current()) entity(kind, name, filters);
        },
      });
      error.textContent = "";
    } catch (reason) {
      showError(reason);
    }
  }

  return {
    enter,
    clear() {
      revision++;
      evidence?.abort();
      workspace?.(null);
      error.textContent = "";
    },
  };
}
