import "./header.css";
import { Menu as MenuIcon, ReceiptText } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";
import {
  ProfileSelector,
  type ProfileSelectorProps,
} from "../profile-selector";
import { useHeader } from "./header";
import {
  type Link,
  NavigationLink,
  type SidebarOrder,
  ThemeButtons,
} from "./sidebar";

const SidebarEditor = lazy(() => import("./sidebar-editor"));
const narrowSidebar = "(max-width: 900px)";

type ShellProps = {
  signedIn: boolean;
  active: string;
  accountDetail: boolean;
  showAccountControls: (visible: boolean) => void;
  links: Link[];
  layout: SidebarOrder;
  profile: ProfileSelectorProps;
  editRequest: number;
  navigate: (id: string) => void;
  openExpense: () => void;
  saveSidebar: (layout: SidebarOrder) => Promise<void>;
};

function useSidebar() {
  const [open, setOpen] = useState(false);
  const [mobile, setMobile] = useState(() => matchMedia(narrowSidebar).matches);
  const [pinned, setPinned] = useState(() => {
    try {
      return (
        localStorage.getItem("pulse-sidebar-mode-version") === "2" &&
        localStorage.getItem("pulse-sidebar") === "pinned"
      );
    } catch {
      return false;
    }
  });
  useEffect(() => {
    document.body.classList.toggle("sidebar-open", open);
    document.body.classList.toggle("sidebar-pinned", pinned);
    const nav = document.getElementById("mainNavigation");
    if (nav)
      nav.inert =
        (mobile && !open) ||
        !!document
          .getElementById("appView")
          ?.classList.contains("scope-loading");
  }, [open, pinned, mobile]);
  useEffect(() => {
    const media = matchMedia(narrowSidebar);
    const nav = document.getElementById("mainNavigation");
    const edge = document.getElementById("sidebarHoverEdge");
    const backdrop = document.getElementById("sidebarBackdrop");
    const sync = (event: MediaQueryListEvent) => {
      setOpen(false);
      setMobile(event.matches);
    };
    const hover = () => {
      if (!media.matches && !pinned) setOpen(true);
    };
    const leave = () => {
      if (!media.matches && !pinned && !nav?.contains(document.activeElement))
        setOpen(false);
    };
    const close = () => {
      setOpen(false);
      document.getElementById("toggleSidebar")?.focus({ preventScroll: true });
    };
    const onEscape = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        open &&
        !event.defaultPrevented &&
        !document.querySelector("dialog[open], [data-slot='dialog-content']")
      )
        close();
    };
    media.addEventListener("change", sync);
    edge?.addEventListener("mouseenter", hover);
    nav?.addEventListener("mouseenter", hover);
    nav?.addEventListener("mouseleave", leave);
    backdrop?.addEventListener("click", close);
    document.addEventListener("keydown", onEscape);
    return () => {
      media.removeEventListener("change", sync);
      edge?.removeEventListener("mouseenter", hover);
      nav?.removeEventListener("mouseenter", hover);
      nav?.removeEventListener("mouseleave", leave);
      backdrop?.removeEventListener("click", close);
      document.removeEventListener("keydown", onEscape);
    };
  }, [open, pinned]);
  return {
    expanded: mobile ? open : pinned || open,
    close: () => {
      if (mobile || !pinned) setOpen(false);
    },
    toggle: () => {
      if (mobile) {
        setOpen(!open);
        return;
      }
      setPinned(!pinned);
      setOpen(false);
      try {
        localStorage.setItem("pulse-sidebar", pinned ? "auto" : "pinned");
        localStorage.setItem("pulse-sidebar-mode-version", "2");
      } catch {
        /* Private browsing may disable storage. */
      }
    },
  };
}

function Shell({
  signedIn,
  active,
  accountDetail,
  showAccountControls,
  links,
  layout,
  profile,
  editRequest,
  navigate,
  openExpense,
  saveSidebar,
}: ShellProps) {
  const sidebar = useSidebar();
  useHeader({
    signedIn,
    active,
    detail: accountDetail,
    showAccountControls,
    navigate,
  });
  const [editing, setEditing] = useState(false);
  const [dismissedEdit, setDismissedEdit] = useState(0);
  const route = links.find((link) => link.id === active);
  const navigateFromSidebar = (id: string) => {
    navigate(id);
    sidebar.close();
  };
  const portal = (id: string, content: React.ReactNode) =>
    createPortal(content, document.getElementById(id) as HTMLElement, id);
  const settings = links.find((link) => link.id === "settings");
  return (
    <>
      {portal(
        signedIn ? "shellSidebarTheme" : "signInTheme",
        <ThemeButtons
          onCustomize={signedIn ? () => setEditing(true) : undefined}
        />,
      )}
      {signedIn && (
        <>
          {portal(
            "shellToggle",
            <Button
              variant="ghost"
              size="icon"
              id="toggleSidebar"
              className="sidebar-toggle"
              aria-controls="mainNavigation"
              aria-expanded={sidebar.expanded}
              aria-label={
                sidebar.expanded ? "Close navigation" : "Show navigation"
              }
              onClick={sidebar.toggle}
            >
              <MenuIcon aria-hidden />
            </Button>,
          )}
          {portal(
            "globalActivity",
            !accountDetail && ["transactions", "funds"].includes(active) && (
              <Button
                id="addActivity"
                aria-label="Add transaction"
                onClick={openExpense}
              >
                Add
              </Button>
            ),
          )}
          {portal(
            "quickExpenseHost",
            ![
              "dashboard",
              "transactions",
              "funds",
              "settings",
              "import",
              "investments",
            ].includes(active) && (
              <Button
                id="quickExpense"
                variant="outline"
                size="icon"
                aria-label="Log an expense"
                title="Log an expense"
                onClick={openExpense}
              >
                <ReceiptText aria-hidden />
              </Button>
            ),
          )}
          {portal(
            "shellTitle",
            <>
              <h2 id="pageTitle">
                {active === "dashboard" ? "Overview" : route?.label}
              </h2>
              <p id="pageSubtitle" className="muted">
                {active === "dashboard"
                  ? "Accounts, spending and investments"
                  : ""}
              </p>
            </>,
          )}
          {portal(
            "shellNavLinks",
            layout.order.map((id) => {
              const item = links.find((link) => link.id === id);
              return (
                item && (
                  <NavigationLink
                    key={id}
                    item={item}
                    active={active === id}
                    hidden={layout.hidden.includes(id)}
                    navigate={navigateFromSidebar}
                  />
                )
              );
            }),
          )}
          {settings &&
            portal(
              "shellSettings",
              <NavigationLink
                item={settings}
                active={active === "settings"}
                navigate={navigateFromSidebar}
              />,
            )}
          {portal("ownerSwitcher", <ProfileSelector {...profile} />)}
          {(editing || editRequest > dismissedEdit) && (
            <Suspense fallback={null}>
              <SidebarEditor
                links={links.filter(({ id }) => layout.order.includes(id))}
                layout={layout}
                save={saveSidebar}
                close={() => {
                  setEditing(false);
                  setDismissedEdit(editRequest);
                }}
              />
            </Suspense>
          )}
        </>
      )}
    </>
  );
}

export function mountApplicationShell(element: HTMLElement) {
  const root = createRoot(element);
  return (props: ShellProps) =>
    flushSync(() => root.render(<Shell {...props} />));
}

export { createBillsLifecycle } from "../../features/bills/lifecycle";
export { createBudgetLifecycle } from "../../features/budget/lifecycle";
export { createCalendarLifecycle } from "../../features/calendar/lifecycle";
export { createForecastLifecycle } from "../../features/cash-forecast/lifecycle";
export { createDashboardLifecycle } from "../../features/dashboard/lifecycle";
export { createAnalysisLifecycle } from "../../features/financial-tools/analysis-lifecycle";
export { createToolsLifecycle } from "../../features/financial-tools/lifecycle";
export { createSavingsForecastLifecycle } from "../../features/financial-tools/savings-forecast-lifecycle";
export { createUploadHistoryLifecycle } from "../../features/imports/history-lifecycle";
export { createImportReviewLifecycle } from "../../features/imports/review-lifecycle";
export { createPayrollLifecycle } from "../../features/payroll/lifecycle";
export { createEntityInsightLifecycle } from "../../features/reporting/entity-lifecycle";
export { createReportingLifecycle } from "../../features/reporting/lifecycle";
export { createTaxDocumentLifecycle } from "../../features/reporting/tax-document-lifecycle";
export { createSavingsLifecycle } from "../../features/savings/lifecycle";
export { createSettingsLifecycle } from "../../features/settings/lifecycle";
export { createExpenseLifecycle } from "../../features/transactions/expense-lifecycle";
export { createTransactionLifecycle } from "../../features/transactions/lifecycle";
export { createRuleLifecycle } from "../../features/transactions/rule-lifecycle";
export { createTransactionToolsLifecycle } from "../../features/transactions/tool-lifecycle";
export { createLayoutLifecycle } from "./layout-lifecycle";
export { createOwnerLifecycle } from "./owner-lifecycle";
export { createRouteController } from "./route-controller";
export {
  accountPath,
  pagePaths,
  resolveRoute,
  transactionPath,
} from "./routes";
