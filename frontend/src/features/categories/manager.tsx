import { Collapsible } from "@base-ui/react/collapsible";
import { ChevronDown, Plus } from "lucide-react";
import { useId, useState } from "react";
import { createRoot } from "react-dom/client";
import emojiOptions from "../../../../shared/category-emoji.json";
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
import { Menu, MenuActions, menuItemClass } from "../../components/ui/menu";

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
                  presentation="plain"
                  name={group}
                  color={items[0].groupColor}
                  resolvedEmoji={items[0].groupEmoji}
                />
              </Collapsible.Trigger>
              <MenuActions label={`Actions for ${group}`}>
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
              </MenuActions>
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
                    <CategoryLabel presentation="plain" {...category} />
                    <MenuActions label={`Actions for ${category.name}`}>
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
                    </MenuActions>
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
                  presentation="plain"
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
