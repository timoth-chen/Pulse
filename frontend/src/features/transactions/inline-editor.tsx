import { Combobox } from "@base-ui/react/combobox";
import { Popover } from "@base-ui/react/popover";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { type ReactElement, useId, useState } from "react";
import { Button } from "../../components/ui/button";
import {
  CategorySelect,
  type FinancialCategory,
} from "../../components/ui/category-select";
import { CurrencyInput, cadAmount } from "../../components/ui/currency-input";

export type Field =
  | "displayName"
  | "category"
  | "account"
  | "person"
  | "amount";
export type EditorOptions = {
  categories: (FinancialCategory & { type?: string })[];
  merchants: string[];
  accounts: {
    id: string;
    name: string;
    person?: string;
    type?: string;
    owners?: string[];
  }[];
};
export type EditContext = {
  profile: string;
  scope: string;
  readOptions: () => Promise<EditorOptions>;
  save: (id: string, field: Field, value: string | number) => Promise<void>;
  createCategory: (name: string, group: string, type: string) => Promise<void>;
  owners: { value: string; label: string }[];
};
const labels: Record<Field, string> = {
  displayName: "Merchant",
  category: "Category",
  account: "Account",
  person: "Owner",
  amount: "Amount",
};

function SearchOptions({
  label,
  value,
  items,
  onChange,
  onSearch,
}: {
  label: string;
  value: string;
  items: { value: string; label: string; detail?: string }[];
  onChange: (value: string) => void;
  onSearch?: (value: string) => void;
}) {
  const id = useId();
  return (
    <Combobox.Root
      items={items}
      value={items.find((item) => item.value === value) ?? null}
      itemToStringLabel={(item) => item.label}
      itemToStringValue={(item) => item.value}
      isItemEqualToValue={(item, current) => item.value === current.value}
      onInputValueChange={onSearch}
      onValueChange={(item) => {
        if (item) onChange(item.value);
      }}
    >
      <div className="pulse-financial-field">
        <label htmlFor={id}>{label}</label>
        <Combobox.InputGroup className="tw:flex tw:items-center tw:gap-1">
          <Combobox.Input id={id} className="pulse-field" />
          <Combobox.Trigger
            aria-label={`Show ${label.toLowerCase()} options`}
            className="tw:shrink-0"
          >
            <ChevronDown aria-hidden size={16} />
          </Combobox.Trigger>
        </Combobox.InputGroup>
      </div>
      <Combobox.Portal>
        <Combobox.Positioner
          className="pulse-select-positioner"
          sideOffset={4}
          collisionPadding={12}
        >
          <Combobox.Popup className="pulse-dashboard-ui pulse-select-popup">
            <Combobox.Empty className="tw:p-2 tw:text-subtle">
              No matching options.
            </Combobox.Empty>
            <Combobox.List>
              {(item: (typeof items)[number]) => (
                <Combobox.Item
                  key={item.value}
                  value={item}
                  className="pulse-select-item"
                >
                  <span>
                    {item.label}
                    {item.detail && (
                      <small className="tw:block tw:text-subtle">
                        {item.detail}
                      </small>
                    )}
                  </span>
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}

function EditField({
  id,
  field,
  value,
  context,
  close,
}: {
  id: string;
  field: Field;
  value: string;
  context: EditContext;
  close: () => void;
}) {
  const [draft, setDraft] = useState(value);
  const [search, setSearch] = useState("");
  const [categoryName, setCategoryName] = useState("");
  const [categoryGroup, setCategoryGroup] = useState("");
  const [showCreation, setShowCreation] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const amountId = useId();
  const options = useQuery({
    queryKey: ["transaction-options", context.profile, context.scope],
    queryFn: context.readOptions,
    enabled:
      field === "displayName" || field === "category" || field === "account",
    staleTime: 0,
  });
  const merchants = [
    ...new Set([...(options.data?.merchants ?? []), draft]),
  ].filter(Boolean);
  const category = options.data?.categories.find((item) => item.name === value);
  const possibleMerchant = search.trim();
  const newMerchant =
    possibleMerchant &&
    !merchants.some(
      (name) => name.toLowerCase() === possibleMerchant.toLowerCase(),
    );
  const needsOptions =
    field === "displayName" || field === "category" || field === "account";

  async function save(next: string | number) {
    await context.save(id, field, next);
    close();
  }

  return (
    <form
      className="pulse-financial-form"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        setError("");
        setBusy(true);
        try {
          if (field === "category" && showCreation) {
            const name = categoryName.trim();
            if (!name || !categoryGroup)
              throw new Error("Enter a category name and select its group.");
            if (
              !options.data?.categories.some(
                ({ name: existing }) =>
                  existing.toLowerCase() === name.toLowerCase(),
              )
            )
              await context.createCategory(
                name,
                categoryGroup,
                category?.type || "expense",
              );
            await save(
              options.data?.categories.find(
                ({ name: existing }) =>
                  existing.toLowerCase() === name.toLowerCase(),
              )?.name ?? name,
            );
          } else {
            const next = field === "amount" ? cadAmount(draft) : draft;
            if (!next && field !== "person" && field !== "amount")
              throw new Error("Choose a value.");
            await save(next);
          }
        } catch (failure) {
          setError(
            failure instanceof Error
              ? failure.message
              : "The change could not be saved.",
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      {needsOptions && options.isPending && (
        <p role="status">Loading options…</p>
      )}
      {options.error && <p role="alert">{options.error.message}</p>}
      {field === "category" &&
        options.data &&
        (showCreation ? (
          <>
            <label>
              New category
              <input
                className="pulse-field"
                value={categoryName}
                onChange={(event) => setCategoryName(event.currentTarget.value)}
              />
            </label>
            <label>
              Category group
              <select
                className="pulse-field"
                value={categoryGroup}
                onChange={(event) =>
                  setCategoryGroup(event.currentTarget.value)
                }
              >
                <option value="">Choose a group</option>
                {[
                  ...new Set(options.data.categories.map((item) => item.group)),
                ].map((group) => (
                  <option key={group}>{group}</option>
                ))}
              </select>
            </label>
          </>
        ) : (
          <>
            <CategorySelect
              label="Category"
              value={draft}
              categories={options.data.categories}
              onChange={setDraft}
            />
            <Button
              type="button"
              variant="link"
              size="compact"
              onClick={() => {
                setShowCreation(true);
                setCategoryGroup(category?.group ?? "");
              }}
            >
              Create category
            </Button>
          </>
        ))}
      {field === "displayName" && options.data && (
        <>
          <SearchOptions
            label="Merchant"
            value={draft}
            items={merchants.map((name) => ({ value: name, label: name }))}
            onChange={setDraft}
            onSearch={setSearch}
          />
          {newMerchant && (
            <Button
              type="button"
              variant="link"
              size="compact"
              onClick={() => {
                setDraft(possibleMerchant);
                setSearch("");
              }}
            >
              Use new name {possibleMerchant}
            </Button>
          )}
        </>
      )}
      {field === "account" && options.data && (
        <SearchOptions
          label="Account"
          value={draft}
          items={options.data.accounts.map((account) => ({
            value: account.name,
            label: account.name,
            detail: [
              account.type,
              account.owners?.join(" & ") || account.person,
            ]
              .filter(Boolean)
              .join(" · "),
          }))}
          onChange={setDraft}
        />
      )}
      {field === "person" && (
        <label>
          Owner
          <select
            value={draft}
            className="pulse-field"
            onChange={(event) => setDraft(event.currentTarget.value)}
          >
            <option value="">Use account owner</option>
            {context.owners.map(({ value, label }) => (
              <option
                key={value}
                value={value === "__joint__" ? "Household / Joint" : value}
              >
                {label}
              </option>
            ))}
          </select>
        </label>
      )}
      {field === "amount" && (
        <div className="pulse-financial-field">
          <label htmlFor={amountId}>Amount</label>
          <CurrencyInput
            id={amountId}
            value={draft}
            onChange={setDraft}
            signed
            disabled={busy}
          />
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="tw:flex tw:justify-end tw:gap-2">
        <Popover.Close
          render={<Button type="button" size="compact" variant="ghost" />}
        >
          Cancel
        </Popover.Close>
        <Button
          type="submit"
          size="compact"
          disabled={busy || (needsOptions && !options.data)}
        >
          {showCreation ? "Create and use" : "Save"}
        </Button>
      </div>
    </form>
  );
}

export function InlineEditor({
  id,
  field,
  value,
  trigger,
  context,
}: {
  id: string;
  field: Field;
  value: string;
  trigger: ReactElement;
  context: EditContext;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger render={trigger} />
      <Popover.Portal>
        <Popover.Positioner
          className="pulse-select-positioner"
          sideOffset={4}
          collisionPadding={12}
        >
          <Popover.Popup className="pulse-dashboard-ui pulse-financial-calendar pulse-transaction-cell-editor tw:w-[min(25rem,var(--available-width))]">
            <Popover.Title className="tw:mb-2 tw:font-semibold">
              Edit {labels[field].toLowerCase()}
            </Popover.Title>
            <EditField
              id={id}
              field={field}
              value={value}
              context={context}
              close={() => setOpen(false)}
            />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
