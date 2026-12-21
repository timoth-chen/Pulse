let shellModule;
let paintShell;
let shellEditRequest = 0;
let transactionLifecycle;
let payrollLifecycle;
let budgetLifecycle;
let portfolioLifecycle;
let uploadHistoryLifecycle;
const clearUploadHistory = () => uploadHistoryLifecycle?.clear();
const loadUnifiedImportHistory = () => uploadHistoryLifecycle?.enter();
const clearInvestmentWorkspace = () => portfolioLifecycle?.clear();
const loadInvestments = options => portfolioLifecycle?.enter(options);
const loadBudgetWorkspace = () => budgetLifecycle?.enter();
const clearBudgetWorkspace = () => budgetLifecycle?.clear();
const openPayrollReview = stage => payrollLifecycle?.openReview(stage);
const clearPayrollMatch = () => payrollLifecycle?.clear();
const loadTransactionWorkspace = () => transactionLifecycle.load();
const openTransactionDetail = record => transactionLifecycle.openDetail(record);
const closeTransactionDetail = () => transactionLifecycle?.closeDetail();
const isTransactionDetailOpen = () => transactionLifecycle?.isDetailOpen() ?? false;
const openNewTransaction = defaults => transactionLifecycle?.openNew(defaults);
const clearTransactionWorkspace = () => transactionLifecycle?.clear();
let layoutLifecycle, dashboardLifecycle, headerControls, pulseRouter, forecastLifecycle, billsLifecycle, reportingLifecycle, analysisLifecycle, taxDocumentLifecycle, settingsLifecycle, toolsLifecycle, savingsLifecycle, savingsForecastLifecycle, entityLifecycle, ownerLifecycle, calendarLifecycle, expenseLifecycle, ruleLifecycle, transactionToolsLifecycle, importReviewLifecycle, pagePaths = {};
Object.defineProperty(window, 'activePulseView', {get: () => pulseRouter?.view ?? 'dashboard'});
const refreshModernDashboard = () => dashboardLifecycle?.refresh();
const refreshFundsForecast = () => forecastLifecycle?.refresh("dedicated");
const isRestoringPage = () => pulseRouter?.restoring ?? false;
const recordAccountPath = key => pulseRouter?.recordAccount(key);
const recordTransactionTab = tab => pulseRouter?.recordTransactionTab(tab);
const openCurrentPath = () => pulseRouter.restore();
function goView(view, billTarget) { return pulseRouter?.navigate(view, billTarget); }

async function initApplicationShell() {
  shellModule ||= import("/dashboard-assets/shell.js").catch((error) => {
    shellModule = undefined;
    throw error;
  });
  const routes = await shellModule;
  pagePaths = routes.pagePaths;
  headerControls ||= routes.createHeaderControls(goView);
  forecastLifecycle ||= routes.createForecastLifecycle({
    outlook: $("pulse-outlook"),
    dedicated: $("pulse-forecast"),
    scope: () => signedInUser ? {
      profile: signedInUser.id,
      owner: selectedOwner,
      label: ownerScopeLabel(),
      defaultOwner: signedInUser.name,
      people: scopeOwners.filter(({value}) => value && !value.startsWith("__")).map(({label}) => label),
      openDedicated: () => goView("funds"),
    } : undefined,
    activeMode: () => activePulseView === "dashboard" ? "dashboard" : activePulseView === "funds" ? "dedicated" : undefined,
  });
  billsLifecycle ||= routes.createBillsLifecycle({
    element: $("bills-root"), error: $("billsError"),
    scope: () => signedInUser && document.body.classList.contains("signed-in") ? {
      profile: signedInUser.id, owner: selectedOwner,
      defaultOwner: activeOwnerName() || signedInUser.name,
      people: scopeOwners.filter(({value}) => value && !value.startsWith("__")).map(({label}) => label),
    } : undefined,
    active: () => activePulseView === "bills",
    repayments: openBudgetRepayments,
    openTransfer: row => calendarLifecycle.openTransfer(row),
  });
  const signedScope = () => signedInUser && document.body.classList.contains("signed-in") ? {
    profile: signedInUser.id, owner: selectedOwner,
    person: activeOwnerName() || signedInUser.name, version: ownerScopeVersion,
  } : undefined;
  uploadHistoryLifecycle ||= routes.createUploadHistoryLifecycle({
    scope: signedScope, active: () => activePulseView === 'import', read: api,
    host: $('unifiedImportHistory'), status: $('uploadCenterMessage'), balances: openBalanceUploadHistory,
    destinations: {go: goView, investment: openInvestmentImport, payrollDraft: openPayrollReview,
      async payrollSaved(record){goView('payroll');await payrollLifecycle.showRecord(record);},
      receipt: openTransactionDetail, review: openTransactionUploadHistory},
  });
  portfolioLifecycle ||= routes.createPortfolioLifecycle({
    scope: signedScope, active: () => activePulseView === 'investments', read: api,
    paintTotals: writeInvestmentOverview, paintHistory: renderInvestmentPortfolio,
    clearViews: clearInvestmentViews, status: $('invMarketStatus'),
  });
  budgetLifecycle ||= routes.createBudgetLifecycle({
    scope: signedScope, active: () => activePulseView === 'budgets', today: localToday, read: api,
    publish: renderBudgetWorkspace, reset: resetBudgetEditors,
    actions: {source: openBudgetSources, reorder: reorderBudgetGroups,
      categories: () => pulseRouter.navigateLedgerTool('categories'),
      allocate: () => addBudgetInline($('budgetWorkspaceTable'))},
  });
  payrollLifecycle ||= routes.createPayrollLifecycle({
    scope: signedScope, view: () => activePulseView, today: localToday,
    owners: () => scopeOwners.filter(owner => owner.value && !owner.value.startsWith('__')),
    importingOwner: () => { const selection = uploadSelection(); return selection.kind === 'payroll' ? selection.owner : undefined; },
    read: api, post, put, remove: del, changeOwner: setOwnerScope,
    openCpp: record => toolsLifecycle.openCpp(record),
    saved: id => document.dispatchEvent(new CustomEvent('pulse-payroll-saved',{detail:{id}})),
    changed: () => document.dispatchEvent(new Event('pulse:financial-records-changed')),
  });
  $("manualPayroll").onclick = payrollLifecycle.openManual;
  transactionLifecycle ||= routes.createTransactionLifecycle({
    get: api, post, put, remove: del,
    scopeVersion: () => ownerScopeVersion,
    profile: () => signedInUser?.id || "", owner: () => selectedOwner, owners: () => scopeOwners,
    today: localToday, person: activeOwnerName, accounts: () => accountsCache,
    view: () => activePulseView, restoring: isRestoringPage,
    listVisible: () => !$('view-transactions').classList.contains('hidden') && transactionToolsLifecycle.selected === 'all',
    openImport: () => openUploadCenter('transactions'),
    refreshAccounts, refreshTransactionAfterEdit,
    entity: () => entityLifecycle,
    suggestRule: (record, changes) => ruleLifecycle.suggest(record, changes),
    editBill(bill) { goView('bills'); return billsLifecycle.edit(bill); },
    editRule: rule => ruleLifecycle.edit(rule),
    openRepayments: () => pulseRouter.navigateLedgerTool('shared'),
    clearRelated() { ruleLifecycle?.clear(); transactionToolsLifecycle?.clear(); },
  });
  layoutLifecycle ||= routes.createLayoutLifecycle(put, () => {
    renderApplicationShell();
    dashboardLifecycle?.render();
  });
  dashboardLifecycle ||= routes.createDashboardLifecycle({
    host: $("dashboard-root"), forecast: $("pulse-outlook"), scope: signedScope,
    active: () => !$("view-dashboard").classList.contains("hidden"),
    layout: layoutLifecycle, read: api, navigate: goView,
    refreshForecast: () => forecastLifecycle.refresh("dashboard"),
    async account(id) { goView("accounts"); await openAccountDetail(`account:${id}`); },
    updateBalance: record => openAccountEditor(record, {updateBalance: true}),
    async editBill(bill) { goView("bills"); await billsLifecycle.edit(bill); },
    async transaction(record) { goView("transactions"); await openTransactionDetail(record); },
    expense: () => expenseLifecycle.open(),
    async review() { goView("transactions"); $("txReview").value = "needs-review"; await loadTransactions(); },
    category: (label, filters) => entityLifecycle.open("category-group", label, "", false, filters),
    async goal(id) { goView("goals"); await savingsLifecycle.enter(id); },
    async samples(action) {
      if(action === "add")await post("/api/sample-data");
      else await del("/api/sample-data");
      await refreshOwnerChoices();
      await refreshAccounts();
    },
  });
  calendarLifecycle ||= routes.createCalendarLifecycle({
    month: $("cashCalendarMonth"), status: $("cashCalendarStatus"), days: $("cashCalendarDays"),
    navigation: $("cashCalendarNavigation"), exportButton: $("exportCashCalendar"),
    addTransfer: $("addCalendarTransfer"), transferHost: $("cashCalendarTransferDialog"),
    scope: () => signedScope() ? {...signedScope(), name: signedInUser.name} : undefined,
    view: () => activePulseView, read: api, post, put,
    changed: () => document.dispatchEvent(new Event("pulse:financial-records-changed")),
    refreshBills: () => billsLifecycle.enter(),
  });
  expenseLifecycle ||= routes.createExpenseLifecycle({
    scope: signedScope, read: api, post,
    openTransactionForm() { goView("transactions"); void openNewTransaction(); },
    changed() {
      const refreshes = [loadDashboard(), loadTransactions()];
      if(activePulseView === "budgets")refreshes.push(loadBudgets());
      void Promise.allSettled(refreshes);
    },
  });
  $("addActivity").onclick = expenseLifecycle.open;
  ruleLifecycle ||= routes.createRuleLifecycle({
    scope: signedScope, ledgerActive: () => activePulseView === "transactions" || !$("view-account-detail").classList.contains("hidden"),
    rulesActive: () => transactionToolsLifecycle?.selected === "rules" && activePulseView === "transactions",
    status: $("transactionMsg"), read: api, post, put, refreshRules: () => transactionToolsLifecycle.refresh(),
    refreshLedger: loadTransactions, refreshDashboard: loadDashboard,
  });
  transactionToolsLifecycle ||= routes.createTransactionToolsLifecycle({
    target: $("transactionTools"), ledger: $("transactionListWorkspace"), manage: $("transactionManage"),
    exportButton: $("downloadTxCsv"), status: $("transactionMsg"),
    scope: () => signedScope() ? {...signedScope(), user: signedInUser.name} : undefined,
    active: () => activePulseView === "transactions",
    owners: () => scopeOwners, read: api, put, post, remove: del,
    parameters: transactionLifecycle.params, recordTab: recordTransactionTab,
    hideFilters: transactionLifecycle.hideFilters,
    resetLedger() { entityLifecycle.clear(); $("resetTxFilters").click(); },
    clearRule: ruleLifecycle.clear, editRule: ruleLifecycle.edit, previewRule: ruleLifecycle.preview,
    openTransaction: openTransactionDetail,
    setCatalog: transactionLifecycle.setCatalog,
    refreshLedger: loadTransactions, refreshDashboard: loadDashboard, refreshAccounts,
  });
  importReviewLifecycle ||= routes.createImportReviewLifecycle({
    target: $("transactionImportReview"), status: $("uploadCenterMessage"),
    scope: () => signedScope() ? {...signedScope(), person: uploadPersonValue()} : undefined,
    currentStage: () => activeImport, setStage: stage => { activeImport = stage; },
    step: () => importWizard?.state.step, active: () => activePulseView === "import",
    loadWorkspace: loadImportWorkspace, optionsUrl: () => uploadScopeUrl("/api/transaction-options"), read: api, put,
    clearFeatures: clearImportReviewFeatures,
    renderFeatures(stage, mountDuplicate) { renderImportSourceReview(stage); renderImportDuplicateReview(stage, mountDuplicate); },
    afterRender(stage) {
      if(activePulseView !== "import")return;
      let choice = null;
      try { choice=sessionStorage.getItem('pulse-cleanup-choice:'+stage.id); } catch {}
      importWizard.adoptDraft(stage,choice);
      if(importWizard.state.step===6)$('uploadCenterMessage').textContent=stage.providerKind==='investment'?'✓ Investment activity saved separately. Open Investments to review it.':'✓ Import complete. Your transactions have been saved.';
      renderUploadWizard();
    },
  });
  const changedSavings = () => { document.dispatchEvent(new Event("pulse:financial-records-changed")); if(["goals", "tools"].includes(activePulseView))void loadDashboard(); };
  savingsLifecycle ||= routes.createSavingsLifecycle({
    goals: $("savingsWorkspace"), cushion: $("cushionWorkspace"), error: $("savingsStatus"),
    scope: () => signedScope() ? {
      ...signedScope(), defaultOwner: selectedOwner === "__joint__" ? "Household / Joint" : activeOwnerName() || signedInUser.name,
      owners: scopeOwners.filter(row => row.value && row.value !== "__unassigned__").map(row => ({ value: row.value === "__joint__" ? "Household / Joint" : row.value, label: row.label })),
    } : undefined,
    active: () => activePulseView === "goals", read: api, post, put, remove: del,
    openTransaction(transaction) { goView("transactions"); void openTransactionDetail(transaction); },
    async openForecast(preview) {
      const scope = ownerScopeVersion, profile = signedInUser?.id;
      await goView("funds");
      if (scope === ownerScopeVersion && profile === signedInUser?.id) await forecastLifecycle.previewDownPayment(preview);
    },
    changed: changedSavings,
  });
  savingsForecastLifecycle ||= routes.createSavingsForecastLifecycle({
    element: $("savingsForecastRoot"), error: $("savingsForecastStatus"),
    scope: () => signedScope() ? { ...signedScope(), ownerName: activeOwnerName() } : undefined,
    active: () => activePulseView === "forecast" || (activePulseView === "tools" && toolsLifecycle?.selected === "forecast"),
    read: api, post, put, remove: del,
  });
  toolsLifecycle ||= routes.createToolsLifecycle({
    navigation: $("financialToolNavigation"), ownerNote: $("toolsOwnerNote"), instructions: $("toolsInstructions"),
    panels: Object.fromEntries(["salary", "cpp", "room", "saving", "forecast"].map(tool => [tool, $("financialTool-"+tool)])),
    calculator: $("financialCalculatorRoot"), calculatorError: $("calculatorStatus"),
    purchaseRoot: $("purchaseSavingsRoot"), purchaseError: $("purchaseSavingsStatus"),
    forecast: $("savingsForecastContainer"), forecastHome: $("view-forecast"), back: $("backToTools"),
    scope: () => signedScope() ? { ...signedScope(), ownerName: activeOwnerName(), label: ownerScopeLabel() } : undefined,
    active: () => activePulseView === "tools", payrollActive: () => activePulseView === "payroll", read: api,
    saveGoal: (owner, goal) => post('/api/buckets?'+new URLSearchParams({scopeOwner:owner}), goal),
    loadForecast: savingsForecastLifecycle.enter,
    leaveForecast: savingsForecastLifecycle.clear,
    goTools: () => goView("tools"),
    changed: changedSavings,
  });
  analysisLifecycle ||= routes.createAnalysisLifecycle({
    entries: {
      tools: { root: $("toolsAnalysisRoot"), status: $("toolsAnalysisStatus") },
      settings: { root: $("settingsAnalysisRoot"), status: $("settingsAnalysisStatus") },
    },
    scope: signedScope,
    active: () => ["tools", "settings"].includes(activePulseView) ? activePulseView : undefined,
    owners: () => api("/api/me"),
  });
  taxDocumentLifecycle ||= routes.createTaxDocumentLifecycle({
    scope: signedScope, active: () => activePulseView === "reports", read: api, post,
    error: $("reportingError"),
  });
  settingsLifecycle ||= routes.createSettingsLifecycle({
    element: $("settingsWorkspace"), error: $("settingsStatus"),
    scope: () => signedScope() ? {
      profile: signedInUser.id, defaultView: defaultOwnerView, owner: ownerScopeLabel(),
      exportUrl: $("scopedExport").href,
    } : undefined,
    active: () => activePulseView === "settings", read: api, put, post,
    async applyDefault(value) {
      browserSession.ownerScope.defaultView = value;
      await setOwnerScope(value === "everyone" ? "" : signedInUser.name);
    },
    signOut: () => $("logoutBtn").click(),
    sidebar: requestSidebarEditor,
    dashboard: dashboardLifecycle.customize,
  });
  entityLifecycle ||= routes.createEntityInsightLifecycle({
    scope: signedScope, active: () => activePulseView === "transactions" && transactionToolsLifecycle.selected === "all",
    read: api, catalog: transactionLifecycle.catalog,
    merchant: transactionLifecycle.setMerchant, resetFacets: transactionLifecycle.resetFacets,
    activateLedger() { void transactionToolsLifecycle.select("all"); },
    withRoute: (restore, configure) => pulseRouter.withEntityRoute(restore, configure),
    record: (kind, name, filters) => pulseRouter.recordEntity(kind, name, filters),
    backToLedger: () => pulseRouter.recordTransactionTab("all"),
    refreshLedger: loadTransactions,
    async openAccount(id) { goView("accounts"); await openAccountDetail("account:"+id); },
    editCategory: name => transactionToolsLifecycle.select("categories", name),
  });
  reportingLifecycle ||= routes.createReportingLifecycle({
    element: $("reportingRoot"), container: $("reportingWorkspace"), error: $("reportingError"),
    scope: () => signedInUser && document.body.classList.contains("signed-in") ? [signedInUser.id, selectedOwner] : undefined,
    activeView: () => ["cashflow", "reports"].includes(activePulseView) ? activePulseView : undefined,
    read: api,
    save: body => post("/api/report-views", body),
    openTransaction(transaction) { goView("transactions"); void openTransactionDetail(transaction); },
    entity(kind, name, filters) { void entityLifecycle.open(kind === "group" ? "category-group" : kind, name, null, false, {from: filters.from, to: filters.to, account: filters.account}); },
    taxDocuments: taxDocumentLifecycle.open,
  });
  pulseRouter ||= routes.createRouteController({
    signedIn: () => document.body.classList.contains("signed-in"),
    scopeVersion: () => ownerScopeVersion,
    closeDetail() { closeTransactionDetail(); ruleLifecycle.clear(); },
    renderNavigation: () => renderApplicationShell({positionHeader:false}),
    onSwitch() { ruleLifecycle.clear(); expenseLifecycle.clear(); calendarLifecycle.closeEditor(); billsLifecycle.clear(); taxDocumentLifecycle.clear(); analysisLifecycle.clear(); },
    closeAccountDetail: closeDetailContext,
    positionHeader: headerControls.position,
    resetLedger() { entityLifecycle.clear(); void transactionToolsLifecycle.select('all'); },
    features: {
      dashboard: { enter: loadDashboard, scopeRefresh() {} },
      accounts: { enter() { loadCoverage(); return loadAccountsLoans(); }, scopeRefresh: loadAccountsLoans },
      transactions: { enter: loadTransactions, scopeRefresh: () => transactionToolsLifecycle.selected === "all" ? loadTransactions() : transactionToolsLifecycle.refresh(), leave() { transactionToolsLifecycle.clear(); transactionLifecycle.hideFilters(); entityLifecycle.clear(); } },
      cashflow: { enter: () => reportingLifecycle.enter('cashflow'), leave: reportingLifecycle.clear },
      reports: { enter: () => reportingLifecycle.enter('reports'), leave: reportingLifecycle.clear },
      payroll: { enter: payrollLifecycle.enter, leave: payrollLifecycle.clear },
      tools: { enter() { return Promise.all([toolsLifecycle.enter(), analysisLifecycle.enter("tools")]); }, leave(next) { toolsLifecycle.leave(); if(next !== "forecast") savingsForecastLifecycle.clear(); } },
      forecast: { enter: savingsForecastLifecycle.enter, leave(next) { if(next !== "tools" || toolsLifecycle.selected !== "forecast") savingsForecastLifecycle.clear(); } },
      funds: { enter: () => forecastLifecycle.refresh("dedicated"), scopeRefresh() {} },
      calendar: { enter: calendarLifecycle.enter },
      budgets: { enter: budgetLifecycle.enter, leave: budgetLifecycle.clear },
      goals: { enter: () => savingsLifecycle.enter(), leave: savingsLifecycle.clear },
      bills: { enter: billsLifecycle.enter },
      payoff: { enter: loadPayoff },
      investments: { enter: () => portfolioLifecycle.enter(), leave: portfolioLifecycle.leave },
      import: { enter() { if (!uploadCenterContext) resetMainImportWizard(); return Promise.all([loadBalanceImports(), loadImportOptions()]); }, scopeRefresh: () => Promise.all([loadBalanceImports(), loadImportOptions()]), leave: uploadHistoryLifecycle.clear },
      settings: { enter() { return Promise.all([settingsLifecycle.enter(), analysisLifecycle.enter("settings")]); }, leave: settingsLifecycle.clear },
    },
    openAccount: openAccountDetail,
    ledger: {
      resetInsight: entityLifecycle.clear,
      enter(tab) { pulseRouter.enterLedger(); return transactionToolsLifecycle.select(tab); },
      loadLedger: loadTransactions,
      read: async id => (await api('/api/transactions/' + encodeURIComponent(id))).transaction,
      show: openTransactionDetail,
      entity: (kind, name, filters) => entityLifecycle.open(kind, name, '', true, filters),
      error: message => { $('transactionMsg').textContent = message; },
    },
  });
  ownerLifecycle ||= routes.createOwnerLifecycle({
    state: () => ({...browserSession.ownerScope}),
    bumpVersion: () => ++browserSession.ownerScope.version,
    selectOwner: owner => { browserSession.ownerScope.owner = owner; },
    setOwners: owners => { browserSession.ownerScope.owners = owners; },
    setDefault: view => { browserSession.ownerScope.defaultView = view; },
    read: api, applyPreferences: layoutLifecycle.apply,
    renderShell: renderApplicationShell,
    closeEditors() {
      ruleLifecycle.clear();
      closeTransactionDetail();
    },
    clearWorkspaces() {
      accountsCache = [];
      forecastLifecycle.clear();
      billsLifecycle.clear();
      reportingLifecycle.clear();
      analysisLifecycle.clear();
      taxDocumentLifecycle.clear();
      expenseLifecycle.clear();
      calendarLifecycle.clear();
      if(typeof clearAccountsWorkspace === "function")clearAccountsWorkspace();
      if(typeof clearBudgetWorkspace === "function")clearBudgetWorkspace();
      if(typeof clearInvestmentWorkspace === "function")clearInvestmentWorkspace();
      if(typeof clearPayrollMatch === "function")clearPayrollMatch();
      clearUploadHistory();
      if(typeof clearImportReview === "function")clearImportReview();
      clearTransactionWorkspace();
      savingsLifecycle.clear();
      savingsForecastLifecycle.clear();
      dashboardLifecycle.render(true);
    },
    resetEntityScope: entityLifecycle.scopeChanged,
    refreshDashboard: loadDashboard, refreshForecast: loadCoverage, refreshAccounts,
    refreshView: () => pulseRouter.refreshScope(),
    accountOverview: () => goView("accounts"),
    refreshSettings() { if(activePulseView === "settings")void settingsLifecycle.enter(); },
  });
  const { mountApplicationShell } = routes;
  paintShell ||= mountApplicationShell($("shellRoot"));
  renderApplicationShell();
}

function renderApplicationShell({positionHeader=true} = {}) {
  if (!paintShell) return;
  const signedIn = document.body.classList.contains("signed-in");
  const themeHost = $("shellTheme");
  const themeParent = signedIn ? $("shellSidebarTheme") : headerControls.topbar;
  if (themeHost.parentElement !== themeParent)
    themeParent.insertBefore(themeHost, signedIn ? null : $("ownerSwitcher"));
  const links = [...layoutLifecycle.sidebarLinks, ["settings", "Settings"], ["forecast", "Forecast"]]
    .map(([id, label]) => ({ id, label, href: pagePaths[id] }));
  if(positionHeader)headerControls.position();
  paintShell({
    signedIn,
    active: activePulseView,
    links,
    layout: layoutLifecycle.sidebar(),
    profile: { owner: selectedOwner, scopes: scopeOwners, onSelect: (owner) => void setOwnerScope(owner) },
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
