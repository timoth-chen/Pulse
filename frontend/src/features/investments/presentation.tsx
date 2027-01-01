import { Tabs } from "@base-ui/react/tabs";
import { ArrowUpRight, ChevronRight, Eye, EyeOff } from "lucide-react";
import { createElement, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { accountPath } from "../../app/shell/routes";
import { money } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import { FieldSelect } from "../../components/ui/select";

export * as investmentPortfolioModel from "./portfolio-composition.mjs";

type Account = {
  id: string;
  name: string;
  person?: string;
  balance?: number;
  includeInOverview?: boolean;
};
type GroupProps = {
  accounts: Account[];
  openGroups: Set<string>;
  toggle: (id: string, open: boolean) => void;
  visibility: (account: Account) => Promise<void>;
  error: (message: string) => void;
};
function AccountGroup({
  account,
  initialOpen,
  toggle,
  visibility,
  error,
}: {
  account: Account;
  initialOpen: boolean;
  toggle: GroupProps["toggle"];
  visibility: GroupProps["visibility"];
  error: GroupProps["error"];
}) {
  const [open, setOpen] = useState(initialOpen);
  const [busy, setBusy] = useState(false);
  const included = account.includeInOverview !== false;
  async function change() {
    setBusy(true);
    try {
      await visibility(account);
    } catch (failure) {
      error(
        failure instanceof Error
          ? failure.message
          : "Could not update account visibility.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="tw:relative" data-investment-account-shell>
      <details
        className="tw:group tw:mb-4 tw:rounded-xl tw:border tw:border-line tw:bg-panel"
        data-investment-account-group={account.id}
        open={open}
        onToggle={(event) => {
          const next = event.currentTarget.open;
          setOpen(next);
          toggle(account.id, next);
        }}
      >
        <summary className="tw:flex tw:min-w-0 tw:cursor-pointer tw:list-none tw:items-center tw:gap-2 tw:p-4 tw:pe-25! tw:sm:p-5 tw:[&::-webkit-details-marker]:hidden">
          <ChevronRight
            aria-hidden
            className="tw:size-5 tw:shrink-0 tw:text-subtle tw:transition-transform tw:group-open:rotate-90"
          />
          <span className="tw:min-w-0 tw:flex-1 tw:wrap-anywhere tw:font-semibold">
            {account.name}
            {account.person && (
              <small className="tw:block tw:font-normal">
                {account.person}
              </small>
            )}
          </span>
          <strong className="tw:shrink-0 tw:tabular-nums">
            {money(account.balance || 0)}
          </strong>
        </summary>
        <div data-clean-content className="tw:min-w-0 tw:px-3 tw:pb-3" />
      </details>
      <div
        className="tw:absolute tw:end-2 tw:top-3 tw:flex tw:items-center"
        data-investment-visibility-slot
      >
        <a
          href={accountPath(`account:${account.id}`)}
          className="tw:inline-flex tw:size-10 tw:items-center tw:justify-center tw:text-subtle tw:hover:text-primary"
          aria-label={`Open ${account.name}`}
          title="Account details"
        >
          <ArrowUpRight aria-hidden className="tw:size-4" />
        </a>
        <Button
          variant="ghost"
          size="icon"
          role="switch"
          aria-checked={included}
          aria-label={`Include ${account.name} in totals`}
          title={included ? "Hide from totals" : "Include in totals"}
          data-investment-visibility={account.id}
          disabled={busy}
          onClick={() => void change()}
        >
          {included ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
        </Button>
      </div>
    </div>
  );
}
export function mountInvestmentGroups(host: HTMLElement, props: GroupProps) {
  const root = createRoot(host);
  flushSync(() =>
    root.render(
      <div className="pulse-dashboard-ui tw:min-w-0">
        {props.accounts.length ? (
          props.accounts.map((account) => (
            <AccountGroup
              key={account.id}
              account={account}
              initialOpen={props.openGroups.has(account.id)}
              toggle={props.toggle}
              visibility={props.visibility}
              error={props.error}
            />
          ))
        ) : (
          <section className="pulse-panel">
            <p className="tw:text-subtle">
              Create an investment account in Accounts, then add holdings or
              upload a statement.
            </p>
          </section>
        )}
      </div>,
    ),
  );
  return () => root.unmount();
}

type View = "history" | "allocation";
type Preference = { view: View; group: string };
type VisualProps = {
  keyName: string;
  name: string;
  chartKey: string;
  groups: { value: string; label: string }[];
  renderAllocation: (host: HTMLElement, group: string) => void;
};
const preferences = new Map<string, Preference>();
function initialPreference(
  key: string,
  groups: VisualProps["groups"],
): Preference {
  const cached = preferences.get(key);
  if (cached) return cached;
  let saved: Preference | undefined;
  try {
    saved = JSON.parse(
      localStorage.getItem(`pulse-investment-view:${key}`) || "null",
    );
  } catch {}
  return {
    view: saved?.view === "allocation" ? "allocation" : "history",
    group: groups.some((option) => option.value === saved?.group)
      ? saved?.group || ""
      : key === "portfolio"
        ? "account"
        : "holding",
  };
}
function Visual({
  keyName,
  name,
  chartKey,
  groups,
  renderAllocation,
}: VisualProps) {
  const [pref, setPref] = useState(() => initialPreference(keyName, groups));
  const allocation = useRef<HTMLDivElement>(null);
  function update(next: Preference) {
    setPref(next);
    preferences.set(keyName, next);
    try {
      localStorage.setItem(
        `pulse-investment-view:${keyName}`,
        JSON.stringify(next),
      );
    } catch {}
  }
  useEffect(() => {
    if (pref.view === "allocation" && allocation.current)
      renderAllocation(allocation.current, pref.group);
  }, [pref.view, pref.group, renderAllocation]);
  return (
    <Tabs.Root
      className="pulse-dashboard-ui tw:grid tw:min-w-0 tw:grid-cols-[minmax(0,1fr)] tw:gap-3"
      value={pref.view}
      onValueChange={(value) =>
        update({
          ...pref,
          view: value === "allocation" ? "allocation" : "history",
        })
      }
    >
      <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2">
        <Tabs.List
          activateOnFocus
          aria-label={`${name} chart view`}
          className="tw:inline-flex tw:gap-1 tw:rounded-lg tw:bg-quiet tw:p-1"
        >
          {(["history", "allocation"] as const).map((value) => (
            <Tabs.Tab
              key={value}
              value={value}
              render={
                <Button
                  variant="ghost"
                  size="compact"
                  className="tw:data-active:bg-panel! tw:data-active:text-ink tw:data-active:shadow-sm"
                />
              }
            >
              {value === "history" ? "History" : "Allocation"}
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {pref.view === "allocation" && (
          <FieldSelect
            label={`Group allocation for ${keyName === "portfolio" ? "portfolio" : name}`}
            value={pref.group}
            options={groups}
            compact
            onChange={(group) => update({ ...pref, group })}
          />
        )}
      </div>
      <Tabs.Panel
        value="history"
        data-investment-panel="history"
        keepMounted
        className="tw:min-w-0"
      >
        {createElement("pulse-investment-history", {
          class: "tw:block tw:min-w-0 tw:w-full",
          "data-inv-chart": chartKey,
        })}
      </Tabs.Panel>
      <Tabs.Panel
        value="allocation"
        data-investment-panel="allocation"
        className="tw:min-w-0"
      >
        <div ref={allocation} />
      </Tabs.Panel>
    </Tabs.Root>
  );
}
export function mountInvestmentVisual(host: HTMLElement, props: VisualProps) {
  const root = createRoot(host);
  flushSync(() => root.render(<Visual {...props} />));
  return () => root.unmount();
}

export function mountInvestmentTotals(
  host: HTMLElement,
  values: { label: string; value: string }[],
) {
  const root = createRoot(host);
  flushSync(() =>
    root.render(
      <dl className="pulse-dashboard-ui tw:m-0 tw:mb-5 tw:grid tw:grid-cols-2 tw:gap-3 tw:lg:grid-cols-3 tw:lg:gap-4">
        {values.map(({ label, value }, index) => (
          <div
            key={label}
            className={`tw:flex tw:min-w-0 tw:flex-col tw:py-2 ${index === 0 ? "tw:col-span-2 tw:lg:col-span-1" : ""}`}
          >
            <dt className="tw:order-2 tw:mt-1 tw:text-xs tw:text-subtle">
              {label}
            </dt>
            <dd className="tw:order-1 tw:m-0 tw:whitespace-nowrap tw:text-xl tw:font-semibold tw:tabular-nums tw:md:text-2xl">
              <strong>{value}</strong>
            </dd>
          </div>
        ))}
      </dl>,
    ),
  );
  return () => root.unmount();
}
