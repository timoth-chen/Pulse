import { Menu } from "@base-ui/react/menu";
import { ChevronDown, Ellipsis } from "lucide-react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import {
  type CategoryIdentity,
  CategoryLabel,
} from "../../components/financial/financial-identity";
import { money, today } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import { MenuPopup, menuItemClass } from "../../components/ui/menu";
import { type AmountScope, OccurrenceAmount } from "../bills/occurrence-amount";
import type { BudgetEntry } from "./plan";
import { AmountEditor, type PlanField, ShareEditor } from "./plan-editor";
import type { LedgerRow } from "./review-lifecycle";

type Category = CategoryIdentity & { groupColor?: string; groupEmoji?: string };
type Progress = { fill: number; label: string; state: string };
type Share = {
  previous: Record<string, number>;
  id: string;
  label: string;
  description: string;
  evidence?: string;
  rate: string;
  amount: number;
  people: { name: string; value: number }[];
};
export type Row = {
  entry: BudgetEntry;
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
  estimate?: string;
  progress: Progress;
  funding: string[];
  reviewCredit?: string;
  shares: Share[];
  utilities?: {
    id: string;
    name: string;
    due: string;
    expected: number;
    billed?: number;
    paid?: number;
    outstanding?: number;
    partial?: boolean;
    awaitingMatch?: boolean;
  }[];
};
type Family = {
  key: string;
  title: string;
  name: string;
  person: string;
  planned: number;
  actual: number;
  transactions: LedgerRow;
  open: boolean;
  rows: Row[];
  empty: Row[];
  context: string[];
};
type Section = {
  kind: string;
  planned: number;
  actual: number;
  remaining: number;
  progress: Progress;
  open: boolean;
  canRestore: boolean;
  pool?: { row: Row; reserved: number; spent: number; remaining: number };
  families: Family[];
};
type AllocationField = PlanField & { entry: BudgetEntry };
export type Plan = {
  key: string;
  catalogue: Category[];
  income: Family[];
  sections: Section[];
  canRestoreIncome: boolean;
  onRestore: (type: string, section?: string) => void;
  onFamily: (key: string, open: boolean) => void;
  onSection: (kind: string, open: boolean) => void;
  onTransactions: (row: LedgerRow) => void;
  onAdd: (kind: string, host: HTMLElement) => void;
  actions: (row: Row) => { label: string; danger?: boolean; run: () => void }[];
  onAllowance: () => void;
  onReviewCredit: (billId: string) => void;
  fields: (row: Row) => AllocationField[];
  save: (fields: AllocationField[], values: number[]) => Promise<void>;
  saveShare: (share: Share, values: number[]) => Promise<void>;
  saveUtility: (
    id: string,
    dueDate: string,
    amount: number,
    applyTo: AmountScope,
  ) => Promise<void>;
};
const rowGrid =
  "tw:grid tw:min-w-0 tw:grid-cols-[repeat(3,minmax(0,1fr))_auto] tw:items-center tw:gap-x-2 tw:gap-y-1 tw:md:grid-cols-[minmax(0,1.7fr)_minmax(4rem,.8fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_2.25rem]";
const toneFor: Record<string, string> = {
  Fixed: "fixed",
  Flexible: "flexible",
  "Non-monthly": "non-monthly",
};
function Meter({
  progress,
  kind,
  label,
}: {
  progress: Progress;
  kind: string;
  label: string;
}) {
  return (
    <progress
      className="pulse-progress tw:block tw:w-full"
      value={progress.fill}
      max={100}
      data-over={progress.state === "over"}
      data-tone={toneFor[kind] ?? kind}
      title={progress.label}
      aria-label={label}
      aria-valuetext={progress.label}
    />
  );
}
const moneyClass = "tw:min-w-0 tw:text-end tw:wrap-anywhere tw:tabular-nums";
const mobileLabel =
  "tw:block tw:text-xs tw:font-normal tw:text-subtle tw:md:hidden";
function BudgetCategoryRow({
  row,
  identity,
  plan,
  indented = false,
}: {
  row: Row;
  identity?: Category;
  plan: Plan;
  indented?: boolean;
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
  return (
    <div>
      <div className={`${rowGrid} tw:py-1.5`} data-budget-category={category}>
        <div
          className={`tw:col-span-3 tw:flex tw:min-w-0 tw:flex-wrap tw:items-center tw:gap-1 tw:md:col-span-1 ${indented ? "tw:ps-6" : ""}`}
        >
          <button
            type="button"
            className="tw:min-w-0 tw:cursor-pointer tw:text-start tw:bg-transparent! tw:border-0! tw:shadow-none! tw:p-0! tw:rounded-none! tw:min-h-9 tw:hover:text-primary tw:focus-visible:outline-2 tw:focus-visible:outline-offset-2 tw:focus-visible:outline-primary"
            aria-label={`View transactions for ${category}`}
            onClick={() =>
              plan.onTransactions({
                ...row.entry,
                planSection: parent ? row.entry.planSection : kind,
              })
            }
          >
            {identity ? (
              <CategoryLabel
                presentation="plain"
                {...identity}
                name={category}
                {...(parent
                  ? {
                      identityColor: identity.groupColor,
                      resolvedEmoji: identity.groupEmoji,
                    }
                  : {})}
              />
            ) : (
              <span className="tw:text-sm tw:font-medium tw:wrap-anywhere">
                {category}
              </span>
            )}
          </button>
          {row.utilities?.map((utility) => (
            <div
              key={utility.id}
              className="tw:flex tw:flex-wrap tw:items-center tw:gap-1 tw:text-xs tw:text-subtle"
            >
              <span>
                Estimated {money(utility.expected)} ·{" "}
                {utility.billed == null
                  ? "Awaiting bill"
                  : `Billed ${money(utility.billed)}`}
                {utility.paid != null && ` · Paid ${money(utility.paid)}`}
                {utility.awaitingMatch && " · Awaiting bank match"}
                {utility.partial &&
                  ` · Outstanding ${money(utility.outstanding ?? 0)}`}
              </span>
              {utility.due >= today() &&
                (utility.paid == null || utility.partial) && (
                  <OccurrenceAmount
                    row={{
                      id: utility.id,
                      name: utility.name,
                      date: utility.due,
                      kind: "variable",
                      amount: utility.expected,
                      baseAmount: utility.billed ?? utility.expected,
                      estimatedBase: utility.expected,
                      amountConfirmed: utility.billed != null,
                    }}
                    recurring
                    save={(value, scope) =>
                      plan.saveUtility(utility.id, utility.due, value, scope)
                    }
                  />
                )}
            </div>
          ))}
          {row.reviewCredit && (
            <Button
              type="button"
              size="compact"
              variant="link"
              onClick={() => {
                if (row.reviewCredit) plan.onReviewCredit(row.reviewCredit);
              }}
            >
              Review credit
            </Button>
          )}
          {row.shares.map((share) => (
            <ShareEditor
              key={share.id}
              {...share}
              save={(values) => plan.saveShare(share, values)}
            />
          ))}
        </div>
        <div className="tw:col-span-full tw:row-start-2 tw:md:col-span-1 tw:md:row-start-auto">
          {!pooled && (
            <Meter
              progress={progress}
              kind={income ? "income" : kind}
              label={`${category} budget progress`}
            />
          )}
        </div>
        <div className={moneyClass}>
          <span className={mobileLabel}>{income ? "Expected" : "Planned"}</span>
          <AmountEditor
            label={`Edit ${category} planned amount`}
            display={pooled ? "—" : money(planned)}
            evidence={row.estimate}
            getFields={() => plan.fields(row)}
            save={plan.save}
          />
        </div>
        <div className={moneyClass}>
          <span className={mobileLabel}>{income ? "Received" : "Spent"}</span>
          <strong className={row.actualTone}>{money(actual)}</strong>
        </div>
        <div className={moneyClass}>
          <span className={mobileLabel}>
            {income ? "Still expected" : "Remaining"}
          </span>
          <span
            className={
              pooled || usesParent
                ? "tw:text-subtle"
                : remaining < 0
                  ? "tw:text-negative"
                  : ""
            }
          >
            {pooled
              ? "From pool"
              : usesParent
                ? "Parent pool"
                : money(remaining)}
          </span>
        </div>
        <Menu.Root>
          <Menu.Trigger
            render={
              <Button
                variant="ghost"
                size="icon"
                className="tw:col-start-4 tw:row-start-1 tw:justify-self-end tw:md:col-start-auto tw:md:row-start-auto"
              />
            }
            data-budget-actions={key}
            aria-label={`Actions for ${category}`}
          >
            <Ellipsis aria-hidden />
          </Menu.Trigger>
          <MenuPopup>
            {plan.actions(row).map(({ label, danger, run }) => (
              <Menu.Item
                key={label}
                className={`${menuItemClass} ${danger ? "tw:text-negative" : ""}`}
                onClick={run}
              >
                {label}
              </Menu.Item>
            ))}
          </MenuPopup>
        </Menu.Root>
      </div>
      {row.funding.map((item) => (
        <p key={item} className="tw:m-0 tw:pb-1 tw:text-xs tw:text-subtle">
          {item}
        </p>
      ))}
    </div>
  );
}

function FamilyRows({
  family,
  plan,
  identities,
}: {
  family: Family;
  plan: Plan;
  identities: Map<string, Category>;
}) {
  const parent = identities.get(`parent:${family.name}`);
  const row = (entry: Row, index: number) => (
    <BudgetCategoryRow
      key={`${entry.kind}:${entry.category}:${index}`}
      row={entry}
      identity={identities.get(
        entry.parent ? `parent:${entry.category}` : entry.category,
      )}
      plan={plan}
      indented
    />
  );
  return (
    <div className="tw:relative">
      <details
        open={family.open}
        onToggle={(event) =>
          plan.onFamily(family.key, event.currentTarget.open)
        }
        className="tw:group/family"
      >
        <summary className="tw:flex tw:min-h-9 tw:cursor-pointer tw:list-none tw:items-center tw:gap-2 tw:pe-11 tw:py-2 tw:ps-2 tw:rounded-lg tw:bg-quiet tw:text-sm tw:[&::-webkit-details-marker]:hidden">
          <ChevronDown
            size={16}
            aria-hidden
            className="tw:shrink-0 tw:-rotate-90 tw:group-open/family:rotate-0"
          />
          <button
            type="button"
            className="tw:min-w-0 tw:wrap-anywhere tw:font-semibold tw:text-start tw:cursor-pointer tw:bg-transparent! tw:border-0! tw:shadow-none! tw:p-0! tw:rounded-none! tw:min-h-9 tw:hover:text-primary tw:focus-visible:outline-2 tw:focus-visible:outline-offset-2 tw:focus-visible:outline-primary"
            aria-label={`View transactions for ${family.title}`}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              plan.onTransactions(family.transactions);
            }}
          >
            {parent ? (
              <CategoryLabel
                presentation="plain"
                name={family.name}
                identityColor={parent.groupColor}
                resolvedEmoji={parent.groupEmoji}
              />
            ) : (
              family.name
            )}
            {family.person && (
              <small className="tw:ms-1.5 tw:font-normal tw:text-subtle">
                {family.person}
              </small>
            )}
          </button>
          <span className="tw:ms-auto tw:text-end tw:text-xs tw:text-subtle tw:tabular-nums">
            {money(family.actual)} / {money(family.planned)}
          </span>
        </summary>
        <div className="tw:grid tw:gap-1 tw:py-1">
          {family.rows.map(row)}
          {family.context.map((item) => (
            <p key={item} className="tw:m-0 tw:py-1 tw:text-xs tw:text-subtle">
              {item}
            </p>
          ))}
          {family.empty.length > 0 && (
            <details>
              <summary className="tw:cursor-pointer tw:text-xs tw:text-subtle">
                Other subcategories
              </summary>
              {family.empty.map(row)}
            </details>
          )}
        </div>
      </details>
      <Menu.Root>
        <Menu.Trigger
          render={
            <Button
              variant="ghost"
              size="icon"
              className="tw:absolute tw:end-0 tw:top-0.5"
            />
          }
          aria-label={`Actions for ${family.title}`}
        >
          <Ellipsis aria-hidden />
        </Menu.Trigger>
        <MenuPopup>
          <Menu.Item
            className={menuItemClass}
            onClick={() => plan.onTransactions(family.transactions)}
          >
            View transactions
          </Menu.Item>
        </MenuPopup>
      </Menu.Root>
    </div>
  );
}

function BudgetPlan({ plan }: { plan: Plan }) {
  const identities = new Map<string, Category>();
  for (const category of plan.catalogue) {
    identities.set(category.name, category);
    identities.set(`parent:${category.group}`, category);
  }
  const families = (items: Family[]) =>
    items.map((family) => (
      <FamilyRows
        key={family.key}
        family={family}
        plan={plan}
        identities={identities}
      />
    ));
  return (
    <div className="tw:grid tw:gap-3">
      <details open className="pulse-panel">
        <summary className="tw:cursor-pointer tw:text-base tw:font-semibold">
          Income
        </summary>
        {plan.canRestoreIncome && (
          <Button
            variant="link"
            size="compact"
            onClick={() => plan.onRestore("income")}
          >
            Restore hidden rows
          </Button>
        )}
        {plan.income.length ? (
          families(plan.income)
        ) : (
          <p className="tw:text-sm tw:text-subtle">
            No income plan or received income.
          </p>
        )}
      </details>
      {plan.sections.map((section) => (
        <section
          key={section.kind}
          className="pulse-panel tw:relative"
          data-expense-shell
        >
          <details
            open={section.open}
            data-expense-plan={section.kind}
            onToggle={(event) =>
              plan.onSection(section.kind, event.currentTarget.open)
            }
          >
            <summary className="tw:grid tw:min-h-8 tw:min-w-0 tw:cursor-pointer tw:list-none tw:grid-cols-[repeat(3,minmax(max-content,1fr))] tw:items-center tw:gap-x-2 tw:gap-y-1 tw:lg:grid-cols-[minmax(0,1.7fr)_minmax(4rem,.8fr)_repeat(3,minmax(max-content,1fr))_2.25rem] tw:[&::-webkit-details-marker]:hidden">
              <strong className="tw:col-span-full tw:max-lg:flex tw:max-lg:min-h-9 tw:max-lg:items-center tw:max-lg:pe-10 tw:lg:col-span-1">
                {section.kind} expenses
              </strong>
              <span className="tw:col-span-full tw:row-start-2 tw:lg:col-span-1 tw:lg:row-start-auto">
                <Meter
                  progress={section.progress}
                  kind={section.kind}
                  label={`${section.kind} spending progress`}
                />
              </span>
              {[
                ["Planned", section.planned],
                ["Spent", section.actual],
                ["Remaining", section.remaining],
              ].map(([label, amount]) => (
                <span
                  key={label}
                  className={`${moneyClass} tw:row-start-3 tw:text-sm tw:whitespace-nowrap tw:max-sm:text-[13px] tw:lg:row-start-auto`}
                >
                  <small className="tw:block tw:text-xs tw:text-subtle">
                    {label}
                  </small>
                  {money(Number(amount))}
                </span>
              ))}
            </summary>
            <div
              className="tw:mt-3 tw:grid tw:gap-1 tw:border-t tw:border-line tw:pt-2"
              data-budget-section-content
            >
              {section.pool && (
                <>
                  <BudgetCategoryRow row={section.pool.row} plan={plan} />
                  <p className="tw:m-0 tw:text-xs tw:text-subtle">
                    Unallocated: {money(section.pool.reserved)} planned,{" "}
                    {money(section.pool.spent)} spent,{" "}
                    {money(section.pool.remaining)} remaining
                  </p>
                </>
              )}
              {families(section.families)}
              {section.families.length === 0 && !section.pool && (
                <p className="tw:text-sm tw:text-subtle">
                  No allocations or spending in this section.
                </p>
              )}
            </div>
          </details>
          <Menu.Root>
            <Menu.Trigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  className="tw:absolute tw:end-2 tw:top-2"
                />
              }
              aria-label={`${section.kind} section actions`}
            >
              <Ellipsis aria-hidden />
            </Menu.Trigger>
            <MenuPopup>
              <Menu.Item
                className={menuItemClass}
                onClick={(event) => {
                  const shell = document.querySelector(
                    `[data-expense-plan="${CSS.escape(section.kind)}"]`,
                  );
                  const host = shell?.querySelector<HTMLElement>(
                    "[data-budget-section-content]",
                  );
                  if (shell instanceof HTMLDetailsElement && host) {
                    shell.open = true;
                    plan.onAdd(section.kind, host);
                  }
                  event.stopPropagation();
                }}
              >
                Add allocation
              </Menu.Item>
              {section.kind === "Flexible" && !section.pool && (
                <Menu.Item className={menuItemClass} onClick={plan.onAllowance}>
                  Set overall allowance
                </Menu.Item>
              )}
              {section.canRestore && (
                <Menu.Item
                  className={menuItemClass}
                  onClick={() => plan.onRestore("expense", section.kind)}
                >
                  Restore hidden rows
                </Menu.Item>
              )}
            </MenuPopup>
          </Menu.Root>
        </section>
      ))}
    </div>
  );
}

export function mountBudgetCategoryRows(host: HTMLElement) {
  const root = createRoot(host);
  return (plan: Plan | null) =>
    flushSync(() =>
      root.render(plan && <BudgetPlan key={plan.key} plan={plan} />),
    );
}
