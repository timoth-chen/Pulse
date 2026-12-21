import { today } from "../../components/financial/format";
import type { mountCushion } from "../financial-tools/cushion";
import type { mountSavings } from "./workspace";

type MountedSavings = ReturnType<typeof mountSavings>;
type Savings = NonNullable<Parameters<MountedSavings>[0]>;
type SavingsData = Awaited<ReturnType<Savings["read"]>>;
type MountedCushion = ReturnType<typeof mountCushion>;
type Cushion = NonNullable<Parameters<MountedCushion>[0]>;
type CushionData = Awaited<ReturnType<Cushion["read"]>>;
type Category = SavingsData["categories"][number] & { type?: string };
type Scope = Pick<Savings, "profile" | "owner" | "defaultOwner" | "owners"> & {
  version: number;
};
type Read = <T>(path: string, options?: { signal: AbortSignal }) => Promise<T>;
type Write = <T>(path: string, body: unknown) => Promise<T>;

export function createSavingsLifecycle<Transaction>({
  goals,
  cushion,
  error,
  scope,
  active,
  read,
  post,
  put,
  remove,
  openTransaction,
  openForecast,
  changed,
}: {
  goals: HTMLElement;
  cushion: HTMLElement;
  error: HTMLElement;
  scope: () => Scope | undefined;
  active: () => boolean;
  read: Read;
  post: Write;
  put: Write;
  remove: (path: string) => Promise<unknown>;
  openTransaction: (transaction: Transaction) => void;
  openForecast: (preview: import("./workspace").DownPaymentPreview) => void;
  changed: () => void;
}) {
  let savingsModule: Promise<typeof import("./workspace")> | undefined;
  let cushionModule:
    | Promise<typeof import("../financial-tools/cushion")>
    | undefined;
  let workspace: MountedSavings | undefined;
  let cushionWorkspace: MountedCushion | undefined;
  let revision = 0;
  let transactionRequest: AbortController | undefined;

  async function enter(spendId?: string) {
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
        throw new Error("The owner view changed. Reopen Savings.");
    };
    const url = (path: string) =>
      `${path}?${new URLSearchParams({ scopeOwner: context.owner })}`;
    const at = (path: string) =>
      `${path}?${new URLSearchParams({ scopeOwner: context.owner, date: today() })}`;
    const showError = (reason: unknown) => {
      if (current())
        error.textContent =
          reason instanceof Error ? reason.message : "Savings could not load.";
    };
    try {
      savingsModule ??= import("./workspace").catch((reason) => {
        savingsModule = undefined;
        throw reason;
      });
      const { mountSavings } = await savingsModule;
      if (!current()) return;
      workspace ??= mountSavings(goals);
      workspace({
        ...context,
        spendTarget: spendId ? { id: spendId, request } : undefined,
        async read(signal) {
          check();
          const [goals, events, accounts, categories] = await Promise.all([
            read<{ items: SavingsData["goals"] }>(url("/api/buckets"), {
              signal,
            }),
            read<{ events: SavingsData["events"] }>(url("/api/goal-events"), {
              signal,
            }),
            read<{ items: SavingsData["accounts"] }>(url("/api/accounts"), {
              signal,
            }),
            read<{ categories: Category[] }>("/api/categories", { signal }),
          ]);
          check();
          return {
            goals: goals.items,
            events: events.events,
            accounts: accounts.items,
            categories: categories.categories.filter(
              (category) =>
                category.type !== "income" && category.type !== "transfer",
            ),
          };
        },
        async save(mode, id, body) {
          check();
          const path = `/api/buckets${id ? `/${encodeURIComponent(id)}` : ""}`;
          if (mode === "remove") await remove(url(path));
          else if (mode === "spend") await post(url(`${path}/spend`), body);
          else if (mode === "move") await post(url(`${path}/contribute`), body);
          else if (id) await put(url(path), body);
          else await post(url(path), body);
          changed();
        },
        previewDownPayment(preview) {
          if (current()) openForecast(preview);
        },
        async transaction(id) {
          try {
            check();
            transactionRequest?.abort();
            const controller = new AbortController();
            transactionRequest = controller;
            const data = await read<{ transaction: Transaction }>(
              url(`/api/transactions/${encodeURIComponent(id)}`),
              { signal: controller.signal },
            );
            check();
            if (!controller.signal.aborted) openTransaction(data.transaction);
          } catch (reason) {
            if (
              !(reason instanceof DOMException && reason.name === "AbortError")
            )
              showError(reason);
          }
        },
      });
      cushionModule ??= import("../financial-tools/cushion").catch((reason) => {
        cushionModule = undefined;
        throw reason;
      });
      const { mountCushion } = await cushionModule;
      if (!current()) return;
      cushionWorkspace ??= mountCushion(cushion);
      cushionWorkspace({
        scope: [context.profile, context.owner],
        async read(signal) {
          check();
          const [cushion, payroll, catalogue] = await Promise.all([
            read<Omit<CushionData, "employers">>(at("/api/cushion"), {
              signal,
            }),
            read<{ employers: string[] }>(at("/api/payroll"), { signal }),
            read<{ categories: Category[] }>("/api/categories", { signal }),
          ]);
          check();
          return {
            ...cushion,
            employers: payroll.employers,
            analysis: {
              ...cushion.analysis,
              categories: cushion.analysis.categories.map((row) => ({
                ...row,
                identity: catalogue.categories.find(
                  (category) => category.name === row.name,
                ),
              })),
            },
          };
        },
        async save(body) {
          check();
          await put(at("/api/cushion"), body);
        },
        async check() {
          check();
          return post<Awaited<ReturnType<Cushion["check"]>>>(
            at("/api/cushion/savings-check"),
            { date: today() },
          );
        },
        async track() {
          check();
          const result = await post<{
            goal: Awaited<ReturnType<Cushion["track"]>>;
          }>(at("/api/cushion/goal"), { date: today() });
          return result.goal;
        },
        refreshGoals: changed,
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
      transactionRequest?.abort();
      workspace?.(null);
      cushionWorkspace?.(null);
      error.textContent = "";
    },
  };
}
