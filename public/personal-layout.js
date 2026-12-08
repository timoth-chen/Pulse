let personalLayout = PulseLayout.defaults();

function applyPersonalLayout(layout) {
  personalLayout = PulseLayout.normalize(layout);
  if (typeof renderApplicationShell === "function") renderApplicationShell();
  if (typeof renderModernDashboard === "function") renderModernDashboard();
}

const settingsCustomize = document.createElement("div");
settingsCustomize.className = "item";
settingsCustomize.innerHTML = '<strong>Dashboard & sidebar</strong><p class="muted">Choose which items to show and how to arrange them.</p><div class="toolbar-actions"><button data-settings-sidebar>Customize sidebar</button><button data-settings-dashboard>Customize dashboard</button></div>';
$("view-settings").querySelector(".card").append(settingsCustomize);
settingsCustomize.querySelector("[data-settings-sidebar]").onclick = () => requestSidebarEditor();
settingsCustomize.querySelector("[data-settings-dashboard]").onclick = () => window.openModernDashboardLayout();
