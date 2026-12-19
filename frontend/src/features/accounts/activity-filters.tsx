import { Popover } from "@base-ui/react/popover";
import { ListFilter } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import {
  CategorySelect,
  type FinancialCategory,
} from "../../components/financial/category-select";
import {
  CurrencyInput,
  cadAmount,
} from "../../components/financial/currency-input";
import { FinancialDate } from "../../components/financial/financial-date";
import { Button } from "../../components/ui/button";
import { FieldSelect } from "../../components/ui/select";

export const defaultActivityFilters = {
  search: "",
  category: "",
  merchant: "",
  owner: "",
  tag: "",
  min: "",
  max: "",
  from: "",
  to: "",
  sort: "newest",
};

export type ActivityFilters = typeof defaultActivityFilters;
type Choice = { value: string; label: string };
type Choices = {
  categories: FinancialCategory[];
  merchant: Choice[];
  owner: Choice[];
  tag: Choice[];
};
const sortChoices = [
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
  { value: "amount", label: "Largest amount" },
];

export function ActivityFilterMenu({
  filters,
  choices,
  save,
}: {
  filters: ActivityFilters;
  choices: Choices;
  save: (filters: ActivityFilters) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(filters);
  const [error, setError] = useState("");
  const id = useId();
  const count = Object.entries(filters).filter(
    ([key, value]) =>
      value !== defaultActivityFilters[key as keyof ActivityFilters],
  ).length;
  const update = (key: keyof ActivityFilters, value: string) =>
    setDraft((old) => ({ ...old, [key]: value }));
  const categoryLabel = "All categories";
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const min = draft.min ? cadAmount(draft.min) : null;
      const max = draft.max ? cadAmount(draft.max) : null;
      if ((min ?? 0) < 0 || (max ?? 0) < 0)
        throw new Error("Filter amounts must be nonnegative.");
      if (min !== null && max !== null && min > max)
        throw new Error("Maximum amount must be at least the minimum.");
      if (draft.from && draft.to && draft.from > draft.to)
        throw new Error("Choose an end date on or after the start date.");
      save({
        ...draft,
        min: min === null ? "" : String(min),
        max: max === null ? "" : String(max),
        search: draft.search.trim(),
      });
      setOpen(false);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Check the account filters.",
      );
    }
  }
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setDraft(filters);
          setError("");
        }
        setOpen(next);
      }}
    >
      <Popover.Trigger
        id="detailFilterButton"
        render={<Button type="button" variant="outline" size="compact" />}
        aria-label="Account filters"
      >
        <ListFilter aria-hidden /> Filters{count ? ` · ${count}` : ""}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          className="pulse-select-positioner"
          sideOffset={6}
          align="end"
          collisionPadding={12}
        >
          <Popover.Popup className="pulse-dashboard-ui pulse-panel tw:max-h-[var(--available-height)] tw:w-[min(25rem,var(--available-width))] tw:overflow-auto tw:shadow-xl">
            <Popover.Title className="tw:m-0 tw:text-sm tw:font-semibold">
              Account filters
            </Popover.Title>
            <form className="pulse-financial-form tw:mt-2" onSubmit={apply}>
              <div className="pulse-financial-field">
                <label htmlFor={`${id}-search`}>Search</label>
                <input
                  id={`${id}-search`}
                  type="search"
                  value={draft.search}
                  onChange={(event) => update("search", event.target.value)}
                />
              </div>
              <CategorySelect
                label="Category"
                value={draft.category || categoryLabel}
                categories={[
                  { name: categoryLabel, group: "Filters" },
                  ...choices.categories,
                ]}
                onChange={(value) =>
                  update("category", value === categoryLabel ? "" : value)
                }
              />
              <div className="pulse-financial-fields tw:sm:grid-cols-2!">
                {(
                  [
                    ["merchant", "Merchant"],
                    ["owner", "Owner"],
                    ["tag", "Tag"],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key} className="pulse-financial-field">
                    <span>{label}</span>
                    <FieldSelect
                      label={label}
                      value={draft[key]}
                      options={[
                        { value: "", label: `All ${label.toLowerCase()}s` },
                        ...choices[key],
                      ]}
                      onChange={(value) => update(key, value)}
                    />
                  </div>
                ))}
                <div className="pulse-financial-field">
                  <span>Sort</span>
                  <FieldSelect
                    label="Sort"
                    value={draft.sort}
                    options={sortChoices}
                    onChange={(value) => update("sort", value)}
                  />
                </div>
                <div className="pulse-financial-field">
                  <label htmlFor={`${id}-min`}>Min. amount</label>
                  <CurrencyInput
                    required={false}
                    id={`${id}-min`}
                    value={draft.min}
                    onChange={(value) => update("min", value)}
                  />
                </div>
                <div className="pulse-financial-field">
                  <label htmlFor={`${id}-max`}>Max. amount</label>
                  <CurrencyInput
                    required={false}
                    id={`${id}-max`}
                    value={draft.max}
                    onChange={(value) => update("max", value)}
                  />
                </div>
                <FinancialDate
                  label="From"
                  value={draft.from}
                  onChange={(value) => update("from", value)}
                />
                <FinancialDate
                  label="To"
                  value={draft.to}
                  onChange={(value) => update("to", value)}
                />
              </div>
              {error && (
                <p role="alert" className="tw:text-sm tw:text-negative">
                  {error}
                </p>
              )}
              <div className="tw:flex tw:justify-end tw:gap-2">
                <Button
                  type="button"
                  size="compact"
                  variant="outline"
                  onClick={() => {
                    save(defaultActivityFilters);
                    setOpen(false);
                  }}
                >
                  Reset
                </Button>
                <Button type="submit" size="compact">
                  Apply
                </Button>
              </div>
            </form>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
