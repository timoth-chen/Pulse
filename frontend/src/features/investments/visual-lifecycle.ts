import type { mountInvestmentHistory } from "./history-chart";
import {
  performance,
  portfolio,
  range,
  ranges,
  summary,
} from "./history-model.mjs";
import { allocation, groups, included } from "./portfolio-composition.mjs";
import type {
  InvestmentAccount,
  InvestmentHolding,
  InvestmentPortfolio,
} from "./portfolio-data";
import type { mountInvestmentVisual } from "./presentation";

type Config = Parameters<typeof mountInvestmentHistory>[1]["config"];
type Point = Parameters<typeof mountInvestmentHistory>[1]["rows"][number];
type Lane = (host: HTMLElement, config: Config) => () => void;

export function createInvestmentVisuals({
  account,
  importRecords,
  editAccount,
  cash,
  holding,
  prices,
  reconcile,
}: {
  account: (id: string) => void;
  importRecords: (account: InvestmentAccount) => void;
  editAccount: (account: InvestmentAccount) => void;
  cash: (account: InvestmentAccount) => void;
  holding: (
    row: InvestmentHolding | { accountId: string },
    accounts: InvestmentAccount[],
    trigger: HTMLElement,
  ) => void;
  prices: (account: InvestmentAccount) => void;
  reconcile: (account: InvestmentAccount, data: InvestmentPortfolio) => void;
}) {
  const configurations = new Map<string, Config>();
  const views = new WeakMap<HTMLElement, () => void>();

  function dispose(host: HTMLElement) {
    views.get(host)?.();
    views.delete(host);
  }

  function chart(
    host: HTMLElement,
    projection: InvestmentPortfolio,
    selected: InvestmentAccount | undefined,
    mount: typeof mountInvestmentVisual,
    current: () => boolean,
    onHistory?: Lane,
  ) {
    const key = selected ? `clean-account-${selected.id}` : "portfolio";
    const includedData = selected ? projection : included(projection);
    const run =
      selected &&
      projection.rebuiltHistory.find(
        ({ accountId, stale }) => accountId === selected.id && !stale,
      );
    const rows: Point[] = selected
      ? run
        ? run.points.map((point) => ({
            ...point,
            compareFunding: Number.isFinite(point.netFundingCAD),
            valuationGapBefore: point.breakBefore,
          }))
        : projection.snapshots.filter(
            (point) =>
              point.kind === "account" && point.accountId === selected.id,
          )
      : portfolio(
          includedData.accounts,
          includedData.snapshots,
          includedData.rebuiltHistory.filter(({ stale }) => !stale),
        );
    let config = configurations.get(key);
    if (!config) {
      config = selected
        ? { range: "all", type: "line" }
        : { range: "180", type: "area" };
      configurations.set(key, config);
    }
    const unmount = mount(host, {
      keyName: selected?.id ?? "portfolio",
      name: selected?.name ?? "Portfolio",
      chartKey: key,
      groups: groups.map(([value, label]) => ({ value, label })),
      renderAllocation(target, group) {
        const point = document.createElement("pulse-investment-history");
        point.className = "tw:block tw:min-w-0 tw:w-full";
        target.replaceChildren(point);
        const model = allocation(includedData, {
          accountId: selected?.id,
          group,
        });
        const label =
          groups.find(([value]) => value === group)?.[1] ?? "Holdings";
        void import("./history-chart")
          .then(({ mountInvestmentAllocation }) => {
            if (current() && point.isConnected)
              mountInvestmentAllocation(point, {
                model,
                label,
                sector: group === "sector",
              });
          })
          .catch(() => {
            if (current() && point.isConnected)
              point.textContent = "Investment allocation could not be loaded.";
          });
      },
    });
    const plot = host.querySelector<HTMLElement>("[data-inv-chart]");
    const configuration = config;
    const clean = plot && onHistory?.(plot, configuration);
    if (plot)
      void import("./history-chart")
        .then(({ mountInvestmentHistory }) => {
          if (current() && plot.isConnected)
            mountInvestmentHistory(plot, {
              rows,
              config: configuration,
              ranges,
              range,
              summary,
              performance,
              label: selected ? "Account value" : "Portfolio value",
            });
        })
        .catch(() => {
          if (current() && plot.isConnected)
            plot.textContent = "Investment chart could not be loaded.";
        });
    return () => {
      if (clean) clean();
      unmount();
    };
  }

  function mountAccount(
    host: HTMLElement,
    data: InvestmentPortfolio,
    selected: InvestmentAccount,
    mount: typeof mountInvestmentVisual,
    scope: string,
    current: () => boolean,
    detail = true,
  ) {
    dispose(host);
    const section = document.createElement("section");
    section.className = `pulse-dashboard-ui tw:grid tw:min-w-0 tw:gap-4${detail ? "" : " pulse-panel"}`;
    section.dataset.cleanInvestment = selected.id;
    section.dataset.investmentDetail = String(detail);
    const make = (name: string) => {
      const node = document.createElement("div");
      node.setAttribute(name, "");
      section.append(node);
      return node;
    };
    const actions = make("data-evidence-actions");
    const overview = make("data-evidence-summary");
    const graph = make("data-investment-visual");
    graph.className = "tw:min-w-0";
    const holdings = make("data-evidence-holdings");
    host.replaceChildren(section);
    let disposed = false;
    const active = () => !disposed && current() && section.isConnected;
    const close = chart(
      graph,
      data,
      selected,
      mount,
      active,
      (plot, config) => {
        let cleanup: (() => void) | undefined;
        void import("./account-evidence")
          .then(({ mountAccountEvidence }) => {
            if (!active()) return;
            const id = selected.id;
            const rows = data.holdings.filter((row) => row.accountId === id);
            const result = mountAccountEvidence(
              actions,
              overview,
              holdings,
              {
                account: selected,
                detail,
                open: () => {
                  if (active()) account(id);
                },
                importRecords: () => {
                  if (active()) importRecords(selected);
                },
                cash: () => {
                  if (active()) cash(selected);
                },
                add: (trigger) => {
                  if (active())
                    holding({ accountId: id }, data.accounts, trigger);
                },
                prices: () => {
                  if (active()) prices(selected);
                },
                reconcile: () => {
                  if (active()) reconcile(selected, data);
                },
                editAccount: () => {
                  if (active()) editAccount(selected);
                },
              },
              {
                scope,
                account: selected,
                holdings: rows,
                activity: data.activities
                  .filter((row) => row.accountId === id)
                  .sort(
                    (a, b) =>
                      b.date.localeCompare(a.date) ||
                      String(b.raw?.effective_time || "").localeCompare(
                        String(a.raw?.effective_time || ""),
                      ),
                  ),
                run: data.rebuiltHistory.find((row) => row.accountId === id),
                selectWindow: range,
                edit: (holdingId, trigger) => {
                  const position = rows.find((row) => row.id === holdingId);
                  if (active() && position)
                    holding(position, data.accounts, trigger);
                },
              },
            );
            const update = () => result.range(config.range);
            plot.addEventListener("pulse-investment-range", update);
            update();
            cleanup = () => {
              plot.removeEventListener("pulse-investment-range", update);
              result.dispose();
            };
          })
          .catch((error: unknown) => {
            if (active())
              holdings.textContent =
                error instanceof Error
                  ? error.message
                  : "Could not load account evidence.";
          });
        return () => cleanup?.();
      },
    );
    views.set(host, () => {
      disposed = true;
      close();
    });
  }

  function mountPortfolio(
    host: HTMLElement,
    data: InvestmentPortfolio,
    mount: typeof mountInvestmentVisual,
    current: () => boolean,
  ) {
    dispose(host);
    views.set(host, chart(host, data, undefined, mount, current));
  }

  return { mountAccount, mountPortfolio, dispose };
}
