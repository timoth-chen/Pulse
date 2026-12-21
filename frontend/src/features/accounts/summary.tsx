import { useState } from "react";
import { createRoot } from "react-dom/client";
import { money } from "../../components/financial/format";
import { Button } from "../../components/ui/button";

type Group = { id: string; label: string; total: number };
type Summary = {
  assets: Group[];
  liabilities: Group[];
  totalAssets: number;
  totalLiabilities: number;
  netWorth: number;
};

const tones: Record<string, string> = {
  cash: "var(--finance-income)",
  investments: "var(--finance-investment)",
  other: "var(--finance-yield)",
  credit: "var(--finance-card-charge)",
  loans: "var(--dash-negative)",
};

function BalanceSummary({
  label,
  total,
  groups,
  percent,
}: {
  label: "Assets" | "Liabilities";
  total: number;
  groups: Group[];
  percent: boolean;
}) {
  const liabilities = label === "Liabilities";
  const tone = (id: string) => {
    if (liabilities) return id === "loans" ? tones.loans : tones.credit;
    if (id === "credit" || id === "loans") return tones.cash;
    return tones[id] ?? "var(--dash-muted)";
  };
  return (
    <section aria-label={label} className="tw:border-t tw:border-line tw:py-4">
      <div className="tw:flex tw:flex-wrap tw:justify-between tw:gap-x-3 tw:gap-y-1 tw:text-sm tw:font-semibold">
        <span>{label}</span>
        <span className="tw:whitespace-nowrap tw:tabular-nums">
          {money(total)}
        </span>
      </div>
      <div
        aria-hidden
        className="tw:my-3 tw:flex tw:h-2 tw:gap-0.5 tw:overflow-hidden tw:rounded-sm tw:bg-quiet"
      >
        {groups.map(({ id, total: balance }) => (
          <span
            key={id}
            className="tw:min-w-0"
            style={{ flex: balance, backgroundColor: tone(id) }}
          />
        ))}
      </div>
      {groups.length ? (
        <dl className="tw:m-0 tw:grid tw:gap-2 tw:text-sm">
          {groups.map(({ id, label, total: balance }) => (
            <div
              key={id}
              className="tw:grid tw:grid-cols-[minmax(0,1fr)_auto] tw:items-baseline tw:gap-3"
            >
              <dt className="tw:flex tw:min-w-0 tw:items-baseline tw:gap-2 tw:wrap-anywhere">
                <span
                  aria-hidden
                  className="tw:size-1.5 tw:shrink-0 tw:rounded-full"
                  style={{ backgroundColor: tone(id) }}
                />
                {label}
              </dt>
              <dd
                className="tw:m-0 tw:whitespace-nowrap tw:text-end tw:tabular-nums"
                style={{
                  color:
                    liabilities || id === "cash" || id === "investments"
                      ? tone(id)
                      : undefined,
                }}
              >
                {percent
                  ? `${(total ? (balance / total) * 100 : 0).toFixed(1)}%`
                  : money(balance)}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="tw:m-0 tw:text-sm tw:text-subtle">
          Nothing recorded yet.
        </p>
      )}
    </section>
  );
}

function AccountsSummary({ data }: { data: Summary }) {
  const [percent, setPercent] = useState(false);
  return (
    <>
      <div className="tw:mb-3 tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2">
        <h3 className="pulse-heading tw:m-0!">At a glance</h3>
        <fieldset
          className="tw:m-0 tw:flex tw:rounded-md tw:border-0 tw:bg-quiet tw:p-0.5"
          aria-label="Summary display"
        >
          <Button
            variant={percent ? "ghost" : "outline"}
            size="compact"
            aria-pressed={!percent}
            onClick={() => setPercent(false)}
          >
            Totals
          </Button>
          <Button
            variant={percent ? "outline" : "ghost"}
            size="compact"
            aria-pressed={percent}
            onClick={() => setPercent(true)}
          >
            Percent
          </Button>
        </fieldset>
      </div>
      <BalanceSummary
        label="Assets"
        groups={data.assets}
        total={data.totalAssets}
        percent={percent}
      />
      <BalanceSummary
        label="Liabilities"
        groups={data.liabilities}
        total={data.totalLiabilities}
        percent={percent}
      />
      <div className="tw:flex tw:flex-wrap tw:justify-between tw:gap-x-3 tw:gap-y-1 tw:border-t tw:border-line tw:pt-4 tw:text-sm tw:font-semibold">
        <span>Net worth</span>
        <span className="tw:whitespace-nowrap tw:tabular-nums">
          {money(data.netWorth)}
        </span>
      </div>
    </>
  );
}

export function mountAccountsSummary(host: HTMLElement) {
  const root = createRoot(host);
  return (data: Summary | null) =>
    root.render(data ? <AccountsSummary data={data} /> : null);
}
