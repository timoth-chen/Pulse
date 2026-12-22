import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  lazy,
  memo,
  type ReactNode,
  Suspense,
  useCallback,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Empty } from "../../components/financial/display";
import { today } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import { DashboardHeader } from "./header";
import { widgetSections } from "./layout/widgets";
import { initialReporting, resetReporting } from "./reporting/dates";
import { useDashboardQueries } from "./reporting/queries";
import type {
  Action,
  Layout,
  NetWorthAttribution,
  Reporting,
  WidgetId,
  WidgetWidths,
} from "./types";
import { Attention } from "./widgets/attention";
import { ForecastSlot } from "./widgets/cash-outlook-slot";
import { HomeWidget } from "./widgets/household";
import { WorthAttribution } from "./widgets/net-worth-attribution";
import { ReportWidget } from "./widgets/reports";
import { Panel } from "./widgets/widget-ui";
import "@fontsource-variable/inter/wght.css";
import "./theme.css";

type DashboardProps = {
  owner: string;
  profile: string;
  layout: Layout;
  defaults: Layout;
  widgetWidths: WidgetWidths;
  forecast: HTMLElement;
  layoutEditRequest: number;
  act: (action: Action) => Promise<void>;
  saveLayout: (value: Layout, scope: string) => Promise<void>;
  sample: (action: "add" | "remove") => Promise<void>;
};

const LayoutEditor = lazy(() => import("./layout/editor"));
const homeWidgets = new Set<WidgetId>([
  "activity",
  "bills",
  "investments",
  "savings",
]);
const StableReport = memo(ReportWidget);
const StableHome = memo(HomeWidget);

function Dashboard({
  owner,
  profile,
  layout,
  defaults,
  widgetWidths,
  forecast,
  layoutEditRequest,
  act,
  saveLayout,
  sample,
}: DashboardProps) {
  const [reporting, setReporting] = useState(() =>
    layout.defaultPeriod
      ? resetReporting(layout.defaultPeriod)
      : initialReporting(owner),
  );
  const [dismissedLayoutRequest, setDismissedLayoutRequest] = useState(0);
  const [editing, setEditing] = useState(false);
  const [actionError, setActionError] = useState("");
  const [sampleBusy, setSampleBusy] = useState(false);
  const [grouping, setGrouping] = useState("auto");
  const [budgetMonth, setBudgetMonth] = useState("");
  const [worthPeriod, setWorthPeriod] = useState(layout.worthPeriod ?? "1m");
  const [worthAccount, setWorthAccount] = useState(layout.worthAccount ?? "");
  const { report, home } = useDashboardQueries(profile, owner, reporting, {
    grouping,
    budgetMonth: budgetMonth || today().slice(0, 7),
    worthPeriod,
    worthAccount,
  });
  const run = useCallback(
    (action: Action) => {
      setActionError("");
      void act(action).catch((error: Error) => setActionError(error.message));
    },
    [act],
  );

  function changeReporting(next: Reporting) {
    setReporting(next);
    try {
      localStorage.setItem(`pulse-dashboard-period:${owner}`, next.preset);
    } catch {
      /* Storage may be unavailable in private browsing. */
    }
  }

  async function changeSample(action: "add" | "remove") {
    setSampleBusy(true);
    setActionError("");
    try {
      await sample(action);
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "Sample data could not be changed.",
      );
    } finally {
      setSampleBusy(false);
    }
  }

  const sampleControls = (
    <div className="tw:flex tw:flex-wrap tw:gap-2 tw:pt-2">
      <Button disabled={sampleBusy} onClick={() => changeSample("add")}>
        Load sample data
      </Button>
      <Button
        variant="outline"
        disabled={sampleBusy}
        onClick={() => changeSample("remove")}
      >
        Remove sample data
      </Button>
    </div>
  );
  const dataEmpty =
    !!home.data &&
    !!report.data &&
    home.data.accountCount === 0 &&
    !report.data.count;
  const review = report.data?.attention.statementReviews ?? [];
  function renderWidget(id: WidgetId) {
    const hidden = layout.hidden.includes(id);
    if (hidden && id !== "funds") return null;
    const compact = layout.views[id] === "compact";
    let widget: ReactNode;
    if (id === "funds") widget = <ForecastSlot surface={forecast} />;
    else if (id === "attention")
      widget = report.data && (
        <Attention
          key={JSON.stringify([profile, owner])}
          report={report.data}
          profile={profile}
          owner={owner}
          run={run}
        />
      );
    else if (id === "recap")
      widget = (
        <Panel id="recap">
          <Empty>
            Import a bank CSV, add transactions or explore a sample household.
          </Empty>
          {sampleControls}
        </Panel>
      );
    else if (homeWidgets.has(id))
      widget = home.data && (
        <StableHome
          id={id}
          home={home.data}
          compact={compact}
          run={run}
          profile={profile}
          owner={owner}
        />
      );
    else
      widget = report.data && (
        <StableReport
          id={id}
          report={report.data}
          compact={compact}
          run={run}
          grouping={grouping}
          setGrouping={setGrouping}
          setBudgetMonth={setBudgetMonth}
          setWorthPeriod={setWorthPeriod}
          setWorthAccount={setWorthAccount}
        />
      );
    return (
      widget && (
        <div
          key={id}
          id={id === "funds" ? "dashboard-cash-outlook" : undefined}
          data-widget={id}
          data-width={
            layout.sizes[id] ??
            (widgetWidths[id].length === 1 ? widgetWidths[id][0] : undefined)
          }
          data-compact={compact}
          hidden={hidden}
        >
          {widget}
        </div>
      )
    );
  }

  return (
    <div className="pulse-dashboard-ui pulse-dashboard">
      <DashboardHeader
        reporting={reporting}
        report={report.data}
        changeReporting={changeReporting}
        showCashShortcut={!layout.hidden.includes("funds")}
        onCustomize={() => setEditing(true)}
        run={run}
      />
      {actionError && (
        <p role="alert" className="pulse-status tw:text-negative">
          {actionError}
        </p>
      )}
      {report.isError && (
        <div role="alert" className="pulse-status">
          <span>
            {report.data
              ? "Reporting figures may be out of date."
              : "Couldn’t load reporting figures."}{" "}
            {report.error.message}
          </span>
          <Button variant="outline" onClick={() => report.refetch()}>
            Retry figures
          </Button>
        </div>
      )}
      {home.isError && (
        <div role="alert" className="pulse-status">
          <span>
            {home.data
              ? "Household summaries may be out of date."
              : "Couldn’t load household summaries."}{" "}
            {home.error.message}
          </span>
          <Button variant="outline" onClick={() => home.refetch()}>
            Retry summaries
          </Button>
        </div>
      )}
      {(report.isPending || home.isPending) && (
        <p role="status" className="pulse-status">
          Loading dashboard figures…
        </p>
      )}
      {layout.hidden.includes("attention") && review.length > 0 && (
        <div className="pulse-status">
          <span>
            <strong>
              {review.length} bill{" "}
              {review.length === 1 ? "statement" : "statements"} to review
            </strong>{" "}
            · {review.map(({ name }) => name).join(", ")}
          </span>
          <Button
            variant="outline"
            onClick={() => run({ type: "navigate", view: "bills" })}
          >
            Review bills
          </Button>
        </div>
      )}
      {dataEmpty && layout.hidden.includes("recap") && (
        <div className="pulse-status">
          <div>
            <strong>No financial data yet</strong>
            <p className="tw:text-sm tw:text-subtle">
              Import transactions or load a sample household.
            </p>
            {sampleControls}
          </div>
          <Button
            variant="outline"
            onClick={() => run({ type: "navigate", view: "import" })}
          >
            Import transactions
          </Button>
        </div>
      )}
      <div className="pulse-dashboard-layout">
        <div className="pulse-widget-grid tw:items-start">
          {widgetSections(layout).map(({ name, widgets }) =>
            name ? (
              <div
                className={`pulse-widget-composition tw:items-start ${name === "overview" ? "tw:@min-[46rem]/dashboard-layout:grid! tw:@min-[46rem]/dashboard-layout:col-span-full! tw:@min-[46rem]/dashboard-layout:grid-cols-2! tw:@min-[46rem]/dashboard-layout:grid-rows-[auto_1fr] tw:@min-[46rem]/dashboard-layout:gap-4 tw:@min-[46rem]/dashboard-layout:[&>[data-widget]]:col-auto! tw:@min-[46rem]/dashboard-layout:[&>[data-widget=networth]]:col-start-2! tw:@min-[46rem]/dashboard-layout:[&>[data-widget=networth]]:row-span-2 tw:@min-[46rem]/dashboard-layout:[&>[data-widget=overview]]:row-start-1 tw:@min-[46rem]/dashboard-layout:[&>[data-widget=attention]]:row-start-2" : ""}`}
                data-composition={name}
                key={name}
              >
                {widgets.map(renderWidget)}
              </div>
            ) : (
              renderWidget(widgets[0])
            ),
          )}
        </div>
      </div>
      {(editing || layoutEditRequest > dismissedLayoutRequest) && (
        <Suspense fallback={<p role="status">Loading layout editor…</p>}>
          <LayoutEditor
            layout={layout}
            defaults={defaults}
            widths={widgetWidths}
            accountOptions={report.data?.netWorthSummary.accountOptions ?? []}
            save={async (value) => {
              await saveLayout(value, owner);
              if (value.defaultPeriod !== layout.defaultPeriod)
                setReporting(resetReporting(value.defaultPeriod ?? "month"));
              if (value.worthPeriod !== layout.worthPeriod)
                setWorthPeriod(value.worthPeriod ?? "1m");
              if (value.worthAccount !== layout.worthAccount)
                setWorthAccount(value.worthAccount ?? "");
            }}
            onClose={() => {
              setEditing(false);
              setDismissedLayoutRequest(layoutEditRequest);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}

export function mountDashboard(element: HTMLElement) {
  const root = createRoot(element);
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: 30_000, refetchOnWindowFocus: false },
    },
  });
  return {
    render(props: DashboardProps, immediate = false) {
      const render = () =>
        root.render(
          <QueryClientProvider client={queryClient}>
            <Dashboard
              key={JSON.stringify([props.profile, props.owner])}
              {...props}
            />
          </QueryClientProvider>,
        );
      if (immediate) flushSync(render);
      else render();
    },
    refresh: (profile: string, owner: string) =>
      queryClient.invalidateQueries({
        queryKey: ["dashboard", profile, owner],
      }),
    invalidateFinancialReports: (profile: string) =>
      queryClient.invalidateQueries({ queryKey: ["dashboard", profile] }),
  };
}

export function mountWorthAttribution(element: HTMLElement) {
  const root = createRoot(element);
  return (result: NetWorthAttribution | null) =>
    root.render(
      result && (
        <div className="pulse-dashboard-ui">
          <WorthAttribution result={result} />
        </div>
      ),
    );
}
