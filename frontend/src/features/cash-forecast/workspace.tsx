import { QueryClientProvider } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { Component, type ReactNode, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { FinancialDate } from "../../components/financial/financial-date";
import { today } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import {
  cancelForecastRequests,
  forecastQueryClient,
  loadForecastSetup,
  requestForecast,
  saveForecastSetup,
  updatePayrollOccurrence,
} from "./api";
import { PurchasePanel } from "./purchases";
import { ForecastResult } from "./result";
import { ForecastSetup } from "./setup";
import type { Forecast, ForecastAccount, Purchase, Setup } from "./types";

type Mode = "dashboard" | "dedicated";
type Context = {
  profile: string;
  owner: string;
  label: string;
  defaultOwner: string;
  people: string[];
  openDedicated: () => void;
  editBill: (id: string) => Promise<void>;
};

const periods = [
  ["7", "Next 7 days"],
  ["14", "Next 14 days"],
  ["30", "Next 30 days"],
  ["60", "Next 60 days"],
  ["90", "Next 90 days"],
  ["120", "Next 120 days"],
  ["180", "Next 180 days"],
  ["365", "Next year"],
  ["custom", "Custom end date"],
];

function endAfter(days: number) {
  return new Date(Date.parse(today()) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
}
function storedPeriod() {
  try {
    const value = localStorage.getItem("pulse-cash-outlook-period");
    return periods.some(([id]) => value === id && id !== "custom")
      ? value || "60"
      : "60";
  } catch {
    return "60";
  }
}
function errorText(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Unable to refresh the forecast";
}

type ViewProps = {
  mode: Mode;
  data: Context;
  accounts: ForecastAccount[];
  setup: Setup | null;
  ready: boolean;
  pending: boolean;
  result?: Forecast;
  compare: boolean;
  message: string;
  error: string;
  period: string;
  end: string;
  purchases: Purchase[];
  changePeriod: (period: string, end: string) => void;
  changePurchases: (purchases: Purchase[]) => void;
  save: (setup: Setup) => Promise<void>;
  refresh: () => void;
  updatePayroll: (date: string, skip: boolean) => Promise<void>;
};

function ForecastSurface(props: ViewProps) {
  const {
    mode,
    data,
    accounts,
    setup,
    ready,
    pending,
    result,
    compare,
    message,
    error,
    period,
    end,
    purchases,
    changePeriod,
    changePurchases,
    save,
    refresh,
    updatePayroll,
  } = props;
  const [editing, setEditing] = useState(false);
  const dedicated = mode === "dedicated";
  const funding = accounts.filter(
    (account) =>
      account.id === setup?.accountId ||
      (account.type === "credit" &&
        account.payFromAccountId === setup?.accountId),
  );
  const ordered = [...funding].sort(
    (a, b) => Number(b.type === "checking") - Number(a.type === "checking"),
  );
  return (
    <div className="pulse-dashboard-ui">
      <div className="widget-head cash-forecast-heading">
        <div>
          {!dedicated && <h3>Cash Outlook</h3>}
          <p className="tw:text-sm tw:text-subtle">
            Projected chequing balance
          </p>
        </div>
        <div className="dashboard-funds-header-actions">
          <div className="dashboard-funds-period">
            <select
              id={dedicated ? "fcForecastDays" : "dashboardFundsDays"}
              aria-label="Forecast duration"
              value={period}
              disabled={!setup}
              onChange={(event) => changePeriod(event.target.value, end)}
            >
              {periods.map(([id, label]) => (
                <option value={id} key={id}>
                  {label}
                </option>
              ))}
            </select>
            {period === "custom" && (
              <FinancialDate
                label="Forecast ends"
                id={dedicated ? "fcForecastEnd" : "dashboardFundsEnd"}
                value={end}
                min={endAfter(7)}
                max={endAfter(365)}
                onChange={(date) => changePeriod("custom", date)}
              />
            )}
          </div>
          <Button
            id={dedicated ? "fcBaselineBtn" : "dashboardFundsRefresh"}
            variant="ghost"
            size="icon"
            aria-label="Refresh forecast"
            title="Refresh forecast"
            disabled={!setup || pending}
            onClick={refresh}
          >
            <RefreshCw aria-hidden />
          </Button>
          <Button
            id={dedicated ? "fcOpenSetup" : "dashboardFundsAdvanced"}
            variant="ghost"
            onClick={dedicated ? () => setEditing(true) : data.openDedicated}
          >
            Advanced setup
          </Button>
        </div>
      </div>
      <div
        id={dedicated ? "fcQuickResults" : "dashboardFundsResults"}
        className={`tw:min-w-0 ${pending && result ? "is-stale" : ""}`}
        aria-busy={pending || undefined}
      >
        {result && (
          <ForecastResult
            result={result}
            compare={compare}
            advanced={dedicated}
            scopeLabel={data.label}
            updatePayroll={updatePayroll}
            editBill={data.editBill}
          />
        )}
        {ready &&
          !setup &&
          (dedicated ? (
            <section className="funds-setup-required">
              <h4>Complete the cash-flow setup</h4>
              <p>Choose a chequing account and pay source in Advanced setup.</p>
            </section>
          ) : (
            <p>Complete Advanced setup to see your forecast.</p>
          ))}
      </div>
      <p
        id={dedicated ? "fcQuickStatus" : "quickCheckMsg"}
        role="status"
        className="tw:text-sm tw:text-subtle"
      >
        {message}
      </p>
      {error && (
        <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
          <p role="alert" className="tw:text-negative">
            {error}
          </p>
          <Button variant="outline" onClick={refresh}>
            Retry forecast
          </Button>
        </div>
      )}
      <PurchasePanel
        accounts={ordered}
        preferred={
          setup?.payWith === "credit"
            ? setup.cardId || ""
            : setup?.accountId || ""
        }
        disabled={!ready || !setup}
        purchases={purchases}
        result={pending ? undefined : result}
        advance={dedicated}
        change={changePurchases}
      />
      {editing && (
        <ForecastSetup
          initial={setup}
          accounts={accounts}
          people={data.people}
          defaultOwner={data.defaultOwner}
          owner={data.owner}
          save={save}
          close={() => setEditing(false)}
        />
      )}
    </div>
  );
}

class ForecastBoundary extends Component<
  { children: ReactNode; retry: () => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section className="pulse-dashboard-ui" aria-label="Cash forecast status">
        <h3>Cash forecast</h3>
        <p role="alert">The projection could not be displayed.</p>
        <Button
          variant="outline"
          onClick={() => {
            this.setState({ failed: false });
            this.props.retry();
          }}
        >
          Retry forecast
        </Button>
      </section>
    );
  }
}

export function mountForecast(outlook: HTMLElement, full: HTMLElement) {
  const roots = { dashboard: createRoot(outlook), dedicated: createRoot(full) };
  let context: Context | undefined;
  let accounts: ForecastAccount[] = [];
  let setup: Setup | null = null;
  let result: Forecast | undefined;
  let purchases: Purchase[] = [];
  let pendingDownPayment:
    | import("../savings/workspace").DownPaymentPreview
    | undefined;
  let period = storedPeriod(),
    end = endAfter(60);
  let mode: Mode = "dashboard";
  let ready = false,
    pending = false,
    compare = false;
  let error = "",
    message = "",
    revision = 0,
    contextGeneration = 0,
    financialRevision = 0;
  let activeRequest: Promise<void> | undefined;
  let latestDay = today();

  function draw() {
    const data = context;
    if (!data) return;
    flushSync(() => {
      for (const variant of ["dashboard", "dedicated"] as const)
        roots[variant].render(
          <QueryClientProvider client={forecastQueryClient}>
            <ForecastBoundary
              key={contextGeneration}
              retry={() => void refresh(data, mode, true)}
            >
              <ForecastSurface
                mode={variant}
                data={data}
                accounts={accounts}
                setup={setup}
                ready={ready}
                result={result}
                pending={pending}
                compare={compare}
                message={message}
                error={error}
                period={period}
                end={end}
                purchases={purchases}
                changePeriod={(value, date) => {
                  period = value;
                  if (value !== "custom")
                    try {
                      localStorage.setItem("pulse-cash-outlook-period", value);
                    } catch {
                      /* Private browsing may disable storage. */
                    }
                  end = date;
                  void project();
                }}
                changePurchases={(updated) => {
                  purchases = updated;
                  void project();
                }}
                save={saveSetup}
                refresh={() =>
                  void refresh(data, mode, true).catch(() => undefined)
                }
                updatePayroll={changePayroll}
              />
            </ForecastBoundary>
          </QueryClientProvider>,
        );
    });
  }

  async function project() {
    if (!context || !setup) {
      draw();
      return;
    }
    const version = ++revision;
    const date = today(),
      days =
        period === "custom"
          ? (Date.parse(end) - Date.parse(date)) / 86_400_000
          : Number(period);
    if (!Number.isInteger(days) || days < 7 || days > 365) {
      pending = false;
      error = "Choose a forecast between 7 and 365 days.";
      draw();
      return;
    }
    const last = endAfter(days);
    const included = purchases.filter(
      (row) =>
        row.date >= date &&
        row.date <= last &&
        accounts.some(({ id }) => id === row.purchaseAccountId),
    );
    pending = true;
    error = "";
    message = "Updating forecast…";
    draw();
    try {
      const next = await requestForecast(
        context.profile,
        context.owner,
        financialRevision,
        {
          date,
          purchaseDate: date,
          forecastFromToday: true,
          days,
          purchases: included.map(({ amount, date, purchaseAccountId }) => ({
            amount,
            date,
            purchaseAccountId,
          })),
        },
      );
      if (revision !== version) return;
      result = next;
      compare = included.length > 0;
      const inactive = purchases.length - included.length;
      message = inactive
        ? `${inactive} saved ${inactive === 1 ? "purchase is" : "purchases are"} outside this forecast or use an unavailable account.`
        : "";
    } catch (failure) {
      if (revision !== version) return;
      error = errorText(failure);
      message = "";
    } finally {
      if (revision === version) {
        pending = false;
        draw();
      }
    }
  }

  async function previewDownPayment(
    draft: import("../savings/workspace").DownPaymentPreview,
  ) {
    if (!context) return;
    const days = Math.round(
      (Date.parse(draft.date) - Date.parse(today())) / 86400000,
    );
    if (
      !Number.isInteger(days) ||
      days < 0 ||
      days > 365 ||
      !Number.isFinite(draft.amount) ||
      draft.amount <= 0
    ) {
      message = "Choose a down payment within the next 365 days.";
      draw();
      return;
    }
    if (!setup) {
      pendingDownPayment = draft;
      message = "Save your cash-flow setup to preview this down payment.";
      draw();
      return;
    }
    const id = `goal:${draft.id}`;
    if (!purchases.some((row) => row.id === id) && purchases.length >= 20) {
      message = "Remove a saved simulation before adding this down payment.";
      draw();
      return;
    }
    pendingDownPayment = undefined;
    purchases = [
      ...purchases.filter((row) => row.id !== id),
      {
        id,
        label: draft.label,
        amount: draft.amount,
        date: draft.date,
        purchaseAccountId: setup.accountId,
      },
    ];
    const currentEnd = period === "custom" ? end : endAfter(Number(period));
    if (draft.date > currentEnd) {
      period = "custom";
      end = endAfter(Math.max(7, days));
    }
    await project();
  }
  async function saveSetup(draft: Setup) {
    if (!context) return;
    const generation = contextGeneration;
    const { setup: saved } = await saveForecastSetup(context.owner, draft);
    if (generation !== contextGeneration) return;
    setup = saved;
    financialRevision++;
    if (pendingDownPayment) await previewDownPayment(pendingDownPayment);
    else await project();
  }

  async function changePayroll(date: string, skip: boolean) {
    if (!context) return;
    const generation = contextGeneration;
    const { setup: saved } = await updatePayrollOccurrence(
      context.owner,
      date,
      skip,
    );
    if (generation !== contextGeneration) return;
    setup = saved;
    financialRevision++;
    await project();
  }

  function clear() {
    context = undefined;
    ++contextGeneration;
    ++revision;
    activeRequest = undefined;
    purchases = [];
    pendingDownPayment = undefined;
    accounts = [];
    setup = null;
    result = undefined;
    ready = false;
    pending = false;
    compare = false;
    message = "";
    error = "";
    cancelForecastRequests();
    flushSync(() => {
      roots.dashboard.render(null);
      roots.dedicated.render(null);
    });
  }

  function refresh(next: Context, visible: Mode, force = false): Promise<void> {
    if (
      context &&
      (context.owner !== next.owner || context.profile !== next.profile)
    )
      clear();
    context = next;
    mode = visible;
    const generation = contextGeneration;
    if (force) {
      financialRevision++;
      if (activeRequest)
        return activeRequest
          .catch(() => undefined)
          .then(() => {
            if (generation === contextGeneration) return refresh(next, mode);
          });
    }
    if (activeRequest) return activeRequest;
    pending = true;
    error = "";
    message = "Loading cash forecast…";
    draw();
    const request = (async () => {
      try {
        const data = await loadForecastSetup(next.profile, next.owner);
        if (generation !== contextGeneration) return;
        accounts = data.accounts;
        setup = data.setup;
        ready = true;
        if (!setup) {
          pending = false;
          result = undefined;
          message = "";
          draw();
          return;
        }
        await project();
      } catch (failure) {
        if (generation !== contextGeneration) return;
        pending = false;
        error = errorText(failure);
        message = "";
        draw();
      } finally {
        if (generation === contextGeneration) activeRequest = undefined;
      }
    })();
    activeRequest = request;
    return request;
  }

  function rollDay() {
    const current = today();
    if (latestDay === current) return;
    latestDay = current;
    if (context) void refresh(context, mode, true).catch(() => undefined);
  }

  return { refresh, clear, rollDay, previewDownPayment };
}
