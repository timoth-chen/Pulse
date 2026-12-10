import { useId, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";
import {
  CategorySelect,
  type FinancialCategory,
} from "../../components/ui/category-select";
import { CurrencyInput, cadAmount } from "../../components/ui/currency-input";
import { money } from "../dashboard/reporting/format";

type Part = { category: string; person: string; amount: number; note?: string };
type DraftPart = Omit<Part, "amount"> & { key: string; amount: string };
type EditorOptions = {
  original: Part[];
  initial?: Part[];
  category: string;
  person: string;
  categories: FinancialCategory[];
  owners: { value: string; label: string }[];
  feePreset: boolean;
  suggestedRate?: number;
  preview: (amount: number, rate: number, category: string) => Promise<Part[]>;
  markChanged: () => void;
  discard: () => void;
  remove: () => void;
};
type EditorProps = EditorOptions & {
  amount: number;
  initialDraft: DraftPart[];
  changed: (parts: DraftPart[]) => void;
};

function draftPart(part: Part): DraftPart {
  return { ...part, key: crypto.randomUUID(), amount: part.amount.toFixed(2) };
}

function partValue(amount: string) {
  try {
    return Math.round(cadAmount(amount) * 100);
  } catch {
    return null;
  }
}

function AmountField({
  amount,
  onChange,
  label,
}: {
  amount: string;
  onChange: (amount: string) => void;
  label: string;
}) {
  const id = useId();
  return (
    <div className="pulse-financial-field">
      <label htmlFor={id}>{label}</label>
      <CurrencyInput
        id={id}
        value={amount}
        signed
        required={false}
        onChange={onChange}
      />
    </div>
  );
}

function SplitEditor(props: EditorProps) {
  const [parts, setParts] = useState(props.initialDraft);
  const [presetCategory, setPresetCategory] = useState(props.category);
  const [rate, setRate] = useState(String(props.suggestedRate ?? ""));
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState<"replace" | "remove" | null>(null);
  const [undo, setUndo] = useState<{ index: number; part: DraftPart }>();
  const total = Math.round(props.amount * 100);
  const allocated = parts.reduce(
    (sum, part) => sum + (partValue(part.amount) ?? 0),
    0,
  );
  const remainder = total - allocated;
  const valid =
    parts.length >= 2 &&
    parts.every((part) => partValue(part.amount)) &&
    Number.isFinite(total) &&
    !remainder;
  function change(next: DraftPart[]) {
    setParts(next);
    props.changed(next);
  }
  function update(key: string, patch: Partial<DraftPart>) {
    change(
      parts.map((part) => (part.key === key ? { ...part, ...patch } : part)),
    );
  }
  async function applyPreset() {
    setError("");
    setPending(true);
    setConfirm(null);
    try {
      const next = await props.preview(
        props.amount,
        Number(rate.trim()),
        presetCategory,
      );
      change(next.map(draftPart));
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The preset could not be calculated.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <section
      aria-label="Split transaction"
      className="pulse-dashboard-ui tw:grid tw:gap-3"
    >
      <h3 className="tw:m-0 tw:text-base tw:font-semibold">
        Split transaction
      </h3>
      {props.feePreset && (
        <div className="tw:grid tw:gap-2">
          <div className="pulse-financial-fields">
            <CategorySelect
              label="Base category"
              value={presetCategory}
              onChange={setPresetCategory}
              categories={props.categories}
            />
            <label>
              Processing fee (%)
              <input
                className="pulse-field"
                type="text"
                inputMode="decimal"
                value={rate}
                onChange={(event) => setRate(event.currentTarget.value)}
              />
            </label>
          </div>
          <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => {
                if (
                  props.original.length > 0 ||
                  (parts.length > 0 &&
                    parts.some((part) => partValue(part.amount)))
                )
                  setConfirm("replace");
                else void applyPreset();
              }}
            >
              Apply Chexy preset
            </Button>
            {confirm === "replace" && (
              <>
                <span role="status">Replace the current draft parts?</span>
                <Button type="button" onClick={applyPreset}>
                  Replace parts
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setConfirm(null)}
                >
                  Keep parts
                </Button>
              </>
            )}
          </div>
        </div>
      )}
      {parts.map((part, index) => (
        <section
          aria-label={`Split part ${index + 1}`}
          key={part.key}
          className="tw:grid tw:gap-2"
        >
          <div className="pulse-financial-fields">
            <CategorySelect
              label={`Category for part ${index + 1}`}
              value={part.category}
              onChange={(category) => update(part.key, { category })}
              categories={props.categories}
            />
            <label>
              Owner
              <select
                className="pulse-field"
                value={part.person}
                onChange={(event) =>
                  update(part.key, { person: event.currentTarget.value })
                }
              >
                <option value="">Use account owner</option>
                {props.owners.map(({ value, label }) => (
                  <option
                    key={value}
                    value={value === "__joint__" ? "Household / Joint" : value}
                  >
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <AmountField
              amount={part.amount}
              label={`Amount for part ${index + 1}`}
              onChange={(amount) => update(part.key, { amount })}
            />
          </div>
          <div className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-2">
            <details>
              <summary>{part.note ? "Part note" : "Add part note"}</summary>
              <textarea
                aria-label={`Note for part ${index + 1}`}
                className="pulse-field"
                value={part.note ?? ""}
                onChange={(event) =>
                  update(part.key, { note: event.currentTarget.value })
                }
              />
            </details>
            <Button
              type="button"
              variant="ghost"
              size="compact"
              onClick={() => {
                setUndo({ index, part });
                change(parts.filter(({ key }) => key !== part.key));
              }}
            >
              Remove part {index + 1}
            </Button>
          </div>
        </section>
      ))}
      <p role="status">
        Allocated {money(allocated / 100)} of{" "}
        {Number.isFinite(total) ? money(total / 100) : "an invalid amount"}.{" "}
        {valid
          ? "Parts match the total."
          : Number.isFinite(remainder) && remainder
            ? `${money(remainder / 100)} remaining.`
            : "Enter at least two nonzero parts."}
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="tw:flex tw:flex-wrap tw:gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={parts.length >= 100}
          onClick={() =>
            change([
              ...parts,
              draftPart({
                category: "Uncategorized",
                person: props.person,
                amount: 0,
              }),
            ])
          }
        >
          Add part
        </Button>
        {!!remainder && Number.isFinite(remainder) && (
          <Button
            type="button"
            variant="ghost"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(
                  (remainder / 100).toFixed(2),
                );
              } catch {
                setError(`Remainder to copy is ${money(remainder / 100)}.`);
              }
            }}
          >
            Copy remainder
          </Button>
        )}
        {undo && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              const restored = [...parts];
              restored.splice(undo.index, 0, undo.part);
              change(restored);
              setUndo(undefined);
            }}
          >
            Undo removal
          </Button>
        )}
        <Button type="button" variant="ghost" onClick={props.discard}>
          Discard split changes
        </Button>
        {props.original.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => setConfirm("remove")}
          >
            Remove split
          </Button>
        )}
        {confirm === "remove" && (
          <Button type="button" variant="outline" onClick={props.remove}>
            Confirm split removal
          </Button>
        )}
      </div>
    </section>
  );
}

export function mountSplitEditor(
  element: HTMLElement,
  options: EditorOptions,
  amount: number,
) {
  const root = createRoot(element);
  const initialDraft = (options.initial ?? options.original).map(draftPart);
  let categories = options.categories;
  let draft = initialDraft;
  function changed(next: DraftPart[]) {
    draft = next;
    options.markChanged();
  }
  function render(amount: number) {
    root.render(
      <SplitEditor
        {...options}
        categories={categories}
        initialDraft={initialDraft}
        amount={amount}
        changed={changed}
      />,
    );
  }
  flushSync(() => render(amount));
  return {
    unmount: () => root.unmount(),
    render,
    updateCategories(next: FinancialCategory[], amount: number) {
      categories = next;
      render(amount);
    },
    read(amount: number): Part[] {
      const parts = draft.map(({ category, person, amount, note }) => ({
        category,
        person,
        amount: cadAmount(amount),
        note,
      }));
      const sum = parts.reduce(
        (cents, part) => cents + Math.round(part.amount * 100),
        0,
      );
      if (
        parts.length < 2 ||
        parts.some((part) => !part.amount) ||
        sum !== Math.round(amount * 100)
      )
        throw new Error(
          "Enter at least two nonzero parts that match the transaction total.",
        );
      return parts;
    },
  };
}
