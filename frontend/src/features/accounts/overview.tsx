import { QueryClient } from "@tanstack/react-query";
import { ChevronDown, Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  AccountLabel,
  accountColour,
  FinancialAvatar,
} from "../../components/financial/financial-identity";
import { money } from "../../components/financial/format";
import { Button } from "../../components/ui/button";

export { mountAccountActivity } from "./activity";
export { mountAccountImportMenu } from "./import-menu";
export { mountAccountsSummary } from "./summary";
export const loadBalanceViews = () => import("./balance-history");
export const loadObservedBalance = () => import("./observed-balance");
export const loadAssetFacts = () => import("./asset-facts");
export const loadAccountEditor = () => import("./account-editor");
export const loadCardCycles = () => import("./card-cycles");
export const loadCardRewards = () => import("./rewards");
export const loadVehicleValue = () => import("./vehicle-value");

type Account = {
  key: string;
  name: string;
  balance: number;
  reportingBalance?: number;
  type?: string;
  kind?: "account" | "loan";
  person?: string;
  owners?: string[];
  institution?: string;
  includeInOverview?: boolean;
  history?: { date: string; balance: number }[];
};
type Group = { label: string; items: Account[] };
type Props = {
  scope: string;
  groups: Group[];
  search: string;
  sort: string;
  open: (key: string) => void;
  show: (key: string, visible: boolean) => Promise<void>;
};
const comparisons: Record<string, (a: Account, b: Account) => number> = {
  balance: (a, b) => Math.abs(b.balance) - Math.abs(a.balance),
  "balance-asc": (a, b) => Math.abs(a.balance) - Math.abs(b.balance),
  institution: (a, b) =>
    (a.institution || "").localeCompare(b.institution || ""),
  "name-desc": (a, b) => b.name.localeCompare(a.name),
};
function Trend({
  history = [],
  type,
  subdued,
}: {
  history?: Account["history"];
  type?: string;
  subdued?: boolean;
}) {
  const points = [
    ...new Map(history.map((point) => [point.date, point])).values(),
  ];
  if (points.length < 2)
    return <span className="tw:text-xs tw:text-subtle">Building history</span>;
  const low = Math.min(...points.map(({ balance }) => balance));
  const high = Math.max(...points.map(({ balance }) => balance));
  const coordinates = points
    .map(
      ({ balance }, index) =>
        `${3 + (index / (points.length - 1)) * 94},${27 - ((balance - low) / Math.max(1, high - low)) * 22}`,
    )
    .join(" ");
  return (
    <span role="img" aria-label="Recorded balance trend">
      <svg
        aria-hidden
        viewBox="0 0 100 32"
        className="tw:h-7! tw:w-22!"
        style={subdued ? undefined : { color: accountColour(type) }}
      >
        <polyline
          points={coordinates}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        />
      </svg>
    </span>
  );
}
function AccountRow({
  account,
  open,
  show,
}: {
  account: Account;
  open: Props["open"];
  show: Props["show"];
}) {
  const [busy, setBusy] = useState(false);
  const enabled = account.includeInOverview !== false;
  const owners = account.owners?.length
    ? account.owners
    : account.person
      ? [account.person]
      : [];
  return (
    <li
      data-overview-visible={enabled}
      className="tw:flex tw:min-w-0 tw:items-center tw:gap-1 tw:border-t tw:border-line tw:py-0.5 tw:data-[overview-visible=false]:bg-quiet"
    >
      <Button
        type="button"
        variant="ghost"
        data-open-account={account.key}
        className={`tw:grid! tw:h-auto! tw:min-h-touch tw:w-0 tw:min-w-0 tw:flex-1! tw:grid-cols-[minmax(0,1fr)_2rem_6.25rem] tw:justify-stretch! tw:gap-x-2 tw:whitespace-normal tw:px-2 tw:py-1.5! tw:text-start tw:sm:grid-cols-[minmax(0,1fr)_3rem_6rem_8rem] ${enabled ? "" : "tw:text-subtle!"}`}
        onClick={() => open(account.key)}
      >
        <span className="tw:min-w-0">
          <AccountLabel
            name={account.name}
            type={account.type || account.kind}
            subdued={!enabled}
          />
          {account.institution && (
            <span className="tw:block tw:pe-1 tw:text-xs tw:font-normal tw:wrap-anywhere tw:text-subtle">
              {account.institution}
            </span>
          )}
        </span>
        <span
          className="tw:flex tw:flex-wrap tw:items-center tw:gap-0.5"
          data-account-owners
        >
          {owners.map((owner) => (
            <FinancialAvatar key={owner} name={owner} owner />
          ))}
        </span>
        <span className="tw:hidden tw:sm:block tw:text-subtle">
          <Trend
            history={account.history}
            type={account.type || account.kind}
            subdued={!enabled}
          />
        </span>
        <strong className="tw:text-right tw:font-semibold tw:tabular-nums tw:wrap-anywhere">
          {money(account.reportingBalance ?? account.balance)}
          {account.reportingBalance !== undefined &&
            account.reportingBalance !== account.balance && (
              <span className="tw:block tw:text-xs tw:font-normal tw:text-subtle">
                of {money(account.balance)}
              </span>
            )}
        </strong>
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        role="switch"
        aria-checked={enabled}
        aria-label={`Include ${account.name} in overview`}
        title={
          enabled
            ? "Exclude from overview and aggregate net worth"
            : "Include in overview and aggregate net worth"
        }
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await show(account.key, !enabled);
          } finally {
            setBusy(false);
          }
        }}
      >
        {enabled ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
      </Button>
    </li>
  );
}
function Overview({ groups, search, sort, open, show }: Props) {
  const query = search.trim().toLowerCase();
  const visible = groups
    .map((group) => ({
      ...group,
      items: group.items
        .filter((item) =>
          `${item.name} ${item.person || ""} ${item.institution || ""}`
            .toLowerCase()
            .includes(query),
        )
        .sort(comparisons[sort] ?? ((a, b) => a.name.localeCompare(b.name))),
    }))
    .filter(({ items }) => items.length);
  return visible.length ? (
    visible.map(({ label, items }) => (
      <details key={label} open className="pulse-panel tw:group tw:mb-3">
        <summary className="tw:flex tw:cursor-pointer tw:list-none tw:items-center tw:gap-1.5 tw:py-2 tw:font-semibold tw:[&::-webkit-details-marker]:hidden">
          <ChevronDown
            size={16}
            aria-hidden
            className="tw:shrink-0 tw:-rotate-90 tw:group-open:rotate-0"
          />
          <span>
            {label}{" "}
            <small className="tw:font-normal tw:text-subtle">
              {items.length}
            </small>
          </span>
          <strong className="tw:ms-auto tw:text-end tw:tabular-nums">
            {money(
              items.reduce(
                (sum, account) =>
                  sum +
                  Math.round(
                    (account.reportingBalance ?? account.balance) * 100,
                  ),
                0,
              ) / 100,
            )}
          </strong>
        </summary>
        {items.some(({ includeInOverview }) => includeInOverview === false) && (
          <p className="tw:mb-2 tw:text-xs tw:text-subtle">
            Group total includes hidden accounts. Aggregate net worth excludes
            them.
          </p>
        )}
        <ul className="tw:m-0 tw:list-none tw:p-0">
          {items.map((account) => (
            <AccountRow
              key={account.key}
              account={account}
              open={open}
              show={show}
            />
          ))}
        </ul>
      </details>
    ))
  ) : (
    <p className="tw:text-sm tw:text-subtle">
      No accounts match these filters.
    </p>
  );
}

const client = new QueryClient({
  defaultOptions: { queries: { retry: false, gcTime: 120_000 } },
});
export function readAccounts<Response>({
  profile,
  owner,
  url,
  get,
}: {
  profile: string;
  owner: string;
  url: string;
  get: (url: string) => Promise<Response>;
}) {
  return client.fetchQuery({
    queryKey: ["accounts", profile, owner, url],
    queryFn: () => get(url),
  });
}
export function mountAccountsOverview(host: HTMLElement) {
  const root = createRoot(host);
  return {
    render: (props: Props) =>
      root.render(<Overview key={props.scope} {...props} />),
    clear: () => root.render(null),
  };
}

export const loadAccountDetailFrame = () => import("./detail-frame");
