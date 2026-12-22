import type { mountUploadHistory } from "./history";
import type { openUploadHistory } from "./upload-routing";

type History = ReturnType<typeof mountUploadHistory>;
type Context = Parameters<History["render"]>[0];
type Item = Parameters<Context["open"]>[0];
type Scope = { profile: string; owner: string; version: number };
type Destinations<Stage, Pay, Transaction, Investment, Review> = Omit<
  Parameters<
    typeof openUploadHistory<Stage, Pay, Transaction, Investment, Review>
  >[1],
  "current" | "read" | "balances"
>;

export function createUploadHistoryLifecycle<
  Stage,
  Pay,
  Transaction,
  Investment = Stage,
  Review = Stage,
>({
  scope,
  active,
  read,
  host,
  status,
  balances,
  destinations,
}: {
  scope: () => Scope | undefined;
  active: () => boolean;
  read: <Response>(
    url: string,
    options?: { signal: AbortSignal },
  ) => Promise<Response>;
  host: HTMLElement;
  status: HTMLElement;
  balances: (current: () => boolean) => Promise<void>;
  destinations: Destinations<Stage, Pay, Transaction, Investment, Review>;
}) {
  let history: History | undefined;
  let revision = 0;
  let openRevision = 0;

  async function enter() {
    const view = scope();
    if (!view || !active()) return;
    const generation = revision;
    const current = () => {
      const currentScope = scope();
      return (
        generation === revision &&
        active() &&
        currentScope?.version === view.version &&
        currentScope.profile === view.profile &&
        currentScope.owner === view.owner
      );
    };
    try {
      const { mountUploadHistory } = await import("./history");
      if (!current()) return;
      history ??= mountUploadHistory(host);
      await history.render({
        profile: view.profile,
        owner: view.owner,
        async read(owner, signal) {
          const { items } = await read<{ items: Item[] }>(
            `/api/import-history?${new URLSearchParams({ scopeOwner: owner })}`,
            { signal },
          );
          return items;
        },
        async open(item) {
          const request = ++openRevision;
          const canOpen = () => current() && request === openRevision;
          const { openUploadHistory } = await import("./upload-routing");
          if (!canOpen()) return;
          await openUploadHistory(item, {
            ...destinations,
            read,
            current: canOpen,
            balances: () => balances(canOpen),
          });
        },
      });
    } catch (error) {
      if (current())
        status.textContent =
          error instanceof Error ? error.message : String(error);
    }
  }

  return {
    enter,
    clear() {
      revision++;
      history?.clear();
    },
  };
}
