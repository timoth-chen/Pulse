import { Tabs } from "@base-ui/react/tabs";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { buttonVariants } from "../../components/ui/button";

export function mountBalanceTabs(
  host: HTMLElement,
  showHistory: (shown: boolean) => void,
) {
  const root = createRoot(host);
  const tab = `${buttonVariants({ size: "compact", variant: "ghost" })} tw:data-active:bg-quiet! tw:data-active:text-primary`;
  flushSync(() =>
    root.render(
      <Tabs.Root
        defaultValue="overview"
        onValueChange={(value) => showHistory(value === "history")}
      >
        <Tabs.List
          aria-label="Accounts overview or history"
          className="tw:mt-5 tw:flex tw:gap-1 tw:border-b tw:border-line tw:max-[700px]:mt-4"
        >
          <Tabs.Tab value="overview" className={tab}>
            Overview
          </Tabs.Tab>
          <Tabs.Tab value="history" className={tab}>
            History
          </Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="overview" keepMounted>
          <div id="accountsChartMetrics" className="chart-metrics">
            <div>
              <span>Total assets</span>
              <strong id="accountsAssets" />
            </div>
            <div>
              <span>Total liabilities</span>
              <strong id="accountsLiabilities" />
            </div>
            <div>
              <span>Debt / assets</span>
              <strong id="accountsDebtRatio" />
            </div>
          </div>
          <div id="accountsChart" className="account-chart-host" />
          <p id="accountsChartHelp" className="chart-caption" />
        </Tabs.Panel>
        <Tabs.Panel value="history" keepMounted>
          <div id="accountsHistoryPanel" className="history-panel" />
        </Tabs.Panel>
      </Tabs.Root>,
    ),
  );
}
