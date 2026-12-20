import { Collapsible } from "@base-ui/react/collapsible";
import { ChevronDown, Ellipsis, Plus } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { createRoot } from "react-dom/client";
import emojiOptions from "../../../../lib/category-emoji.json";
import {
  CategorySelect,
  type FinancialCategory,
} from "../../components/financial/category-select";
import { SelectField } from "../../components/financial/financial-fields";
import {
  CategoryEmoji,
  CategoryLabel,
} from "../../components/financial/financial-identity";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";
import { Menu, MenuPopup, menuItemClass } from "../../components/ui/menu";

export { mountMoneyOwed } from "./money-owed";
export { mountPurchases } from "./purchases";
export { mountTransfers } from "./transfers";

type Category = FinancialCategory & {
  type: string;
  customIdentityColor?: string;
  defaultColor?: string;
  defaultGroupColor?: string;
  customGroupColor?: string;
  customEmoji?: string;
  groupEmoji?: string;
  customGroupEmoji?: string;
  defaultGroupEmoji?: string;
};
type CategoryDraft = {
  name: string;
  group: string;
  type: string;
  emoji?: string;
  previousEmoji?: string;
  originalName?: string;
  create?: boolean;
  parent?: boolean;
  identityColor?: string;
  defaultColor?: string;
  defaultEmoji?: string;
};
type CategoryActions = {
  save: (draft: CategoryDraft) => Promise<Category[]>;
  parent: (
    group: string,
    identity: { color?: string; emoji?: string },
  ) => Promise<Category[]>;
  usage: (name: string) => Promise<Record<string, number>>;
  moveParent: (from: string, to: string) => Promise<Category[]>;
  remove: (name: string, replacement: string) => Promise<Category[]>;
};

function Actions({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Menu.Root>
      <Menu.Trigger
        render={<Button variant="ghost" size="icon" aria-label={label} />}
      >
        <Ellipsis aria-hidden />
      </Menu.Trigger>
      <MenuPopup>{children}</MenuPopup>
    </Menu.Root>
  );
}

export function mountManage(element: HTMLElement) {
  const root = createRoot(element);
  return (active: string, select: (tab: string) => void) =>
    root.render(
      <Menu.Root>
        <Menu.Trigger
          render={
            <Button
              variant="ghost"
              aria-label="Manage transactions"
              className="tw:h-full tw:rounded-none tw:p-0 tw:text-sm tw:font-semibold"
            />
          }
        >
          {active === "shared"
            ? "Money owed"
            : active === "transfers"
              ? "Transfers"
              : active === "receipt"
                ? "Receipts"
                : active === "retail"
                  ? "Retail orders"
                  : "Manage"}
        </Menu.Trigger>
        <MenuPopup>
          <Menu.Item
            className={menuItemClass}
            onClick={() => select("transfers")}
          >
            Account transfers
          </Menu.Item>
          <Menu.Item className={menuItemClass} onClick={() => select("shared")}>
            Money owed
          </Menu.Item>
          <Menu.Item
            className={menuItemClass}
            onClick={() => select("receipt")}
          >
            Receipts
          </Menu.Item>
          <Menu.Item className={menuItemClass} onClick={() => select("retail")}>
            Retail orders
          </Menu.Item>
        </MenuPopup>
      </Menu.Root>,
    );
}

function categoryDraft(category?: Category, group?: string): CategoryDraft {
  return category
    ? {
        name: category.name,
        group: category.group,
        type: category.type,
        originalName: category.name,
        previousEmoji: category.customEmoji,
        identityColor: category.customIdentityColor,
        defaultColor: category.defaultColor,
        defaultEmoji: category.defaultEmoji,
      }
    : { name: "", group: group || "", type: "expense", create: true };
}

function Categories({
  initial,
  actions,
  initialEdit,
}: {
  initial: Category[];
  actions: CategoryActions;
  initialEdit?: string;
}) {
  const [categories, setCategories] = useState(initial);
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState<CategoryDraft | undefined>(() => {
    const category = initial.find((row) => row.name === initialEdit);
    return category ? categoryDraft(category) : undefined;
  });
  const [deletion, setDeletion] = useState<{
    category: Category;
    usage: Record<string, number>;
  }>();
  const [replacement, setReplacement] = useState("");
  const [parentMove, setParentMove] = useState<{
    from: string;
    to: string;
    removing: boolean;
  }>();
  const [iconSearch, setIconSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const groups = [...new Set(categories.map((category) => category.group))];
  const normalized = search.trim().toLowerCase();
  const groupId = useId();
  const targetId = useId();
  const eligible = groups
    .map((group) => ({
      group,
      items: categories.filter(
        (category) =>
          category.group === group &&
          `${category.name} ${group}`.toLowerCase().includes(normalized),
      ),
    }))
    .filter(({ items }) => items.length);
  async function mutate(change: () => Promise<Category[]>) {
    setBusy(true);
    setError("");
    try {
      setCategories(await change());
      setDraft(undefined);
      setDeletion(undefined);
      setParentMove(undefined);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function edit(category?: Category, group?: string) {
    setError("");
    setIconSearch("");
    setDraft(categoryDraft(category, group));
  }
  async function remove(category: Category) {
    try {
      setError("");
      setReplacement("");
      setDeletion({ category, usage: await actions.usage(category.name) });
    } catch (error) {
      setError((error as Error).message);
    }
  }
  const usageTotal = deletion && Object.values(deletion.usage).some(Boolean);
  return (
    <section
      className="pulse-dashboard-ui tw:grid tw:gap-3"
      aria-labelledby="categories-heading"
    >
      <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2">
        <h2 className="pulse-heading" id="categories-heading">
          Categories
        </h2>
        <Button variant="outline" onClick={() => edit()}>
          <Plus aria-hidden /> Add category
        </Button>
      </div>
      <label className="tw:max-w-sm">
        Search categories
        <input
          className="pulse-field"
          type="search"
          value={search}
          onChange={(event) => setSearch(event.currentTarget.value)}
        />
      </label>
      <div className="tw:grid tw:gap-2 tw:lg:grid-cols-2 tw:items-start">
        {eligible.map(({ group, items }) => (
          <Collapsible.Root
            key={group}
            defaultOpen
            className="tw:rounded-md tw:border tw:border-line tw:p-2"
          >
            <div className="tw:flex tw:min-w-0 tw:items-center tw:gap-1">
              <Collapsible.Trigger
                render={
                  <Button
                    variant="ghost"
                    className="tw:min-w-0 tw:flex-1 tw:justify-start"
                  />
                }
              >
                <ChevronDown size={16} aria-hidden />
                <CategoryLabel
                  name={group}
                  color={items[0].groupColor}
                  resolvedEmoji={items[0].groupEmoji}
                />
              </Collapsible.Trigger>
              <Actions label={`Actions for ${group}`}>
                <Menu.Item
                  className={menuItemClass}
                  onClick={() => {
                    setError("");
                    setIconSearch("");
                    setDraft({
                      name: group,
                      group,
                      type: items[0].type,
                      parent: true,
                      defaultColor:
                        items[0].defaultGroupColor || items[0].groupColor,
                      identityColor: items[0].customGroupColor,
                      defaultEmoji: items[0].defaultGroupEmoji,
                      previousEmoji: items[0].customGroupEmoji,
                    });
                  }}
                >
                  Edit parent identity
                </Menu.Item>
                <Menu.Item
                  className={menuItemClass}
                  onClick={() => {
                    setError("");
                    setParentMove({ from: group, to: "", removing: false });
                  }}
                >
                  Rename or merge
                </Menu.Item>
                <Menu.Item
                  className={menuItemClass}
                  disabled={groups.length < 2}
                  onClick={() => {
                    setError("");
                    setParentMove({ from: group, to: "", removing: true });
                  }}
                >
                  Remove parent
                </Menu.Item>
              </Actions>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Add subcategory to ${group}`}
                onClick={() => edit(undefined, group)}
              >
                <Plus aria-hidden />
              </Button>
            </div>
            <Collapsible.Panel>
              <ul className="tw:m-0 tw:list-none tw:divide-y tw:divide-line tw:px-2">
                {items.map((category) => (
                  <li
                    key={category.name}
                    className="tw:flex tw:items-center tw:justify-between tw:gap-2"
                  >
                    <CategoryLabel {...category} />
                    <Actions label={`Actions for ${category.name}`}>
                      <Menu.Item
                        className={menuItemClass}
                        onClick={() => edit(category)}
                      >
                        Edit category
                      </Menu.Item>
                      <Menu.Item
                        className={menuItemClass}
                        onClick={() => void remove(category)}
                      >
                        Delete category
                      </Menu.Item>
                    </Actions>
                  </li>
                ))}
              </ul>
            </Collapsible.Panel>
          </Collapsible.Root>
        ))}
      </div>
      {!eligible.length && <p>No matching categories.</p>}
      {error && !draft && !deletion && <p role="alert">{error}</p>}
      {!!draft && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) setDraft(undefined);
          }}
        >
          <DialogContent>
            <DialogTitle className="pulse-heading">
              {draft.parent
                ? `Edit ${draft.name} identity`
                : draft.create
                  ? "Add category"
                  : "Edit category"}
            </DialogTitle>
            <form
              className="pulse-financial-form"
              onSubmit={(event) => {
                event.preventDefault();
                void mutate(() =>
                  draft.parent
                    ? actions.parent(draft.group, {
                        color: draft.identityColor,
                        emoji: draft.emoji,
                      })
                    : actions.save(draft),
                );
              }}
            >
              {!draft.parent && (
                <div className="pulse-financial-fields tw:items-start">
                  <label className="tw:m-0! tw:grid tw:gap-1">
                    Name
                    <input
                      className="tw:mt-0!"
                      required
                      maxLength={100}
                      value={draft.name}
                      onChange={(event) =>
                        setDraft({ ...draft, name: event.currentTarget.value })
                      }
                    />
                  </label>
                  <label className="tw:m-0! tw:grid tw:gap-1">
                    Parent category
                    <input
                      className="tw:mt-0!"
                      list={groupId}
                      required
                      maxLength={100}
                      value={draft.group}
                      onChange={(event) =>
                        setDraft({ ...draft, group: event.currentTarget.value })
                      }
                    />
                  </label>
                  <datalist id={groupId}>
                    {groups.map((group) => (
                      <option key={group} value={group} />
                    ))}
                  </datalist>
                  <SelectField
                    label="Financial type"
                    value={draft.type}
                    options={[
                      { value: "expense", label: "Expense" },
                      { value: "income", label: "Income" },
                      { value: "transfer", label: "Transfer" },
                    ]}
                    change={(type) => setDraft({ ...draft, type })}
                    disabled={busy}
                  />
                </div>
              )}
              <div className="tw:flex tw:flex-wrap tw:items-end tw:gap-3">
                <label>
                  {draft.parent ? "Parent colour" : "Subcategory colour"}
                  <input
                    type="color"
                    className="tw:w-16"
                    value={
                      draft.identityColor || draft.defaultColor || "#64748b"
                    }
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        identityColor: event.currentTarget.value,
                      })
                    }
                  />
                </label>
                <CategoryLabel
                  name={draft.name || "Preview"}
                  resolvedEmoji={
                    (draft.emoji ?? draft.previousEmoji) || draft.defaultEmoji
                  }
                  color={draft.identityColor || draft.defaultColor}
                />
                {draft.identityColor && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setDraft({ ...draft, identityColor: "" })}
                  >
                    {draft.parent
                      ? "Reset to default colour"
                      : "Reset to inherited colour"}
                  </Button>
                )}
              </div>
              <label>
                Search emoji
                <input
                  type="search"
                  value={iconSearch}
                  onChange={(event) => setIconSearch(event.currentTarget.value)}
                />
              </label>
              <fieldset
                className="tw:m-0 tw:flex tw:flex-wrap tw:gap-2 tw:border-0 tw:p-0"
                aria-label="Category emoji"
              >
                <Button
                  type="button"
                  variant="outline"
                  aria-pressed={!(draft.emoji ?? draft.previousEmoji)}
                  onClick={() => setDraft({ ...draft, emoji: "" })}
                >
                  Default
                </Button>
                {Object.values(emojiOptions)

                  .filter(([name]) =>
                    name.toLowerCase().includes(iconSearch.toLowerCase()),
                  )
                  .map(([name, emoji]) => (
                    <Button
                      type="button"
                      key={name}
                      variant="outline"
                      size="icon"
                      title={name}
                      aria-label={name}
                      aria-pressed={
                        (draft.emoji ?? draft.previousEmoji) === emoji
                      }
                      onClick={() => setDraft({ ...draft, emoji })}
                    >
                      <CategoryEmoji emoji={emoji} />
                    </Button>
                  ))}
              </fieldset>
              {error && <p role="alert">{error}</p>}
              <div className="tw:flex tw:gap-2">
                <Button type="submit" disabled={busy}>
                  Save category
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setDraft(undefined)}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}
      {!!deletion && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) setDeletion(undefined);
          }}
        >
          <DialogContent>
            <DialogTitle>Delete {deletion.category.name}?</DialogTitle>
            <DialogDescription>
              {usageTotal
                ? "Choose a replacement for linked records before deleting this category."
                : "You can choose a category for future imports with this name."}
            </DialogDescription>
            <p>
              {Object.entries(deletion.usage)
                .filter(([, count]) => count)
                .map(
                  ([type, count]) =>
                    `${count} ${type === "linkedHistory" ? "linked history records" : type}`,
                )
                .join(" · ")}
            </p>
            <CategorySelect
              label="Move records to"
              value={replacement}
              onChange={setReplacement}
              categories={categories.filter(
                (category) =>
                  category.name !== deletion.category.name &&
                  category.type === deletion.category.type,
              )}
            />
            {error && <p role="alert">{error}</p>}
            <div className="tw:flex tw:gap-2">
              <Button
                variant="outline"
                className="tw:text-negative"
                disabled={busy || (!!usageTotal && !replacement)}
                onClick={() =>
                  void mutate(() =>
                    actions.remove(deletion.category.name, replacement),
                  )
                }
              >
                Delete category
              </Button>
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => setDeletion(undefined)}
              >
                Cancel
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
      {parentMove && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) setParentMove(undefined);
          }}
        >
          <DialogContent>
            <DialogTitle>
              {parentMove.removing ? "Remove" : "Rename or merge"}{" "}
              {parentMove.from}
            </DialogTitle>
            <DialogDescription>
              Subcategories and budget allocations move to the destination
              parent. Review the combined caps after a merge.
            </DialogDescription>
            <form
              className="tw:grid tw:gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                void mutate(() =>
                  actions.moveParent(parentMove.from, parentMove.to.trim()),
                );
              }}
            >
              {parentMove.removing ? (
                <SelectField
                  label="Move subcategories to"
                  value={parentMove.to}
                  change={(to) => setParentMove({ ...parentMove, to })}
                  disabled={busy}
                  options={groups
                    .filter((group) => group !== parentMove.from)
                    .map((value) => ({ value, label: value }))}
                />
              ) : (
                <label className="tw:grid tw:gap-1.5">
                  Parent name
                  <input
                    list={targetId}
                    maxLength={100}
                    required
                    value={parentMove.to}
                    onChange={(event) =>
                      setParentMove({
                        ...parentMove,
                        to: event.currentTarget.value,
                      })
                    }
                  />
                  <datalist id={targetId}>
                    {groups
                      .filter((group) => group !== parentMove.from)
                      .map((group) => (
                        <option key={group} value={group} />
                      ))}
                  </datalist>
                </label>
              )}
              {error && <p role="alert">{error}</p>}
              <div className="tw:flex tw:flex-wrap tw:gap-2">
                <Button
                  type="submit"
                  disabled={
                    busy ||
                    !parentMove.to.trim() ||
                    parentMove.to.trim() === parentMove.from
                  }
                >
                  Confirm parent change
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setParentMove(undefined)}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}

export function mountCategories(
  element: HTMLElement,
  categories: Category[],
  actions: CategoryActions,
  initialEdit?: string,
) {
  const root = createRoot(element);
  root.render(
    <Categories
      initial={categories}
      actions={actions}
      initialEdit={initialEdit}
    />,
  );
  return () => root.unmount();
}

type RuleValue =
  | string
  | number
  | boolean
  | {
      operator: string;
      value: string | number;
      upper?: number;
      direction?: string;
    };
type Rule = {
  id: string;
  name: string;
  enabled: boolean;
  match: Record<string, RuleValue>;
  set: Record<string, RuleValue>;
  split?: { multiplier: number; baseCategory: string; feeCategory: string };
};
const fieldLabels: Record<string, string> = {
  merchant: "Original statement",
  merchantName: "Merchant",
  person: "Owner",
  amount: "Amount",
  hidden: "Hidden",
  reviewed: "Reviewed",
  goalId: "Savings goal",
};
function describe(fields: Record<string, RuleValue>) {
  return Object.entries(fields)
    .map(([key, value]) => {
      const name =
        fieldLabels[key] || key.charAt(0).toUpperCase() + key.slice(1);
      if (typeof value !== "object")
        return `${name} ${value === true ? "yes" : value === false ? "no" : value}`;
      const operator = value.operator
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .toLowerCase();
      return `${name} ${value.direction && value.direction !== "any" ? `${value.direction} ` : ""}${operator} ${value.value}${value.upper === undefined ? "" : `–${value.upper}`}`;
    })
    .join(" · ");
}

type RuleActions = {
  edit: (rule?: Rule) => void;
  preview: (id: string) => void;
  toggle: (rule: Rule) => Promise<void>;
  remove: (id: string) => Promise<void>;
};
function Rules({
  initial,
  actions,
}: {
  initial: Rule[];
  actions: RuleActions;
}) {
  const [rules, setRules] = useState(initial);
  const [deletion, setDeletion] = useState<Rule>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function change(
    action: () => Promise<void>,
    update: (rows: Rule[]) => Rule[],
  ) {
    setBusy(true);
    setError("");
    try {
      await action();
      setRules(update);
      setDeletion(undefined);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="pulse-dashboard-ui tw:grid tw:gap-3"
      aria-labelledby="rules-heading"
    >
      <div className="tw:flex tw:items-center tw:justify-between tw:gap-2">
        <h2 className="pulse-heading" id="rules-heading">
          Transaction rules
        </h2>
        <Button variant="outline" onClick={() => actions.edit()}>
          <Plus aria-hidden /> Create rule
        </Button>
      </div>
      <p className="tw:m-0 tw:text-sm tw:text-subtle">
        Active rules run in order on future imports. Preview separately to apply
        a rule to saved transactions.
      </p>
      <ol
        className="tw:m-0 tw:list-none tw:divide-y tw:divide-line tw:p-0"
        aria-label="Rules in priority order"
      >
        {rules.map((rule, index) => (
          <li
            key={rule.id}
            className="tw:grid tw:grid-cols-[minmax(0,1fr)_auto] tw:items-center tw:gap-2 tw:py-2"
          >
            <div className="tw:min-w-0">
              <p className="tw:m-0 tw:wrap-anywhere">
                <strong>{rule.name}</strong>{" "}
                <span className="tw:text-xs tw:text-subtle">
                  · Priority {index + 1} · {rule.enabled ? "Active" : "Paused"}
                </span>
              </p>
              <p className="tw:m-0 tw:wrap-anywhere tw:text-sm">
                {describe(rule.match)}
              </p>
              <p className="tw:m-0 tw:wrap-anywhere tw:text-sm tw:text-subtle">
                {[
                  describe(rule.set),
                  rule.split &&
                    `${rule.split.baseCategory} and ${rule.split.feeCategory} split`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <div className="tw:flex tw:items-center">
              <Button
                variant="ghost"
                size="compact"
                onClick={() => actions.preview(rule.id)}
              >
                Preview
                <span className="tw:sr-only">
                  {" "}
                  {rule.name} on saved transactions
                </span>
              </Button>
              <Actions label={`Actions for ${rule.name}`}>
                <Menu.Item
                  className={menuItemClass}
                  onClick={() => actions.edit(rule)}
                >
                  Edit rule
                </Menu.Item>
                <Menu.Item
                  className={menuItemClass}
                  disabled={busy}
                  onClick={() =>
                    void change(
                      () => actions.toggle(rule),
                      (rows) =>
                        rows.map((row) =>
                          row.id === rule.id
                            ? { ...row, enabled: !row.enabled }
                            : row,
                        ),
                    )
                  }
                >
                  {rule.enabled ? "Pause" : "Enable"}
                </Menu.Item>
                <Menu.Item
                  className={menuItemClass}
                  disabled={busy}
                  onClick={() => {
                    setError("");
                    setDeletion(rule);
                  }}
                >
                  Delete rule
                </Menu.Item>
              </Actions>
            </div>
          </li>
        ))}
      </ol>
      {!rules.length && <p>No rules yet.</p>}
      {error && !deletion && <p role="alert">{error}</p>}
      {deletion && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) setDeletion(undefined);
          }}
        >
          <DialogContent>
            <DialogTitle>Delete {deletion.name}?</DialogTitle>
            <DialogDescription>
              This rule will stop running on future imports. Saved transactions
              retain their current values.
            </DialogDescription>
            {error && <p role="alert">{error}</p>}
            <div className="tw:flex tw:gap-2">
              <Button
                variant="outline"
                className="tw:text-negative"
                disabled={busy}
                onClick={() =>
                  void change(
                    () => actions.remove(deletion.id),
                    (rows) => rows.filter((row) => row.id !== deletion.id),
                  )
                }
              >
                Delete rule
              </Button>
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => setDeletion(undefined)}
              >
                Cancel
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
export function mountRules(
  element: HTMLElement,
  rules: Rule[],
  actions: RuleActions,
) {
  const root = createRoot(element);
  root.render(<Rules initial={rules} actions={actions} />);
  return () => root.unmount();
}
