let modernDashboard;
let dashboardModule;
let dashboardLayoutRequest = 0;

document.addEventListener("pulse:financial-records-changed", () => {
  if (signedInUser)
    void modernDashboard?.invalidateFinancialReports(signedInUser.id);
});

function renderModernDashboard({ immediate = false } = {}) {
  if (!modernDashboard || !signedInUser) return;
  modernDashboard.render(
    {
      owner: selectedOwner,
      profile: signedInUser.id,
      layout: Object.hasOwn(dashboardScopes, selectedOwner)
        ? dashboardScopes[selectedOwner]
        : legacyDashboardConfigured
          ? personalLayout.dashboard
          : PulseLayout.dashboardDefaults(selectedOwner),
      defaults: PulseLayout.dashboardDefaults(selectedOwner),
      widgetWidths: PulseLayout.widths,
      forecast: $("pulse-outlook"),
      layoutEditRequest: dashboardLayoutRequest,
      act: runDashboardAction,
      saveLayout: saveModernDashboardLayout,
      sample: changeDashboardSamples,
    },
    immediate,
  );
}

async function refreshModernDashboard() {
  if (!signedInUser || $("view-dashboard").classList.contains("hidden")) return;
  const host = $("dashboard-root");
  try {
    if (!modernDashboard) {
      dashboardModule ||= import("/dashboard-assets/dashboard.js");
      const module = await dashboardModule;
      if ($("view-dashboard").classList.contains("hidden")) return;
      modernDashboard ||= module.mountDashboard(host);
    } else {
      void modernDashboard.refresh(signedInUser.id, selectedOwner);
    }
    renderModernDashboard();
  } catch (error) {
    dashboardModule = null;
    const status = document.createElement("p");
    status.setAttribute("role", "alert");
    status.textContent = "Dashboard unavailable. Reload Pulse to try again.";
    host.replaceChildren(status);
    console.error(error);
    return;
  }
  await forecastLifecycle.refresh("dashboard");
}

window.openModernDashboardLayout = () => {
  dashboardLayoutRequest++;
  if ($("view-dashboard").classList.contains("hidden")) goView("dashboard");
  else renderModernDashboard();
};

async function saveModernDashboardLayout(dashboard, owner) {
  const saved = await put("/api/preferences/layout", {
    section: "dashboard",
    owner,
    layout: { dashboard },
  });
  applyPersonalLayout(saved.layout, saved);
}

async function changeDashboardSamples(action) {
  if (action === "add") await post("/api/sample-data");
  else await del("/api/sample-data");
  await refreshOwnerChoices();
  await refreshAccounts();
  await refreshModernDashboard();
}

async function runDashboardAction(action) {
  switch (action.type) {
    case "navigate":
      goView(action.view);
      break;
    case "account":
      goView("accounts");
      await openAccountDetail(`account:${action.id}`);
      break;
    case "update-balance": {
      const version = ownerScopeVersion;
      const { record } = await api(
        `/api/account-detail/account/${encodeURIComponent(action.id)}`,
      );
      if (version === ownerScopeVersion)
        openAccountEditor(record, { updateBalance: true });
      break;
    }
    case "statement":
      goView("bills", { id: action.id, date: action.statementDate });
      break;
    case "bill": {
      const version = ownerScopeVersion;
      const { items } = await api("/api/bills");
      if (version !== ownerScopeVersion) return;
      const bill = items.find(({ id }) => id === action.id);
      if (!bill) throw new Error("This bill is no longer available.");
      goView("bills");
      await billsLifecycle.edit(bill);
      break;
    }
    case "transaction": {
      const version = ownerScopeVersion;
      const { transaction } = await api(
        `/api/transactions/${encodeURIComponent(action.id)}`,
      );
      if (version !== ownerScopeVersion) return;
      goView("transactions");
      openTransactionDetail(transaction);
      break;
    }
    case "expense":
      await expenseLifecycle.open();
      break;
    case "review":
      goView("transactions");
      $("txReview").value = "needs-review";
      await loadTransactions();
      break;
    case "category":
      await entityLifecycle.open("category-group", action.label, "", false, {
        from: action.from,
        to: action.to,
      });
      break;
    case "goal":
      goView("goals");
      await savingsLifecycle.enter(action.goal.id);
      break;
  }
}
