import type * as Presentation from "./presentation";

type Scope = { version: number; profile: string; owner: string };
type PresentationModule = typeof Presentation;
type Groups = Parameters<typeof Presentation.mountInvestmentGroups>[1];
type Account = Groups["accounts"][number];
type Portfolio = { accounts: Account[] };
type MountedScope = Scope & { key: string; current: () => boolean };

export function createPortfolioLifecycle<Data extends Portfolio>({
  scope,
  active,
  read,
  paintTotals,
  paintHistory,
  clearViews,
  status,
}: {
  scope: () => Scope | undefined;
  active: () => boolean;
  read: (url: string) => Promise<Data>;
  paintTotals: (data: Data, presentation: PresentationModule) => void;
  paintHistory: (
    data: Data,
    presentation: PresentationModule,
    session: MountedScope,
    groups: Pick<Groups, "accounts" | "openGroups" | "toggle">,
  ) => void;
  clearViews: () => void;
  status: HTMLElement;
}) {
  let reader: Promise<typeof import("./portfolio-reader")> | undefined;
  let presentation: Promise<PresentationModule> | undefined;
  let scopeKey: string | undefined;
  let displayed: Data | undefined;
  let historyFor: Data | undefined;
  let loadRevision = 0;
  const expandedByScope = new Map<string, Set<string>>();

  function invalidate() {
    if (reader)
      void reader
        .then((module) => module.invalidateInvestmentPortfolios())
        .catch(() => {});
  }

  function dismiss() {
    loadRevision++;
  }

  function clear() {
    dismiss();
    scopeKey = undefined;
    displayed = historyFor = undefined;
    clearViews();
  }

  async function enter({ fresh = false }: { fresh?: boolean } = {}) {
    const currentScope = scope();
    if (!currentScope || !active()) {
      if (fresh) invalidate();
      return;
    }
    const { profile, owner, version } = currentScope;
    const key = JSON.stringify([profile, owner]);
    if (scopeKey !== key) {
      clear();
      scopeKey = key;
    }
    const request = ++loadRevision;
    const sameScope = () => {
      const value = scope();
      return (
        value?.version === version &&
        value.profile === profile &&
        value.owner === owner
      );
    };
    const current = () => sameScope() && active() && request === loadRevision;
    const session = {
      profile,
      owner,
      version,
      key,
      current: () => sameScope() && active(),
    };
    const errorText = (error: unknown) =>
      error instanceof Error ? error.message : String(error);
    if (!displayed) status.textContent = "Loading recorded portfolio…";

    function paint(data: Data, parts: PresentationModule) {
      if (!current()) return;
      if (displayed !== data) {
        paintTotals(data, parts);
        displayed = data;
      }
      if (historyFor === data) return;
      // Recorded balances can paint before the account disclosures bind their evidence.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (!current() || displayed !== data || historyFor === data) return;
          const accounts = [...data.accounts].sort(
            (a, b) =>
              (b.balance ?? 0) - (a.balance ?? 0) ||
              a.name.localeCompare(b.name),
          );
          const openGroups =
            expandedByScope.get(key) ??
            new Set(
              accounts
                .filter((a) => Math.abs(a.balance ?? 0) >= 0.005)
                .slice(0, 1)
                .map((a) => a.id),
            );
          expandedByScope.set(key, openGroups);
          try {
            paintHistory(data, parts, session, {
              accounts,
              openGroups,
              toggle(id, open) {
                if (open) openGroups.add(id);
                else openGroups.delete(id);
              },
            });
            historyFor = data;
          } catch (error) {
            if (current()) status.textContent = errorText(error);
          }
        }),
      );
    }

    try {
      reader ??= import("./portfolio-reader").catch((error: unknown) => {
        reader = undefined;
        throw error;
      });
      const module = await reader;
      if (!current()) return;
      void module.loadAccountEvidence().catch(() => {});
      presentation ??= module
        .loadInvestmentPresentation()
        .catch((error: unknown) => {
          presentation = undefined;
          throw error;
        });
      const parts = presentation;
      void parts.catch(() => {});
      const cached = module.cachedInvestmentPortfolio<Data>(profile, owner);
      if (cached && !fresh)
        void parts.then((loaded) => paint(cached, loaded)).catch(() => {});
      const [data, loaded] = await Promise.all([
        module.readInvestmentPortfolio({
          profile,
          owner,
          fresh,
          fetch: async () => {
            const response = await read("/api/investments/portfolio");
            if (!sameScope()) throw Error("The owner view changed.");
            return response;
          },
        }),
        parts,
      ]);
      if (!current()) return;
      paint(data, loaded);
      status.textContent = "";
    } catch (error) {
      if (current())
        status.textContent = displayed
          ? `Showing the last recorded portfolio. ${errorText(error)}`
          : errorText(error);
    }
  }

  return {
    enter,
    leave: dismiss,
    clear,
    invalidate,
    get data() {
      return displayed;
    },
  };
}
