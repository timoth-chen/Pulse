import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { ListFilter } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import {
  type CategoryIdentity,
  CategoryLabel,
} from "../../components/financial/financial-identity";
import { Button } from "../../components/ui/button";
import {
  DialogClose,
  DialogContent,
  DialogTitle,
} from "../../components/ui/dialog";

import { type SavedViewActions, SavedViews } from "./saved-views";

const groups = [
  ["categories", "Categories"],
  ["merchants", "Merchants"],
  ["accounts", "Accounts"],
  ["tags", "Tags"],
  ["goals", "Goals"],
  ["owners", "Owners"],
] as const;
type Group = (typeof groups)[number][0];
type Section = Group | "amount" | "other";
type Facets = Partial<Record<Group, string[]>>;
type Details = { min: string; max: string; review: string; status: string };
type FilterValues = { facets: Facets; extra: Details };
type Options = {
  categories: (CategoryIdentity & { group: string })[];
  merchants: string[];
  accounts: { name: string }[];
  tags: string[];
  goals: { name: string; id: string }[];
  owners: string[];
};
type Actions = {
  current: () => FilterValues;
  options: () => Promise<Options>;
  apply: (values: FilterValues) => void;
  saved: SavedViewActions;
};

const sections = [...groups, ["amount", "Amount"], ["other", "Other"]] as const;
const labels = Object.fromEntries(groups);
const empty: FilterValues = {
  facets: {},
  extra: { min: "", max: "", review: "", status: "" },
};

function FacetFilter({ count, actions }: { count: string; actions: Actions }) {
  const [open, setOpen] = useState(false);
  const [showSaved, setShowSaved] = useState(false);
  const [values, setValues] = useState<FilterValues>(empty);
  const [options, setOptions] = useState<Options | null>(null);
  const [section, setSection] = useState<Section>("categories");
  const [search, setSearch] = useState("");
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    if (!open) return;
    let current = true;
    void actions
      .options()
      .then((items) => {
        if (current) setOptions(items);
      })
      .catch((error: Error) => {
        if (current) setFeedback(error.message);
      });
    return () => {
      current = false;
    };
  }, [open, actions]);

  const { facets, extra } = values;
  const chosen = (group: Group) => facets[group] ?? [];
  function select(group: Group, options: string[], checked: boolean) {
    const next = new Set(chosen(group));
    for (const option of options) {
      if (checked) next.add(option);
      else next.delete(option);
    }
    setValues({ ...values, facets: { ...facets, [group]: [...next] } });
  }
  function option(group: Group, value: string, label: ReactNode) {
    return (
      <label className="facet-option" key={value}>
        <input
          type="checkbox"
          checked={chosen(group).includes(value)}
          onChange={(event) =>
            select(group, [value], event.currentTarget.checked)
          }
        />
        <span>{label}</span>
      </label>
    );
  }
  const query = search.trim().toLowerCase();
  const selectedCount =
    groups.reduce((sum, [key]) => sum + chosen(key).length, 0) +
    Object.values(extra).filter(Boolean).length;
  const categoryGroups = [
    ...new Set(options?.categories.map(({ group }) => group)),
  ];
  const matchingCategories =
    options?.categories.filter(({ name, group }) =>
      `${name} ${group}`.toLowerCase().includes(query),
    ) ?? [];
  const list =
    options &&
    section !== "categories" &&
    section !== "amount" &&
    section !== "other"
      ? section === "accounts"
        ? options.accounts.map(({ name }) => ({ value: name, label: name }))
        : section === "goals"
          ? options.goals.map(({ id, name }) => ({ value: id, label: name }))
          : (options[section] ?? []).map((value) => ({ value, label: value }))
      : [];
  function update(key: keyof Details, value: string) {
    setValues({ ...values, extra: { ...extra, [key]: value } });
  }

  return (
    <>
      <DialogPrimitive.Root
        open={open}
        onOpenChange={(next) => {
          if (next) {
            setValues(actions.current());
            setOptions(null);
            setSection("categories");
            setSearch("");
            setFeedback("");
          }
          setOpen(next);
        }}
      >
        <DialogPrimitive.Trigger
          render={
            <Button
              type="button"
              variant="outline"
              id="openTransactionFilters"
            />
          }
        >
          <ListFilter aria-hidden /> Filters{count && ` · ${count}`}
        </DialogPrimitive.Trigger>
        <DialogContent>
          <div className="tw:[&_p]:text-subtle">
            <DialogTitle>Transaction filters</DialogTitle>
            <p role="status">{selectedCount} selected</p>
          </div>
          <form
            className="pulse-financial-form tw:gap-2.5!"
            onSubmit={(event) => {
              event.preventDefault();
              if (
                extra.min &&
                extra.max &&
                Number(extra.min) > Number(extra.max)
              ) {
                setFeedback(
                  "Minimum amount must be less than or equal to maximum amount.",
                );
                return;
              }
              actions.apply(values);
              setOpen(false);
            }}
          >
            <nav
              className="tw:flex tw:flex-wrap tw:gap-1"
              aria-label="Filter sections"
            >
              {sections.map(([key, label]) => (
                <Button
                  key={key}
                  type="button"
                  size="compact"
                  variant={section === key ? "outline" : "ghost"}
                  aria-pressed={section === key}
                  onClick={() => {
                    setSection(key);
                    setSearch("");
                  }}
                >
                  {label}
                </Button>
              ))}
            </nav>
            {section !== "amount" && section !== "other" && (
              <input
                type="search"
                aria-label="Search filter options"
                placeholder="Search options"
                value={search}
                onChange={(event) => setSearch(event.currentTarget.value)}
              />
            )}
            <div className="tw:grid tw:max-h-[38dvh] tw:gap-1.5 tw:overflow-auto">
              {!options && !feedback && (
                <p role="status">Loading filter options…</p>
              )}
              {section === "categories" &&
                categoryGroups.map((group) => {
                  const categories = matchingCategories.filter(
                    (category) => category.group === group,
                  );
                  if (!categories.length) return null;
                  const names = categories.map(({ name }) => name);
                  const enabled = names.every((name) =>
                    chosen("categories").includes(name),
                  );
                  return (
                    <div key={group} className="facet-category-family">
                      <label className="facet-option">
                        <input
                          type="checkbox"
                          checked={enabled}
                          ref={(input) => {
                            if (input)
                              input.indeterminate =
                                !enabled &&
                                names.some((name) =>
                                  chosen("categories").includes(name),
                                );
                          }}
                          onChange={(event) =>
                            select(
                              "categories",
                              names,
                              event.currentTarget.checked,
                            )
                          }
                        />
                        <strong>{group}</strong>
                      </label>
                      {categories.map((category) =>
                        option(
                          "categories",
                          category.name,
                          <CategoryLabel {...category} />,
                        ),
                      )}
                    </div>
                  );
                })}
              {section !== "categories" &&
                section !== "amount" &&
                section !== "other" &&
                list
                  .filter(({ label }) => label.toLowerCase().includes(query))
                  .map(({ label, value }) => option(section, value, label))}
              {section === "amount" && (
                <div className="pulse-financial-fields">
                  <label>
                    Minimum amount
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={extra.min}
                      placeholder="Any"
                      onChange={(event) =>
                        update("min", event.currentTarget.value)
                      }
                    />
                  </label>
                  <label>
                    Maximum amount
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={extra.max}
                      placeholder="Any"
                      onChange={(event) =>
                        update("max", event.currentTarget.value)
                      }
                    />
                  </label>
                </div>
              )}
              {section === "other" && (
                <>
                  <label>
                    Review
                    <select
                      value={extra.review}
                      onChange={(event) =>
                        update("review", event.currentTarget.value)
                      }
                    >
                      <option value="">Any review state</option>
                      <option value="needs-review">Flagged for review</option>
                      <option value="reviewed">Reviewed</option>
                    </select>
                  </label>
                  <label>
                    Status
                    <select
                      value={extra.status}
                      onChange={(event) =>
                        update("status", event.currentTarget.value)
                      }
                    >
                      <option value="">All statuses</option>
                      <option value="posted">Posted</option>
                      <option value="pending">Pending</option>
                      <option value="hidden">Excluded from totals</option>
                    </select>
                  </label>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setOpen(false);
                      setShowSaved(true);
                    }}
                  >
                    Saved views
                  </Button>
                </>
              )}
            </div>
            {selectedCount > 0 && (
              <section
                className="tw:flex tw:flex-wrap tw:gap-1"
                aria-label="Selected filters"
              >
                {groups.flatMap(([group]) =>
                  chosen(group).map((value) => (
                    <Button
                      type="button"
                      key={`${group}/${value}`}
                      variant="ghost"
                      size="compact"
                      onClick={() => select(group, [value], false)}
                    >
                      {labels[group]} ·{" "}
                      {group === "goals"
                        ? options?.goals.find(({ id }) => id === value)?.name ||
                          value
                        : value}{" "}
                      ×
                    </Button>
                  )),
                )}
              </section>
            )}
            {feedback && <p role="alert">{feedback}</p>}
            <div className="tw:mt-3 tw:mb-1.5 tw:flex tw:flex-wrap tw:justify-end tw:gap-1.5">
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setFeedback("");
                  setValues(empty);
                }}
              >
                Clear all
              </Button>
              <DialogClose render={<Button type="button" variant="ghost" />}>
                Cancel
              </DialogClose>
              <Button type="submit">Apply filters</Button>
            </div>
          </form>
        </DialogContent>
      </DialogPrimitive.Root>
      {showSaved && (
        <SavedViews actions={actions.saved} close={() => setShowSaved(false)} />
      )}
    </>
  );
}

export function mountTransactionFacets(host: HTMLElement, actions: Actions) {
  const root = createRoot(host);
  return {
    render(count: string) {
      flushSync(() =>
        root.render(<FacetFilter count={count} actions={actions} />),
      );
    },
    clear() {
      flushSync(() => root.render(null));
    },
  };
}
