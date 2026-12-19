import { type FormEvent, useId, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  CurrencyInput,
  cadAmount,
} from "../../components/financial/currency-input";
import { Button } from "../../components/ui/button";
import { Checkbox } from "../../components/ui/checkbox";
import { ChoicePicker } from "../../components/ui/choice-picker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";
import { FieldSelect } from "../../components/ui/select";
import {
  AllocationLabel,
  allocationChoices,
  type BudgetCategory,
} from "./quick-allocation";

type Entry = {
  category: string;
  targetType: "category" | "parent" | "pool";
  budgetType: string;
  amount: number;
  person: string;
  group: string;
  rollover?: boolean;
  ids?: string[];
};
type Props = {
  row: Entry;
  catalog: BudgetCategory[];
  month: string;
  owners: { label: string; value: string }[];
  related: { id: string; name: string }[];
  editBill: (id: string) => Promise<void>;
  save: (entry: Entry & { apply: string }) => Promise<void>;
  remove?: () => void;
  close: () => void;
};
const groups = ["Fixed", "Flexible", "Non-monthly"].map((value) => ({
  value,
  label: value,
}));

function AdvancedAllocation({
  row,
  catalog,
  month,
  owners,
  related,
  editBill,
  save,
  remove,
  close,
}: Props) {
  const [target, setTarget] = useState(row.targetType);
  const [choice, choose] = useState(
    JSON.stringify([row.targetType, row.budgetType, row.category]),
  );
  const [amount, setAmount] = useState(String(row.amount));
  const [person, setPerson] = useState(row.person);
  const [group, setGroup] = useState(row.group);
  const [apply, setApply] = useState(row.ids?.length ? "month" : "future");
  const [rollover, setRollover] = useState(!!row.rollover);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const amountId = useId();
  const rolloverId = useId();
  const options = allocationChoices(catalog).filter(
    (option) => option.targetType === target,
  );
  const selected = options.find((option) => option.value === choice);
  const pool = target === "pool";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setError("");
    try {
      if (!pool && !selected) throw Error("Choose a category.");
      const value = cadAmount(amount);
      if (value < 0) throw Error("Enter a nonnegative allocation.");
      setSaving(true);
      await save({
        category: pool ? "Flexible" : (selected?.category ?? ""),
        targetType: target,
        budgetType: selected?.budgetType ?? "expense",
        person,
        group: pool ? "Flexible" : group,
        amount: value,
        rollover,
        apply,
      });
      close();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The allocation could not be saved.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!saving && !open) close();
      }}
    >
      <DialogContent>
        <DialogTitle>
          {pool ? "Flexible allowance" : `${row.category || "New"} allocation`}
        </DialogTitle>
        <DialogDescription>
          Set a planned amount, its owner and the months it applies to.
        </DialogDescription>
        <form className="pulse-financial-form" onSubmit={submit}>
          <div className="pulse-financial-fields">
            {!pool && (
              <>
                <FieldSelect
                  label="Allocation level"
                  value={target}
                  options={[
                    { value: "parent", label: "Parent category total" },
                    { value: "category", label: "Specific subcategory" },
                    { value: "pool", label: "Overall Flexible allowance" },
                  ]}
                  onChange={(value) => {
                    setTarget(value as Entry["targetType"]);
                    choose("");
                  }}
                />
                <ChoicePicker
                  label="Categories"
                  value={choice}
                  choices={options.map((option) => ({
                    value: option.value,
                    label: option.category,
                    group: option.catalog.group,
                    content: <AllocationLabel option={option} />,
                  }))}
                  choose={choose}
                  trigger={
                    <Button
                      type="button"
                      variant="outline"
                      aria-label="Category"
                      className="tw:min-h-control tw:whitespace-normal"
                    >
                      {selected ? (
                        <AllocationLabel option={selected} />
                      ) : (
                        "Choose category"
                      )}
                    </Button>
                  }
                />
                <FieldSelect
                  label="Planning group"
                  value={group}
                  options={groups}
                  onChange={setGroup}
                />
              </>
            )}
            <FieldSelect
              label="Owner"
              value={person}
              options={owners}
              onChange={setPerson}
            />
            <div className="pulse-financial-field">
              <label htmlFor={amountId}>Planned amount</label>
              <CurrencyInput
                id={amountId}
                value={amount}
                onChange={setAmount}
              />
            </div>
            <FieldSelect
              label="Apply change"
              value={apply}
              options={[
                { value: "month", label: `Only ${month}` },
                { value: "future", label: `From ${month} onward` },
              ]}
              onChange={setApply}
            />
          </div>
          <label
            htmlFor={rolloverId}
            className="tw:flex tw:items-center tw:gap-2"
          >
            <Checkbox
              id={rolloverId}
              checked={rollover}
              onCheckedChange={setRollover}
            />{" "}
            Carry unused amounts and overspending forward
          </label>
          {related.length > 0 && (
            <details>
              <summary className="tw:cursor-pointer tw:text-sm">
                Related recurring bills
              </summary>
              {related.map((bill) => (
                <Button
                  key={bill.id}
                  variant="link"
                  type="button"
                  onClick={async () => {
                    try {
                      await editBill(bill.id);
                      close();
                    } catch (cause) {
                      setError(
                        cause instanceof Error
                          ? cause.message
                          : "Could not open the bill.",
                      );
                    }
                  }}
                >
                  {bill.name}
                </Button>
              ))}
            </details>
          )}
          {error && (
            <p role="alert" className="tw:text-negative">
              {error}
            </p>
          )}
          <div className="tw:flex tw:flex-wrap tw:justify-end tw:gap-2">
            {remove && (
              <Button
                variant="ghost"
                type="button"
                disabled={saving}
                className="tw:me-auto tw:text-negative"
                onClick={() => {
                  close();
                  remove();
                }}
              >
                Remove allocation
              </Button>
            )}
            <Button
              variant="outline"
              type="button"
              onClick={close}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              Save allocation
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function mountAdvancedAllocation(options: Omit<Props, "close">) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const close = () => {
    if (!host.isConnected) return;
    root.unmount();
    host.remove();
  };
  root.render(<AdvancedAllocation {...options} close={close} />);
  return close;
}
