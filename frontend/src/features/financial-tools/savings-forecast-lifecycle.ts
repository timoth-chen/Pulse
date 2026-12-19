import type { mountSavingsForecast } from "./savings-forecast";

type Mounted = ReturnType<typeof mountSavingsForecast>;
type Forecast = NonNullable<Parameters<Mounted>[0]>;
type Data = Awaited<ReturnType<Forecast["read"]>>;
type Scope = {
  profile: string;
  owner: string;
  ownerName: string;
  version: number;
};
type Read = <T>(path: string, options?: { signal: AbortSignal }) => Promise<T>;
type Write = <T>(path: string, body: unknown) => Promise<T>;

export function createSavingsForecastLifecycle({
  element,
  error,
  scope,
  active,
  read,
  post,
  put,
  remove,
}: {
  element: HTMLElement;
  error: HTMLElement;
  scope: () => Scope | undefined;
  active: () => boolean;
  read: Read;
  post: Write;
  put: Write;
  remove: (path: string) => Promise<unknown>;
}) {
  let pending: Promise<typeof import("./savings-forecast")> | undefined;
  let workspace: Mounted | undefined;
  let revision = 0;
  let latestRender = 0;
  return {
    async enter() {
      const context = scope();
      if (!context || !active()) return;
      const request = revision;
      const renderRequest = ++latestRender;
      const current = () =>
        request === revision &&
        active() &&
        scope()?.version === context.version &&
        scope()?.profile === context.profile;
      const check = () => {
        if (!current())
          throw new Error("The owner view changed. Reopen the scenario.");
      };
      const url = (path: string) =>
        `${path}?${new URLSearchParams({ scopeOwner: context.owner })}`;
      try {
        pending ??= import("./savings-forecast").catch((reason) => {
          pending = undefined;
          throw reason;
        });
        const { mountSavingsForecast } = await pending;
        if (!current() || renderRequest !== latestRender) return;
        workspace ??= mountSavingsForecast(element);
        workspace({
          scope: [context.profile, context.owner],
          async read(signal) {
            check();
            const [accounts, scenarios] = await Promise.all([
              read<{ items: Data["accounts"] }>(url("/api/accounts"), {
                signal,
              }),
              read<{ items: Data["scenarios"] }>(url("/api/scenarios"), {
                signal,
              }),
            ]);
            check();
            return { accounts: accounts.items, scenarios: scenarios.items };
          },
          async save(id, body) {
            check();
            const input = { ...body, person: context.ownerName };
            return id
              ? put<Awaited<ReturnType<Forecast["save"]>>>(
                  url(`/api/scenarios/${encodeURIComponent(id)}`),
                  input,
                )
              : post<Awaited<ReturnType<Forecast["save"]>>>(
                  url("/api/scenarios"),
                  input,
                );
          },
          async remove(id) {
            check();
            await remove(url(`/api/scenarios/${encodeURIComponent(id)}`));
          },
        });
        error.textContent = "";
      } catch (reason) {
        if (current())
          error.textContent =
            reason instanceof Error
              ? reason.message
              : "The savings forecast could not load.";
      }
    },
    clear() {
      revision++;
      workspace?.(null);
      error.textContent = "";
    },
  };
}
