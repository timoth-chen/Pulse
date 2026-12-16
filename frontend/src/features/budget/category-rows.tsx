import { Ellipsis } from "lucide-react";
import { createPortal, flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";
import {
  type CategoryIdentity,
  CategoryLabel,
} from "../../components/ui/financial-identity";
import { money } from "../dashboard/reporting/format";

type Category = CategoryIdentity & { groupColor?: string; groupEmoji?: string };
type Row = {
  category: string;
  key: string;
  parent: boolean;
  income: boolean;
  kind: string;
  planned: number;
  actual: number;
  remaining: number;
  actualTone: string;
  pooled: boolean;
  usesParent: boolean;
  estimate?: { label: string; detail: string };
  progress: { fill: number; label: string; state: string };
  shares: { id: string; label: string; description: string; rate: string }[];
};
const toneFor: Record<string, string> = {
  Fixed: "fixed",
  Flexible: "flexible",
  "Non-monthly": "non-monthly",
};

function BudgetCategoryRow({
  row,
  identity,
}: {
  row: Row;
  identity?: Category;
}) {
  const {
    category,
    parent,
    key,
    income,
    kind,
    planned,
    actual,
    remaining,
    pooled,
    usesParent,
    progress,
  } = row;
  const label =
    "tw:block tw:text-xs tw:font-normal tw:text-subtle tw:min-[701px]:hidden";
  const tone = income ? "income" : toneFor[kind];
  return (
    <div
      className="budget-table-row tw:min-w-0 tw:items-center tw:gap-2 tw:py-2 tw:max-[700px]:grid-cols-[repeat(3,minmax(0,1fr))_auto]! tw:max-[700px]:text-start!"
      data-budget-category={category}
    >
      <div className="tw:flex tw:min-w-0 tw:flex-wrap tw:items-center tw:gap-1 tw:max-[700px]:col-span-3">
        <Button
          type="button"
          variant="ghost"
          size="compact"
          data-budget-transactions={key}
          aria-label={`View ${category} transactions`}
          className="tw:h-auto! tw:max-w-full tw:p-0! tw:text-start! tw:whitespace-normal"
        >
          <CategoryLabel
            {...identity}
            name={category}
            {...(parent
              ? {
                  identityColor: identity?.groupColor,
                  resolvedEmoji: identity?.groupEmoji,
                }
              : {})}
          />
        </Button>
        {row.estimate && (
          <span
            className="tw:text-xs tw:text-subtle"
            title={row.estimate.detail}
          >
            {row.estimate.label}
          </span>
        )}
        {row.shares.map((share) => (
          <Button
            key={share.id}
            variant="outline"
            size="compact"
            title={share.description}
            aria-label={share.label}
            data-inline-bill-share={share.id}
          >
            {share.rate}
          </Button>
        ))}
      </div>
      <div className="tw:min-w-0 tw:max-[700px]:col-span-4 tw:max-[700px]:row-start-2">
        {!pooled && (
          <progress
            className="pulse-progress tw:block tw:w-full"
            value={progress.fill}
            max={100}
            data-over={progress.state === "over"}
            data-tone={tone}
            title={progress.label}
            aria-label={`${category} budget progress`}
            aria-valuetext={progress.label}
          />
        )}
      </div>
      {income && (
        <small className="tw:text-subtle tw:max-[700px]:hidden">{kind}</small>
      )}
      <div className="tw:min-w-0 tw:wrap-anywhere tw:max-[700px]:row-start-3">
        <span className={label}>Planned</span>
        <Button
          variant="ghost"
          size="compact"
          data-budget-inline={key}
          aria-label={`Edit ${category} planned amount`}
          className="tw:h-auto! tw:max-w-full tw:p-0! tw:whitespace-normal tw:tabular-nums tw:wrap-anywhere"
        >
          {pooled ? "—" : money(planned)}
        </Button>
      </div>
      <div className="tw:min-w-0 tw:wrap-anywhere tw:max-[700px]:row-start-3">
        <span className={label}>{income ? "Received" : "Spent"}</span>
        <strong className={row.actualTone}>{money(actual)}</strong>
      </div>
      <div className="tw:min-w-0 tw:wrap-anywhere tw:max-[700px]:row-start-3">
        <span className={label}>
          {income ? "Still expected" : "Left to spend"}
        </span>
        <span
          className={
            pooled || usesParent
              ? "tw:text-subtle"
              : remaining < 0
                ? "amount-neg"
                : remaining > 0
                  ? "amount-pos"
                  : ""
          }
        >
          {pooled
            ? "From pool"
            : usesParent
              ? "Uses parent budget"
              : money(remaining)}
        </span>
      </div>
      <Button
        variant="ghost"
        size="compact"
        data-budget-actions={key}
        aria-label={`Actions for ${category}`}
        className="tw:justify-self-end tw:max-[700px]:col-start-4 tw:max-[700px]:row-start-1"
      >
        <Ellipsis aria-hidden />
      </Button>
    </div>
  );
}

export function mountBudgetCategoryRows(table: HTMLElement) {
  const root = createRoot(document.createElement("div"));
  return (rows: Row[], catalogue: Category[]) => {
    const children = new Map(
      catalogue.map((category) => [category.name, category]),
    );
    const parents = new Map(
      catalogue.map((category) => [category.group, category]),
    );
    const hosts = Array.from(
      table.querySelectorAll<HTMLElement>("[data-budget-line]"),
    );
    flushSync(() => {
      root.render(
        hosts.map((host, index) => {
          const row = rows[index];
          if (!row) return null;
          const identity = row.parent
            ? parents.get(row.category)
            : children.get(row.category);
          return createPortal(
            <BudgetCategoryRow row={row} identity={identity} />,
            host,
            index.toString(),
          );
        }),
      );
    });
  };
}
