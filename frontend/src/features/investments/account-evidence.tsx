import { Ellipsis } from "lucide-react";
import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { ValuesTable } from "../../components/charts/presentation";
import { Disclosure } from "../../components/financial/display";
import { SelectField } from "../../components/financial/financial-fields";
import {
  dateText,
  money,
  signedMoney,
} from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import { Menu, MenuPopup, menuItemClass } from "../../components/ui/menu";

type Value = number | null | undefined;
type Holding = {
  id: string;
  name: string;
  symbol?: string;
  currency?: string;
  shares?: number;
  averageCost?: Value;
  costBasis?: Value;
  nativeCostBasis?: Value;
  costSource?: string;
  nativeValue?: Value;
  lastPrice?: Value;
  priceDate?: string;
  asOf?: string;
  currentValue?: Value;
  previousClose?: Value;
  fxRate?: Value;
};
type Activity = {
  id?: string;
  date: string;
  activityType: string;
  subType?: string;
  merchant?: string;
  currency?: string;
  netCashAmount?: Value;
  raw?: {
    symbol?: string;
    quantity?: number | string;
    unit_price?: number | string;
    price?: number | string;
    commission?: number | string;
    effective_time?: string;
  };
};
type HistoryPrice = { date: string; priceCAD?: Value };
type Reconstruction = {
  stale?: boolean;
  fundingTotals?: { deposited: Value; withdrawn: Value };
  points: { gainCAD?: Value }[];
  holdingHistory?: Record<string, HistoryPrice[]>;
  missingDays?: number;
  warnings?: string[];
};
type Account = {
  id: string;
  name: string;
  person?: string;
  institution?: string;
  balance?: Value;
  balanceAsOf?: string;
  investmentCash?: { valueCAD?: Value };
  investmentActivityBaseline?: { openingCash?: number; autoUpdate?: boolean };
};
type Inputs = {
  scope: string;
  account: Account;
  holdings: Holding[];
  activity: Activity[];
  run?: Reconstruction;
  selectWindow: (rows: HistoryPrice[], range: string) => HistoryPrice[];
  edit: (id: string, trigger: HTMLButtonElement) => void;
};
type Actions = {
  account: Account;
  detail: boolean;
  open: () => void;
  importRecords: () => void;
  add: (trigger: HTMLElement) => void;
  cash: () => void;
  prices: () => void;
  reconcile: () => void;
  editAccount: () => void;
};
const has = (value: Value): value is number =>
  typeof value === "number" && Number.isFinite(value);
const cad = (value: Value) => (has(value) ? money(value) : "—");
const shares = new Intl.NumberFormat("en-CA", { maximumFractionDigits: 6 });
const date = (day?: string) => (day ? dateText(day.slice(0, 10)) : "—");
const tradeKinds = new Set(["Trade", "Buy", "Sell"]);
const quantityKinds = new Set([
  ...tradeKinds,
  "SecurityTransfer",
  "LegacyCorporateAction",
  "OptionExpiry",
]);
const nonCashKinds = new Set([
  "SecurityTransfer",
  "LegacyCorporateAction",
  "NonCashDistribution",
  "OptionExpiry",
]);
const orderOptions = [
  { value: "value-desc", label: "Value: highest first" },
  { value: "value-asc", label: "Value: lowest first" },
  { value: "name-asc", label: "Holding: A–Z" },
  { value: "cost-desc", label: "Book cost: highest first" },
  { value: "gain-desc", label: "Gain / loss: highest first" },
  { value: "gain-asc", label: "Gain / loss: lowest first" },
  { value: "shares-desc", label: "Shares: most first" },
  { value: "date-desc", label: "Held since: newest first" },
  { value: "date-asc", label: "Held since: oldest first" },
];
function positionDates(rows: Activity[]) {
  const balances = new Map<string, { quantity: number; since?: string }>();
  const ordered = [...rows].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      String(a.raw?.effective_time || "").localeCompare(
        String(b.raw?.effective_time || ""),
      ),
  );
  for (const activity of ordered) {
    const symbol = activity.raw?.symbol;
    if (!symbol || !quantityKinds.has(activity.activityType)) continue;
    const delta = Number(activity.raw?.quantity);
    if (!Number.isFinite(delta)) continue;
    const current = balances.get(symbol) || { quantity: 0 };
    if (current.quantity < 0.000001 && delta > 0) current.since = activity.date;
    current.quantity += delta;
    if (Math.abs(current.quantity) < 0.000001) {
      current.quantity = 0;
      current.since = undefined;
    }
    balances.set(symbol, current);
  }
  return balances;
}
function performance(
  holding: Holding,
  run: Reconstruction | undefined,
  range: string,
  since: string | undefined,
  select: Inputs["selectWindow"],
) {
  const {
    currentValue,
    costBasis,
    nativeCostBasis,
    nativeValue,
    lastPrice,
    previousClose,
    shares,
    fxRate,
  } = holding;
  if (range === "all") {
    const cadBasis = has(costBasis) && has(currentValue);
    const basis = cadBasis ? costBasis : nativeCostBasis;
    const value = cadBasis ? currentValue : nativeValue;
    const amount = has(value) && has(basis) ? value - basis : null;
    return {
      label: `Open gain · ${cadBasis ? "CAD" : holding.currency || "CAD"}`,
      amount,
      percent:
        amount !== null && has(basis) && basis > 0
          ? (amount / basis) * 100
          : null,
    };
  }
  const rate = !holding.currency || holding.currency === "CAD" ? 1 : fxRate;
  const missing = { label: "Selected period", amount: null, percent: null };
  if (!has(lastPrice) || !has(shares) || !has(rate) || rate <= 0)
    return missing;
  if (range === "1" && has(previousClose) && previousClose > 0)
    return {
      label: "1D",
      amount: (lastPrice - previousClose) * shares * rate,
      percent: (lastPrice / previousClose - 1) * 100,
    };
  const history = run?.stale ? undefined : run?.holdingHistory;
  const input = (history?.[holding.symbol || ""] || []).filter(
    (row) => !since || row.date >= since,
  );
  const opening = select(input, range)[0]?.priceCAD;
  if (!has(opening) || opening <= 0) return missing;
  return {
    label: "Period price change",
    amount: (lastPrice * rate - opening) * shares,
    percent: ((lastPrice * rate) / opening - 1) * 100,
  };
}
function AccountValues({
  columns,
  rows,
  rowKeys,
}: {
  columns: string[];
  rows: string[][];
  rowKeys: string[];
}) {
  return (
    <>
      <div className="tw:hidden tw:min-w-0 tw:@3xl:block">
        <ValuesTable columns={columns} rows={rows} rowKeys={rowKeys} />
      </div>
      <ul className="tw:m-0 tw:list-none tw:divide-y tw:divide-line tw:p-0 tw:@3xl:hidden">
        {rows.map(([heading, ...values], index) => (
          <li key={rowKeys[index]} className="tw:space-y-2 tw:py-3">
            <strong className="tw:block tw:wrap-anywhere">{heading}</strong>
            <Metrics
              values={values.map((value, i) => [columns[i + 1], value])}
            />
          </li>
        ))}
      </ul>
    </>
  );
}
function History({ rows }: { rows: Activity[] }) {
  if (!rows.length) return null;
  return (
    <AccountValues
      rowKeys={rows.map((row) => row.id ?? JSON.stringify(row))}
      columns={[
        "Date",
        "Activity",
        "Shares",
        "Execution price",
        "Commission",
        "Cash",
      ]}
      rows={rows.map((row) => {
        const label =
          row.subType === "BUY"
            ? "Buy"
            : row.subType === "SELL"
              ? "Sell"
              : row.merchant || row.activityType;
        const price = Number(row.raw?.unit_price ?? row.raw?.price);
        const quantity = Number(row.raw?.quantity);
        const commission = row.raw?.commission;
        const currency = row.currency || "CAD";
        return [
          date(row.date),
          row.raw?.symbol ? `${row.raw.symbol} · ${label}` : label,
          Number.isFinite(quantity) ? shares.format(quantity) : "—",
          price > 0 ? `${money(price)} ${currency}` : "—",
          commission != null &&
          commission !== "" &&
          Number.isFinite(Number(commission))
            ? `${signedMoney(Number(commission))} ${currency}`
            : "—",
          nonCashKinds.has(row.activityType)
            ? "Share movement"
            : has(row.netCashAmount)
              ? `${signedMoney(row.netCashAmount)} ${currency}`
              : "—",
        ];
      })}
    />
  );
}
function Metrics({ values }: { values: [string, string][] }) {
  return (
    <dl className="tw:m-0 tw:grid tw:grid-cols-2 tw:gap-3 tw:sm:grid-cols-[repeat(auto-fit,minmax(7rem,1fr))]">
      {values.map(([name, value]) => (
        <div key={name} className="tw:min-w-0">
          <dt className="tw:text-sm tw:text-subtle">{name}</dt>
          <dd className="tw:m-0 tw:font-semibold tw:tabular-nums tw:wrap-anywhere">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
function Overview({ account, run }: Pick<Inputs, "account" | "run">) {
  const current = run?.stale ? undefined : run;
  return (
    <>
      <Metrics
        values={[
          ["Money in", cad(current?.fundingTotals?.deposited)],
          ["Withdrawn / transferred", cad(current?.fundingTotals?.withdrawn)],
          ["Cash", cad(account.investmentCash?.valueCAD)],
          ["Recorded value", cad(account.balance)],
          ["Overall gain", cad(current?.points.at(-1)?.gainCAD)],
        ]}
      />
      {run?.stale && (
        <p className="tw:m-0 tw:text-sm tw:text-subtle">
          Rebuild history to include the latest account and price records.
        </p>
      )}
    </>
  );
}
function AccountActions({
  account,
  detail,
  open,
  importRecords,
  add,
  cash,
  prices,
  reconcile,
  editAccount,
}: Actions) {
  return (
    <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-end tw:gap-2">
      {!detail && (
        <Button className="tw:mr-auto" variant="link" onClick={open}>
          View account
        </Button>
      )}
      <Button variant="outline" onClick={importRecords}>
        Import
      </Button>
      <Menu.Root>
        <Menu.Trigger
          render={
            <Button
              variant="outline"
              size="icon"
              aria-label={`Manage ${account.name}`}
            />
          }
        >
          <Ellipsis aria-hidden />
        </Menu.Trigger>
        <MenuPopup>
          <Menu.Item
            className={menuItemClass}
            onClick={(event) => add(event.currentTarget)}
          >
            Add holding
          </Menu.Item>
          <Menu.Item className={menuItemClass} onClick={cash}>
            Adjust cash
          </Menu.Item>
          <Menu.Item className={menuItemClass} onClick={prices}>
            Update price history
          </Menu.Item>
          <Menu.Item className={menuItemClass} onClick={reconcile}>
            Reconcile imported activity
          </Menu.Item>
          {detail && (
            <Menu.Item className={menuItemClass} onClick={editAccount}>
              Edit account
            </Menu.Item>
          )}
        </MenuPopup>
      </Menu.Root>
    </div>
  );
}
function Evidence({
  scope,
  account,
  holdings,
  activity,
  run,
  selectWindow,
  range,
  edit,
}: Inputs & { range: string }) {
  const sortKey = `pulse-holdings-sort:${account.id}`;
  const privateKey = `${sortKey}:${scope}`;
  const [order, setOrder] = useState(() => {
    try {
      const preference =
        localStorage.getItem(privateKey) || localStorage.getItem(sortKey);
      if (
        preference &&
        orderOptions.some((option) => option.value === preference)
      )
        return preference;
    } catch {}
    return "value-desc";
  });
  const positions = useMemo(() => positionDates(activity), [activity]);
  const evidence = holdings.map((holding) => {
    const since = positions.get(holding.symbol || "")?.since;
    return {
      holding,
      since,
      change: performance(holding, run, range, since, selectWindow),
    };
  });
  const [metric, direction] = order.split("-");
  function rank({ holding, since, change }: (typeof evidence)[number]) {
    switch (metric) {
      case "date":
        return since;
      case "name":
        return holding.symbol || holding.name;
      case "cost":
        return holding.costBasis;
      case "gain":
        return change.amount;
      case "shares":
        return holding.shares;
      default:
        return holding.currentValue;
    }
  }
  evidence.sort((left, right) => {
    const a = rank(left),
      b = rank(right);
    if (a == null || b == null) return Number(a == null) - Number(b == null);
    const diff =
      typeof a === "string" && typeof b === "string"
        ? a.localeCompare(b)
        : Number(a) - Number(b);
    return (
      (direction === "asc" ? diff : -diff) ||
      left.holding.name.localeCompare(right.holding.name)
    );
  });
  const aggregate = (field: "currentValue" | "costBasis") =>
    (holdings.length || account.investmentActivityBaseline) &&
    holdings.every((row) => has(row[field]))
      ? holdings.reduce(
          (sum, row) => sum + Math.round((row[field] ?? 0) * 100),
          0,
        ) / 100
      : null;
  const value = aggregate("currentValue"),
    cost = aggregate("costBasis");
  const trades = activity.filter(
    (row) =>
      tradeKinds.has(row.activityType) &&
      !/adjusted cost base entry only/i.test(row.merchant || ""),
  );
  const other = activity.filter((row) => !tradeKinds.has(row.activityType));
  const brokerCosts = holdings.filter((row) => row.nativeCostBasis != null);
  const headings = [
    "Change",
    "Holding",
    "Held since",
    "Shares",
    "Average cost",
    "Book cost · CAD",
    "Latest price",
    "Value · CAD",
  ];
  return (
    <div className="tw:@container tw:grid tw:min-w-0 tw:grid-cols-[minmax(0,1fr)] tw:gap-3">
      <h3 className="tw:m-0 tw:text-base">Current holdings</h3>
      <Metrics
        values={[
          ["Value", cad(value)],
          ["Book cost", cad(cost)],
          [
            "Open gain / loss",
            value !== null && cost !== null ? signedMoney(value - cost) : "—",
          ],
        ]}
      />
      {holdings.length > 0 && (value === null || cost === null) && (
        <p className="tw:m-0 tw:text-sm tw:text-subtle">
          {value === null && cost === null
            ? "Open gain or loss requires current CAD values and book costs for every holding."
            : value === null
              ? "Open gain or loss requires a current CAD value for every holding."
              : "Open gain or loss requires a book cost for every holding."}
        </p>
      )}
      {evidence.length ? (
        <>
          <div className="pulse-financial-form">
            <div className="pulse-financial-fields">
              <SelectField
                label={`Sort holdings for ${account.name}`}
                value={order}
                options={orderOptions}
                change={(value) => {
                  setOrder(value);
                  try {
                    localStorage.setItem(privateKey, value);
                  } catch {}
                }}
              />
            </div>
          </div>
          <ul className="tw:m-0 tw:grid tw:list-none tw:divide-y tw:divide-line tw:p-0 tw:@3xl:hidden">
            {evidence.map(({ holding, since, change }) => (
              <li
                key={holding.id}
                className="tw:grid tw:min-w-0 tw:gap-2 tw:py-3"
              >
                <div className="tw:flex tw:flex-wrap tw:items-baseline tw:justify-between tw:gap-2">
                  <Button
                    variant="link"
                    className="tw:h-auto tw:min-h-8 tw:justify-start tw:px-0 tw:text-start tw:whitespace-normal tw:wrap-anywhere"
                    aria-label={`${holding.symbol || holding.name}, edit holding${holding.symbol ? ` ${holding.name}` : ""}`}
                    onClick={(event) => edit(holding.id, event.currentTarget)}
                  >
                    {holding.symbol || holding.name}
                  </Button>
                  <strong className="tw:tabular-nums">
                    {cad(holding.currentValue)} CAD
                  </strong>
                </div>
                {holding.symbol && (
                  <p className="tw:m-0 tw:text-sm tw:text-subtle tw:wrap-anywhere">
                    {holding.name}
                  </p>
                )}
                <Metrics
                  values={[
                    [
                      change.percent == null
                        ? change.label
                        : `${change.label} · ${change.percent.toFixed(2)}%`,
                      change.amount === null ? "—" : signedMoney(change.amount),
                    ],
                    [
                      "Shares",
                      has(holding.shares) ? shares.format(holding.shares) : "—",
                    ],
                    ["Held since", date(since)],
                    ["Book cost · CAD", cad(holding.costBasis)],
                    [
                      `Avg. cost · ${holding.currency || "CAD"}`,
                      cad(holding.averageCost),
                    ],
                    [
                      `Latest price · ${holding.currency || "CAD"}`,
                      cad(holding.lastPrice),
                    ],
                  ]}
                />
                {(holding.priceDate || holding.asOf) && (
                  <small className="tw:text-subtle">
                    Price dated {date(holding.priceDate || holding.asOf)}
                  </small>
                )}
              </li>
            ))}
          </ul>
          <div className="tw:hidden tw:max-w-full tw:overflow-x-auto tw:@3xl:block">
            <table className="pulse-values tw:min-w-[44rem] tw:w-full tw:text-sm">
              <thead>
                <tr>
                  {headings.map((label) => (
                    <th key={label} scope="col">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {evidence.map(({ holding, since, change }) => (
                  <tr key={holding.id}>
                    <td>
                      <strong>
                        {change.amount === null
                          ? "—"
                          : signedMoney(change.amount)}
                      </strong>
                      <small className="tw:block tw:text-subtle">
                        {change.label}
                        {change.percent == null
                          ? ""
                          : ` · ${change.percent.toFixed(2)}%`}
                      </small>
                    </td>
                    <th
                      scope="row"
                      className="tw:whitespace-normal tw:wrap-anywhere"
                    >
                      <Button
                        variant="link"
                        className="tw:h-auto tw:min-h-8 tw:justify-start tw:px-0 tw:text-start tw:whitespace-normal tw:wrap-anywhere"
                        aria-label={`${holding.symbol || holding.name}, edit holding${holding.symbol ? ` ${holding.name}` : ""}`}
                        onClick={(event) =>
                          edit(holding.id, event.currentTarget)
                        }
                      >
                        {holding.symbol || holding.name}
                      </Button>
                      {holding.symbol && (
                        <small className="tw:block tw:text-subtle">
                          {holding.name}
                        </small>
                      )}
                    </th>
                    <td>{date(since)}</td>
                    <td>
                      {has(holding.shares)
                        ? shares.format(holding.shares)
                        : "—"}
                    </td>
                    <td>
                      {cad(holding.averageCost)}
                      <small className="tw:block tw:text-subtle">
                        {holding.currency || "CAD"}
                      </small>
                    </td>
                    <td>{cad(holding.costBasis)}</td>
                    <td>
                      {cad(holding.lastPrice)}
                      <small className="tw:block tw:text-subtle">
                        {holding.currency || "CAD"} ·{" "}
                        {date(holding.priceDate || holding.asOf)}
                      </small>
                    </td>
                    <td>
                      <strong>{cad(holding.currentValue)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p className="tw:m-0 tw:text-sm tw:text-subtle">
          No holdings recorded.
        </p>
      )}
      {brokerCosts.length > 0 && (
        <Disclosure label="Broker-reported cost basis">
          <p className="tw:text-sm">
            These are the broker’s remaining costs in the holding currency.
            Original executions appear in Buy &amp; sell history when available.
          </p>
          <AccountValues
            rowKeys={brokerCosts.map((row) => row.id)}
            columns={[
              "Holding",
              "Average per share",
              "Remaining cost",
              "CAD acquisition cost",
            ]}
            rows={brokerCosts.map((row) => [
              row.symbol || row.name,
              `${cad(row.averageCost)} ${row.currency || "CAD"}`,
              `${cad(row.nativeCostBasis)} ${row.currency || "CAD"}`,
              has(row.costBasis) ? cad(row.costBasis) : "Unavailable",
            ])}
          />
        </Disclosure>
      )}
      <details className="tw:border-t tw:border-line tw:pt-3">
        <summary className="tw:cursor-pointer tw:font-medium">
          Buy &amp; sell history · {trades.length}
        </summary>
        {trades.length ? (
          <History rows={trades} />
        ) : (
          <p className="tw:text-sm tw:text-subtle">No trades imported.</p>
        )}
      </details>
      <details className="tw:border-t tw:border-line tw:pt-3">
        <summary className="tw:cursor-pointer tw:font-medium">
          Account history &amp; details
        </summary>
        <History rows={other} />
        <dl className="tw:grid tw:grid-cols-[auto_minmax(0,1fr)] tw:gap-2 tw:text-sm">
          <dt>Owner</dt>
          <dd className="tw:m-0 tw:wrap-anywhere">{account.person || "—"}</dd>
          <dt>Institution</dt>
          <dd className="tw:m-0 tw:wrap-anywhere">
            {account.institution || "—"}
          </dd>
          <dt>Value date</dt>
          <dd className="tw:m-0">{date(account.balanceAsOf)}</dd>
        </dl>
        {run?.missingDays ? (
          <p className="tw:text-sm tw:text-subtle">
            {run.missingDays} days have unavailable historical prices.
          </p>
        ) : null}
        {run?.warnings
          ?.filter((warning) => /ambiguous|unavailable/.test(warning))
          .map((warning) => (
            <p className="tw:text-sm tw:text-subtle" key={warning}>
              {warning}
            </p>
          ))}
        <p className="tw:text-sm tw:text-subtle">
          Money in and out includes account transfers. Overall gain includes
          sold investments.
        </p>
      </details>
    </div>
  );
}
export function mountAccountEvidence(
  header: HTMLElement,
  overview: HTMLElement,
  evidence: HTMLElement,
  actions: Actions,
  inputs: Inputs,
) {
  const controlsRoot = createRoot(header),
    overviewRoot = createRoot(overview),
    holdingsRoot = createRoot(evidence);
  controlsRoot.render(<AccountActions {...actions} />);
  overviewRoot.render(<Overview account={inputs.account} run={inputs.run} />);
  return {
    range: (range: string) =>
      holdingsRoot.render(
        <Evidence
          key={inputs.scope + inputs.account.id}
          {...inputs}
          range={range}
        />,
      ),
    dispose: () => {
      controlsRoot.unmount();
      overviewRoot.unmount();
      holdingsRoot.unmount();
    },
  };
}
