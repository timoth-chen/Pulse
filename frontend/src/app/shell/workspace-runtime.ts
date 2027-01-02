import { today as localToday } from "../../components/financial/format";
import { createAccountDetailLifecycle } from "../../features/accounts/detail-lifecycle";
import { createAccountsLifecycle } from "../../features/accounts/lifecycle";
import { mountAccountControls } from "../../features/accounts/overview-controls";
import { createBudgetReviewLifecycle } from "../../features/budget/review-lifecycle";
import type { ImportStage } from "../../features/imports/review-lifecycle";
import type { createImportsWorkspace } from "../../features/imports/workspace-lifecycle";
import { createInvestmentsWorkspace } from "../../features/investments/workspace-lifecycle";
import { createLoansLifecycle } from "../../features/loans/lifecycle";
import type { connectTransactionSheetHost } from "../../features/transactions/detail-host";
import * as routes from "./application-shell";
import {
  activeOwnerName,
  ownerScope,
  ownerScopeLabel,
  type Profile,
} from "./browser-session";
import { workspaceRequests } from "./workspace-requests";

type Page = keyof typeof routes.pagePaths;
type Transaction = Parameters<
  ReturnType<typeof connectTransactionSheetHost>["open"]
>[0];
type AccountRow = ReturnType<
  Parameters<typeof routes.createTransactionLifecycle>[0]["accounts"]
>[number] & { archived?: boolean };
type InvestmentWorkspace = ReturnType<typeof createInvestmentsWorkspace>;
type PayrollStage = Extract<
  Parameters<ReturnType<typeof routes.createPayrollLifecycle>["openReview"]>[0],
  { draft: unknown }
>;
type PayrollRecord = Parameters<
  ReturnType<typeof routes.createPayrollLifecycle>["showRecord"]
>[0];
type InvestmentStage = Parameters<InvestmentWorkspace["openImport"]>[0];
type Imports = ReturnType<
  typeof createImportsWorkspace<Transaction, PayrollStage, InvestmentStage>
>;

function $<T extends HTMLElement = HTMLElement>(id: string) {
  const element = document.getElementById(id);
  if (!element) throw Error(`Pulse is missing ${id}.`);
  return element as T;
}

export function createWorkspaceRuntime() {
  const {
    read: api,
    write: post,
    update: put,
    remove: del,
  } = workspaceRequests;
  let accounts: AccountRow[] = [];
  let accountRead = 0;
  let shellEditRequest = 0;
  let pulseRouter: ReturnType<typeof routes.createRouteController<Transaction>>;
  const view = (): Page => pulseRouter?.view ?? "dashboard";
  const goView = (name: string, target?: { id: string; date: string }) =>
    pulseRouter.navigate(name, target);
  const recordTransactionTab = (tab: string) =>
    pulseRouter.recordTransactionTab(tab);
  const signedScope = () => {
    const { profile, owner, version } = ownerScope;
    return profile
      ? {
          profile: profile.id,
          owner,
          version,
          person: activeOwnerName() || profile.name,
        }
      : undefined;
  };
  const scoped = <Fields extends object>(fields: Fields) => {
    const scope = signedScope();
    return scope ? { ...scope, ...fields } : undefined;
  };
  const signedProfile = (): Profile => {
    if (!ownerScope.profile) throw Error("A profile must be signed in.");
    return ownerScope.profile;
  };
  const refreshAccounts = async () => {
    const request = ++accountRead;
    const scope = ownerScope.version;
    const { items } = await api<{ items: AccountRow[] }>("/api/accounts");
    if (request === accountRead && scope === ownerScope.version)
      accounts = items.filter((item) => !item.archived);
  };
  async function loadAccountsLoans() {
    const scope = ownerScope.version;
    await refreshAccounts();
    if (scope !== ownerScope.version) return;
    await accountsWorkspace.load();
    if (scope === ownerScope.version) await accountDetail.refresh();
  }
  const setOwnerScope: ReturnType<
    typeof routes.createOwnerLifecycle
  >["change"] = (...args) => ownerLifecycle.change(...args);
  const refreshOwnerChoices = () => ownerLifecycle.refreshChoices();
  const isRestoringPage = () => pulseRouter?.restoring ?? false;
  const loadDashboard = (): Promise<void> => dashboardLifecycle.refresh();
  const loadCoverage = () => forecastLifecycle.refresh("dedicated");
  const loadTransactions = (): Promise<void> => transactionLifecycle.load();
  const loadBudgets = (): Promise<void> => budgetLifecycle.enter();
  const openNewTransaction = (
    defaults?: Parameters<
      ReturnType<typeof routes.createTransactionLifecycle>["openNew"]
    >[0],
  ): Promise<void> => transactionLifecycle.openNew(defaults);
  const openTransactionDetail = (record: Transaction): Promise<void> =>
    transactionLifecycle.openDetail(record);
  const closeTransactionDetail = () => transactionLifecycle.closeDetail();
  const clearTransactionWorkspace = () => transactionLifecycle.clear();
  const clearBudgetWorkspace = () => budgetLifecycle.clear();
  const clearInvestmentWorkspace = () => investments.clear();
  const clearPayrollMatch = () => payrollLifecycle.clear();
  const clearUploadHistory = () => uploadHistoryLifecycle.clear();

  async function refreshTransactionAfterEdit() {
    const restore = transactionLifecycle.preserveFilters();
    const accountKey = accountDetail.visible() ? accountDetail.key() : null;
    if (accountKey) {
      const scope = ownerScope.version;
      await refreshAccounts();
      if (scope !== ownerScope.version || accountDetail.key() !== accountKey)
        return;
      await accountDetail.refresh();
      if (!accountDetail.visible() || accountDetail.key() !== accountKey)
        return;
      restore();
    } else {
      await loadTransactions();
      if (
        view() === "transactions" &&
        ["receipt", "retail"].includes(transactionToolsLifecycle.selected)
      )
        await transactionToolsLifecycle.refresh();
    }
    void loadDashboard();
  }

  const accountControls = mountAccountControls($("accountHeaderTools"), {
    reload: () => void accountsWorkspace.load(),
    resort: () => accountsWorkspace.paintRoster(),
    add: () => void accountsWorkspace.edit(),
  });
  const accountScope = () => {
    const scope = signedScope();
    return scope && { ...scope, person: activeOwnerName() };
  };
  const people = () =>
    ownerScope.owners.filter(({ value }) => value && !value.startsWith("__"));
  const accountsWorkspace = createAccountsLifecycle({
    scope: accountScope,
    view,
    read: api,
    write: post,
    update: put,
    remove: del,
    controls: accountControls,
    accounts: () => accounts,
    owners: people,
    changeOwnerChoices: refreshOwnerChoices,
    refreshAccounts,
    openDetail: (key) => accountDetail.open(key),
    currentDetail: () => accountDetail.key(),
    refreshDetail: () => accountDetail.refresh(),
    refreshDashboard: loadDashboard,
    navigate: goView,
  });
  const loansWorkspace = createLoansLifecycle({
    host: $("payoffWorkspace"),
    actions: $("loanHeaderActions"),
    status: $("payoffMsg"),
    scope: accountScope,
    view,
    read: api,
    write: post,
    update: put,
    remove: del,
    owners: people,
    accountName: (id) => accounts.find((account) => account.id === id)?.name,
    detail: (key) => accountDetail.open(key),
    currentDetail: () => accountDetail.key(),
    refreshDetail: () => accountDetail.refresh(),
    refreshAccounts: loadAccountsLoans,
    refreshForecast: loadCoverage,
    navigate: goView,
  });
  const accountDetail = createAccountDetailLifecycle({
    accounts: accountsWorkspace,
    scope: accountScope,
    read: api,
    write: post,
    update: put,
    owners: () => ownerScope.owners,
    refreshAccounts,
    refreshDashboard: loadDashboard,
    selectedAccountName: (id) =>
      accounts.find((account) => account.id === id)?.name,
    catalog: () => transactionLifecycle.catalog(),
    setCatalog: (categories) => transactionLifecycle.setCatalog(categories),
    openLedgerEntry: openTransactionDetail,
    newTransaction: openNewTransaction,
    afterTransactionWrite: refreshTransactionAfterEdit,
    suggest: (row, changes) => ruleLifecycle.suggest(row, changes),
    navigate: goView,
    record: (key) => pulseRouter.recordAccount(key),
    reveal() {
      for (const subsection of document.querySelectorAll(
        '#appView > [id^="view-"]',
      ))
        subsection.classList.toggle(
          "hidden",
          subsection.id !== "view-account-detail",
        );
      document
        .querySelector<HTMLElement>(".page-heading")
        ?.setAttribute("hidden", "");
      renderApplicationShell();
    },
    importFile: openUpload,
    editLoan: loansWorkspace.edit,
    enhanceInvestment: (...args) => investments.showAccount(...args),
    addHolding: (id) => investments.addFromAccount(id),
    disposeInvestment: (host) => investments.disposeAccount(host),
    closePriceHistory: () => investments.closePriceHistory(),
    connectionSettings: (id) => investments.connectionSettings(id),
    closeConnectionSettings: () => investments.closeConnectionSettings(),
  });
  const budgetReviews = createBudgetReviewLifecycle<Transaction>({
    scope: signedScope,
    view,
    month: () => $<HTMLInputElement>("budgetMonth").value,
    today: localToday,
    status: $("budgetWorkspaceStatus"),
    read: api,
    write: post,
    update: put,
    refresh: loadBudgets,
    async openTransaction(transaction) {
      goView("transactions");
      await openTransactionDetail(transaction);
    },
  });
  const forecastLifecycle = routes.createForecastLifecycle({
    outlook: $("pulse-outlook"),
    dedicated: $("pulse-forecast"),
    scope: () =>
      ownerScope.profile
        ? {
            profile: ownerScope.profile?.id ?? "",
            owner: ownerScope.owner,
            label: ownerScopeLabel(),
            defaultOwner: signedProfile().name,
            people: ownerScope.owners
              .filter(({ value }) => value && !value.startsWith("__"))
              .map(({ label }) => label),
            openDedicated: () => goView("funds"),
            async editBill(id) {
              const original = signedScope();
              const workspace = view();
              const { items } = await api<{
                items: Parameters<typeof billsLifecycle.edit>[0][];
              }>("/api/bills");
              if (
                view() !== workspace ||
                signedScope()?.version !== original?.version
              )
                return;
              const bill = items.find((item) => item.id === id);
              if (!bill)
                throw Error(
                  "Open Bills in Everyone to edit this payment account.",
                );
              goView("bills");
              await billsLifecycle.edit(bill);
            },
          }
        : undefined,
    activeMode: () =>
      view() === "dashboard"
        ? "dashboard"
        : view() === "funds"
          ? "dedicated"
          : undefined,
  });
  const billsLifecycle = routes.createBillsLifecycle({
    element: $("bills-root"),
    error: $("billsError"),
    scope: () =>
      ownerScope.profile && document.body.classList.contains("signed-in")
        ? {
            profile: ownerScope.profile?.id ?? "",
            owner: ownerScope.owner,
            defaultOwner: activeOwnerName() || signedProfile().name,
            people: ownerScope.owners
              .filter(({ value }) => value && !value.startsWith("__"))
              .map(({ label }) => label),
          }
        : undefined,
    active: () => view() === "bills",
    repayments: budgetReviews.repayments,
    openTransfer: (row, setDate) =>
      calendarLifecycle.openTransfer(row, setDate),
  });
  const uploadHistoryLifecycle = routes.createUploadHistoryLifecycle<
    PayrollStage,
    PayrollRecord,
    Transaction,
    Parameters<InvestmentWorkspace["openImport"]>[0],
    ImportStage
  >({
    scope: signedScope,
    active: () => view() === "import",
    read: api,
    host: $("unifiedImportHistory"),
    status: $("uploadCenterMessage"),
    balances: async (current) => {
      await imports?.showBalance(current);
    },
    destinations: {
      go: goView,
      investment: (stage) => void investments.openImport(stage),
      payrollDraft: (stage) => payrollLifecycle.openReview(stage),
      async payrollSaved(record) {
        goView("payroll");
        await payrollLifecycle.showRecord(record);
      },
      receipt: openTransactionDetail,
      review: (kind, stage) => imports?.showTransaction(kind, stage),
    },
  });
  const investments = createInvestmentsWorkspace({
    scope: signedScope,
    view,
    detailKey: accountDetail.key,
    owners: () => people().map(({ value }) => value),
    read: api,
    write: post,
    update: put,
    remove: del,
    openAccount: accountDetail.open,
    editAccount: (account) => accountsWorkspace.edit(account),
    refreshDetail: accountDetail.refresh,
    refreshDashboard: loadDashboard,
    upload: openUpload,
    importingPerson: () => imports?.importingPerson() ?? "",
    importSaved: (message) => imports?.investmentSaved(message),
    refreshUploadHistory: uploadHistoryLifecycle.enter,
  });
  const budgetLifecycle = routes.createBudgetLifecycle({
    scope: () => {
      const scope = signedScope();
      return scope && { ...scope, person: activeOwnerName() };
    },
    active: () => view() === "budgets",
    today: localToday,
    read: api,
    write: post,
    update: put,
    reviews: budgetReviews,
    owners: () =>
      ownerScope.owners.filter(({ value }) => value && !value.startsWith("__")),
    editBill: billsLifecycle.edit,
    categories: () => pulseRouter.navigateLedgerTool("categories"),
  });
  const payrollLifecycle = routes.createPayrollLifecycle({
    scope: signedScope,
    view,
    today: localToday,
    owners: () =>
      ownerScope.owners.filter(
        (owner) => owner.value && !owner.value.startsWith("__"),
      ),
    importingOwner: () => imports?.importingOwner(),
    upload: () => {
      void openUpload("payroll", {
        owner: activeOwnerName() || ownerScope.profile?.name || "",
      });
    },
    read: api,
    post,
    put,
    remove: del,
    changeOwner: setOwnerScope,
    openCpp: (record) => toolsLifecycle.openCpp(record),
    saved: (id) =>
      document.dispatchEvent(
        new CustomEvent("pulse-payroll-saved", { detail: { id } }),
      ),
    changed: () =>
      document.dispatchEvent(new Event("pulse:financial-records-changed")),
  });
  const transactionLifecycle = routes.createTransactionLifecycle({
    get: api,
    post,
    put,
    remove: del,
    scopeVersion: () => ownerScope.version,
    profile: () => ownerScope.profile?.id || "",
    owner: () => ownerScope.owner,
    owners: () => ownerScope.owners,
    today: localToday,
    person: activeOwnerName,
    accounts: () => accounts,
    view,
    restoring: isRestoringPage,
    listVisible: () =>
      !$("view-transactions").classList.contains("hidden") &&
      transactionToolsLifecycle.selected === "all",
    openImport: () => openUpload("transactions"),
    refreshAccounts,
    refreshTransactionAfterEdit: refreshTransactionAfterEdit,
    entity: () => entityLifecycle,
    suggestRule: (record, changes) => ruleLifecycle.suggest(record, changes),
    editBill(bill) {
      goView("bills");
      return billsLifecycle.edit(bill);
    },
    editRule: (rule) => ruleLifecycle.edit(rule),
    openRepayments: () => pulseRouter.navigateLedgerTool("shared"),
    clearRelated() {
      ruleLifecycle?.clear();
      transactionToolsLifecycle?.clear();
    },
  });
  const layoutLifecycle = routes.createLayoutLifecycle(put, () => {
    renderApplicationShell();
    dashboardLifecycle?.render();
  });
  const dashboardLifecycle = routes.createDashboardLifecycle({
    host: $("dashboard-root"),
    forecast: $("pulse-outlook"),
    scope: signedScope,
    active: () => !$("view-dashboard").classList.contains("hidden"),
    layout: layoutLifecycle,
    read: api,
    navigate: goView,
    refreshForecast: () => forecastLifecycle.refresh("dashboard"),
    async account(id) {
      goView("accounts");
      await accountDetail.open(`account:${id}`);
    },
    updateBalance: (record) =>
      accountsWorkspace.edit(record, { updateBalance: true }),
    async editBill(bill) {
      goView("bills");
      await billsLifecycle.edit(bill);
    },
    async transaction(record) {
      goView("transactions");
      await openTransactionDetail(record);
    },
    expense: () => expenseLifecycle.open(),
    async review() {
      goView("transactions");
      $<HTMLSelectElement>("txReview").value = "needs-review";
      await loadTransactions();
    },
    category: (label, filters) =>
      entityLifecycle.open("category-group", label, "", false, filters),
    async goal(id) {
      goView("goals");
      await savingsLifecycle.enter(id);
    },
  });
  const calendarLifecycle = routes.createCalendarLifecycle({
    month: $("cashCalendarMonth"),
    status: $("cashCalendarStatus"),
    days: $("cashCalendarDays"),
    navigation: $("cashCalendarNavigation"),
    exportButton: $("exportCashCalendar"),
    addTransfer: $("addCalendarTransfer"),
    addBill: $("addCalendarBill"),
    editBill: billsLifecycle.edit,
    transferHost: $("cashCalendarTransferDialog"),
    scope: () => scoped({ name: ownerScope.profile?.name ?? "" }),
    view,
    read: api,
    post,
    put,
    changed: () =>
      document.dispatchEvent(new Event("pulse:financial-records-changed")),
    refreshBills: () => billsLifecycle.enter(),
  });
  const expenseLifecycle = routes.createExpenseLifecycle({
    scope: signedScope,
    read: api,
    post,
    openTransactionForm() {
      goView("transactions");
      void openNewTransaction();
    },
    changed() {
      const refreshes = [loadDashboard(), loadTransactions()];
      if (view() === "budgets") refreshes.push(loadBudgets());
      void Promise.allSettled(refreshes);
    },
  });
  $("createLedgerRule").onclick = () => ruleLifecycle.edit();
  const ruleLifecycle = routes.createRuleLifecycle({
    scope: signedScope,
    ledgerActive: () =>
      view() === "transactions" ||
      !$("view-account-detail").classList.contains("hidden"),
    rulesActive: () =>
      transactionToolsLifecycle?.selected === "rules" &&
      view() === "transactions",
    status: $("transactionMsg"),
    read: api,
    post,
    put,
    refreshRules: () => transactionToolsLifecycle.refresh(),
    refreshLedger: loadTransactions,
    refreshDashboard: loadDashboard,
  });
  const transactionToolsLifecycle = routes.createTransactionToolsLifecycle({
    target: $("transactionTools"),
    ledger: $("transactionListWorkspace"),
    manage: $("transactionManage"),
    exportButton: $("downloadTxCsv"),
    status: $("transactionMsg"),
    scope: () => scoped({ user: ownerScope.profile?.name ?? "" }),
    active: () => view() === "transactions",
    owners: () => ownerScope.owners,
    read: api,
    put,
    post,
    remove: del,
    parameters: transactionLifecycle.params,
    recordTab: recordTransactionTab,
    hideFilters: transactionLifecycle.hideFilters,
    rememberLedger: transactionLifecycle.remember,
    restoreLedger: transactionLifecycle.restore,
    resetLedger() {
      entityLifecycle.clear();
      transactionLifecycle.resetFilters();
    },
    clearRule: ruleLifecycle.clear,
    editRule: ruleLifecycle.edit,
    previewRule: ruleLifecycle.preview,
    openTransaction: openTransactionDetail,
    setCatalog: transactionLifecycle.setCatalog,
    refreshLedger: loadTransactions,
    refreshDashboard: loadDashboard,
    refreshAccounts,
  });
  let imports: Imports | undefined;
  let importsLoading: Promise<Imports> | undefined;

  function loadImports() {
    importsLoading ??= import("../../features/imports/workspace-lifecycle")
      .then(({ createImportsWorkspace }) => {
        imports = createImportsWorkspace<
          Transaction,
          PayrollStage,
          InvestmentStage
        >({
          view,
          goView,
          refreshAccounts,
          loadDashboard,
          setOwnerScope,
          read: api,
          write: post,
          update: put,
          history: uploadHistoryLifecycle.enter,
          accountTypes: accountsWorkspace.typeNames,
          accounts: () => accounts,
          openAccount: (id) => accountDetail.open(`account:${id}`),
          transactionOpen: transactionLifecycle.isDetailOpen,
          closeTransaction: closeTransactionDetail,
          openTransaction: openTransactionDetail,
          openPayroll: payrollLifecycle.openReview,
          manualPayroll: payrollLifecycle.openManual,
          openInvestment: investments.openImport,
        });
        return imports;
      })
      .catch((error: unknown) => {
        importsLoading = undefined;
        throw error;
      });
    return importsLoading;
  }

  async function openUpload(...args: Parameters<Imports["openUpload"]>) {
    const version = ownerScope.version;
    const path = location.pathname;
    const current = () =>
      version === ownerScope.version && path === location.pathname;
    try {
      const workspace = await loadImports();
      if (current()) await workspace.openUpload(...args);
    } catch {
      if (current()) goView("import");
    }
  }

  async function enterImports(refresh = false) {
    const version = ownerScope.version;
    const current = () => view() === "import" && version === ownerScope.version;
    try {
      const workspace = await loadImports();
      if (current()) {
        if (refresh) await workspace.refresh();
        else await workspace.enter();
      }
    } catch {
      if (current())
        $("uploadCenterMessage").textContent =
          "Could not open Imports. Choose Imports to retry.";
    }
  }
  const changedSavings = () => {
    document.dispatchEvent(new Event("pulse:financial-records-changed"));
    if (["goals", "tools"].includes(view())) void loadDashboard();
  };
  const savingsLifecycle = routes.createSavingsLifecycle<Transaction>({
    goals: $("savingsWorkspace"),
    cushion: $("cushionWorkspace"),
    error: $("savingsStatus"),
    scope: () =>
      scoped({
        defaultOwner:
          ownerScope.owner === "__joint__"
            ? "Household / Joint"
            : activeOwnerName() || signedProfile().name,
        owners: ownerScope.owners
          .filter((row) => row.value && row.value !== "__unassigned__")
          .map((row) => ({
            value: row.value === "__joint__" ? "Household / Joint" : row.value,
            label: row.label,
          })),
      }),
    active: () => view() === "goals",
    read: api,
    post,
    put,
    remove: del,
    openTransaction(transaction) {
      goView("transactions");
      void openTransactionDetail(transaction);
    },
    async openForecast(preview) {
      const scope = ownerScope.version,
        profile = ownerScope.profile?.id;
      await goView("funds");
      if (scope === ownerScope.version && profile === ownerScope.profile?.id)
        await forecastLifecycle.previewDownPayment(preview);
    },
    changed: changedSavings,
  });
  const savingsForecastLifecycle = routes.createSavingsForecastLifecycle({
    element: $("savingsForecastRoot"),
    error: $("savingsForecastStatus"),
    scope: () => scoped({ ownerName: activeOwnerName() }),
    active: () =>
      view() === "forecast" ||
      (view() === "tools" && toolsLifecycle?.selected === "forecast"),
    read: api,
    post,
    put,
    remove: del,
  });
  const toolsLifecycle = routes.createToolsLifecycle({
    navigation: $("financialToolNavigation"),
    ownerNote: $("toolsOwnerNote"),
    instructions: $("toolsInstructions"),
    panels: {
      salary: $("financialTool-salary"),
      cpp: $("financialTool-cpp"),
      room: $("financialTool-room"),
      saving: $("financialTool-saving"),
      forecast: $("financialTool-forecast"),
    },
    calculator: $("financialCalculatorRoot"),
    calculatorError: $("calculatorStatus"),
    purchaseRoot: $("purchaseSavingsRoot"),
    purchaseError: $("purchaseSavingsStatus"),
    forecast: $("savingsForecastContainer"),
    forecastHome: $("view-forecast"),
    back: $("backToTools"),
    scope: () =>
      scoped({ ownerName: activeOwnerName(), label: ownerScopeLabel() }),
    active: () => view() === "tools",
    payrollActive: () => view() === "payroll",
    read: api,
    saveGoal: (owner, goal) =>
      post(`/api/buckets?${new URLSearchParams({ scopeOwner: owner })}`, goal),
    loadForecast: savingsForecastLifecycle.enter,
    leaveForecast: savingsForecastLifecycle.clear,
    goTools: () => goView("tools"),
    changed: changedSavings,
  });
  const analysisLifecycle = routes.createAnalysisLifecycle({
    entries: {
      tools: { root: $("toolsAnalysisRoot"), status: $("toolsAnalysisStatus") },
      settings: {
        root: $("settingsAnalysisRoot"),
        status: $("settingsAnalysisStatus"),
      },
    },
    scope: signedScope,
    active: () => {
      const page = view();
      return page === "tools" || page === "settings" ? page : undefined;
    },
    owners: () => api("/api/me"),
  });
  const taxDocumentLifecycle = routes.createTaxDocumentLifecycle({
    scope: signedScope,
    active: () => view() === "reports",
    read: api,
    post,
    put,
    remove: del,
    error: $("reportingError"),
  });
  const settingsLifecycle = routes.createSettingsLifecycle({
    element: $("settingsWorkspace"),
    error: $("settingsStatus"),
    scope: () =>
      signedScope()
        ? {
            profile: ownerScope.profile?.id ?? "",
            defaultView: ownerScope.defaultView,
            owner: ownerScopeLabel(),
            exportUrl: $<HTMLAnchorElement>("scopedExport").href,
          }
        : undefined,
    active: () => view() === "settings",
    read: api,
    put,
    post,
    async applyDefault(value) {
      ownerScope.defaultView = value;
      await setOwnerScope(value === "everyone" ? "" : signedProfile().name);
    },
    signOut: () => $("logoutBtn").click(),
    sidebar: requestSidebarEditor,
    dashboard: dashboardLifecycle.customize,
  });
  const entityLifecycle = routes.createEntityInsightLifecycle({
    scope: signedScope,
    active: () =>
      view() === "transactions" && transactionToolsLifecycle.selected === "all",
    read: api,
    catalog: transactionLifecycle.catalog,
    merchant: transactionLifecycle.setMerchant,
    resetFacets: transactionLifecycle.resetFacets,
    activateLedger() {
      void transactionToolsLifecycle.select("all");
    },
    withRoute: (restore, configure) => {
      if (!restore) transactionLifecycle.remember();
      pulseRouter.withEntityRoute(restore, configure);
    },
    record: (kind, name, filters) =>
      pulseRouter.recordEntity(kind, name, filters),
    backToLedger() {
      pulseRouter.recordTransactionTab("all");
      return transactionLifecycle.restore();
    },
    refreshLedger: loadTransactions,
    async openAccount(id) {
      goView("accounts");
      await accountDetail.open(`account:${id}`);
    },
    editCategory: (name) =>
      transactionToolsLifecycle.select("categories", name),
  });
  const reportingLifecycle = routes.createReportingLifecycle<Transaction>({
    element: $("reportingRoot"),
    container: $("reportingWorkspace"),
    error: $("reportingError"),
    scope: () =>
      ownerScope.profile && document.body.classList.contains("signed-in")
        ? [ownerScope.profile?.id ?? "", ownerScope.owner]
        : undefined,
    activeView: () => {
      const page = view();
      return page === "cashflow" || page === "reports" ? page : undefined;
    },
    read: api,
    save: (body, target) =>
      target
        ? put(`/api/report-views/${encodeURIComponent(target.id)}`, {
            ...body,
            revision: target.revision ?? 0,
          })
        : post("/api/report-views", body),
    remove: (target) =>
      del(
        `/api/report-views/${encodeURIComponent(target.id)}?revision=${target.revision ?? 0}`,
      ),
    openTransaction(transaction) {
      goView("transactions");
      void openTransactionDetail(transaction);
    },
    entity(kind, name, filters) {
      if (kind === "group" || kind === "category" || kind === "merchant")
        void entityLifecycle.open(
          kind === "group" ? "category-group" : kind,
          name,
          null,
          false,
          { from: filters.from, to: filters.to, account: filters.account },
        );
    },
    taxDocuments: taxDocumentLifecycle.open,
  });
  pulseRouter = routes.createRouteController({
    signedIn: () => document.body.classList.contains("signed-in"),
    scopeVersion: () => ownerScope.version,
    closeDetail() {
      closeTransactionDetail();
      ruleLifecycle.clear();
    },
    renderNavigation: renderApplicationShell,
    onSwitch() {
      ruleLifecycle.clear();
      expenseLifecycle.clear();
      calendarLifecycle.closeEditor();
      billsLifecycle.clear();
      taxDocumentLifecycle.clear();
      analysisLifecycle.clear();
    },
    closeAccountDetail: accountDetail.close,
    rememberLedger: transactionLifecycle.remember,
    restoreLedger: transactionLifecycle.restore,
    resetLedger() {
      entityLifecycle.clear();
      void transactionToolsLifecycle.select("all");
    },
    features: {
      dashboard: { enter: loadDashboard, scopeRefresh() {} },
      accounts: {
        enter() {
          loadCoverage();
          return loadAccountsLoans();
        },
        scopeRefresh: loadAccountsLoans,
      },
      transactions: {
        enter: loadTransactions,
        scopeRefresh: () =>
          transactionToolsLifecycle.selected === "all"
            ? loadTransactions()
            : transactionToolsLifecycle.refresh(),
        leave() {
          transactionLifecycle.remember();
          transactionToolsLifecycle.clear();
          transactionLifecycle.hideFilters();
          entityLifecycle.clear();
        },
      },
      cashflow: {
        enter: () => reportingLifecycle.enter("cashflow"),
        leave: reportingLifecycle.clear,
      },
      reports: {
        enter: () => reportingLifecycle.enter("reports"),
        leave: reportingLifecycle.clear,
      },
      payroll: { enter: payrollLifecycle.enter, leave: payrollLifecycle.clear },
      tools: {
        enter() {
          return Promise.all([
            toolsLifecycle.enter(),
            analysisLifecycle.enter("tools"),
          ]);
        },
        leave(next) {
          toolsLifecycle.leave();
          if (next !== "forecast") savingsForecastLifecycle.clear();
        },
      },
      forecast: {
        enter: savingsForecastLifecycle.enter,
        leave(next) {
          if (next !== "tools" || toolsLifecycle.selected !== "forecast")
            savingsForecastLifecycle.clear();
        },
      },
      funds: {
        enter: () => forecastLifecycle.refresh("dedicated"),
        scopeRefresh() {},
      },
      calendar: { enter: calendarLifecycle.enter },
      budgets: { enter: budgetLifecycle.enter, leave: budgetLifecycle.clear },
      goals: {
        enter: () => savingsLifecycle.enter(),
        leave: savingsLifecycle.clear,
      },
      bills: { enter: billsLifecycle.enter },
      payoff: { enter: loansWorkspace.load },
      investments: {
        enter: () => investments.enter(),
        leave: investments.leave,
      },
      import: {
        enter: () => enterImports(),
        scopeRefresh: () => enterImports(true),
        leave: uploadHistoryLifecycle.clear,
      },
      settings: {
        enter() {
          return Promise.all([
            settingsLifecycle.enter(),
            analysisLifecycle.enter("settings"),
          ]);
        },
        leave: settingsLifecycle.clear,
      },
    },
    openAccount: accountDetail.open,
    ledger: {
      resetInsight: entityLifecycle.clear,
      enter(tab) {
        pulseRouter.enterLedger();
        return transactionToolsLifecycle.select(tab);
      },
      loadLedger: loadTransactions,
      read: async (id) =>
        (
          await api<{ transaction: Transaction }>(
            `/api/transactions/${encodeURIComponent(id)}`,
          )
        ).transaction,
      show: openTransactionDetail,
      entity: (kind, name, filters) =>
        entityLifecycle.open(kind, name, "", true, filters),
      error: (message) => {
        $("transactionMsg").textContent = message;
      },
    },
  });
  const ownerLifecycle = routes.createOwnerLifecycle({
    state: () => ({ ...ownerScope }),
    bumpVersion: () => ++ownerScope.version,
    selectOwner: (owner) => {
      ownerScope.owner = owner;
    },
    setOwners: (owners) => {
      ownerScope.owners = owners;
    },
    setDefault: (view) => {
      ownerScope.defaultView = view;
    },
    read: api,
    applyPreferences: layoutLifecycle.apply,
    renderShell: renderApplicationShell,
    closeEditors() {
      ruleLifecycle.clear();
      closeTransactionDetail();
    },
    clearWorkspaces() {
      accountRead++;
      accounts = [];
      forecastLifecycle.clear();
      billsLifecycle.clear();
      reportingLifecycle.clear();
      analysisLifecycle.clear();
      taxDocumentLifecycle.clear();
      expenseLifecycle.clear();
      calendarLifecycle.clear();
      accountControls.clearScope();
      accountsWorkspace.clear();
      loansWorkspace.clear();
      accountDetail.close();
      clearBudgetWorkspace();
      clearInvestmentWorkspace();
      clearPayrollMatch();
      clearUploadHistory();
      imports?.clear();
      clearTransactionWorkspace();
      savingsLifecycle.clear();
      savingsForecastLifecycle.clear();
      dashboardLifecycle.render(true);
    },
    resetEntityScope: entityLifecycle.scopeChanged,
    refreshDashboard: loadDashboard,
    refreshForecast: loadCoverage,
    refreshAccounts,
    refreshView: () => pulseRouter.refreshScope(),
    accountOverview: () => goView("accounts"),
    refreshSettings() {
      if (view() === "settings") void settingsLifecycle.enter();
    },
  });
  const paintShell = routes.mountApplicationShell($("shellRoot"));
  renderApplicationShell();

  function renderApplicationShell() {
    const signedIn = !!ownerScope.profile;
    const links = [
      ...layoutLifecycle.sidebarLinks,
      ["settings", "Settings"] as const,
      ["forecast", "Forecast"] as const,
    ].map(([id, label]) => ({ id, label, href: routes.pagePaths[id] }));
    paintShell({
      signedIn,
      active: view(),
      accountDetail: !$("view-account-detail").classList.contains("hidden"),
      showAccountControls: accountControls.show,
      links,
      layout: layoutLifecycle.sidebar(),
      profile: {
        owner: ownerScope.owner,
        scopes: ownerScope.owners,
        onSelect: (owner) => void setOwnerScope(owner),
      },
      editRequest: shellEditRequest,
      navigate: goView,
      openExpense: expenseLifecycle.open,
      saveSidebar: layoutLifecycle.saveSidebar,
    });
  }

  function requestSidebarEditor() {
    shellEditRequest++;
    renderApplicationShell();
  }

  return {
    renderApplicationShell,
    async enter() {
      await ownerLifecycle.initialize();
      await refreshAccounts();
      await pulseRouter.restore();
      void loadCoverage();
    },
    async resume() {
      const retryOwner = ownerLifecycle.retryFailedView();
      if (retryOwner) await retryOwner;
      const deferredRoute = pulseRouter.resumeDeferredRoute();
      if (deferredRoute || retryOwner) return deferredRoute;
      if (view() === "dashboard") return loadDashboard();
      if (view() === "funds") {
        await loadCoverage();
        return;
      }
      if (!$("view-account-detail").classList.contains("hidden")) {
        await accountDetail.refresh();
        return;
      }
      await pulseRouter.refreshScope();
    },
    leave() {
      accountControls.clearScope();
      accountControls.show(false);
      clearTransactionWorkspace();
      clearInvestmentWorkspace();
      clearPayrollMatch();
      imports?.clear();
    },
  };
}
