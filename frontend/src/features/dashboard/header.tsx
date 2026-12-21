import {
  CalendarDays,
  ChevronDown,
  Ellipsis,
  Plus,
  SlidersHorizontal,
} from "lucide-react";
import { createPortal } from "react-dom";
import { Button } from "../../components/ui/button";
import { Menu, MenuPopup, menuItemClass } from "../../components/ui/menu";
import { ReportingControl } from "./reporting/date-control";
import type { DashboardReport, Reporting } from "./types";
import type { Run } from "./widgets/widget-ui";

export function DashboardHeader({
  reporting,
  report,
  changeReporting,
  showCashShortcut,
  onCustomize,
  run,
}: {
  reporting: Reporting;
  report?: DashboardReport;
  changeReporting: (value: Reporting) => void;
  showCashShortcut: boolean;
  onCustomize: () => void;
  run: Run;
}) {
  const reportingHost = document.getElementById("dashboardReportingAction");
  const actionsHost = document.getElementById("dashboardHeaderActions");
  return (
    <>
      {reportingHost &&
        createPortal(
          <>
            <ReportingControl
              reporting={reporting}
              report={report}
              onChange={changeReporting}
            />
            {showCashShortcut && (
              <a
                href="#dashboard-cash-outlook"
                className="tw:hidden tw:h-control tw:items-center tw:gap-1 tw:text-sm tw:text-link tw:max-[640px]:inline-flex"
              >
                Cash Outlook <ChevronDown aria-hidden className="tw:size-4" />
              </a>
            )}
          </>,
          reportingHost,
        )}
      {actionsHost &&
        createPortal(
          <>
            <div className="pulse-dashboard-direct-actions">
              <Button
                variant="ghost"
                onClick={() => run({ type: "navigate", view: "calendar" })}
              >
                <CalendarDays aria-hidden /> Calendar
              </Button>
              <Button variant="outline" onClick={onCustomize}>
                <SlidersHorizontal aria-hidden /> Customize
              </Button>
            </div>
            <div className="pulse-dashboard-overflow">
              <Menu.Root modal={false}>
                <Menu.Trigger
                  render={<Button variant="outline" size="icon" />}
                  aria-label="Dashboard actions"
                  title="Dashboard actions"
                >
                  <Ellipsis aria-hidden />
                </Menu.Trigger>
                <MenuPopup>
                  <Menu.Item
                    className={menuItemClass}
                    onClick={() => run({ type: "navigate", view: "calendar" })}
                  >
                    <CalendarDays aria-hidden /> Calendar
                  </Menu.Item>
                  <Menu.Item className={menuItemClass} onClick={onCustomize}>
                    <SlidersHorizontal aria-hidden /> Customize
                  </Menu.Item>
                </MenuPopup>
              </Menu.Root>
            </div>
            <Button
              className="pulse-dashboard-expense"
              onClick={() => run({ type: "expense" })}
              aria-label="Log an expense"
              title="Log an expense"
            >
              <Plus aria-hidden /> <span>Expense</span>
            </Button>
          </>,
          actionsHost,
        )}
    </>
  );
}
