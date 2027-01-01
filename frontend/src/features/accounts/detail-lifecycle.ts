import type { Loan } from "../loans/types";
import type { LedgerTransaction } from "../transactions/ledger";
import type { mountAccountActivity } from "./activity";
import type { mountAssetFacts } from "./asset-facts";
import type { renderAccountHistory } from "./balance-history";
import type { mountCardCycles } from "./card-cycles";
import type { mountAccountDetailFrame } from "./detail-frame";
import type { mountAccountImportMenu } from "./import-menu";
import type { createAccountsLifecycle } from "./lifecycle";
import type { mountCardRewards } from "./rewards";

type Accounts = ReturnType<typeof createAccountsLifecycle>;
type Scope = { profile: string; owner: string; version: number };
type Frame = Parameters<typeof mountAccountDetailFrame>[2]["data"];
type Activity = Parameters<
  ReturnType<typeof mountAccountActivity>["render"]
>[0];
type Edits = NonNullable<Activity["edits"]>;
type Options = Awaited<ReturnType<Edits["readOptions"]>>;
type Assets = Parameters<typeof mountAssetFacts>[1];
type Cycles = Parameters<typeof mountCardCycles>[2];
type Rewards = Parameters<typeof mountCardRewards>[1];
type Observation = NonNullable<
  Parameters<typeof renderAccountHistory>[1]["observations"]
>[number];
type Account = NonNullable<Parameters<Accounts["edit"]>[0]> &
  Rewards["account"] &
  Assets["record"] & { vehicle?: unknown };
type Data = Omit<Frame, "record" | "payoff" | "history"> &
  Omit<Assets, "record"> & {
    record: Account;
    transactions: Activity["rows"];
    observations?: Observation[];
    history: Parameters<typeof renderAccountHistory>[1]["points"];
    payoff: Loan;
    statement?: Cycles["statement"];
  };
type Upload = Parameters<Parameters<typeof mountAccountImportMenu>[2]>[0];

export function createAccountDetailLifecycle({
  accounts,
  scope,
  read,
  write,
  update,
  refreshAccounts,
  refreshDashboard,
  selectedAccountName,
  catalog,
  setCatalog,
  openLedgerEntry,
  newTransaction,
  afterTransactionWrite,
  suggest,
  navigate,
  reveal,
  record,
  importFile,
  editLoan,
  enhanceInvestment,
  addHolding,
  disposeInvestment,
  closePriceHistory,
  connectionSettings,
  closeConnectionSettings,
  owners,
}: {
  accounts: Accounts;
  scope: () => Scope | undefined;
  read: <T>(path: string, options?: RequestInit) => Promise<T>;
  write: <T>(path: string, value: unknown) => Promise<T>;
  update: <T>(path: string, value: unknown) => Promise<T>;
  refreshAccounts: () => Promise<unknown>;
  refreshDashboard: () => Promise<unknown>;
  selectedAccountName: (id: string) => string | undefined;
  catalog: () => Edits["categories"];
  setCatalog: (data: Edits["categories"]) => void;
  openLedgerEntry: (row: LedgerTransaction) => Promise<void>;
  newTransaction: (defaults: {
    account: string;
    person: string;
  }) => Promise<void>;
  afterTransactionWrite: () => Promise<void>;
  suggest: (
    row: Record<string, unknown>,
    patch: Record<string, unknown>,
  ) => Promise<unknown>;
  navigate: (view: "accounts" | "payoff") => void;
  reveal: () => void;
  record: (key: string) => void;
  importFile: (
    kind: Upload,
    context: { account: string; owner: string; accountOnly: true },
  ) => void;
  editLoan: (loan: Loan) => Promise<void>;
  enhanceInvestment: (
    account: Account,
    host: HTMLElement,
    current: () => boolean,
    clear: () => void,
  ) => Promise<void>;
  addHolding: (id: string) => Promise<void>;
  disposeInvestment: (host: HTMLElement) => void;
  closePriceHistory: () => void;
  connectionSettings: (id: string) => void;
  closeConnectionSettings: () => void;
  owners: () => Edits["owners"];
}) {
  function element<T extends HTMLElement = HTMLElement>(id: string) {
    const target = document.getElementById(id);
    if (!target) throw Error(`The account view is missing ${id}.`);
    return target as T;
  }

  const container = element("view-account-detail");
  const host = element("accountDetailContent");
  const header = element("accountDetailHeaderTools");
  let key: string | null = null;
  let generation = 0;
  let tab: "overview" | "history" = "overview";
  let disposeFrame: (() => void) | undefined;
  let disposeHeader: (() => void) | undefined;
  let closeHistorical: (() => void) | undefined;
  let disposeImport: (() => void) | undefined;
  const evidence = new Set<() => void>();

  function describe(error: unknown) {
    return error instanceof Error ? error.message : String(error);
  }

  function clearBody() {
    for (const dispose of evidence) dispose();
    evidence.clear();
    disposeInvestment(host);
    accounts.disposeBalance(document.getElementById("detailBalanceChart"));
    accounts.disposeBalance(document.getElementById("detailHistoryPanel"));
    disposeFrame?.();
    disposeFrame = undefined;
  }

  function clearProjection() {
    clearBody();
    disposeImport?.();
    disposeImport = undefined;
    disposeHeader?.();
    disposeHeader = undefined;
  }

  function close() {
    generation++;
    closeHistorical?.();
    closeHistorical = undefined;
    closePriceHistory();
    closeConnectionSettings();
    clearProjection();
    key = null;
    tab = "overview";
  }

  function section(id: string, error: unknown) {
    const status = document.getElementById(id);
    if (status) status.textContent = describe(error);
  }

  function context(detailKey: string, session: Scope, request: number) {
    const current = () => {
      const currentScope = scope();
      return (
        generation === request &&
        key === detailKey &&
        currentScope?.profile === session.profile &&
        currentScope.owner === session.owner &&
        currentScope.version === session.version
      );
    };
    const guard = () => {
      if (!current())
        throw Error("The account view changed. Reopen this account.");
    };
    const scoped = (url: string) =>
      `${url}?${new URLSearchParams({ scopeOwner: session.owner })}`;
    return { current, guard, scoped, ...session };
  }
  type Session = ReturnType<typeof context>;

  async function showVehicle(account: Account, session: Session) {
    const path = `/api/accounts/${encodeURIComponent(account.id)}/vehicle`;
    const { current, guard, scoped, profile, owner } = session;
    try {
      const { mountVehicleValue } = await import("./vehicle-value");
      const holder = host.querySelector("[data-account-detail-main]");
      if (!current() || !holder) return;
      const mount = document.createElement("div");
      mount.className = "pulse-dashboard-ui";
      holder.prepend(mount);
      evidence.add(
        mountVehicleValue(mount, {
          account: account.id,
          scope: [profile, owner],
          initialOpen:
            !!account.vehicle ||
            /hyundai|toyota|honda|mazda|ford|chevrolet|volkswagen|tesla|vehicle|\bcar\b|elantra/i.test(
              account.name,
            ),
          async read(signal) {
            guard();
            const result = await read<
              Awaited<
                ReturnType<Parameters<typeof mountVehicleValue>[1]["read"]>
              >
            >(scoped(path), { signal });
            guard();
            return result;
          },
          async save(body) {
            guard();
            return update(scoped(path), body);
          },
          async estimate() {
            guard();
            return write(scoped(`${path}/estimate`), { consent: true });
          },
          async apply(id) {
            guard();
            await write(scoped(`${path}/apply`), { estimateId: id });
            document.dispatchEvent(
              new Event("pulse:financial-records-changed"),
            );
            if (current())
              void refreshAccounts()
                .then(() => {
                  if (current()) return refresh();
                })
                .catch((error) => {
                  if (current()) section("detailMsg", error);
                });
          },
          record: () => void accounts.edit(account, { updateBalance: true }),
        }),
      );
    } catch (error) {
      if (current()) section("detailMsg", error);
    }
  }

  async function showCard(data: Data, session: Session) {
    const { record: card } = data;
    const { current, guard, scoped } = session;
    const endpoint = `/api/accounts/${encodeURIComponent(card.id)}`;
    const mounts = [
      async () => {
        const { mountCardCycles } = await import("./card-cycles");
        if (!current()) return;
        evidence.add(
          mountCardCycles(
            element("detailCardCycles"),
            element("detailCreditDetails"),
            {
              card,
              statement: data.statement,
              transactions: data.transactions,
              funding: card.payFromAccountId
                ? selectedAccountName(card.payFromAccountId)
                : undefined,
              edit: () => void accounts.edit(card, { statement: true }),
            },
          ),
        );
      },
      async () => {
        const { mountCardRewards } = await import("./rewards");
        if (!current()) return;
        type Reward = Awaited<ReturnType<Rewards["saveReward"]>>;
        evidence.add(
          mountCardRewards(element("detailCardRewards"), {
            account: card,
            transactions: data.transactions,
            async saveReward(values) {
              guard();
              const { entry } = await write<{ entry: Reward }>(
                scoped(`${endpoint}/reward-history`),
                values,
              );
              return entry;
            },
            async saveOffer(welcomeOffer) {
              guard();
              await update(scoped(endpoint), { welcomeOffer });
            },
          }),
        );
      },
    ];
    await Promise.all(
      mounts.map((mount) =>
        mount().catch((error) => {
          if (current()) section("detailMsg", error);
        }),
      ),
    );
  }

  async function historical(
    data: Data,
    kind: string,
    id: string,
    observation: Observation,
    session: Session,
  ) {
    const { current, guard, scoped } = session;
    try {
      const { openObservedBalance } = await import("./observed-balance");
      if (!current()) return;
      closeHistorical?.();
      closeHistorical = openObservedBalance({
        account: data.record,
        historical: observation,
        async save(values) {
          guard();
          await update(
            scoped(
              `/api/account-detail/${kind}/${encodeURIComponent(id)}/observation`,
            ),
            {
              ...values,
              id: observation.id,
              at: observation.at,
              expectedBalanceCents: observation.balanceCents,
              revision: observation.revision,
            },
          );
          if (!current()) return;
          document.dispatchEvent(new Event("pulse:financial-records-changed"));
          void refreshAccounts()
            .then(async () => {
              if (current()) {
                await refresh();
                void refreshDashboard();
              }
            })
            .catch((error) => {
              if (current()) section("detailMsg", error);
            });
        },
      });
    } catch (error) {
      if (current()) section("detailMsg", error);
    }
  }

  function fileContext(account: Account) {
    return {
      account: account.name,
      owner: account.person || "",
      accountOnly: true,
    } as const;
  }

  async function activity(data: Data, detailKey: string, session: Session) {
    const { current, guard, profile, owner } = session;
    try {
      const { mountAccountActivity } = await import("./activity");
      if (!current()) return;
      const table = element("detailTransactionTable");
      table.classList.add("transaction-table-wrap", "pulse-dashboard-ui");
      const view = mountAccountActivity(
        table,
        element("detailTransactionMessage"),
        element("detailFilteredSummary"),
        element("accountActivityFilters"),
      );
      evidence.add(view.dispose);
      view.render({
        key: JSON.stringify([profile, detailKey, owner]),
        rows: data.transactions,
        owner: data.record.person,
        async open(id) {
          const { transaction } = await read<{
            transaction: LedgerTransaction;
          }>(`/api/transactions/${encodeURIComponent(id)}`);
          if (current()) await openLedgerEntry(transaction);
        },
        onImport: () => importFile("transactions", fileContext(data.record)),
        edits: {
          profile,
          scope: owner,
          owners: owners(),
          categories: catalog(),
          async readOptions() {
            const [options, { items }] = await Promise.all([
              accounts.scopedRead<Options>("/api/transaction-options"),
              accounts.scopedRead<{
                items: (Options["accounts"][number] & { archived?: boolean })[];
              }>("/api/accounts"),
            ]);
            guard();
            return {
              ...options,
              accounts: items.filter((item) => !item.archived),
            };
          },
          async save(id, field, value) {
            guard();
            await update(`/api/transactions/${encodeURIComponent(id)}`, {
              [field]: value,
            });
            if (!current()) return;
            await afterTransactionWrite();
            if (key === detailKey && scope()?.version === session.version) {
              const notice = document.getElementById("accountActivityNotice");
              if (notice) notice.textContent = "Transaction updated.";
            }
            if (field === "category" || field === "displayName") {
              const row = data.transactions.find((item) => item.id === id);
              if (row) void suggest(row, { [field]: value });
            }
          },
        },
      });
    } catch (error) {
      if (current()) section("detailTransactionMessage", error);
    }
  }

  async function load(detailKey: string, period?: string) {
    const before = scope();
    if (!before) return;
    const request = ++generation;
    const session = context(detailKey, before, request);
    const { current, guard, scoped } = session;
    const [kind, id] = detailKey.split(":");
    const range =
      period ||
      document.querySelector<HTMLSelectElement>("#detailPeriod")?.value ||
      "6m";
    const loan = kind === "loan";
    try {
      const params = new URLSearchParams({ period: range });
      if (range === "reporting") {
        const context = new URLSearchParams(location.search);
        for (const field of ["from", "to"])
          params.set(field, context.get(field) || "");
      }
      const data = await accounts.scopedRead<Data>(
        `/api/account-detail/${kind}/${encodeURIComponent(id)}?${params}`,
      );
      if (!current()) return;
      const [options, { mountAccountDetailFrame }, { mountAccountImportMenu }] =
        await Promise.all([
          accounts.scopedRead<Options>("/api/transaction-options"),
          import("./detail-frame"),
          import("./import-menu"),
        ]);
      if (!current()) return;
      const account = data.record;
      const debt = loan || account.type === "credit";
      const investment = account.type === "investment";
      const label = debt ? "Amount owed" : "Balance";
      setCatalog(options.categories);
      element("accountDetailName").textContent = account.name;
      clearProjection();
      host.replaceChildren();
      const showChart = () => {
        const target = document.getElementById("detailBalanceChart");
        if (target)
          void accounts.chart(target, { points: data.history, label });
      };
      const frame = mountAccountDetailFrame(host, header, {
        data: {
          ...data,
          payoff: loan
            ? {
                ...data.payoff,
                monthsToPayoff: data.payoff.monthsToPayoff ?? undefined,
                payoffDate: data.payoff.payoffDate ?? undefined,
              }
            : undefined,
        },
        loan,
        owner: accounts.ownerLabel(account),
        accountType:
          accounts.typeNames[account.type] || (loan ? "Loan" : "Account"),
        period: range,
        tab,
        onTab(next) {
          tab = next;
          if (next === "overview") showChart();
        },
        onPeriod: (next) => {
          const url = new URL(location.href);
          url.searchParams.set("period", next);
          history.replaceState(history.state, "", url);
          void load(detailKey, next);
        },
        onConnection:
          investment && /IBKR/i.test(`${account.name} ${account.institution}`)
            ? () => connectionSettings(account.id)
            : undefined,
        onEdit: () => {
          if (loan) void editLoan({ ...data.payoff, ...account });
          else void accounts.edit(account);
        },
      });
      disposeFrame = frame.frame;
      disposeHeader = frame.controls;
      disposeImport = mountAccountImportMenu(
        element("accountImportMenu"),
        account.type,
        (kind) => importFile(kind, fileContext(account)),
      );
      if (tab === "overview" && !investment) showChart();
      void accounts.history(element("detailHistoryPanel"), {
        points: data.history,
        label,
        observations: data.observations || [],
        editObservation: (observation) =>
          void historical(data, kind, id, observation, session),
      });
      const toggle = element<HTMLInputElement>("detailOverviewToggle");
      toggle.onchange = async () => {
        toggle.disabled = true;
        try {
          guard();
          await accounts.setVisibility(detailKey, toggle.checked);
          void refreshDashboard();
        } catch (error) {
          toggle.checked = !toggle.checked;
          if (current()) section("detailMsg", error);
        } finally {
          toggle.disabled = false;
        }
      };
      element("saveDetailNotes").onclick = async () => {
        const notes = element<HTMLTextAreaElement>("detailNotes").value;
        try {
          guard();
          await update(
            scoped(
              `/api/${loan ? "loans" : "accounts"}/${encodeURIComponent(id)}`,
            ),
            { note: notes },
          );
          if (current()) section("detailMsg", "Notes saved.");
        } catch (error) {
          if (current()) section("detailMsg", error);
        }
      };
      element("detailAddTransaction").onclick = () =>
        void newTransaction({
          account: account.name,
          person: account.person || "",
        });

      if (investment) {
        element("detailAddHolding").onclick = () => void addHolding(account.id);
        await enhanceInvestment(account, host, current, clearBody);
        if (current() && tab === "overview") showChart();
        return;
      }
      void activity(data, detailKey, session);
      if (account.type === "credit") void showCard(data, session);
      if (
        account.type === "other" &&
        kind === "account" &&
        account.assetDetails?.kind !== "property"
      )
        void showVehicle(account, session);
      if (
        data.assetPosition ||
        data.financedAsset ||
        Object.keys(account.reportingShares || {}).length ||
        account.renewalDate ||
        account.amortizationMonths ||
        account.mortgageTermMonths
      ) {
        const { mountAssetFacts } = await import("./asset-facts");
        if (!current()) return;
        const mount = document.createElement("div");
        mount.className = "pulse-dashboard-ui tw:my-3";
        element("detailOverviewPanel").prepend(mount);
        evidence.add(mountAssetFacts(mount, data, (next) => void open(next)));
      }
      if (loan) {
        element("detailPayoffPlan").onclick = () => {
          navigate("payoff");
          void editLoan({ ...data.payoff, ...account });
        };
        const { renderLoanHistory } = await import("../loans/history");
        if (current())
          evidence.add(
            renderLoanHistory(element("detailLoanHistory"), data.payoff),
          );
      }
    } catch (error) {
      if (current()) {
        clearProjection();
        const alert = document.createElement("p");
        alert.className = "card";
        alert.setAttribute("role", "alert");
        alert.textContent = describe(error);
        host.replaceChildren(alert);
      }
    }
  }

  async function open(next: string) {
    close();
    record(next);
    key = next;
    reveal();
    element("accountDetailName").textContent = "";
    const status = document.createElement("p");
    status.className = "muted";
    status.textContent = "Loading account…";
    host.replaceChildren(status);
    window.scrollTo({ top: 0, behavior: "instant" });
    const period = new URLSearchParams(location.search).get("period") || "";
    await load(
      next,
      ["1m", "3m", "6m", "1y", "ytd", "all", "reporting"].includes(period)
        ? period
        : undefined,
    );
  }

  async function refresh() {
    if (key && !container.classList.contains("hidden")) await load(key);
  }

  element("backToAccounts").onclick = () => navigate("accounts");

  return {
    open,
    refresh,
    close,
    key: () => key,
    visible: () => !!key && !container.classList.contains("hidden"),
  };
}
