import type { openAnalysisSnapshot } from "./analysis-snapshot";

type View = "tools" | "settings";
type Scope = { profile: string; owner: string; version: number };
type Snapshot = Awaited<
  ReturnType<Parameters<typeof openAnalysisSnapshot>[0]["read"]>
>;

type Entry = { root: HTMLElement; status: HTMLElement };

export function createAnalysisLifecycle({
  entries,
  scope,
  active,
  owners,
}: {
  entries: Record<View, Entry>;
  scope: () => Scope | undefined;
  active: () => View | undefined;
  owners: () => Promise<{ householdUsers: { name: string }[] }>;
}) {
  let pending: Promise<typeof import("./analysis-snapshot")> | undefined;
  const mounted = new Set<View>();
  let close: (() => void) | undefined;
  let revision = 0;
  const load = () =>
    (pending ??= import("./analysis-snapshot").catch((reason) => {
      pending = undefined;
      throw reason;
    }));
  const endpoint = (owner: string) =>
    `/api/financial-analysis?${new URLSearchParams({ scopeOwner: owner })}`;
  const message = (reason: unknown) =>
    reason instanceof Error
      ? reason.message
      : "Could not prepare the financial snapshot.";

  async function open(view: View) {
    const context = scope();
    if (!context || active() !== view) return;
    const request = ++revision;
    const current = () =>
      request === revision &&
      active() === view &&
      scope()?.version === context.version &&
      scope()?.profile === context.profile;
    const check = () => {
      if (!current()) throw new Error("The profile or owner view changed.");
    };
    try {
      entries[view].status.textContent = "";
      const [{ openAnalysisSnapshot }, household] = await Promise.all([
        load(),
        owners(),
      ]);
      if (!current()) return;
      close?.();
      close = openAnalysisSnapshot({
        profile: context.profile,
        owner: context.owner,
        owners: household.householdUsers.map(({ name }) => ({
          value: name,
          label: name,
        })),
        async read(owner, signal) {
          check();
          // The snapshot has its own explicit owner selection within the authorized household.
          const response = await fetch(endpoint(owner), {
            signal,
            headers: { Accept: "application/json" },
          });
          const result = await response.json();
          if (!response.ok)
            throw new Error(result.error || "Could not prepare this view.");
          check();
          return result as Snapshot;
        },
        download: (owner) => `${endpoint(owner)}&download=1`,
      });
    } catch (reason) {
      if (current()) entries[view].status.textContent = message(reason);
    }
  }

  return {
    async enter(view: View) {
      if (mounted.has(view)) return;
      try {
        const { mountAnalysisEntry } = await load();
        if (active() !== view || mounted.has(view)) return;
        mountAnalysisEntry(
          entries[view].root,
          view === "settings",
          () => void open(view),
        );
        mounted.add(view);
        entries[view].status.textContent = "";
      } catch (reason) {
        if (active() === view)
          entries[view].status.textContent = message(reason);
      }
    },
    clear() {
      revision++;
      close?.();
      close = undefined;
    },
  };
}
