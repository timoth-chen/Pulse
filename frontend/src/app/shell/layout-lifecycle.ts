import {
  dashboardDefaults,
  defaults,
  type Layout,
  normalize,
  sidebar,
  widths,
} from "../../../../shared/layout-preferences.mjs";
import type { SidebarOrder } from "./sidebar";

export type LayoutPreferences = {
  layout: unknown;
  dashboardScopes?: Record<string, Layout>;
  hasLegacyDashboard?: boolean;
};

export function createLayoutLifecycle(
  write: (path: string, values: unknown) => Promise<LayoutPreferences>,
  changed: () => void,
) {
  let layout = defaults();
  let dashboardScopes: Record<string, Layout> = {};
  let hasLegacyDashboard = false;

  function apply(preferences: LayoutPreferences) {
    const next = normalize(preferences.layout);
    dashboardScopes = preferences.dashboardScopes || {};
    hasLegacyDashboard = Boolean(preferences.hasLegacyDashboard);
    layout = next;
    changed();
  }

  return {
    apply,
    sidebar: () => layout.sidebar,
    sidebarLinks: sidebar,
    dashboard(owner: string) {
      const recommended = dashboardDefaults(owner);
      return {
        layout: Object.hasOwn(dashboardScopes, owner)
          ? dashboardScopes[owner]
          : hasLegacyDashboard
            ? layout.dashboard
            : recommended,
        defaults: recommended,
        widgetWidths: widths,
      };
    },
    async saveDashboard(dashboard: Layout, owner: string) {
      apply(
        await write("/api/preferences/layout", {
          section: "dashboard",
          owner,
          layout: { dashboard },
        }),
      );
    },
    async saveSidebar(sidebar: SidebarOrder) {
      apply(
        await write("/api/preferences/layout", {
          section: "sidebar",
          layout: { sidebar },
        }),
      );
    },
  };
}
