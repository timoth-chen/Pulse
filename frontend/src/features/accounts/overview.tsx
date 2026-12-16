import { QueryClient } from "@tanstack/react-query";
import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";
import {
  AccountLabel,
  accountColour,
  FinancialAvatar,
} from "../../components/ui/financial-identity";
import { money } from "../dashboard/reporting/format";

export { mountAccountActivity } from "./activity";
export const loadBalanceViews = () => import("./balance-history");

type Account = {
  key: string;
  name: string;
  balance: number;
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
}: {
  history?: Account["history"];
  type?: string;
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
        style={{ color: accountColour(type) }}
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
  const debt = account.type === "credit" || account.kind === "loan";
  return (
    <li className="tw:flex tw:min-w-0 tw:items-center tw:gap-1 tw:border-t tw:border-line tw:py-0.5">
      <Button
        type="button"
        variant="ghost"
        data-open-account={account.key}
        className="tw:grid! tw:h-auto! tw:min-h-touch tw:w-0 tw:min-w-0 tw:flex-1! tw:grid-cols-[minmax(0,1fr)_auto] tw:justify-stretch! tw:gap-x-3 tw:whitespace-normal tw:px-2 tw:py-2! tw:text-start tw:sm:grid-cols-[minmax(0,1fr)_6rem_minmax(7.5rem,auto)]"
        onClick={() => open(account.key)}
      >
        <span className="tw:min-w-0">
          <AccountLabel name={account.name} type={account.type} />
          <span className="tw:mt-1 tw:flex tw:flex-wrap tw:items-center tw:gap-1.5 tw:text-xs tw:font-normal tw:text-subtle">
            {account.institution}
            {owners.map((owner) => (
              <FinancialAvatar key={owner} name={owner} owner />
            ))}
            {!enabled && <span>Hidden from overview</span>}
          </span>
        </span>
        <span className="tw:hidden tw:sm:block">
          <Trend
            history={account.history}
            type={account.type || account.kind}
          />
        </span>
        <span className="tw:flex tw:items-center tw:justify-self-end tw:gap-2 tw:text-end">
          <span>
            <strong className="tw:block tw:tabular-nums">
              {money(account.balance)}
            </strong>
            <small className="tw:font-normal tw:text-subtle">
              {debt ? "Amount owed" : "Balance"}
            </small>
          </span>
        </span>
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        role="switch"
        aria-checked={enabled}
        aria-label={`Include ${account.name} in overview`}
        title={enabled ? "Hide from overview" : "Include in overview"}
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
      <details key={label} open className="pulse-panel tw:mb-3">
        <summary className="tw:cursor-pointer tw:py-2 tw:font-semibold">
          <span>
            {label}{" "}
            <small className="tw:font-normal tw:text-subtle">
              {items.length}
            </small>
          </span>
          <strong className="tw:float-end tw:tabular-nums">
            {money(
              items.reduce(
                (sum, account) => sum + Math.round(account.balance * 100),
                0,
              ) / 100,
            )}
          </strong>
        </summary>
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
