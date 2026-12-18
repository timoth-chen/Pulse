let personalLayout = PulseLayout.defaults();

let dashboardScopes = {};
let legacyDashboardConfigured = false;

function applyPersonalLayout(layout, preferences = {}) {
  dashboardScopes = preferences.dashboardScopes || {};
  legacyDashboardConfigured = !!preferences.hasLegacyDashboard;
  personalLayout = PulseLayout.normalize(layout);
  if (typeof renderApplicationShell === "function") renderApplicationShell();
  if (typeof renderModernDashboard === "function") renderModernDashboard();
}
