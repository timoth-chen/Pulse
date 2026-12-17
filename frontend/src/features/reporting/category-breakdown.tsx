import { createRoot, type Root } from "react-dom/client";
import { Button } from "../../components/ui/button";
import {
  categoryBar,
  financialColour,
} from "../../components/ui/financial-colour";
import {
  CategoryEmoji,
  type CategoryIdentity,
} from "../../components/ui/financial-identity";
import { money, signedMoney } from "../dashboard/reporting/format";

type Row = {
  label: string;
  group?: string;
  gross: number;
  adjustments: number;
  identity?: CategoryIdentity;
};

type Breakdown = {
  income: Row[];
  expense: Row[];
  grouping: string;
};
type Kind = "income" | "expense";
const percent = new Intl.NumberFormat("en-CA", {
  style: "percent",
  maximumFractionDigits: 1,
});
const sections = {
  income: {
    title: "Income",
    gross: "Gross income",
    adjustments: "Income reversals",
    net: "Net income",
  },
  expense: {
    title: "Spending",
    gross: "Gross spending",
    adjustments: "Expense credits",
    net: "Net spending",
  },
} as const;

function BreakdownSection({
  rows,
  kind,
  showGroup,
  drill,
}: {
  rows: Row[];
  kind: Kind;
  showGroup: boolean;
  drill: (label: string, kind: Kind) => void;
}) {
  const labels = sections[kind];
  const gross = rows.reduce(
    (total, row) => total + Math.round(row.gross * 100),
    0,
  );
  const credits = rows.reduce(
    (total, row) => total + Math.round(row.adjustments * 100),
    0,
  );
  const composition = rows
    .filter(({ gross }) => gross > 0)
    .sort((a, b) => b.gross - a.gross);
  const offsets = rows
    .filter(({ adjustments }) => adjustments > 0)
    .sort((a, b) => b.adjustments - a.adjustments);

  function category(row: Row) {
    return (
      <span className="tw:flex tw:min-w-0 tw:items-center tw:gap-2">
        {row.identity && (
          <CategoryEmoji
            emoji={row.identity.resolvedEmoji || row.identity.defaultEmoji}
          />
        )}
        <span className="tw:min-w-0 tw:wrap-anywhere">
          {row.label}
          {showGroup && (
            <small className="tw:block tw:text-xs tw:font-normal tw:text-subtle">
              {row.group}
            </small>
          )}
        </span>
      </span>
    );
  }
  return (
    <section className="tw:min-w-0">
      <div className="tw:mb-2 tw:flex tw:flex-wrap tw:items-baseline tw:justify-between tw:gap-x-4 tw:gap-y-2">
        <h4 className="tw:m-0 tw:text-base tw:font-semibold">{labels.title}</h4>
        {rows.length > 0 && (
          <dl className="tw:m-0 tw:flex tw:flex-wrap tw:gap-x-4 tw:gap-y-1 tw:text-xs tw:tabular-nums">
            {[
              [labels.gross, money(gross / 100)],
              [labels.adjustments, money(credits / 100)],
              [labels.net, signedMoney((gross - credits) / 100)],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="tw:text-subtle">{label}</dt>
                <dd className="tw:m-0 tw:font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      {composition.length > 0 ? (
        <>
          <p className="tw:m-0 tw:mb-1 tw:px-2 tw:text-xs tw:text-subtle">
            Share of {labels.gross.toLowerCase()}
          </p>
          <ul className="tw:m-0 tw:list-none tw:p-0">
            {composition.map((row) => {
              const percentage = (row.gross * 10000) / gross;
              const colour = row.identity?.identityColor
                ? categoryBar(row.identity.identityColor)
                : financialColour(kind);
              return (
                <li key={row.label}>
                  <Button
                    type="button"
                    variant="ghost"
                    className="tw:grid! tw:h-auto! tw:min-h-9! tw:w-full tw:min-w-0 tw:grid-cols-[minmax(0,1fr)_auto_3.5rem] tw:justify-stretch! tw:gap-x-3 tw:gap-y-1 tw:whitespace-normal tw:px-2 tw:py-1.5! tw:text-start tw:md:grid-cols-[minmax(9rem,1fr)_minmax(7rem,1.6fr)_minmax(6rem,auto)_3.5rem]"
                    onClick={() => drill(row.label, kind)}
                  >
                    {category(row)}
                    <span
                      aria-hidden
                      className="tw:order-last tw:col-span-full tw:h-2 tw:min-w-0 tw:overflow-hidden tw:rounded-full tw:bg-quiet tw:md:order-none tw:md:col-span-1"
                    >
                      <span
                        data-gross-bar
                        className="tw:block tw:h-full tw:rounded-full"
                        style={{
                          width: `${percentage}%`,
                          backgroundColor: colour,
                        }}
                      />
                    </span>
                    <span className="tw:text-end tw:tabular-nums">
                      {money(row.gross)}
                    </span>
                    <span className="tw:text-end tw:text-xs tw:text-subtle tw:tabular-nums">
                      {percent.format(percentage / 100)}
                    </span>
                  </Button>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <p className="tw:px-2 tw:text-sm tw:text-subtle">
          {offsets.length
            ? `No ${labels.gross.toLowerCase()} recorded.`
            : "No matching activity."}
        </p>
      )}
      {offsets.length > 0 && (
        <details className="tw:mt-2 tw:border-t tw:border-line tw:pt-2">
          <summary className="tw:cursor-pointer tw:px-2 tw:text-sm tw:font-medium">
            {labels.adjustments} by category
          </summary>
          <ul className="tw:m-0 tw:list-none tw:p-0">
            {offsets.map((row) => (
              <li key={row.label}>
                <Button
                  type="button"
                  variant="ghost"
                  className="tw:h-auto! tw:min-h-9! tw:w-full tw:justify-between tw:whitespace-normal tw:px-2 tw:py-1.5! tw:text-start"
                  onClick={() => drill(row.label, kind)}
                >
                  {category(row)}
                  <span className="tw:shrink-0 tw:tabular-nums">
                    {signedMoney(-row.adjustments)}
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

const roots = new WeakMap<HTMLElement, Root>();
export function renderCategoryBreakdown(
  host: HTMLElement,
  data: Breakdown,
  mode: "cashflow" | "income" | "spending",
  drill: (label: string, kind: Kind) => void,
) {
  if (!roots.has(host)) roots.set(host, createRoot(host));
  roots.get(host)?.render(
    <div className="pulse-dashboard-ui tw:grid tw:gap-6">
      {mode !== "spending" && (
        <BreakdownSection
          kind="income"
          rows={data.income}
          showGroup={data.grouping === "both"}
          drill={drill}
        />
      )}
      {mode !== "income" && (
        <BreakdownSection
          kind="expense"
          rows={data.expense}
          showGroup={data.grouping === "both"}
          drill={drill}
        />
      )}
    </div>,
  );
}

export function clearCategoryBreakdown(host: HTMLElement) {
  roots.get(host)?.unmount();
  roots.delete(host);
}
