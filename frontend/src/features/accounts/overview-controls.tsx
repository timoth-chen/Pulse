import { Popover } from "@base-ui/react/popover";
import { ListFilter, Plus, Search } from "lucide-react";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  DecimalInput,
  formatDecimalInput,
} from "../../components/financial/decimal-input";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";

const emptyFilters = {
  account: "",
  group: "",
  minAmount: "",
  maxAmount: "",
  q: "",
};
type Filters = typeof emptyFilters;
type AccountOption = { value: string; label: string };
type Sort = "balance" | "balance-asc" | "name" | "name-desc" | "institution";

const sortOptions: { value: Sort; label: string }[] = [
  { value: "balance", label: "Largest first" },
  { value: "balance-asc", label: "Smallest first" },
  { value: "name", label: "Name A–Z" },
  { value: "name-desc", label: "Name Z–A" },
  { value: "institution", label: "Institution" },
];

const groups = [
  ["cash", "Cash & savings"],
  ["investments", "Investments"],
  ["credit", "Credit cards"],
  ["loans", "Loans"],
  ["other", "Other assets"],
];

export function mountAccountControls(
  host: HTMLElement,
  actions: { reload: () => void; resort: () => void; add: () => void },
) {
  const root = createRoot(host);
  let filters = emptyFilters;
  let sort: Sort = "balance";
  let options: AccountOption[] = [];
  let visible = false;
  let scope = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function reload(delay = 0) {
    clearTimeout(timer);
    if (delay) timer = setTimeout(actions.reload, delay);
    else actions.reload();
  }

  function filter(field: keyof Filters, value: string) {
    if (filters[field] === value) return;
    filters = { ...filters, [field]: value };
    render();
    reload(field === "q" ? 180 : 0);
  }

  function reset() {
    filters = emptyFilters;
    sort = "balance";
    render();
    reload();
  }

  function render() {
    root.render(
      visible ? (
        <AccountControls
          key={scope}
          filters={filters}
          options={options}
          sort={sort}
          filter={filter}
          reset={reset}
          add={actions.add}
          onSort={(value) => {
            sort = value;
            render();
            actions.resort();
          }}
        />
      ) : null,
    );
  }

  return {
    get filters() {
      return filters;
    },
    get sort() {
      return sort;
    },
    filterGroup(value: string) {
      filter("group", value);
    },
    clearScope() {
      clearTimeout(timer);
      scope++;
      options = [];
      filters = { ...filters, account: "" };
      render();
    },
    show(next: boolean) {
      if (next === visible) return;
      visible = next;
      if (!visible) clearTimeout(timer);
      render();
    },
    setOptions(next: AccountOption[]) {
      options = next;
      if (
        filters.account &&
        !options.some(({ value }) => value === filters.account)
      )
        filters = { ...filters, account: "" };
      render();
    },
  };
}

type ControlsProps = {
  filters: Filters;
  options: AccountOption[];
  sort: Sort;
  filter: (field: keyof Filters, value: string) => void;
  reset: () => void;
  add: () => void;
  onSort: (value: Sort) => void;
};

function AccountControls({
  filters,
  options,
  sort,
  filter,
  reset,
  add,
  onSort,
}: ControlsProps) {
  const { q, ...applied } = filters;
  const count = Object.values(applied).filter(Boolean).length;
  const [minimum, setMinimum] = useState(filters.minAmount);
  const [maximum, setMaximum] = useState(filters.maxAmount);
  const trigger = useRef<HTMLButtonElement>(null);
  function headerOffset() {
    const button = trigger.current;
    const header = button?.closest("header");
    return button && header
      ? 8 +
          Math.max(
            0,
            header.getBoundingClientRect().bottom -
              button.getBoundingClientRect().bottom,
          )
      : 8;
  }
  return (
    <>
      <select
        id="accountsSort"
        aria-label="Sort accounts"
        className="pulse-field tw:w-auto! tw:min-w-0! tw:max-w-40! tw:appearance-auto! tw:bg-none! tw:pr-2! tw:max-sm:max-w-32!"
        value={sort}
        onChange={(event) => {
          const selected = sortOptions.find(
            ({ value }) => value === event.currentTarget.value,
          );
          if (selected) onSort(selected.value);
        }}
      >
        {sortOptions.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      <Popover.Root>
        <Popover.Trigger
          ref={trigger}
          render={<Button variant="outline" id="accountsFilterTrigger" />}
        >
          <ListFilter aria-hidden /> Filters
          {count > 0 && (
            <Badge tone="active">
              {count}
              <span className="tw:sr-only"> active filters</span>
            </Badge>
          )}
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner
            align="end"
            sideOffset={headerOffset}
            collisionAvoidance={{ side: "none", align: "shift" }}
            collisionPadding={12}
            className="tw:z-[120]"
          >
            <Popover.Popup
              id="accountsFilterPanel"
              className="pulse-dashboard-ui tw:grid tw:w-[min(350px,var(--available-width))] tw:max-h-(--available-height) tw:gap-3 tw:overflow-auto tw:rounded-xl tw:border tw:border-control tw:bg-panel tw:p-4 tw:shadow-lg"
            >
              <Popover.Title className="tw:sr-only">
                Filter accounts
              </Popover.Title>
              <label className="tw:relative tw:m-0!">
                <span className="tw:sr-only">Search accounts</span>
                <Search
                  aria-hidden
                  className="tw:pointer-events-none tw:absolute tw:top-1/2 tw:left-3 tw:size-4 tw:-translate-y-1/2 tw:text-subtle"
                />
                <input
                  id="accountsSearch"
                  type="search"
                  placeholder="Search accounts"
                  className="pulse-field tw:pl-9!"
                  value={q}
                  onChange={(event) => filter("q", event.currentTarget.value)}
                />
              </label>
              <label className="tw:m-0! tw:grid tw:gap-1">
                Account
                <select
                  id="accountsSpecific"
                  className="pulse-field tw:appearance-auto! tw:bg-none!"
                  value={filters.account}
                  onChange={(event) =>
                    filter("account", event.currentTarget.value)
                  }
                >
                  <option value="">All accounts</option>
                  {options.map(({ value, label }) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="tw:m-0! tw:grid tw:gap-1">
                Account type
                <select
                  id="accountsGroup"
                  className="pulse-field tw:appearance-auto! tw:bg-none!"
                  value={filters.group}
                  onChange={(event) =>
                    filter("group", event.currentTarget.value)
                  }
                >
                  <option value="">All types</option>
                  {groups.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="tw:grid tw:grid-cols-2 tw:gap-3">
                <label className="tw:m-0! tw:grid tw:gap-1">
                  Minimum balance
                  <DecimalInput
                    id="accountsMinAmount"
                    className="pulse-field"
                    min={0}
                    placeholder="Any"
                    value={minimum}
                    onChange={(event) => setMinimum(event.currentTarget.value)}
                    onBlur={({ currentTarget }) => {
                      formatDecimalInput(currentTarget);
                      setMinimum(currentTarget.value);
                      if (currentTarget.validity.valid)
                        filter("minAmount", currentTarget.value);
                    }}
                  />
                </label>
                <label className="tw:m-0! tw:grid tw:gap-1">
                  Maximum balance
                  <DecimalInput
                    id="accountsMaxAmount"
                    className="pulse-field"
                    min={0}
                    placeholder="Any"
                    value={maximum}
                    onChange={(event) => setMaximum(event.currentTarget.value)}
                    onBlur={({ currentTarget }) => {
                      formatDecimalInput(currentTarget);
                      setMaximum(currentTarget.value);
                      if (currentTarget.validity.valid)
                        filter("maxAmount", currentTarget.value);
                    }}
                  />
                </label>
              </div>
              <Button
                id="resetAccountFilters"
                variant="outline"
                className="tw:justify-self-start"
                onClick={() => {
                  setMinimum("");
                  setMaximum("");
                  reset();
                }}
              >
                Clear filters
              </Button>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
      <Button
        id="newAccountBtn"
        onClick={add}
        aria-label="Add account"
        className="tw:max-sm:px-2"
      >
        <Plus aria-hidden />{" "}
        <span className="tw:max-sm:sr-only">Add account</span>
      </Button>
    </>
  );
}
