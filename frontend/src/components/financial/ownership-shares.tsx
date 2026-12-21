import { useId } from "react";
import { Checkbox } from "../ui/checkbox";
import { DecimalInput } from "./decimal-input";

export type OwnershipDraft = Record<string, string>;
export const ownershipDraft = (
  shares?: Record<string, number> | null,
): OwnershipDraft =>
  Object.fromEntries(
    Object.entries(shares || {}).map(([person, amount]) => [
      person,
      String(amount),
    ]),
  );
export function ownershipValues(draft: OwnershipDraft, participants: string[]) {
  const entries = participants
    .filter((person) => draft[person]?.trim())
    .map((person) => [person, Number(draft[person])] as const);
  if (!entries.length) return {};
  if (
    entries.some(
      ([, value]) => !Number.isFinite(value) || value <= 0 || value > 100,
    ) ||
    entries.reduce((sum, [, value]) => sum + Math.round(value * 100), 0) !==
      10000
  )
    throw new Error("Reporting shares must add up to 100%.");
  return Object.fromEntries(entries);
}
export function ParticipantChoices({
  label,
  people,
  selected,
  change,
  disabled,
}: {
  label: string;
  people: string[];
  selected: string[];
  change: (next: string[]) => void;
  disabled: boolean;
}) {
  const id = useId();
  return (
    <fieldset className="tw:min-w-0 tw:rounded-lg tw:border tw:border-line tw:p-3">
      <legend className="tw:px-1 tw:text-sm tw:font-medium">{label}</legend>
      <div className="tw:flex tw:flex-wrap tw:gap-3">
        {people.map((person, index) => (
          <label
            key={person}
            htmlFor={`${id}-${index}`}
            className="tw:flex tw:items-start tw:gap-2 tw:text-sm"
          >
            <Checkbox
              id={`${id}-${index}`}
              checked={selected.includes(person)}
              disabled={disabled}
              onCheckedChange={(checked) =>
                change(
                  checked
                    ? [...selected, person]
                    : selected.filter((name) => name !== person),
                )
              }
            />
            {person}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
export function OwnershipShares({
  label,
  people,
  draft,
  change,
  disabled,
}: {
  label: string;
  people: string[];
  draft: OwnershipDraft;
  change: (next: OwnershipDraft) => void;
  disabled: boolean;
}) {
  return (
    <fieldset className="tw:min-w-0 tw:rounded-lg tw:border tw:border-line tw:p-3">
      <legend className="tw:px-1 tw:text-sm tw:font-medium">{label}</legend>
      <p className="tw:mb-2 tw:text-xs tw:text-subtle">
        Enter a total of 100% for explicit personal Net Worth allocation. Leave
        blank for existing owner membership.
      </p>
      <div className="pulse-financial-fields">
        {people.map((person) => (
          <label key={person} className="pulse-financial-field">
            {person} share (%)
            <DecimalInput
              min="0.01"
              max="100"
              value={draft[person] || ""}
              disabled={disabled}
              onChange={(event) =>
                change({ ...draft, [person]: event.target.value })
              }
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
}
