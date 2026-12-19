import { Popover } from "@base-ui/react/popover";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { allocate } from "../../../../lib/budget-share-cents.mjs";
import {
  CurrencyInput,
  cadAmount,
} from "../../components/financial/currency-input";
import { money } from "../../components/financial/format";
import { Button } from "../../components/ui/button";

export type PlanField = { label: string; value: number };

function Editor({
  fields,
  save,
  close,
  amount,
  people,
  evidence,
}: {
  fields: PlanField[];
  save: (values: number[]) => Promise<void>;
  close: () => void;
  amount?: number;
  people?: string[];
  evidence?: string;
}) {
  const [draft, setDraft] = useState(fields.map(({ value }) => String(value)));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const writing = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const share = amount !== undefined && !!people;
  const inline = !share && fields.length === 1;

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  function change(index: number, raw: string) {
    if (
      raw.replaceAll(",", "") !== draft[index].replaceAll(",", "") &&
      (raw.trim() === "" ||
        Number(raw.replaceAll(",", "")) !==
          Number(draft[index].replaceAll(",", "")))
    )
      setError("");
    const next = [...draft];
    next[index] = raw;
    const value = Number(raw);
    if (share && fields.length === 2 && raw && value >= 0 && value <= 100)
      next[1 - index] = String((10000 - Math.round(value * 100)) / 100);
    setDraft(next);
  }

  function shares(values: number[]) {
    return Object.fromEntries(
      (people ?? []).map((name, index) => [name, values[index]]),
    );
  }
  const values = draft.map((text) => Number(text));
  const validShare =
    draft.every(
      (text) => /^\d{1,3}(?:\.\d{0,2})?$/.test(text) && Number(text) <= 100,
    ) &&
    values.reduce((total, value) => total + Math.round(value * 100), 0) ===
      10000;
  const preview =
    share && validShare
      ? new Map(
          allocate(amount, shares(values)).map(({ person, amount }) => [
            person,
            amount,
          ]),
        )
      : null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (writing.current) return;
    setError("");
    try {
      const numbers = draft.map(cadAmount);
      if (share && !validShare)
        throw Error("Enter percentages from 0 to 100 that total 100%.");
      if (numbers.some((number) => number < 0))
        throw Error("Enter a nonnegative planned amount.");
      if (numbers.every((number, index) => number === fields[index].value)) {
        close();
        return;
      }
      writing.current = true;
      setSaving(true);
      await save(numbers);
      close();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Could not save the budget plan.",
      );
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }
  return (
    <form
      className={inline ? "tw:relative tw:min-w-0" : "tw:grid tw:gap-2"}
      onSubmit={submit}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !writing.current) {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
    >
      {share && (
        <p className="tw:m-0 tw:text-xs tw:text-subtle">
          {money(amount)} per scheduled payment. This changes the recurring
          Budget split. The bill amount and dates stay the same.
        </p>
      )}
      {fields.map(({ label }, index) => (
        <div key={label} className="tw:min-w-0">
          <label
            htmlFor={`${id}-${index}`}
            className={
              inline ? "tw:sr-only" : "tw:block tw:text-xs tw:font-medium"
            }
          >
            {label}
          </label>
          {share ? (
            <div className="tw:flex tw:items-center tw:gap-2">
              <input
                id={`${id}-${index}`}
                ref={index === 0 ? input : undefined}
                inputMode="decimal"
                className="tw:w-24 tw:tabular-nums"
                value={draft[index]}
                onChange={(event) => change(index, event.currentTarget.value)}
                aria-invalid={!!error}
                aria-describedby={error ? `${id}-error` : undefined}
                disabled={saving}
              />
              {preview && (
                <output className="tw:text-sm tw:tabular-nums">
                  {money(preview.get(people[index]) ?? 0)}
                </output>
              )}
            </div>
          ) : (
            <CurrencyInput
              id={`${id}-${index}`}
              inputRef={index === 0 ? input : undefined}
              value={draft[index]}
              onChange={(value) => change(index, value)}
              disabled={saving}
              invalid={!!error}
              describedBy={
                error ? `${id}-error` : evidence ? `${id}-source` : undefined
              }
            />
          )}
        </div>
      ))}
      {share && people.length === 2 && (
        <fieldset className="tw:m-0 tw:flex tw:flex-wrap tw:gap-1 tw:border-0 tw:p-0">
          <legend className="tw:sr-only">Common shares for {people[0]}</legend>
          {[25, 40, 50, 60, 75].map((value) => (
            <Button
              key={value}
              size="compact"
              variant="outline"
              type="button"
              aria-pressed={values[0] === value}
              disabled={saving}
              onClick={() => change(0, String(value))}
            >
              {value}%
            </Button>
          ))}
        </fieldset>
      )}
      {evidence && (
        <p
          id={`${id}-source`}
          className={inline ? "tw:sr-only" : "tw:p-1 tw:text-xs tw:text-subtle"}
        >
          {evidence}. Saving creates a monthly Budget override.
        </p>
      )}
      {(error || !inline) && (
        <div
          className={
            inline
              ? "tw:relative tw:z-1 tw:grid tw:justify-items-end"
              : "tw:flex tw:flex-wrap tw:justify-end tw:gap-2"
          }
        >
          {error && (
            <p
              id={`${id}-error`}
              role="alert"
              className="tw:m-0 tw:text-xs tw:text-negative"
            >
              {error}
            </p>
          )}
          <Button size="compact" type="submit" disabled={saving}>
            {error ? "Retry" : "Save changes"}
          </Button>
        </div>
      )}
    </form>
  );
}

export function AmountEditor({
  label,
  display,
  getFields,
  save,
  evidence,
}: {
  label: string;
  display: string;
  getFields: () => PlanField[];
  save: (fields: PlanField[], values: number[]) => Promise<void>;
  evidence?: string;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [fields, setFields] = useState<PlanField[] | null>(null);
  function close() {
    setFields(null);
    requestAnimationFrame(() =>
      trigger.current?.focus({ preventScroll: true }),
    );
  }
  if (fields?.length === 1)
    return (
      <Editor
        fields={fields}
        evidence={evidence}
        save={(values) => save(fields, values)}
        close={close}
      />
    );
  return (
    <Popover.Root
      open={!!fields}
      onOpenChange={(open) => {
        if (!open) setFields(null);
      }}
    >
      <Popover.Trigger
        render={
          <Button
            ref={trigger}
            type="button"
            variant="ghost"
            size="compact"
            className="tw:max-w-full tw:px-1.5 tw:whitespace-normal tw:tabular-nums tw:wrap-anywhere"
          />
        }
        aria-label={`${label}, ${display}`}
        title={
          evidence ? `${evidence}. Edit this month's Budget plan.` : undefined
        }
        onClick={() => setFields(getFields())}
      >
        {display}
      </Popover.Trigger>
      {fields && fields.length > 1 && (
        <Popover.Portal>
          <Popover.Positioner
            sideOffset={5}
            collisionPadding={12}
            className="pulse-select-positioner"
          >
            <Popover.Popup className="pulse-dashboard-ui pulse-panel tw:w-[min(19rem,var(--available-width))] tw:shadow-lg">
              <Popover.Title className="tw:text-sm tw:font-semibold">
                {label}
              </Popover.Title>
              <Editor
                fields={fields}
                save={(values) => save(fields, values)}
                close={close}
                evidence={evidence}
              />
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      )}
    </Popover.Root>
  );
}

export function ShareEditor({
  id,
  label,
  description,
  evidence,
  rate,
  amount,
  people,
  save,
}: {
  id: string;
  label: string;
  description: string;
  evidence?: string;
  rate: string;
  amount: number;
  people: { name: string; value: number }[];
  save: (values: number[]) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        render={
          <Button
            size="compact"
            variant="ghost"
            className="tw:px-1.5 tw:text-xs tw:text-link tw:tabular-nums"
          />
        }
        aria-label={`${label}, ${rate}`}
        title={description}
        data-inline-bill-share={id}
      >
        {rate}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          sideOffset={5}
          collisionPadding={12}
          className="pulse-select-positioner"
        >
          <Popover.Popup className="pulse-dashboard-ui pulse-panel tw:w-[min(21rem,var(--available-width))] tw:shadow-lg">
            <Popover.Title className="tw:mb-2 tw:text-sm tw:font-semibold">
              Budget split
            </Popover.Title>
            {evidence && (
              <p className="tw:m-0 tw:mb-2 tw:text-xs tw:text-subtle">
                {evidence}
              </p>
            )}
            <Editor
              fields={people.map(({ name, value }) => ({
                label: `${name} %`,
                value,
              }))}
              people={people.map(({ name }) => name)}
              amount={amount}
              save={save}
              close={() => setOpen(false)}
            />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
