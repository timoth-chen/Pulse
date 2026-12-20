import { ChevronDown, X } from "lucide-react";
import { type FormEvent, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type { FinancialCategory } from "../../components/financial/category-select";
import {
  CurrencyInput,
  cadAmount,
} from "../../components/financial/currency-input";
import { CategoryLabel } from "../../components/financial/financial-identity";
import { Button } from "../../components/ui/button";
import { ChoicePicker } from "../../components/ui/choice-picker";

export type BudgetCategory = FinancialCategory & {
  type: string;
  groupEmoji?: string;
};
type Allocation = {
  category: string;
  targetType: "parent" | "category";
  budgetType: string;
};
type Option = Allocation & { value: string; catalog: BudgetCategory };
type Props = {
  catalog: BudgetCategory[];
  save: (category: Allocation, amount: number) => Promise<void>;
  cancel: () => void;
};

export function allocationChoices(catalog: BudgetCategory[]) {
  const parents = new Map<string, Option>();
  const children: Option[] = [];
  for (const child of catalog) {
    const group = child.group || "Other";
    const parentKey = JSON.stringify(["parent", child.type, group]);
    if (!parents.has(parentKey))
      parents.set(parentKey, {
        value: parentKey,
        category: group,
        targetType: "parent",
        budgetType: child.type,
        catalog: child,
      });
    children.push({
      value: JSON.stringify(["category", child.type, child.name]),
      category: child.name,
      targetType: "category",
      budgetType: child.type,
      catalog: child,
    });
  }
  return [...parents.values(), ...children];
}

export function AllocationLabel({ option }: { option: Option }) {
  const { catalog, category, targetType } = option;
  return (
    <CategoryLabel
      presentation="plain"
      {...catalog}
      name={category}
      {...(targetType === "parent"
        ? {
            resolvedEmoji: catalog.groupEmoji,
            identityColor: catalog.groupColor,
          }
        : {})}
    />
  );
}

function QuickAllocation({ catalog, save, cancel }: Props) {
  const [category, choose] = useState("");
  const [draftAmount, updateAmount] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const amount = useRef<HTMLInputElement>(null);
  const choosing = useRef(false);
  const amountId = useId();
  const errorId = useId();
  const options = allocationChoices(catalog);
  const picked = options.find((option) => option.value === category);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!picked || pending) return;
    setError("");
    setPending(true);
    try {
      const value = cadAmount(draftAmount);
      if (value < 0) throw new Error("Enter a nonnegative allocation.");
      const { category, targetType, budgetType } = picked;
      await save({ category, targetType, budgetType }, value);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The allocation could not be saved.",
      );
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="pulse-dashboard-ui tw:flex tw:flex-wrap tw:items-end tw:gap-2 tw:border-b tw:border-line tw:px-2 tw:py-3"
      aria-label="Quick allocation"
    >
      <ChoicePicker
        label="Category or subcategory"
        value={category}
        choices={options.map((option) => ({
          value: option.value,
          label: option.category,
          group: option.catalog.group,
          detail: option.targetType === "parent" ? "Group total" : undefined,
          content: <AllocationLabel option={option} />,
        }))}
        trigger={
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            aria-label="Category or subcategory"
            className="tw:h-auto! tw:min-h-control tw:max-w-full"
          >
            {picked ? (
              <AllocationLabel option={picked} />
            ) : (
              "Category or subcategory"
            )}
            <ChevronDown aria-hidden />
          </Button>
        }
        choose={(value) => {
          choosing.current = true;
          choose(value);
        }}
        onClose={() => {
          if (choosing.current)
            requestAnimationFrame(() => amount.current?.focus());
          choosing.current = false;
        }}
      />
      <div className="pulse-financial-field tw:w-36">
        <label htmlFor={amountId}>Planned amount</label>
        <CurrencyInput
          id={amountId}
          inputRef={amount}
          value={draftAmount}
          disabled={pending}
          onChange={updateAmount}
          invalid={!!error}
          describedBy={error ? errorId : undefined}
        />
      </div>
      <Button type="submit" disabled={!picked || pending}>
        {pending ? "Saving…" : "Add"}
      </Button>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        disabled={pending}
        aria-label="Cancel allocation"
        onClick={cancel}
      >
        <X aria-hidden />
      </Button>
      {error && (
        <p
          id={errorId}
          className="tw:m-0 tw:w-full tw:text-sm tw:text-negative"
          role="alert"
        >
          {error}
        </p>
      )}
    </form>
  );
}

export function mountQuickAllocation(
  parent: HTMLElement,
  data: Omit<Props, "cancel">,
) {
  const host = document.createElement("div");
  parent.prepend(host);
  const root = createRoot(host);
  const close = () => {
    if (!host.isConnected) return;
    root.unmount();
    host.remove();
  };
  flushSync(() => root.render(<QuickAllocation {...data} cancel={close} />));
  return {
    close,
    focus: () =>
      host.querySelector<HTMLButtonElement>("[role=combobox]")?.click(),
    host,
  };
}
