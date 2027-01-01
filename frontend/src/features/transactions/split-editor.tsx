import { Collapsible } from "@base-ui/react/collapsible";
import { ChevronDown, Percent, X } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import {
  CategorySelect,
  type FinancialCategory,
} from "../../components/financial/category-select";
import {
  CurrencyInput,
  cadAmount,
} from "../../components/financial/currency-input";
import {
  CategoryLabel,
  FinancialAvatar,
} from "../../components/financial/financial-identity";
import {
  dateText,
  money,
  signedMoney,
} from "../../components/financial/format";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { ChoicePicker } from "../../components/ui/choice-picker";
import { FieldSelect } from "../../components/ui/select";

type Settlement =
  | { type: "bill"; billId: string; dueDate: string }
  | {
      type: "scheduled";
      transferId: string;
      dueDate: string;
      recognizeExpense?: boolean;
      expenseMonth?: string;
    }
  | { type: "claim"; claimId: string }
  | { type: "rounding" }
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
  transfers?: (SettlementOption & {
    transferId: string;
    counterparty: string;
    expenseShare?: boolean;
  })[];
  claims: (SettlementOption & {
    claimId: string;
    creditor: string;
    debtor: string;
  })[];
};
type DraftPart = Omit<SplitPart, "amount"> & { key: string; amount: string };

import { TagPicker, uniqueTags } from "./tag-picker";

type EditorOptions = {
  loadTags: () => Promise<string[]>;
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
  if (settlement?.type === "scheduled")
    return JSON.stringify([
      "scheduled",
      settlement.transferId,
      settlement.dueDate,
    ]);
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
      <label className="tw:sr-only" htmlFor={id}>
        {label}
      </label>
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
  const [tagOptions, setTagOptions] = useState<string[]>();
  const [tagError, setTagError] = useState("");
  const loadTags = () => {
    setTagError("");
    void props
      .loadTags()
      .then(setTagOptions)
      .catch(() => setTagError("Could not load tags."));
  };
  const [links, setLinks] = useState<SettlementOptions>();
  const [linkError, setLinkError] = useState("");
  useEffect(() => {
    let active = true;
    props
      .loadTags()
      .then((tags) => {
        if (active) setTagOptions(tags);
      })
      .catch(() => {
        if (active) setTagError("Could not load tags.");
      });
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
  }, [props.loadSettlements, props.setRevision, props.loadTags]);
  const choices = useMemo(
    () =>
      props.categories.map((category) => ({
        value: category.name,
        label: category.name,
        group: category.group,
        content: <CategoryLabel presentation="plain" {...category} />,
      })),
    [props.categories],
  );
  const total = Math.round(props.amount * 100);
  const allocated = parts.reduce(
    (sum, part) => sum + (partValue(part.amount) ?? 0),
    0,
  );
  const remainder = total - allocated;
  const incoming = parts.reduce(
    (sum, part) => sum + Math.max(0, partValue(part.amount) ?? 0),
    0,
  );
  const outgoing = allocated - incoming;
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
        className="tw:sticky tw:top-0 tw:z-10 tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2 tw:rounded-lg tw:bg-quiet tw:px-3 tw:py-2 tw:text-sm tw:tabular-nums"
      >
        <div className="tw:flex tw:flex-wrap tw:items-baseline tw:gap-x-3 tw:gap-y-1">
          <span>
            <span className="tw:text-subtle">Bank amount</span>{" "}
            <strong>
              {Number.isFinite(total) ? signedMoney(total / 100) : "Invalid"}
            </strong>
          </span>
          <span>
            In <strong>{signedMoney(incoming / 100)}</strong>
          </span>
          <span>
            Out <strong>{signedMoney(outgoing / 100)}</strong>
          </span>
          <span>
            Allocated <strong>{signedMoney(allocated / 100)}</strong>
          </span>
          {Number.isFinite(remainder) && (
            <span>
              <span className="tw:text-subtle">Remaining</span>{" "}
              <strong>{signedMoney(remainder / 100)}</strong>
            </span>
          )}
        </div>
        <Badge tone={valid ? "success" : "warning"}>
          {valid
            ? "Parts match the total."
            : remainder && Number.isFinite(remainder)
              ? "Allocation incomplete"
              : "Enter two nonzero parts or one linked settlement."}
        </Badge>
      </div>
      {props.feePreset && (
        <div className="tw:flex tw:flex-wrap tw:items-start tw:gap-2">
          <Button
            type="button"
            variant="outline"
            size="compact"
            disabled={pending}
            onClick={() => {
              if (
                props.original.length ||
                parts.some((part) => partValue(part.amount))
              )
                setConfirm("replace");
              else void applyPreset();
            }}
          >
            <Percent size={14} aria-hidden /> Apply Chexy preset
          </Button>
          <Collapsible.Root className="tw:flex-1">
            <Collapsible.Trigger
              render={<Button type="button" variant="ghost" size="compact" />}
            >
              Preset settings <ChevronDown size={14} aria-hidden />
            </Collapsible.Trigger>
            <Collapsible.Panel className="tw:grid tw:gap-2 tw:pt-2">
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
            </Collapsible.Panel>
          </Collapsible.Root>
          {confirm === "replace" && (
            <div className="tw:flex tw:w-full tw:flex-wrap tw:items-center tw:gap-2">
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
            </div>
          )}
        </div>
      )}
      {!!parts.length && (
        <div
          aria-hidden
          className="tw:grid tw:grid-cols-[minmax(0,1fr)_minmax(7rem,36%)] tw:gap-2 tw:text-xs tw:text-subtle"
        >
          <span>Category</span>
          <span>Signed amount</span>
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
        const transfers = (links?.transfers ?? []).map((item) => ({
          ...item,
          name: `${item.name} · ${item.counterparty}`,
          settlement: {
            type: "scheduled",
            transferId: item.transferId,
            dueDate: item.dueDate,
            ...(item.expenseShare && {
              recognizeExpense: true,
              expenseMonth: props.date.slice(0, 7),
            }),
          } as const,
        }));
        const available = [...bills, ...claims, ...transfers].filter(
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
        const linkedName = available.find(
          (item) => settlementKey(item.settlement) === current,
        )?.name;
        const selectedCategory = props.categories.find(
          (category) => category.name === part.category,
        );
        return (
          <section
            aria-label={`Split part ${index + 1}`}
            key={part.key}
            className="tw:grid tw:gap-1"
          >
            <div className="tw:grid tw:min-w-0 tw:grid-cols-[minmax(0,1fr)_minmax(7rem,36%)] tw:gap-2">
              <ChoicePicker
                label="Categories"
                value={part.category}
                choices={choices}
                choose={(category) => update(part.key, { category })}
                trigger={
                  <Button
                    type="button"
                    variant="outline"
                    aria-label={`Show category for part ${index + 1} options`}
                    size="compact"
                    className="tw:h-auto tw:min-h-8 tw:min-w-0 tw:justify-between tw:whitespace-normal tw:py-1 tw:text-start"
                  >
                    <CategoryLabel
                      presentation="plain"
                      {...selectedCategory}
                      name={part.category || "Choose category"}
                    />
                    <ChevronDown size={14} aria-hidden />
                  </Button>
                }
              />
              <AmountField
                amount={part.amount}
                label={`Amount for part ${index + 1}`}
                onChange={(amount) => update(part.key, { amount })}
              />
            </div>
            <div className="tw:flex tw:flex-wrap tw:items-start tw:gap-x-2">
              <div className="tw:flex tw:min-h-8 tw:min-w-0 tw:items-center tw:gap-2 tw:text-xs tw:text-subtle">
                <FinancialAvatar owner name={part.person || "Account owner"} />
                {part.merchant && part.merchant !== linkedName && (
                  <span className="tw:min-w-0 tw:wrap-anywhere">
                    {part.merchant}
                  </span>
                )}
                {part.settlement && (
                  <span className="tw:min-w-0 tw:wrap-anywhere">
                    {part.settlement.type === "unallocated"
                      ? "Unallocated settlement"
                      : part.settlement.type === "rounding"
                        ? "Settlement rounding"
                        : linkedName || "Saved settlement"}
                    {(part.settlement.type === "bill" ||
                      part.settlement.type === "scheduled") &&
                      (part.settlement.dueDate === "undated"
                        ? " · No date"
                        : part.settlement.dueDate.length === 7
                          ? ` · ${part.settlement.dueDate}`
                          : ` · Due ${dateText(part.settlement.dueDate)}`)}
                    {part.settlement.type === "scheduled" &&
                      part.settlement.expenseMonth &&
                      ` · Expense month ${part.settlement.expenseMonth}`}
                  </span>
                )}
              </div>
              <Collapsible.Root className="tw:min-w-0 tw:flex-1">
                <Collapsible.Trigger
                  render={
                    <Button type="button" variant="ghost" size="compact" />
                  }
                >
                  {part.settlement
                    ? "Settlement details"
                    : "Details and settlement"}
                  <ChevronDown size={14} aria-hidden />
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
                    <FieldSelect
                      label="Owner"
                      value={part.person}
                      options={[
                        { value: "", label: "Use account owner" },
                        ...props.owners.map(({ value, label }) => ({
                          value:
                            value === "__joint__" ? "Household / Joint" : value,
                          label,
                        })),
                      ]}
                      onChange={(person) => update(part.key, { person })}
                    />
                  </div>
                  <TagPicker
                    values={uniqueTags((part.tags || "").split(/[,;]/))}
                    choices={tagOptions}
                    disabled={false}
                    error={tagError}
                    retry={loadTags}
                    onChange={(values) =>
                      update(part.key, { tags: values.join(", ") })
                    }
                  />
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
                            : value === "rounding"
                              ? {
                                  settlement: { type: "rounding" },
                                  category: "Transfer",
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
                      {(current === "rounding" ||
                        parts.some(
                          (item) => item.settlement?.type === "scheduled",
                        )) && (
                        <option value="rounding">Settlement rounding</option>
                      )}
                      {current &&
                        current !== "rounding" &&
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
                            : item.settlement.type === "scheduled"
                              ? "Scheduled transfer"
                              : "Money owed"}{" "}
                          · {item.name} ·{" "}
                          {item.dueDate === "undated"
                            ? "No date"
                            : item.dueDate}{" "}
                          · {money(item.remaining)} outstanding
                        </option>
                      ))}
                    </select>
                  </label>
                  {linkError && <p role="alert">{linkError}</p>}
                  <Button
                    type="button"
                    variant="ghost"
                    size="compact"
                    className="tw:justify-self-start"
                    aria-label={`Remove part ${index + 1}`}
                    onClick={() => {
                      setUndo({ index, part });
                      change(parts.filter(({ key }) => key !== part.key));
                    }}
                  >
                    <X size={15} aria-hidden />
                    Remove part
                  </Button>
                </Collapsible.Panel>
              </Collapsible.Root>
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
          ?.split(/[,;]/)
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
          sum !== Math.round(amount * 100)
            ? `Unallocated ${signedMoney((Math.round(amount * 100) - sum) / 100)}. Adjust the parts to match the total.`
            : "Enter two nonzero parts or one linked settlement that matches the transaction total.",
        );
      return parts;
    },
  };
}
