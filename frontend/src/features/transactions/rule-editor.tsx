import { Tabs } from "@base-ui/react/tabs";
import { ChevronDown, Filter, ListChecks } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  CategorySelect,
  type FinancialCategory,
} from "../../components/financial/category-select";
import {
  CurrencyInput,
  cadAmount,
} from "../../components/financial/currency-input";
import { Disclosure } from "../../components/financial/display";
import { Button } from "../../components/ui/button";
import { ChoicePicker } from "../../components/ui/choice-picker";
import { Dialog, DialogContent, DialogTitle } from "../../components/ui/dialog";
import { Switch } from "../../components/ui/switch";
import { merchantChoices } from "./inline-editor";

const textConditions = {
  merchant: "Original statement",
  merchantName: "Merchant name",
  category: "Categories",
  person: "Owners",
  account: "Accounts",
};
const actions = {
  merchant: "Rename merchant",
  category: "Update category",
  person: "Update transaction owner",
  tags: "Add tags",
  hidden: "Transaction visibility",
  reviewed: "Review status",
  goalId: "Link to goal",
  notes: "Notes",
};
const textOperators = {
  equals: "Exactly matches",
  contains: "Contains",
  startsWith: "Starts with",
  endsWith: "Ends with",
  notEquals: "Does not match",
};
const amountOperators = {
  equals: "Equals",
  greater: "Greater than",
  less: "Less than",
  between: "Between",
  atLeast: "At least",
  atMost: "At most",
};
type Amount = {
  direction: string;
  operator: string;
  value: number;
  upper?: number;
};
type Split = { multiplier: number; baseCategory: string; feeCategory: string };
type TextMatch = { operator: string; value: string };
type Draft = {
  name: string;
  enabled: boolean;
  match: Record<string, TextMatch | Amount>;
  set: Record<string, string | boolean>;
  split?: Split;
};
type Rule = {
  id?: string;
  name?: string;
  enabled?: boolean;
  match?: Record<string, string | number | TextMatch | Amount>;
  set?: Draft["set"];
  split?: Split;
  merchantHint?: string;
};
type Preview = {
  matched: number;
  total: number;
  rows: {
    id: string;
    merchant: string;
    date: string;
    before: Record<string, unknown>;
    after: Record<string, unknown>;
  }[];
};
type Options = {
  merchants: string[];
  categories: FinancialCategory[];
  owners: string[];
  accounts: { id: string; name: string }[];
  goals: { id: string; name: string }[];
};
type Actions = {
  options: () => Promise<Options>;
  preview: (rule: Draft) => Promise<Preview>;
  save: (rule: Draft) => Promise<void>;
};

function OptionsList({ items }: { items: Record<string, string> }) {
  return Object.entries(items).map(([value, label]) => (
    <option key={value} value={value}>
      {label}
    </option>
  ));
}

function RuleCategory({
  label,
  field,
  initial,
  categories,
  changed,
}: {
  label: string;
  field: string;
  initial: string;
  categories: FinancialCategory[];
  changed: () => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <CategorySelect
        label={label}
        value={value}
        categories={categories}
        onChange={(next) => {
          setValue(next);
          changed();
        }}
      />
      <input type="hidden" name={field} value={value} />
    </>
  );
}

function RuleSection({
  label,
  active,
  children,
  changed,
}: {
  label: string;
  active: boolean;
  children: () => ReactNode;
  changed: () => void;
}) {
  const [enabled, setEnabled] = useState(active);
  const id = useId();
  return (
    <section className="tw:grid tw:gap-2">
      <div className="tw:flex tw:items-center tw:justify-between tw:gap-2">
        <span
          id={id}
          className={enabled ? "tw:font-medium tw:text-ink" : "tw:text-subtle"}
        >
          {label}
        </span>
        <Switch
          aria-labelledby={id}
          checked={enabled}
          onCheckedChange={(next) => {
            setEnabled(next);
            changed();
          }}
        />
      </div>
      <fieldset
        disabled={!enabled}
        hidden={!enabled}
        className="tw:m-0 tw:min-w-0 tw:border-0 tw:p-0"
      >
        {children()}
      </fieldset>
    </section>
  );
}

const display = (value: unknown) =>
  value == null
    ? "—"
    : typeof value === "object"
      ? JSON.stringify(value)
      : String(value);

function RuleEditor({
  rule,
  commands,
  close,
}: {
  rule: Rule;
  commands: Actions;
  close: () => void;
}) {
  const form = useRef<HTMLFormElement>(null);
  const match = rule.match ?? {};
  const updates = rule.set ?? {};
  const moreConditions = Object.keys(match).some(
    (key) => !["merchant", "merchantName"].includes(key),
  );
  const moreActions =
    !!rule.split ||
    Object.keys(updates).some((key) => !["merchant", "category"].includes(key));
  const [merchant, setMerchant] = useState(
    String(updates.merchant ?? rule.merchantHint ?? ""),
  );
  const legacyMin =
    typeof match.minAmount === "number" ? match.minAmount : undefined;
  const legacyMax =
    typeof match.maxAmount === "number" ? match.maxAmount : undefined;
  const amountRule =
    typeof match.amount === "object" && "direction" in match.amount
      ? match.amount
      : {
          direction: "any",
          operator:
            legacyMin !== undefined && legacyMax !== undefined
              ? legacyMin === legacyMax
                ? "equals"
                : "between"
              : legacyMax !== undefined
                ? "atMost"
                : "atLeast",
          value: legacyMin ?? legacyMax ?? 0,
          upper: legacyMax,
        };
  const [options, setOptions] = useState<Options>();
  const [tab, setTab] = useState("settings");
  const [revision, setRevision] = useState(0);
  const [preview, setPreview] = useState<Preview>();
  const [previewMessage, setPreviewMessage] = useState(
    "Choose conditions and updates to preview.",
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [operator, setOperator] = useState(amountRule.operator);
  const [amount, setAmount] = useState(String(amountRule.value));
  const [upper, setUpper] = useState(
    amountRule.upper === undefined ? "" : String(amountRule.upper),
  );
  const refresh = () => setRevision((value) => value + 1);
  useEffect(() => {
    let active = true;
    commands
      .options()
      .then((result) => {
        if (active) setOptions(result);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [commands]);
  function payload(element: HTMLFormElement): Draft {
    const data = new FormData(element);
    const value = (key: string) => String(data.get(key) ?? "").trim();
    const conditions: Draft["match"] = {};
    const set: Draft["set"] = {};
    for (const key of Object.keys(textConditions)) {
      if (!data.has(`match-${key}`)) continue;
      if (!value(`match-${key}`))
        throw Error("Fill in each enabled condition.");
      conditions[key] = {
        operator: value(`operator-${key}`),
        value: value(`match-${key}`),
      };
    }
    if (data.has("direction"))
      conditions.amount = {
        direction: value("direction"),
        operator,
        value: cadAmount(amount),
        ...(operator === "between" ? { upper: cadAmount(upper) } : {}),
      };
    for (const key of Object.keys(actions)) {
      if (data.has(`set-${key}`))
        set[key] =
          key === "reviewed" || key === "hidden"
            ? value(`set-${key}`) === "true"
            : value(`set-${key}`);
    }
    if (data.has("set-merchant") && !merchant.trim())
      throw Error("Choose a merchant name.");
    const split = data.has("multiplier")
      ? {
          multiplier: Number(value("multiplier")),
          baseCategory: value("baseCategory"),
          feeCategory: value("feeCategory"),
        }
      : undefined;
    if (split && !Object.keys(set).length) set.category = split.baseCategory;
    return {
      name: value("ruleName"),
      enabled: rule.enabled !== false,
      match: conditions,
      set,
      ...(split ? { split } : {}),
    };
  }
  const readDraft = useRef(payload);
  readDraft.current = payload;
  // biome-ignore lint/correctness/useExhaustiveDependencies: The preview follows both native form input and controlled amount changes.
  useEffect(() => {
    let active = true;
    const timer = setTimeout(
      async () => {
        try {
          if (!form.current) return;
          const draft = readDraft.current(form.current);
          if (
            !Object.keys(draft.match).length ||
            !Object.keys(draft.set).length
          ) {
            setPreview(undefined);
            setPreviewMessage("Choose conditions and updates to preview.");
            return;
          }
          setPreviewMessage("Checking existing transactions…");
          const result = await commands.preview({
            ...draft,
            name: draft.name || "Rule preview",
          });
          if (!active) return;
          setPreview(result);
          setPreviewMessage(
            result.matched
              ? `${result.matched} matched · ${result.total} would change · ${result.matched - result.total} already up to date`
              : "No transactions match these conditions.",
          );
        } catch (cause) {
          if (!active) return;
          setPreview(undefined);
          setPreviewMessage(
            cause instanceof Error
              ? cause.message
              : "Could not preview this rule.",
          );
        }
      },
      tab === "preview" ? 0 : 350,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [commands, revision, operator, amount, upper, tab]);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) close();
      }}
    >
      <DialogContent>
        <DialogTitle>{rule.id ? "Edit rule" : "New rule"}</DialogTitle>
        <form
          ref={form}
          className="tw:flex tw:min-h-0 tw:flex-col tw:gap-3"
          onChange={refresh}
          onSubmit={async (event) => {
            event.preventDefault();
            if (saving) return;
            setError("");
            try {
              const draft = payload(event.currentTarget);
              setSaving(true);
              await commands.save(draft);
              close();
            } catch (cause) {
              setSaving(false);
              setError(
                cause instanceof Error
                  ? cause.message
                  : "Could not save this rule.",
              );
            }
          }}
        >
          <Tabs.Root
            value={tab}
            onValueChange={setTab}
            className="tw:flex tw:min-h-0 tw:flex-col tw:gap-3"
          >
            <Tabs.List
              aria-label="Rule editing"
              className="tw:flex tw:flex-wrap tw:gap-2 tw:border-b tw:border-line tw:pb-2"
            >
              <Tabs.Tab
                value="settings"
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    className="tw:aria-selected:bg-quiet tw:aria-selected:text-accent"
                  />
                }
              >
                Settings
              </Tabs.Tab>
              <Tabs.Tab
                value="preview"
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    className="tw:aria-selected:bg-quiet tw:aria-selected:text-accent"
                  />
                }
              >
                Preview changes
              </Tabs.Tab>
            </Tabs.List>
            <Tabs.Panel
              value="settings"
              keepMounted
              className="tw:overflow-auto tw:px-1"
            >
              <label>
                Rule name
                <input
                  className="pulse-field"
                  name="ruleName"
                  required={tab === "settings"}
                  maxLength={120}
                  defaultValue={rule.name}
                />
              </label>
              <div className="tw:grid tw:gap-3 tw:py-3 tw:sm:grid-cols-2">
                <section className="tw:grid tw:content-start tw:gap-3 tw:rounded-lg tw:bg-quiet tw:p-3">
                  <h3 className="tw:m-0 tw:flex tw:items-center tw:gap-2 tw:text-sm tw:font-semibold">
                    <Filter size={16} aria-hidden /> Match all conditions
                  </h3>
                  {[true, false].map((common) => {
                    const fields = (
                      <div key={String(common)} className="tw:grid tw:gap-2">
                        {Object.entries(textConditions)
                          .filter(
                            ([key]) =>
                              ["merchant", "merchantName"].includes(key) ===
                              common,
                          )
                          .map(([key, label]) => {
                            const raw = match[key];
                            const existing =
                              typeof raw === "object" && "operator" in raw
                                ? raw
                                : undefined;
                            return (
                              <RuleSection
                                key={key}
                                label={label}
                                active={raw !== undefined}
                                changed={refresh}
                              >
                                {() => (
                                  <div className="tw:grid tw:gap-1">
                                    <select
                                      name={`operator-${key}`}
                                      aria-label={`${label} matching option`}
                                      defaultValue={
                                        existing?.operator ??
                                        (key === "merchant"
                                          ? "contains"
                                          : "equals")
                                      }
                                    >
                                      <OptionsList items={textOperators} />
                                    </select>
                                    <input
                                      className="pulse-field"
                                      aria-label={label}
                                      name={`match-${key}`}
                                      defaultValue={String(
                                        existing?.value ?? raw ?? "",
                                      )}
                                      list={
                                        [
                                          "category",
                                          "person",
                                          "account",
                                        ].includes(key)
                                          ? `rule-${key}`
                                          : undefined
                                      }
                                    />
                                  </div>
                                )}
                              </RuleSection>
                            );
                          })}
                        {!common && (
                          <RuleSection
                            label="Amount"
                            changed={refresh}
                            active={
                              match.amount !== undefined ||
                              legacyMin !== undefined ||
                              legacyMax !== undefined
                            }
                          >
                            {() => (
                              <div className="tw:grid tw:gap-2">
                                <select
                                  name="direction"
                                  aria-label="Amount direction"
                                  defaultValue={amountRule.direction}
                                >
                                  <OptionsList
                                    items={{
                                      any: "Debit or credit",
                                      debit: "Debit",
                                      credit: "Credit",
                                    }}
                                  />
                                </select>
                                <select
                                  aria-label="Amount matching option"
                                  value={operator}
                                  onChange={(event) =>
                                    setOperator(event.target.value)
                                  }
                                >
                                  <OptionsList items={amountOperators} />
                                </select>
                                <label htmlFor="rule-amount">
                                  Amount
                                  <CurrencyInput
                                    id="rule-amount"
                                    value={amount}
                                    onChange={setAmount}
                                    required={false}
                                  />
                                </label>
                                {operator === "between" && (
                                  <label htmlFor="rule-upper">
                                    Maximum amount
                                    <CurrencyInput
                                      id="rule-upper"
                                      value={upper}
                                      onChange={setUpper}
                                      required={false}
                                    />
                                  </label>
                                )}
                              </div>
                            )}
                          </RuleSection>
                        )}
                      </div>
                    );
                    return common || moreConditions ? (
                      <div key={String(common)}>{fields}</div>
                    ) : (
                      <Disclosure key="more" label="More conditions">
                        {fields}
                      </Disclosure>
                    );
                  })}
                </section>
                <section className="tw:grid tw:content-start tw:gap-3 tw:rounded-lg tw:border tw:border-line tw:p-3">
                  <h3 className="tw:m-0 tw:flex tw:items-center tw:gap-2 tw:text-sm tw:font-semibold">
                    <ListChecks size={16} aria-hidden /> Apply these updates
                  </h3>
                  {[true, false].map((common) => {
                    const fields = (
                      <div key={String(common)} className="tw:grid tw:gap-2">
                        {Object.entries(actions)
                          .filter(
                            ([key]) =>
                              ["merchant", "category"].includes(key) === common,
                          )
                          .map(([key, label]) => (
                            <RuleSection
                              key={key}
                              label={label}
                              active={updates[key] !== undefined}
                              changed={refresh}
                            >
                              {() =>
                                key === "hidden" || key === "reviewed" ? (
                                  <select
                                    aria-label={label}
                                    name={`set-${key}`}
                                    defaultValue={String(updates[key] ?? true)}
                                  >
                                    <OptionsList
                                      items={
                                        key === "hidden"
                                          ? {
                                              true: "Hide from totals",
                                              false: "Include in totals",
                                            }
                                          : {
                                              true: "Mark as reviewed",
                                              false: "Flag for review",
                                            }
                                      }
                                    />
                                  </select>
                                ) : key === "merchant" ? (
                                  <>
                                    <ChoicePicker
                                      label="Merchants"
                                      value={merchant}
                                      choices={merchantChoices(
                                        merchant,
                                        options?.merchants ?? [],
                                      )}
                                      loading={!options}
                                      newNameLimit={200}
                                      choose={(value) => {
                                        setMerchant(value);
                                        refresh();
                                      }}
                                      trigger={
                                        <Button
                                          type="button"
                                          variant="outline"
                                          aria-label="Choose merchant"
                                          className="tw:h-auto! tw:min-h-control tw:w-full tw:justify-between tw:whitespace-normal tw:wrap-anywhere"
                                        >
                                          {merchant || "Choose merchant"}{" "}
                                          <ChevronDown aria-hidden />
                                        </Button>
                                      }
                                    />
                                    <input
                                      type="hidden"
                                      name="set-merchant"
                                      value={merchant}
                                    />
                                  </>
                                ) : key === "category" ? (
                                  <RuleCategory
                                    label={label}
                                    field="set-category"
                                    initial={String(updates.category ?? "")}
                                    categories={options?.categories ?? []}
                                    changed={refresh}
                                  />
                                ) : (
                                  <input
                                    className="pulse-field"
                                    name={`set-${key}`}
                                    aria-label={label}
                                    defaultValue={String(updates[key] ?? "")}
                                    list={
                                      ["category", "person", "goalId"].includes(
                                        key,
                                      )
                                        ? `rule-${key}`
                                        : undefined
                                    }
                                  />
                                )
                              }
                            </RuleSection>
                          ))}
                        {!common && (
                          <RuleSection
                            label="Split transaction"
                            active={!!rule.split}
                            changed={refresh}
                          >
                            {() => (
                              <div className="tw:grid tw:gap-2">
                                <label>
                                  Fee multiplier
                                  <input
                                    name="multiplier"
                                    type="number"
                                    min="1.0001"
                                    step=".0001"
                                    defaultValue={
                                      rule.split?.multiplier ?? 1.0175
                                    }
                                  />
                                </label>
                                <RuleCategory
                                  label="Base category"
                                  field="baseCategory"
                                  initial={
                                    rule.split?.baseCategory ??
                                    "Credit Card Payment"
                                  }
                                  categories={options?.categories ?? []}
                                  changed={refresh}
                                />
                                <RuleCategory
                                  label="Fee category"
                                  field="feeCategory"
                                  initial={
                                    rule.split?.feeCategory ?? "Financial Fees"
                                  }
                                  categories={options?.categories ?? []}
                                  changed={refresh}
                                />
                              </div>
                            )}
                          </RuleSection>
                        )}
                      </div>
                    );
                    return common || moreActions ? (
                      <div key={String(common)}>{fields}</div>
                    ) : (
                      <Disclosure key="more" label="More actions">
                        {fields}
                      </Disclosure>
                    );
                  })}
                </section>
              </div>
              <datalist id="rule-category">
                {options?.categories.map(({ name }) => (
                  <option value={name} key={name} />
                ))}
              </datalist>
              <datalist id="rule-person">
                {options?.owners.map((name) => (
                  <option value={name} key={name} />
                ))}
              </datalist>
              <datalist id="rule-account">
                {options?.accounts.map(({ id, name }) => (
                  <option value={name} key={id} />
                ))}
              </datalist>
              <datalist id="rule-goalId">
                {options?.goals.map(({ id, name }) => (
                  <option value={id} key={id}>
                    {name}
                  </option>
                ))}
              </datalist>
            </Tabs.Panel>
            <Tabs.Panel value="preview" className="tw:overflow-auto tw:px-1">
              {preview && (
                <>
                  <p>
                    Preview for the current owner view. Saving a rule applies it
                    to future imports.
                  </p>
                  {preview.rows.slice(0, 50).map((row) => (
                    <article key={row.id} className="tw:mt-3">
                      <strong>
                        {row.merchant} · {row.date}
                      </strong>
                      {Object.keys(row.after).map((key) => (
                        <p key={key}>
                          {actions[key as keyof typeof actions] ?? key}:{" "}
                          {display(row.before[key])} → {display(row.after[key])}
                        </p>
                      ))}
                    </article>
                  ))}
                </>
              )}
            </Tabs.Panel>
          </Tabs.Root>
          {error && <p role="alert">{error}</p>}
          <footer className="tw:flex tw:flex-wrap tw:items-center tw:justify-end tw:gap-2">
            <p role="status" className="tw:me-auto tw:text-sm">
              {previewMessage}
            </p>
            <Button
              variant="ghost"
              type="button"
              disabled={saving}
              onClick={close}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save rule"}
            </Button>
          </footer>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function openRuleEditor(rule: Rule, commands: Actions) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const close = () => {
    if (!host.isConnected) return;
    root.unmount();
    host.remove();
  };
  root.render(<RuleEditor rule={rule} commands={commands} close={close} />);
  return close;
}
