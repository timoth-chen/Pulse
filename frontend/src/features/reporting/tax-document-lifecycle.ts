import type { openTaxDocumentReview } from "./tax-documents";

type Props = Parameters<typeof openTaxDocumentReview>[0];
type Scope = {
  profile: string;
  owner: string;
  person: string;
  version: number;
};
type Read = <T>(path: string, options?: { signal: AbortSignal }) => Promise<T>;

export function createTaxDocumentLifecycle({
  scope,
  active,
  read,
  post,
  put,
  remove,
  error,
}: {
  scope: () => Scope | undefined;
  active: () => boolean;
  read: Read;
  post: (
    path: string,
    body: Parameters<Props["upload"]>[0],
  ) => Promise<unknown>;
  put: (
    path: string,
    body: Parameters<Props["update"]>[1] & { revision: number },
  ) => Promise<unknown>;
  remove: (path: string) => Promise<unknown>;
  error: HTMLElement;
}) {
  let pending: Promise<typeof import("./tax-documents")> | undefined;
  let close: (() => void) | undefined;
  let revision = 0;
  const path = "/api/tax-documents";
  return {
    async open() {
      const context = scope();
      if (!context || !active()) return;
      const request = ++revision;
      const current = () =>
        request === revision &&
        active() &&
        scope()?.version === context.version &&
        scope()?.profile === context.profile;
      const check = () => {
        if (!current())
          throw new Error("The owner view changed. Reopen Tax documents.");
      };
      const url = (endpoint: string, fields: Record<string, string> = {}) =>
        `${endpoint}?${new URLSearchParams({ ...fields, scopeOwner: context.owner })}`;
      const documentPath = (item: Parameters<Props["link"]>[0]) =>
        `${path}/${encodeURIComponent(item.year)}/${encodeURIComponent(item.id)}`;
      try {
        pending ??= import("./tax-documents").catch((reason) => {
          pending = undefined;
          throw reason;
        });
        const [{ openTaxDocumentReview }, me] = await Promise.all([
          pending,
          read<{ householdUsers: { name: string }[] }>("/api/me"),
        ]);
        if (!current()) return;
        close?.();
        error.textContent = "";
        close = openTaxDocumentReview({
          scope: [context.profile, context.owner],
          owner: context.person,
          owners: me.householdUsers
            .filter(({ name }) => !context.owner || name === context.owner)
            .map(({ name }) => ({ value: name, label: name })),
          async read(year, signal) {
            check();
            const data = await read<Awaited<ReturnType<Props["read"]>>>(
              url(path, { year }),
              { signal },
            );
            check();
            return data;
          },
          async upload(body) {
            check();
            await post(url(path), body);
          },
          async update(item, body) {
            check();
            await put(url(documentPath(item)), {
              ...body,
              revision: item.revision ?? 0,
            });
          },
          async remove(item) {
            check();
            await remove(
              url(documentPath(item), { revision: String(item.revision ?? 0) }),
            );
          },
          link: (item) => url(documentPath(item)),
        });
      } catch (reason) {
        if (current())
          error.textContent =
            reason instanceof Error
              ? reason.message
              : "Tax documents could not load.";
      }
    },
    clear() {
      revision++;
      close?.();
      close = undefined;
    },
  };
}
