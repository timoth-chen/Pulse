import { dateText, money } from "../../components/financial/format";
import type { UploadKind } from "../imports/setup";
import type { openInvestmentHoldingEditor } from "./holding-editor";
import type { openInvestmentImportReview } from "./import-review";
import type { openMarketSettings } from "./market-settings";
import type { mountOtherAssets } from "./other-assets";
import type { InvestmentAccount, InvestmentPortfolio } from "./portfolio-data";
import { createPortfolioLifecycle } from "./portfolio-lifecycle";

type Scope = {
  profile: string;
  owner: string;
  person: string;
  version: number;
};
type Stage = Parameters<typeof openInvestmentImportReview>[0]["stage"] & {
  id: string;
};
type Holding = Parameters<typeof openInvestmentHoldingEditor>[0]["holding"];
type UploadDestination = {
  account?: string;
  accountId?: string;
  owner?: string;
  accountOnly?: boolean;
};
type Dialog =
  | "cash"
  | "holding"
  | "import"
  | "price"
  | "reconstruction"
  | "settings";
type Visuals = ReturnType<
  typeof import("./visual-lifecycle")["createInvestmentVisuals"]
>;

export function createInvestmentsWorkspace({
  scope,
  view,
  detailKey,
  owners,
  read,
  write,
  update,
  remove,
  openAccount,
  editAccount,
  refreshDetail,
  refreshDashboard,
  upload,
  importingPerson,
  importSaved,
  refreshUploadHistory,
}: {
  scope: () => Scope | undefined;
  view: () => string;
  detailKey: () => string | null;
  owners: () => string[];
  read: <T>(url: string, options?: RequestInit) => Promise<T>;
  write: <T>(url: string, value?: unknown) => Promise<T>;
  update: <T>(url: string, value: unknown) => Promise<T>;
  remove: (url: string) => Promise<unknown>;
  openAccount: (id: string) => Promise<void>;
  editAccount: (account: InvestmentAccount) => Promise<void>;
  refreshDetail: () => Promise<void>;
  refreshDashboard: () => Promise<void>;
  upload: (kind: UploadKind, destination?: UploadDestination) => void;
  importingPerson: () => string;
  importSaved: (message: string) => void;
  refreshUploadHistory: () => Promise<unknown>;
}) {
  function element(id: string) {
    const node = document.getElementById(id);
    if (!node) throw Error(`The Investments workspace is missing ${id}.`);
    return node;
  }
  const status = element("invMarketStatus");
  const totalHost = element("invOverview");
  const graphHost = element("invAccountHistory");
  const accountsHost = element("invPositions");
  const toolbar = element("investmentActions");
  const revisions = new Map<Dialog, number>();
  const editors = new Map<Dialog, () => void>();
  let disposeTotals: (() => void) | undefined;
  let disposeGroups: (() => void) | undefined;
  let disposeEvidence: (() => void) | undefined;
  let otherAssets: ReturnType<typeof mountOtherAssets> | undefined;
  let visuals: Visuals | undefined;
  let actionsMounted = false;

  const message = (error: unknown) =>
    error instanceof Error ? error.message : String(error);
  const changed = () =>
    document.dispatchEvent(new Event("pulse:financial-records-changed"));
  const active = () => view() === "investments";

  function session() {
    const before = scope();
    if (!before) return;
    const route = view();
    const pathname = location.pathname;
    const key = detailKey();
    return {
      ...before,
      route,
      key,
      scoped: (url: string) =>
        `${url}?${new URLSearchParams({ scopeOwner: before.owner })}`,
      current() {
        const next = scope();
        return (
          before.profile === next?.profile &&
          before.owner === next.owner &&
          before.version === next.version &&
          route === view() &&
          pathname === location.pathname &&
          key === detailKey()
        );
      },
    };
  }

  function close(kind: Dialog) {
    revisions.set(kind, (revisions.get(kind) ?? 0) + 1);
    editors.get(kind)?.();
    editors.delete(kind);
  }

  function begin(kind: Dialog) {
    const capture = session();
    if (!capture) return;
    close(kind);
    const revision = revisions.get(kind);
    const current = () => revisions.get(kind) === revision && capture.current();
    return {
      ...capture,
      current,
      check() {
        if (!current())
          throw Error("The investment view changed. Reopen this editor.");
      },
      set(dispose: () => void) {
        editors.set(kind, dispose);
      },
    };
  }

  async function readVisuals() {
    if (!visuals) {
      const { createInvestmentVisuals } = await import("./visual-lifecycle");
      visuals ??= createInvestmentVisuals({
        account: (id) => void openAccount(`account:${id}`),
        importRecords: (account) =>
          upload("transactions", {
            account: account.name,
            owner: account.person || "",
            accountOnly: true,
          }),
        editAccount: (account) => void editAccount(account),
        cash: (account) => void editCash(account),
        holding: (row, accounts, trigger) =>
          void editHolding(row, accounts, status, trigger),
        prices: (account) => void priceHistory(account),
        reconcile: (account, data) => void reconstruction(account, data),
      });
    }
    return visuals;
  }

  function clearViews() {
    disposeEvidence?.();
    disposeEvidence = undefined;
    visuals?.dispose(graphHost);
    disposeGroups?.();
    disposeGroups = undefined;
    disposeTotals?.();
    disposeTotals = undefined;
    otherAssets?.(null);
    for (const kind of [
      "cash",
      "holding",
      "import",
      "price",
      "reconstruction",
      "settings",
    ] as const)
      close(kind);
  }

  const portfolio = createPortfolioLifecycle<InvestmentPortfolio>({
    scope,
    active,
    status,
    read,
    clearViews,
    paintTotals(data, presentation) {
      const included = presentation.investmentPortfolioModel.included(data);
      const visible = new Set(included.accounts.map(({ id }) => id));
      const cash = data.summaries.filter(
        ({ accountId, cash }) => cash && visible.has(accountId),
      );
      const holdings = included.holdings.filter(({ currentValue }) =>
        Number.isFinite(currentValue),
      );
      const values = [
        {
          label: "Portfolio · CAD",
          value: money(
            included.accounts.reduce(
              (total, item) => total + (item.balance || 0),
              0,
            ),
          ),
        },
        {
          label: "Recorded cash",
          value: cash.length
            ? money(
                cash.reduce(
                  (total, item) => total + (item.cash?.valueCAD ?? 0),
                  0,
                ),
              )
            : "Not entered",
        },
        {
          label: "Priced holdings",
          value: holdings.length
            ? money(
                holdings.reduce(
                  (total, item) => total + (item.currentValue ?? 0),
                  0,
                ),
              )
            : "Not entered",
        },
      ];
      disposeTotals?.();
      disposeTotals = presentation.mountInvestmentTotals(totalHost, values);
      const latest = included.accounts
        .flatMap(({ balanceAsOf }) => (balanceAsOf ? [balanceAsOf] : []))
        .sort()
        .at(-1);
      element("invHistoryTitle").textContent = latest
        ? `Recorded portfolio · latest observation ${new Intl.DateTimeFormat("en-CA", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${latest}T12:00:00Z`))}`
        : "Recorded portfolio · CAD";
    },
    paintHistory(data, presentation, capture, groups) {
      const current = () => capture.current() && portfolio.data === data;
      disposeEvidence?.();
      disposeGroups?.();
      disposeGroups = presentation.mountInvestmentGroups(accountsHost, {
        ...groups,
        async visibility(account) {
          if (!current())
            throw Error("The owner view changed. Reopen Investments.");
          const query = new URLSearchParams({ scopeOwner: capture.owner });
          await update(
            `/api/accounts/${encodeURIComponent(account.id)}?${query}`,
            { includeInOverview: account.includeInOverview === false },
          );
          if (current()) {
            await portfolio.enter({ fresh: true });
            void refreshDashboard();
          }
        },
        error: (text) => {
          if (current()) status.textContent = text;
        },
      });
      void readVisuals()
        .then((parts) => {
          if (!current()) return;
          parts.mountPortfolio(
            graphHost,
            data,
            presentation.mountInvestmentVisual,
            current,
          );
          const cleanup: (() => void)[] = [];
          for (const disclosure of accountsHost.querySelectorAll<HTMLDetailsElement>(
            "[data-investment-account-group]",
          )) {
            const id = disclosure.dataset.investmentAccountGroup;
            const account = data.accounts.find((item) => item.id === id);
            const target = disclosure.querySelector<HTMLElement>(
              "[data-clean-content]",
            );
            if (!target || !account) continue;
            const show = () => {
              if (!disclosure.open || target.childElementCount || !current())
                return;
              parts.mountAccount(
                target,
                data,
                account,
                presentation.mountInvestmentVisual,
                capture.key,
                current,
                false,
              );
            };
            disclosure.addEventListener("toggle", show);
            cleanup.push(() => {
              disclosure.removeEventListener("toggle", show);
              parts.dispose(target);
            });
            if (disclosure.open) requestAnimationFrame(show);
          }
          disposeEvidence = () => {
            for (const unmount of cleanup) unmount();
          };
        })
        .catch((reason) => {
          if (current()) status.textContent = message(reason);
        });
      if (data.otherInvestments?.length || otherAssets)
        void paintOtherAssets(data, current);
    },
  });

  async function enter(options?: { fresh?: boolean }) {
    const loading = portfolio.enter(options);
    if (active() && !actionsMounted) {
      const { mountInvestmentActions } = await import("./action-toolbar");
      if (active() && !actionsMounted) {
        mountInvestmentActions(toolbar, {
          add: (trigger) =>
            void editHolding({}, portfolio.data?.accounts, status, trigger),
          upload: () => upload("investments"),
          settings: () => void settings(),
        });
        actionsMounted = true;
      }
    }
    await loading;
  }

  async function showAccount(
    account: { id: string },
    host: HTMLElement,
    current: () => boolean,
    clear: () => void,
  ) {
    const capture = session();
    if (!capture) return;
    const [data, presentation, parts] = await Promise.all([
      read<InvestmentPortfolio>(capture.scoped("/api/investments/portfolio")),
      import("./presentation"),
      readVisuals(),
    ]);
    if (!current() || !capture.current()) return;
    const selected = data.accounts.find(({ id }) => id === account.id);
    if (!selected) return;
    clear();
    parts.mountAccount(
      host,
      data,
      selected,
      presentation.mountInvestmentVisual,
      JSON.stringify([capture.profile, capture.owner]),
      () => capture.current() && detailKey() === `account:${account.id}`,
    );
  }

  async function addFromAccount(id: string) {
    const capture = session();
    if (!capture) return;
    const destination = document.getElementById("detailMsg") ?? status;
    try {
      const data = await read<InvestmentPortfolio>(
        capture.scoped("/api/investments/portfolio"),
      );
      if (!capture.current()) return;
      if (!data.accounts.some((account) => account.id === id))
        throw Error("Investment account unavailable in this owner view.");
      await editHolding(
        { accountId: id },
        data.accounts,
        destination,
        document.activeElement as HTMLElement | null,
      );
    } catch (error) {
      if (capture.current()) destination.textContent = message(error);
    }
  }

  async function editCash(account: InvestmentAccount) {
    const capture = begin("cash");
    if (!capture) return;
    try {
      const { openInvestmentCashEditor } = await import("./cash-editor");
      if (!capture.current()) return;
      capture.set(
        openInvestmentCashEditor({
          account,
          async save(values) {
            capture.check();
            await write(
              capture.scoped(
                `/api/investments/accounts/${encodeURIComponent(account.id)}/cash`,
              ),
              values,
            );
            if (capture.current()) {
              await portfolio.enter({ fresh: true });
              await refreshDetail();
            }
          },
        }),
      );
    } catch (error) {
      if (capture.current()) status.textContent = message(error);
    }
  }

  async function editHolding(
    holding: Holding,
    accounts: InvestmentAccount[] | undefined,
    destination: HTMLElement,
    trigger: HTMLElement | null,
  ) {
    if (!accounts?.length) {
      destination.textContent =
        "Create an investment account and assign its owner in Accounts first.";
      return;
    }
    const capture = begin("holding");
    if (!capture) return;
    try {
      const { openInvestmentHoldingEditor } = await import("./holding-editor");
      if (!capture.current()) return;
      capture.set(
        openInvestmentHoldingEditor({
          holding,
          accounts,
          trigger: trigger ?? undefined,
          owner: capture.person,
          owners: owners(),
          async save(values) {
            capture.check();
            await write(capture.scoped("/api/investments/positions"), values);
            changed();
            if (!capture.current()) return;
            if (active()) void portfolio.enter({ fresh: true });
            else void refreshDetail();
          },
        }),
      );
    } catch (error) {
      if (capture.current()) destination.textContent = message(error);
    }
  }

  async function openImport(stage: Stage, scopedUrl?: (url: string) => string) {
    const capture = begin("import");
    if (!capture) return;
    const person = importingPerson();
    const current = () => capture.current() && person === importingPerson();
    const endpoint = `/api/investments/imports/${encodeURIComponent(stage.id)}`;
    const scoped = scopedUrl ?? capture.scoped;
    try {
      const { openInvestmentImportReview } = await import("./import-review");
      if (!current()) return;
      capture.set(
        openInvestmentImportReview({
          stage,
          sourceUrl: scoped(`${endpoint}/source`),
          async dismiss() {
            if (!current())
              throw Error(
                "The import view changed. Reopen the investment review.",
              );
            await remove(scoped(endpoint));
            if (current()) {
              void refreshUploadHistory();
              void refreshDashboard();
            }
          },
          async save(review) {
            if (!current())
              throw Error(
                "The import view changed. Reopen the investment review.",
              );
            await write(scoped(`${endpoint}/commit`), review);
            changed();
            if (!current()) return;
            const result =
              stage.kind === "flex"
                ? "Flex report approved. The linked investment account has been updated."
                : "Investment data saved. No trades or cash transactions were created.";
            void refreshUploadHistory();
            if (active()) {
              await portfolio.enter({ fresh: true });
              if (current())
                status.textContent = [result, status.textContent]
                  .filter(Boolean)
                  .join(" ");
            } else {
              importSaved(result);
            }
          },
        }),
      );
    } catch (error) {
      if (current())
        element("uploadCenterMessage").textContent = message(error);
    }
  }

  async function reconstruction(
    account: InvestmentAccount,
    data: InvestmentPortfolio,
  ) {
    const summary = data.summaries.find(
      ({ accountId }) => accountId === account.id,
    );
    if (!summary?.review?.rows?.length) {
      upload("transactions", {
        accountId: account.id,
        account: account.name,
        owner:
          account.owners?.length === 1 ? account.owners[0] : account.person,
      });
      return;
    }
    const capture = begin("reconstruction");
    if (!capture) return;
    const path = `/api/investments/accounts/${encodeURIComponent(account.id)}/reconstruction`;
    try {
      const { openReconstruction } = await import("./reconstruction");
      if (!capture.current()) return;
      type Preview = Awaited<
        ReturnType<Parameters<typeof openReconstruction>[0]["preview"]>
      >;
      capture.set(
        openReconstruction({
          account,
          async preview(values, signal) {
            capture.check();
            const { preview } = await read<{ preview: Preview }>(
              capture.scoped(`${path}/preview`),
              {
                method: "POST",
                body: JSON.stringify(values),
                signal,
              },
            );
            capture.check();
            return preview;
          },
          async apply(values) {
            capture.check();
            const { applied } = await write<{ applied: number }>(
              capture.scoped(`${path}/apply`),
              values,
            );
            changed();
            if (!capture.current()) return;
            status.textContent = `Applied ${applied} activities to ${account.name}. Holdings and cash saved.`;
            if (active()) void portfolio.enter({ fresh: true });
            else void refreshDetail();
          },
        }),
      );
    } catch (error) {
      if (capture.current()) status.textContent = message(error);
    }
  }

  async function priceHistory(account: InvestmentAccount) {
    const capture = begin("price");
    if (!capture) return;
    const path = `/api/investments/accounts/${encodeURIComponent(account.id)}/history`;
    try {
      const { openPriceHistory } = await import("./history-settings");
      if (!capture.current()) return;
      type Setup = Awaited<
        ReturnType<Parameters<typeof openPriceHistory>[0]["read"]>
      >;
      capture.set(
        openPriceHistory({
          account,
          scope: JSON.stringify([capture.profile, capture.owner]),
          closed() {
            if (capture.current())
              revisions.set("price", (revisions.get("price") || 0) + 1);
          },
          async read(signal) {
            capture.check();
            const setup = await read<Setup>(capture.scoped(`${path}/setup`), {
              signal,
            });
            capture.check();
            return setup;
          },
          async send<T>(action: string, body: Record<string, unknown>) {
            capture.check();
            const result = await write<T>(
              capture.scoped(`${path}/${action}`),
              body,
            );
            capture.check();
            return result;
          },
          async refresh(text) {
            capture.check();
            changed();
            if (active()) {
              await portfolio.enter({ fresh: true });
              if (capture.current()) status.textContent = text;
            } else await refreshDetail();
          },
        }),
      );
    } catch (error) {
      if (capture.current())
        (active()
          ? status
          : (document.getElementById("detailMsg") ?? status)).textContent =
          message(error);
    }
  }

  async function paintOtherAssets(
    data: InvestmentPortfolio,
    current: () => boolean,
  ) {
    const capture = session();
    if (!capture) return;
    const { scoped, owner, profile } = capture;
    try {
      const { mountOtherAssets } = await import("./other-assets");
      if (!current()) return;
      otherAssets ??= mountOtherAssets(element("invOtherInvestments"));
      const path = (id: string) =>
        `/api/other-investments/${encodeURIComponent(id)}`;
      const commit = async (change: () => Promise<unknown>) => {
        if (!capture.current())
          throw Error("The investment view changed. Reopen this record.");
        await change();
        changed();
        if (capture.current()) {
          await portfolio.enter({ fresh: true });
          void refreshDashboard();
        }
      };
      otherAssets({
        scope: JSON.stringify([profile, owner]),
        items: data.otherInvestments || [],
        save: (id, values) => commit(() => update(scoped(path(id)), values)),
        spot: (id) => commit(() => write(scoped(`${path(id)}/spot`), {})),
        payroll: (person) => upload("payroll", { owner: person }),
      });
    } catch (error) {
      if (current()) status.textContent = message(error);
    }
  }

  async function settings(accountId?: string) {
    const capture = begin("settings");
    if (!capture) return;
    const path = "/api/ibkr/connections";
    type Settings = Parameters<typeof openMarketSettings>[0];
    try {
      const { openMarketSettings } = await import("./market-settings");
      if (!capture.current()) return;
      const data = accountId
        ? await read<InvestmentPortfolio>(
            capture.scoped("/api/investments/portfolio"),
          )
        : portfolio.data;
      if (!capture.current()) return;
      capture.set(
        openMarketSettings({
          scope: JSON.stringify([capture.profile, capture.owner]),
          configured: !!data?.quoteKeyConfigured,
          accounts: (data?.accounts ?? []).filter(
            (row) =>
              (!accountId || row.id === accountId) &&
              row.brokerAccountId &&
              /IBKR/i.test(`${row.institution || ""} ${row.name}`),
          ),
          async read(signal) {
            capture.check();
            const result = await read<Awaited<ReturnType<Settings["read"]>>>(
              capture.scoped(path),
              { signal },
            );
            capture.check();
            return result;
          },
          async save(id, input) {
            capture.check();
            return write(
              capture.scoped(`${path}/${encodeURIComponent(id)}`),
              input,
            );
          },
          async remove(id) {
            capture.check();
            await remove(capture.scoped(`${path}/${encodeURIComponent(id)}`));
          },
          async sync(id) {
            capture.check();
            const { result } = await write<{
              result: {
                date: string;
                status: "review" | "saved" | "discarded";
              };
            }>(capture.scoped(`${path}/${encodeURIComponent(id)}/sync`), {});
            capture.check();
            void refreshUploadHistory();
            void refreshDashboard();
            const date = dateText(result.date);
            if (result.status === "saved")
              return `The report through ${date} was already approved.`;
            if (result.status === "discarded")
              return `The report through ${date} was previously dismissed.`;
            return `Report through ${date} is ready for review.`;
          },
          async review(id) {
            capture.check();
            const { stage } = await read<{ stage: Stage }>(
              capture.scoped(
                `/api/investments/imports/${encodeURIComponent(id)}`,
              ),
            );
            capture.check();
            close("settings");
            await openImport(stage);
          },
          async quotes() {
            capture.check();
            const result = await write<{ messages?: string[] }>(
              "/api/investments/refresh",
            );
            if (capture.current()) await portfolio.enter({ fresh: true });
            return (
              result.messages?.join(" ") ||
              "Dated prices and exchange rate refreshed."
            );
          },
        }),
      );
    } catch (error) {
      if (capture.current()) status.textContent = message(error);
    }
  }

  document.addEventListener(
    "pulse:financial-records-changed",
    portfolio.invalidate,
  );

  return {
    enter,
    leave() {
      portfolio.leave();
      close("settings");
      close("price");
    },
    clear: portfolio.clear,
    closePriceHistory: () => close("price"),
    disposeAccount: (host: HTMLElement) => visuals?.dispose(host),
    showAccount,
    connectionSettings: (id: string) => void settings(id),
    closeConnectionSettings: () => close("settings"),
    addFromAccount,
    openImport,
  };
}
