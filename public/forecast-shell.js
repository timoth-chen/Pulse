let forecastShellModule;
let forecastViews;
let forecastScopeGeneration = 0;
let forecastRefreshTask;

async function showCashForecast(mode, force) {
  if (!signedInUser) return;
  const generation = forecastScopeGeneration;
  const context = {
    profile: signedInUser.id,
    owner: selectedOwner,
    label: ownerScopeLabel(),
    defaultOwner: signedInUser.name,
    people: scopeOwners.filter(({ value }) => value && !value.startsWith("__")).map(({ label }) => label),
    openDedicated: () => goView("funds"),
  };
  forecastShellModule ||= import("/dashboard-assets/forecast.js").catch((error) => {
    forecastShellModule = null;
    throw error;
  });
  const { mountForecast } = await forecastShellModule;
  if (generation !== forecastScopeGeneration) return;
  forecastViews ||= mountForecast($("pulse-outlook"), $("pulse-forecast"));
  return forecastViews.refresh(context, mode, force);
}

function clearFundsScope() {
  forecastScopeGeneration++;
  forecastViews?.clear();
}

function loadDashboardForecast(force) {
  if (activePulseView === "dashboard") return showCashForecast("dashboard", force);
}

function refreshFundsForecast(force) {
  if (activePulseView === "funds") return showCashForecast("dedicated", force);
}

function refreshVisibleCashForecast() {
  return Promise.all([loadDashboardForecast(true), refreshFundsForecast(true)]);
}

document.addEventListener("pulse:financial-records-changed", () => {
  clearTimeout(forecastRefreshTask);
  forecastRefreshTask = setTimeout(() => { void refreshVisibleCashForecast().catch(console.error); }, 0);
});
window.addEventListener("focus", () => forecastViews?.rollDay());
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) forecastViews?.rollDay();
});
setInterval(() => forecastViews?.rollDay(), 30_000);
