import { Collapsible } from "@base-ui/react/collapsible";
import { useEffect, useId, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";
import {
  CategorySelect,
  type FinancialCategory,
} from "../../components/ui/category-select";
import { CurrencyInput, cadAmount } from "../../components/ui/currency-input";
import { money } from "../dashboard/reporting/format";

type Settlement =
  | { type: "bill"; billId: string; dueDate: string }
  | { type: "claim"; claimId: string }
  | { type: "unallocated" };
export type SplitPart = {
  allocationId?: string;
  category: string;
  person: string;
  amount: number;
  note?: string;
  merchant?: string;
  tags?: string;
  settlement?: Settlement;
};
type SettlementOption = {
  name: string;
  dueDate: string;
  direction: number;
  remaining: number;
  category: string;
};
type SettlementOptions = {
  revision: string;
  occurrences: (SettlementOption & { billId: string })[];
  claims: (SettlementOption & {
    claimId: string;
    creditor: string;
    debtor: string;
  })[];
};
type DraftPart = Omit<SplitPart, "amount"> & { key: string; amount: string };
type EditorOptions = {
  original: SplitPart[];
  initial?: SplitPart[];
  category: string;
  person: string;
  categories: FinancialCategory[];
  owners: { value: string; label: string }[];
  feePreset: boolean;
  date: string;
  revision?: string;
  loadSettlements?: () => Promise<SettlementOptions>;
  suggestedRate?: number;
  preview: (
    amount: number,
    rate: number,
    category: string,
  ) => Promise<SplitPart[]>;
  markChanged: () => void;
  discard: () => void;
  remove: () => void;
};
type EditorProps = EditorOptions & {
  amount: number;
  initialDraft: DraftPart[];
  changed: (parts: DraftPart[]) => void;
  setRevision: (revision: string) => void;
};

function settlementKey(settlement?: Settlement) {
  if (settlement?.type === "bill")
    return JSON.stringify(["bill", settlement.billId, settlement.dueDate]);
  if (settlement?.type === "claim")
    return JSON.stringify(["claim", settlement.claimId]);
  return settlement?.type ?? "";
}

function draftPart(part: SplitPart): DraftPart {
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
  const [links, setLinks] = useState<SettlementOptions>();
  const [linkError, setLinkError] = useState("");
  useEffect(() => {
    let active = true;
    props
      .loadSettlements?.()
      .then((options) => {
        if (active) {
          setLinks(options);
          props.setRevision(options.revision);
        }
      })
      .catch((error: Error) => {
        if (active) setLinkError(error.message);
      });
    return () => {
      active = false;
    };
  }, [props.loadSettlements, props.setRevision]);
  const total = Math.round(props.amount * 100);
  const allocated = parts.reduce(
    (sum, part) => sum + (partValue(part.amount) ?? 0),
    0,
  );
  const remainder = total - allocated;
  const valid =
    (parts.length >= 2 || !!parts[0]?.settlement) &&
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
      <div
        role="status"
        className="tw:rounded-md tw:border tw:border-line tw:p-3 tw:tabular-nums"
      >
        <dl className="tw:m-0 tw:grid tw:grid-cols-3 tw:gap-2">
          <div>
            <dt>Total</dt>
            <dd className="tw:m-0 tw:font-semibold">
              {Number.isFinite(total) ? money(total / 100) : "Invalid"}
            </dd>
          </div>
          <div>
            <dt>Allocated</dt>
            <dd className="tw:m-0 tw:font-semibold">
              {money(allocated / 100)}
            </dd>
          </div>
          <div>
            <dt>Remaining</dt>
            <dd className="tw:m-0 tw:font-semibold">
              {Number.isFinite(remainder) ? money(remainder / 100) : "—"}
            </dd>
          </div>
        </dl>
        <p className="tw:mb-0 tw:mt-2">
          {valid
            ? "Parts match the total."
            : remainder
              ? `${money(remainder / 100)} remaining.`
              : "Enter two nonzero parts or one linked settlement."}
        </p>
      </div>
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
      {parts.map((part, index) => {
        const current = settlementKey(part.settlement);
        const sign = Math.sign(partValue(part.amount) ?? 0);
        const bills = (links?.occurrences ?? []).map((item) => ({
          ...item,
          settlement: {
            type: "bill",
            billId: item.billId,
            dueDate: item.dueDate,
          } as const,
        }));
        const claims = (links?.claims ?? []).map((item) => ({
          ...item,
          settlement: { type: "claim", claimId: item.claimId } as const,
        }));
        const available = [...bills, ...claims].filter(
          (item) =>
            !sign ||
            item.direction === sign ||
            current === settlementKey(item.settlement),
        );
        const suggested = bills.filter(
          (bill) =>
            bill.direction === sign &&
            bill.category === part.category &&
            bill.dueDate.slice(0, 7) === props.date.slice(0, 7) &&
            Math.round(bill.remaining * 100) ===
              Math.abs(partValue(part.amount) ?? 0),
        );
        return (
          <section
            aria-label={`Split part ${index + 1}`}
            key={part.key}
            className="tw:grid tw:gap-2 tw:border-t tw:border-line tw:pt-3"
          >
            <div className="pulse-financial-fields">
              <CategorySelect
                label={`Category for part ${index + 1}`}
                value={part.category}
                onChange={(category) => update(part.key, { category })}
                categories={props.categories}
              />
              <AmountField
                amount={part.amount}
                label={`Amount for part ${index + 1}`}
                onChange={(amount) => update(part.key, { amount })}
              />
            </div>
            {part.settlement && (
              <p className="tw:m-0 tw:break-words tw:text-sm">
                {part.settlement.type === "unallocated"
                  ? "Unallocated settlement"
                  : available.find(
                      (item) => settlementKey(item.settlement) === current,
                    )?.name || "Saved settlement"}
                {part.settlement.type === "bill" &&
                  ` · Due ${part.settlement.dueDate}`}
              </p>
            )}
            <div className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-2">
              <Collapsible.Root className="tw:min-w-0 tw:flex-1">
                <Collapsible.Trigger
                  render={
                    <Button type="button" variant="ghost" size="compact" />
                  }
                >
                  {part.settlement
                    ? "Settlement details"
                    : "Details and settlement"}
                </Collapsible.Trigger>
                <Collapsible.Panel className="tw:grid tw:gap-2 tw:pt-2">
                  <div className="pulse-financial-fields">
                    <label>
                      Description
                      <input
                        className="pulse-field"
                        value={part.merchant ?? ""}
                        maxLength={200}
                        onChange={(event) =>
                          update(part.key, {
                            merchant: event.currentTarget.value,
                          })
                        }
                      />
                    </label>
                    <label>
                      Owner
                      <select
                        className="pulse-field"
                        value={part.person}
                        onChange={(event) =>
                          update(part.key, {
                            person: event.currentTarget.value,
                          })
                        }
                      >
                        <option value="">Use account owner</option>
                        {props.owners.map(({ value, label }) => (
                          <option
                            key={value}
                            value={
                              value === "__joint__"
                                ? "Household / Joint"
                                : value
                            }
                          >
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <label>
                    Tags (comma separated)
                    <input
                      className="pulse-field"
                      value={part.tags ?? ""}
                      onChange={(event) =>
                        update(part.key, {
                          tags: event.currentTarget.value,
                        })
                      }
                    />
                  </label>
                  <label>
                    Note
                    <textarea
                      aria-label={`Note for part ${index + 1}`}
                      className="pulse-field"
                      value={part.note ?? ""}
                      onChange={(event) =>
                        update(part.key, { note: event.currentTarget.value })
                      }
                    />
                  </label>
                  <label>
                    Settle against
                    <select
                      className="pulse-field"
                      value={current}
                      onChange={(event) => {
                        const value = event.currentTarget.value;
                        const option = available.find(
                          (item) => settlementKey(item.settlement) === value,
                        );
                        update(
                          part.key,
                          option
                            ? {
                                settlement: option.settlement,
                                category: option.category || part.category,
                              }
                            : {
                                settlement:
                                  value === "unallocated"
                                    ? { type: "unallocated" }
                                    : undefined,
                              },
                        );
                      }}
                    >
                      <option value="">Ordinary allocation</option>
                      <option value="unallocated">
                        Unallocated settlement
                      </option>
                      {current &&
                        current !== "unallocated" &&
                        !available.some(
                          (item) => settlementKey(item.settlement) === current,
                        ) && <option value={current}>Saved settlement</option>}
                      {available.map((item) => (
                        <option
                          key={`${settlementKey(item.settlement)}:${item.direction}`}
                          value={settlementKey(item.settlement)}
                        >
                          {item.settlement.type === "bill"
                            ? "Bill"
                            : "Money owed"}{" "}
                          · {item.name} · {item.dueDate} ·{" "}
                          {money(item.remaining)} outstanding
                        </option>
                      ))}
                    </select>
                  </label>
                  {linkError && <p role="alert">{linkError}</p>}
                </Collapsible.Panel>
              </Collapsible.Root>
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
            {!current && suggested.length === 1 && (
              <Button
                variant="outline"
                type="button"
                className="tw:justify-self-start"
                onClick={() =>
                  update(part.key, { settlement: suggested[0].settlement })
                }
              >
                Link {suggested[0].name} · {suggested[0].dueDate}
              </Button>
            )}
          </section>
        );
      })}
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
  let revision = options.revision;
  const setRevision = (next: string) => {
    revision = next;
  };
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
        setRevision={setRevision}
      />,
    );
  }
  flushSync(() => render(amount));
  return {
    unmount: () => root.unmount(),
    revision: () => revision,
    render,
    updateCategories(next: FinancialCategory[], amount: number) {
      categories = next;
      render(amount);
    },
    read(amount: number): SplitPart[] {
      const parts = draft.map(({ key: _key, amount, tags, ...part }) => ({
        ...part,
        amount: cadAmount(amount),
        tags: tags
          ?.split(",")
          .map((tag) => tag.trim())
          .filter(Boolean)
          .join(", "),
      }));
      const sum = parts.reduce(
        (cents, part) => cents + Math.round(part.amount * 100),
        0,
      );
      if (
        (parts.length < 2 && !parts[0]?.settlement) ||
        parts.some((part) => !part.amount) ||
        sum !== Math.round(amount * 100)
      )
        throw new Error(
          "Enter two nonzero parts or one linked settlement that matches the transaction total.",
        );
      return parts;
    },
  };
}
