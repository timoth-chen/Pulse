import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Download } from "lucide-react";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Plot,
  SeriesKey,
  ValuesTable,
} from "../../components/charts/presentation";
import { FinancialDate } from "../../components/financial/financial-date";
import { SelectField } from "../../components/financial/financial-fields";
import {
  dateText,
  money,
  signedMoney,
  today,
} from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";
import { Menu, MenuActions, menuItemClass } from "../../components/ui/menu";
import { CategoryBreakdown, type Kind } from "./category-breakdown";
import { cashMovements, type FlowNode } from "./flow-model.mjs";
import { history, movementChart } from "./report-charts";
import {
  type CashFlow,
  type Detail,
  datePreset,
  type Evidence,
  type Filters,
  type Mode,
  type Period,
  periodFilters,
  periodLabel,
  type Report,
  type Saved,
  type Settings,
  type Summary,
  type View,
} from "./report-model";

type Host = {
  view: View;
  taxDocuments: () => void;
  scope: readonly [string, string];
  read: <T>(
    path: string,
    params: Record<string, string>,
    signal: AbortSignal,
  ) => Promise<T>;
  save: (
    body: { name: string; config: Settings },
    target?: Saved,
  ) => Promise<{ item: Saved }>;
  remove: (target: Saved) => Promise<unknown>;
  transaction: (id: string) => Promise<void>;
  entity: (kind: string, name: string, filters: Filters) => void;
};
const client = new QueryClient({
  defaultOptions: {
    queries: { retry: false, staleTime: 20_000, gcTime: 120_000 },
  },
});
const periods = [
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Quarterly" },
  { value: "yearly", label: "Yearly" },
];
const presets = [
  { value: "all", label: "All time" },
  { value: "month", label: "This month" },
  { value: "previous", label: "Last month" },
  { value: "ytd", label: "Year to date" },
  { value: "12m", label: "Last 12 months" },
  { value: "custom", label: "Custom" },
];
const groupings = [
  { value: "category", label: "Category" },
  { value: "group", label: "Group" },
  { value: "merchant", label: "Merchant" },
  { value: "both", label: "Category and group" },
  { value: "account", label: "Account" },
];
const views = [
  { value: "trend", label: "Trend bars" },
  { value: "sankey", label: "Sankey" },
  { value: "breakdown", label: "Breakdown" },
];
const defaults: Settings = {
  from: "",
  to: "",
  account: "",
  category: "",
  period: "monthly",
  grouping: "category",
  preset: "all",
  visual: "trend",
  mode: "cashflow",
};
const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "Request failed. Try again.";
function options(values: string[], label: string, selected = "") {
  return [
    { value: "", label },
    ...[...new Set([...values, ...(selected ? [selected] : [])])].map(
      (value) => ({ value, label: value }),
    ),
  ];
}
function range({ from, to }: Filters) {
  return from || to
    ? (from ? dateText(from) : "Beginning") +
        " – " +
        (to ? dateText(to) : "Latest")
    : "All time";
}
function saveFile(file: string, url: string) {
  const link = document.createElement("a");
  link.download = file;
  link.href = url;
  link.click();
}
function exportCsv(data: Report, mode: Mode) {
  const rows = [
    ["Type", "Group", "Category / name", "Amount"],
    ...(mode !== "spending"
      ? data.income.map((row) => ["Income", row.group, row.label, row.total])
      : []),
    ...(mode !== "income"
      ? data.expense.map((row) => ["Expense", row.group, row.label, row.total])
      : []),
  ];
  const csv = rows
    .map((row) =>
      row
        .map((value) => {
          const cell = String(value ?? "");
          const safe =
            typeof value === "string" && /^[\s\uFEFF]*[=+@-]/.test(cell)
              ? `'${cell}`
              : cell;
          return `"${safe.replaceAll('"', '""')}"`;
        })
        .join(","),
    )
    .join("\r\n");
  const url = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
  );
  saveFile("pulse-report.csv", url);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function exportChart(svg?: SVGSVGElement | null) {
  if (!svg) throw Error("Choose a report with a rendered chart.");
  const { width, height } = svg.getBoundingClientRect();
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const url = URL.createObjectURL(
    new Blob([new XMLSerializer().serializeToString(clone)], {
      type: "image/svg+xml",
    }),
  );
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(width * 2);
    canvas.height = Math.ceil(height * 2);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Chart export is unavailable.");
    ctx.fillStyle = getComputedStyle(svg)
      .getPropertyValue("--dash-panel")
      .trim();
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    saveFile("pulse-report.png", canvas.toDataURL("image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}
function Status({ error, retry }: { error?: unknown; retry?: () => void }) {
  return error ? (
    <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-3">
      <p role="alert" className="tw:m-0 tw:text-sm tw:text-negative">
        {errorText(error)}
      </p>
      {retry && (
        <Button variant="outline" onClick={retry}>
          Retry
        </Button>
      )}
    </div>
  ) : (
    <p role="status" className="tw:text-sm tw:text-subtle">
      Loading posted activity…
    </p>
  );
}
function Metrics({ summary }: { summary: Summary }) {
  return (
    <dl
      data-report-metrics
      className="pulse-panel tw:m-0 tw:flex tw:flex-wrap tw:gap-x-4 tw:gap-y-3"
    >
      {[
        ["Income", money(summary.income), "tw:text-positive"],
        ["Spending", money(summary.spending), "tw:text-foreground"],
        [
          "Net cash flow",
          signedMoney(summary.net),
          summary.net < 0 ? "tw:text-negative" : "tw:text-positive",
        ],
        [
          "Savings rate",
          summary.savingsRate === null ? "—" : `${summary.savingsRate}%`,
          "tw:text-foreground",
        ],
      ].map(([label, value, tone]) => (
        <div className="tw:min-w-max tw:flex-[1_1_8rem]" key={label}>
          <dt className="tw:text-sm tw:text-subtle">{label}</dt>
          <dd
            className={
              "tw:m-0 tw:text-lg tw:font-semibold tw:tabular-nums tw:whitespace-nowrap " +
              tone
            }
          >
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
function Trend({
  rows,
  mode,
  select,
}: {
  rows: Period[];
  mode: Mode;
  select: (key: string) => void;
}) {
  if (!rows.length)
    return (
      <p className="tw:text-sm tw:text-subtle">
        No posted activity matches these filters.
      </p>
    );
  return (
    <>
      <SeriesKey
        series={[
          ...(mode === "spending"
            ? []
            : [{ label: "Income", color: "var(--dash-income)" }]),
          ...(mode === "income"
            ? []
            : [{ label: "Spending", color: "var(--dash-spending)" }]),
          ...(mode === "cashflow"
            ? [{ label: "Net cash flow", color: "var(--dash-accent)" }]
            : []),
        ]}
      />
      <Plot
        title="Historical cash flow by period"
        options={(palette) => history(rows, mode, palette)}
        onSelect={select}
      />
      <details className="tw:mt-2">
        <summary className="tw:cursor-pointer tw:text-sm tw:font-medium">
          View period amounts
        </summary>
        <ValuesTable
          columns={[
            "Period",
            ...(mode === "spending" ? [] : ["Income"]),
            ...(mode === "income" ? [] : ["Spending"]),
            ...(mode === "cashflow" ? ["Net"] : []),
          ]}
          rows={rows.map((row) => [
            periodLabel(row.key),
            ...(mode === "spending"
              ? []
              : [row.count ? money(row.income) : "—"]),
            ...(mode === "income"
              ? []
              : [row.count ? money(row.spending) : "—"]),
            ...(mode === "cashflow"
              ? [row.count ? signedMoney(row.net) : "—"]
              : []),
          ])}
        />
      </details>
    </>
  );
}
function FlowList({
  title,
  rows,
  open,
}: {
  title: string;
  rows: FlowNode[];
  open: (row: FlowNode) => void;
}) {
  return (
    <div className="tw:min-w-0">
      <h4 className="tw:my-2">{title}</h4>
      <ul className="tw:m-0 tw:list-none tw:divide-y tw:divide-line tw:p-0">
        {rows.map((row) => (
          <li key={row.label}>
            <Button
              variant="ghost"
              className="tw:h-auto tw:min-h-8 tw:w-full tw:justify-between tw:whitespace-normal tw:text-start tw:wrap-anywhere"
              onClick={() => open(row)}
            >
              {row.label}
              <span className="tw:shrink-0 tw:tabular-nums">
                {money(row.cents / 100)}
              </span>
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
function SaveDialog({
  settings,
  target,
  mode,
  host,
  close,
}: {
  settings: Settings;
  target?: Saved;
  mode: "create" | "edit" | "copy" | "remove";
  host: Host;
  close: (result?: Saved | null) => void;
}) {
  const field = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const query = useQueryClient();
  const removing = mode === "remove";
  const label = {
    create: "Save report",
    edit: "Save changes",
    copy: "Save as new",
    remove: "Delete saved report",
  }[mode];
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(
      new FormData(event.currentTarget).get("name") || "",
    ).trim();
    if (!removing && !name) {
      setError("Name the report.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      let item: Saved | null;
      if (removing && target) {
        await host.remove(target);
        item = null;
      } else {
        item = (
          await host.save(
            { name, config: settings },
            mode === "edit" ? target : undefined,
          )
        ).item;
      }
      await query.invalidateQueries({
        queryKey: ["report-views", host.scope[0]],
      });
      close(item);
    } catch (error) {
      setError(errorText(error));
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open, event) => {
        if (busy) event.cancel();
        else if (!open) close();
      }}
    >
      <DialogContent>
        <DialogTitle>{label}</DialogTitle>
        <DialogDescription>
          {removing
            ? `Delete “${target?.name}” from your saved reports? Financial records are kept.`
            : "Save this configuration to your profile."}
        </DialogDescription>
        <form
          className="pulse-financial-form"
          onSubmit={(event) => void submit(event)}
        >
          {!removing && (
            <div className="pulse-financial-field">
              <label htmlFor={field}>Report name</label>
              <input
                id={field}
                name="name"
                defaultValue={mode === "edit" ? target?.name : ""}
                required
                maxLength={80}
                disabled={busy}
              />
            </div>
          )}
          {error && (
            <p role="alert" className="tw:text-negative">
              {error}
            </p>
          )}
          <div className="tw:flex tw:justify-end tw:gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => close()}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={busy}
              variant={removing ? "outline" : "default"}
              className={removing ? "tw:text-negative" : undefined}
            >
              {label}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
function EvidenceDialog({
  details,
  host,
  close,
}: {
  details: Detail;
  host: Host;
  close: () => void;
}) {
  const params = {
    ...details.filters,
    kind: details.kind || "",
    detail: JSON.stringify(details.selectors),
  };
  const result = useQuery({
    queryKey: ["report-evidence", ...host.scope, params],
    queryFn: ({ signal }) =>
      host.read<Evidence>("/api/reports", params, signal),
  });
  const [open, setOpen] = useState(true);
  const [next, setNext] = useState<() => void>();
  const direct =
    details.selectors.length === 1 ? details.selectors[0] : undefined;
  const hasEntity =
    direct && ["category", "group", "merchant"].includes(direct.grouping);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      onOpenChangeComplete={(shown) => {
        if (!shown) {
          close();
          next?.();
        }
      }}
    >
      <DialogContent>
        <DialogTitle>{details.title}</DialogTitle>
        <DialogDescription>
          {range(details.filters)}
          {result.data
            ? ` · ${result.data.count.toLocaleString()} posted entries`
            : ""}
        </DialogDescription>
        <div className="tw:min-h-0 tw:overflow-y-auto">
          {result.data ? (
            result.data.rows.length ? (
              <ul className="tw:m-0 tw:list-none tw:divide-y tw:divide-line tw:p-0">
                {result.data.rows.map((row, index) => (
                  <li
                    // biome-ignore lint/suspicious/noArrayIndexKey: A split can have equal amounts assigned to the same category.
                    key={`${row.id}-${index}`}
                    className="tw:grid tw:grid-cols-[minmax(0,1fr)_auto] tw:items-start tw:gap-2 tw:py-2"
                  >
                    <div className="tw:min-w-0">
                      {row.id ? (
                        <Button
                          variant="link"
                          className="tw:h-auto tw:min-h-7 tw:justify-start tw:px-0 tw:text-start tw:whitespace-normal tw:wrap-anywhere"
                          onClick={() => {
                            const id = row.id;
                            if (id) {
                              setNext(() => () => void host.transaction(id));
                              setOpen(false);
                            }
                          }}
                        >
                          {row.merchant || row.category}
                        </Button>
                      ) : (
                        <strong>{row.merchant || row.category}</strong>
                      )}
                      <p className="tw:text-xs tw:text-subtle tw:wrap-anywhere">
                        {[dateText(row.date), row.category, row.account]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    <strong className="tw:tabular-nums">
                      {signedMoney(row.amount)}
                    </strong>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="tw:text-sm tw:text-subtle">
                No posted transactions match this selection.
              </p>
            )
          ) : (
            <Status error={result.error} retry={() => void result.refetch()} />
          )}
        </div>
        <div className="tw:flex tw:flex-wrap tw:justify-end tw:gap-2">
          {hasEntity && (
            <Button
              variant="outline"
              onClick={() => {
                setNext(
                  () => () =>
                    host.entity(direct.grouping, direct.label, details.filters),
                );
                setOpen(false);
              }}
            >
              Open {direct.grouping} insights
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Workspace(host: Host) {
  const cash = host.view === "cashflow";
  const [settings, setSettings] = useState(defaults);
  const [selected, setSelected] = useState("");
  const [drill, setDrill] = useState<Detail>();
  const [saveMode, setSaveMode] = useState<
    "create" | "edit" | "copy" | "remove"
  >();
  const [saved, setSaved] = useState<Saved>();
  const [exportError, setExportError] = useState("");
  const chartId = useId();
  const filterDisclosure = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const media = matchMedia("(max-width: 700px)");
    const resize = () => {
      if (filterDisclosure.current)
        filterDisclosure.current.open = !media.matches;
    };
    resize();
    media.addEventListener("change", resize);
    return () => media.removeEventListener("change", resize);
  }, []);
  const query = useQueryClient();
  useEffect(() => {
    const refresh = () =>
      void query.invalidateQueries({ queryKey: ["reporting"] });
    document.addEventListener("pulse:financial-records-changed", refresh);
    return () =>
      document.removeEventListener("pulse:financial-records-changed", refresh);
  }, [query]);
  const {
    from,
    to,
    account,
    category,
    period,
    grouping,
    mode,
    visual,
    preset,
  } = settings;
  const invalid = !!from && !!to && from > to;
  const filters = { from, to, account, category };
  const params = {
    ...filters,
    period,
    grouping,
    ...(cash ? { selected } : {}),
  };
  const result = useQuery({
    queryKey: ["reporting", ...host.scope, host.view, params],
    queryFn: ({ signal }) =>
      host.read<CashFlow | Report>(
        cash ? "/api/cash-flow" : "/api/reports",
        params,
        signal,
      ),
    enabled: !invalid,
  });
  const savedReports = useQuery({
    queryKey: ["report-views", host.scope[0]],
    enabled: !cash,
    queryFn: ({ signal }) =>
      host.read<{ items: Saved[] }>("/api/report-views", {}, signal),
  });
  function change(update: Partial<Settings>) {
    setExportError("");
    setSettings((previous) => ({ ...previous, ...update }));
    if (
      update.period ||
      update.account !== undefined ||
      update.from !== undefined ||
      update.to !== undefined
    )
      setSelected("");
  }
  const data = result.data;
  const report = data && "summary" in data ? data : undefined;
  const flow = data && "selected" in data ? data : undefined;
  const detailFilters = flow
    ? periodFilters(flow.selected.key, filters)
    : filters;
  const timeline = data?.timeline || [];
  const inspect = (key: string) => {
    if (cash) {
      setSelected(key);
      return;
    }
    if (!timeline.some((row) => row.key === key && row.count)) return;
    setDrill({
      title: periodLabel(key),
      filters: periodFilters(key, filters),
      selectors: [],
      kind:
        mode === "cashflow"
          ? undefined
          : mode === "income"
            ? "income"
            : "expense",
    });
  };
  const byCategory = (label: string, kind: Kind) =>
    setDrill({
      title: label,
      filters: detailFilters,
      selectors: [
        { label, kind, grouping: grouping === "both" ? "category" : grouping },
      ],
    });
  const movements =
    data && visual === "sankey" ? cashMovements(data, mode) : undefined;
  const viewMovement = (row: FlowNode) =>
    setDrill({
      title: row.label,
      filters: detailFilters,
      selectors: row.selectors,
      kind:
        mode === "cashflow"
          ? undefined
          : mode === "income"
            ? "income"
            : "expense",
    });
  return (
    <div className="tw:grid tw:min-w-0 tw:gap-4">
      {!cash && (
        <fieldset className="tw:m-0 tw:flex tw:min-w-0 tw:flex-wrap tw:gap-2 tw:border-0 tw:p-0">
          <legend className="tw:sr-only">Report type</legend>
          {[
            ["cashflow", "Cash flow"],
            ["income", "Income"],
            ["spending", "Spending"],
          ].map(([type, label]) => (
            <Button
              key={type}
              variant={mode === type ? "default" : "outline"}
              aria-pressed={mode === type}
              onClick={() => change({ mode: type as Mode })}
            >
              {label}
            </Button>
          ))}
        </fieldset>
      )}
      <section className="pulse-panel tw:min-w-0">
        <details ref={filterDisclosure} className="tw:min-w-0">
          <summary className="tw:cursor-pointer tw:font-medium tw:wrap-anywhere">
            Report filters{" "}
            <span className="tw:text-sm tw:font-normal tw:text-subtle">
              ·{" "}
              {[range(filters), account, category].filter(Boolean).join(" · ")}
            </span>
          </summary>
          <div className="pulse-financial-form tw:mt-3">
            <div className="pulse-financial-fields">
              <SelectField
                label="Date range"
                value={preset}
                options={presets}
                change={(key) =>
                  change({
                    preset: key,
                    ...(key === "custom" ? {} : datePreset(key, today())),
                  })
                }
              />
              <SelectField
                label="Account"
                value={account}
                options={options(
                  data?.accounts.map((row) => row.name) || [],
                  "All accounts",
                  account,
                )}
                change={(value) => change({ account: value })}
              />
              {!cash && (
                <SelectField
                  label="Category"
                  value={category}
                  options={options(
                    report?.categories || [],
                    "All categories",
                    category,
                  )}
                  change={(value) => change({ category: value })}
                />
              )}
              <SelectField
                label="Group by"
                value={grouping}
                options={cash ? groupings.slice(0, 3) : groupings}
                change={(value) => change({ grouping: value })}
              />
              <SelectField
                label="Period"
                value={period}
                options={periods}
                change={(value) => change({ period: value })}
              />
              <SelectField
                label="Chart"
                value={visual}
                options={
                  cash
                    ? views.filter((item) => item.value !== "breakdown")
                    : views
                }
                change={(value) => change({ visual: value })}
              />
              {preset === "custom" && (
                <>
                  <FinancialDate
                    label="From"
                    value={from}
                    onChange={(value) => change({ from: value })}
                  />
                  <FinancialDate
                    label="To"
                    value={to}
                    onChange={(value) => change({ to: value })}
                  />
                </>
              )}
              {!cash && (
                <SelectField
                  label="Saved reports"
                  value={saved?.id ?? ""}
                  options={[
                    { value: "", label: "Choose a saved report" },
                    ...(savedReports.data?.items || []).map((item) => ({
                      value: item.id,
                      label: item.name,
                    })),
                  ]}
                  change={(id) => {
                    const item = savedReports.data?.items.find(
                      (item) => item.id === id,
                    );
                    if (item) {
                      setSettings({ ...defaults, ...item.config });
                      setExportError("");
                    }
                    setSaved(item);
                  }}
                />
              )}
            </div>
          </div>
        </details>
        <div className="tw:mt-3 tw:flex tw:flex-wrap tw:items-center tw:justify-end tw:gap-2 tw:empty:hidden">
          {(from || to || account || category) && (
            <Button
              variant="ghost"
              onClick={() =>
                change({
                  from: "",
                  to: "",
                  account: "",
                  category: "",
                  preset: "all",
                })
              }
            >
              Clear filters
            </Button>
          )}
          {!cash && (
            <>
              <Button
                variant="outline"
                disabled={invalid}
                onClick={() => setSaveMode(saved ? "edit" : "create")}
              >
                {saved ? "Save changes" : "Save report"}
              </Button>
              {saved && (
                <MenuActions label="Saved report actions">
                  <Menu.Item
                    className={menuItemClass}
                    disabled={invalid}
                    onClick={() => setSaveMode("copy")}
                  >
                    Save as new
                  </Menu.Item>
                  <Menu.Item
                    className={menuItemClass}
                    onClick={() => setSaveMode("remove")}
                  >
                    Delete saved report
                  </Menu.Item>
                </MenuActions>
              )}
              <Button variant="outline" onClick={host.taxDocuments}>
                Tax documents
              </Button>
              <Button
                variant="outline"
                disabled={!report || invalid}
                onClick={() => report && exportCsv(report, mode)}
              >
                <Download aria-hidden />
                CSV
              </Button>
              <Button
                variant="outline"
                disabled={!report || visual === "breakdown" || !!invalid}
                onClick={() =>
                  void exportChart(
                    document.getElementById(chartId)?.querySelector("svg"),
                  ).catch((error) => setExportError(errorText(error)))
                }
              >
                <Download aria-hidden />
                PNG
              </Button>
            </>
          )}
        </div>
        {exportError && (
          <p role="alert" className="tw:text-negative">
            {exportError}
          </p>
        )}
        {savedReports.error && (
          <Status
            error={savedReports.error}
            retry={() => void savedReports.refetch()}
          />
        )}
      </section>
      {invalid ? (
        <p role="alert" className="tw:text-negative">
          Choose an end date on or after the start date.
        </p>
      ) : !data ? (
        <Status error={result.error} retry={() => void result.refetch()} />
      ) : (
        <>
          <Metrics
            summary={flow?.selected || report?.summary || defaultsSummary}
          />
          <section className="pulse-panel tw:min-w-0">
            <div className="pulse-financial-form">
              <div className="pulse-financial-fields">
                <SelectField
                  label={cash ? "Inspect period" : "View period activity"}
                  value={cash ? flow?.selected.key || "" : ""}
                  disabled={!timeline.length}
                  options={[
                    ...(cash && timeline.length
                      ? []
                      : [{ value: "", label: "Choose a period" }]),
                    ...timeline
                      .filter((row) => cash || row.count)
                      .map((row) => ({
                        value: row.key,
                        label: periodLabel(row.key),
                      })),
                  ]}
                  change={inspect}
                />
              </div>
            </div>
            <div id={chartId}>
              {(cash || visual === "trend") && (
                <Trend rows={timeline} mode={mode} select={inspect} />
              )}
              {movements &&
                (movements.total ? (
                  <div className="tw:mt-4">
                    <h3 className="tw:text-base">
                      Cash movement · {money(movements.total / 100)}
                    </h3>
                    <Plot
                      title="Cash movement from sources to uses"
                      options={(palette) => movementChart(movements, palette)}
                      onSelect={(name) => {
                        const [parent, child] = name
                          .slice(1)
                          .split(":")
                          .map(Number);
                        const row = (
                          name.startsWith("s")
                            ? movements.sources
                            : movements.destinations
                        )[parent];
                        if (
                          row &&
                          (name.startsWith("s") || name.startsWith("d"))
                        )
                          viewMovement(row.children?.[child] || row);
                      }}
                    />
                    <details>
                      <summary className="tw:cursor-pointer tw:text-sm tw:font-medium">
                        View flow amounts and activity
                      </summary>
                      <div className="tw:grid tw:gap-3 tw:sm:grid-cols-2">
                        <FlowList
                          title="Sources"
                          rows={movements.sources}
                          open={viewMovement}
                        />
                        <FlowList
                          title="Uses"
                          rows={movements.destinations}
                          open={viewMovement}
                        />
                      </div>
                    </details>
                  </div>
                ) : (
                  <p className="tw:mt-4 tw:text-sm tw:text-subtle">
                    No posted cash movement to display.
                  </p>
                ))}
            </div>
          </section>
          <section
            className="pulse-panel tw:min-w-0"
            aria-label="Income and spending breakdown"
          >
            <CategoryBreakdown data={data} mode={mode} drill={byCategory} />
          </section>
          <p className="tw:m-0 tw:text-sm tw:text-subtle">
            {flow?.coverage ||
              "Posted activity in the selected owner view. Transfers and card payments are excluded."}
          </p>
        </>
      )}
      {drill && (
        <EvidenceDialog
          details={drill}
          host={host}
          close={() => setDrill(undefined)}
        />
      )}
      {saveMode && (
        <SaveDialog
          settings={settings}
          mode={saveMode}
          target={saved}
          host={host}
          close={(item) => {
            setSaveMode(undefined);
            if (item !== undefined) setSaved(item ?? undefined);
          }}
        />
      )}
    </div>
  );
}

const defaultsSummary: Summary = {
  income: 0,
  spending: 0,
  net: 0,
  savingsRate: null,
  count: 0,
};
export function mountReporting(element: HTMLElement) {
  const root = createRoot(element);
  return (host: Host | null) =>
    root.render(
      host && (
        <QueryClientProvider client={client}>
          <Workspace
            key={JSON.stringify([host.view, ...host.scope])}
            {...host}
          />
        </QueryClientProvider>
      ),
    );
}
