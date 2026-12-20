import type { Layout, WidgetWidths } from "../../features/dashboard/types";
import type { SidebarOrder } from "./sidebar";

type PersonalLayout = { sidebar: SidebarOrder; dashboard: Layout };
export type LayoutPreferences = {
  layout: unknown;
  dashboardScopes?: Record<string, Layout>;
  hasLegacyDashboard?: boolean;
};
type LayoutModel = {
  defaults: () => PersonalLayout;
  normalize: (layout: unknown) => PersonalLayout;
  dashboardDefaults: (owner: string) => Layout;
  widths: WidgetWidths;
};

export function createLayoutLifecycle(
  model: LayoutModel,
  write: (path: string, values: unknown) => Promise<LayoutPreferences>,
  changed: () => void,
) {
  let layout = model.defaults();
  let dashboardScopes: Record<string, Layout> = {};
  let hasLegacyDashboard = false;

  function apply(preferences: LayoutPreferences) {
    const next = model.normalize(preferences.layout);
    dashboardScopes = preferences.dashboardScopes || {};
    hasLegacyDashboard = Boolean(preferences.hasLegacyDashboard);
    layout = next;
    changed();
  }

  return {
    apply,
    sidebar: () => layout.sidebar,
    dashboard(owner: string) {
      const defaults = model.dashboardDefaults(owner);
      return {
        layout: Object.hasOwn(dashboardScopes, owner)
          ? dashboardScopes[owner]
          : hasLegacyDashboard
            ? layout.dashboard
            : defaults,
        defaults,
        widgetWidths: model.widths,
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
