import { createRoot, type Root } from "react-dom/client";
import { Button } from "../../components/ui/button";
import { financialColour } from "../../components/ui/financial-colour";
import {
  type CategoryIdentity,
  CategoryLabel,
} from "../../components/ui/financial-identity";
import { money, signedMoney } from "../dashboard/reporting/format";

type Row = {
  label: string;
  group?: string;
  total: number;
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
  const scale = Math.max(
    1,
    ...rows.map((row) => Math.max(row.gross, row.adjustments)),
  );
  return (
    <section className="tw:min-w-0">
      <h4 className="tw:mb-2 tw:text-base tw:font-semibold">{labels.title}</h4>
      {rows.length ? (
        <>
          <dl className="tw:mb-3 tw:flex tw:flex-wrap tw:gap-x-4 tw:gap-y-2 tw:text-xs tw:tabular-nums">
            {[
              [labels.gross, money(gross / 100)],
              [labels.adjustments, money(credits / 100)],
              [labels.net, money((gross - credits) / 100)],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="tw:text-subtle">{label}</dt>
                <dd className="tw:m-0 tw:font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          <ul className="tw:m-0 tw:list-none tw:divide-y tw:divide-line tw:p-0">
            {rows.map((row) => {
              const color =
                row.identity?.identityColor || financialColour(kind);
              const share =
                gross > 0 ? Math.round((row.gross * 10000) / gross) : 0;
              return (
                <li key={row.label}>
                  <Button
                    type="button"
                    variant="ghost"
                    className="tw:grid! tw:h-auto! tw:w-full tw:min-w-0 tw:grid-cols-[minmax(0,1fr)_auto] tw:justify-stretch tw:gap-x-3 tw:gap-y-1 tw:whitespace-normal tw:px-2 tw:py-2! tw:text-start"
                    onClick={() => drill(row.label, kind)}
                  >
                    <span className="tw:min-w-0 tw:wrap-anywhere">
                      {showGroup && (
                        <span className="tw:block tw:text-xs tw:text-subtle">
                          {row.group}
                        </span>
                      )}
                      {row.identity ? (
                        <CategoryLabel {...row.identity} />
                      ) : (
                        row.label
                      )}
                    </span>
                    <span className="tw:text-right tw:tabular-nums">
                      {row.total < 0
                        ? signedMoney(row.total)
                        : money(row.total)}
                      {row.gross > 0 && (
                        <small className="tw:block tw:text-xs tw:font-normal tw:text-subtle">
                          {share}% of {labels.gross.toLowerCase()}
                        </small>
                      )}
                    </span>
                    <span
                      aria-hidden
                      className="tw:col-span-2 tw:flex tw:h-1.5 tw:overflow-hidden tw:rounded-full tw:bg-quiet"
                    >
                      {!!credits && (
                        <span className="tw:flex tw:w-1/2 tw:justify-end tw:border-e tw:border-control">
                          <span
                            className="tw:rounded-s-full"
                            style={{
                              width: `${(row.adjustments / scale) * 100}%`,
                              backgroundColor: color,
                            }}
                          />
                        </span>
                      )}
                      <span className={credits ? "tw:w-1/2" : "tw:w-full"}>
                        <span
                          className="tw:block tw:h-full tw:rounded-e-full"
                          style={{
                            width: `${(row.gross / scale) * 100}%`,
                            backgroundColor: color,
                          }}
                        />
                      </span>
                    </span>
                    {row.adjustments > 0 && (
                      <small className="tw:col-span-2 tw:text-xs tw:font-normal tw:text-subtle">
                        {labels.adjustments} {signedMoney(-row.adjustments)}
                      </small>
                    )}
                  </Button>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <p className="tw:text-sm tw:text-subtle">No matching activity.</p>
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
    <div className="pulse-dashboard-ui tw:grid tw:gap-5 tw:lg:grid-cols-[repeat(auto-fit,minmax(17rem,1fr))]">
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
