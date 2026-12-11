import { Combobox } from "@base-ui/react/combobox";
import { Check, ChevronDown } from "lucide-react";
import { type RefObject, useCallback, useId, useState } from "react";

import { Button } from "./button";
import { CategoryLabel } from "./financial-identity";

export type FinancialCategory = {
  name: string;
  group: string;
  customIcon?: string;
  color?: string;
};

export function CategorySelect({
  label,
  value,
  onChange,
  categories,
  disabled,
  inputRef,
}: {
  label: string;
  value: string;
  onChange: (category: string) => void;
  categories: FinancialCategory[];
  disabled?: boolean;
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  const id = useId();
  const [portal, setPortal] = useState<HTMLElement | null>(null);
  const attachInput = useCallback(
    (input: HTMLInputElement | null) => {
      if (inputRef) inputRef.current = input;
      setPortal(input?.closest('dialog, [role="dialog"]') ?? null);
    },
    [inputRef],
  );
  const groups = new Map<string, FinancialCategory[]>();
  for (const entry of categories) {
    const group = groups.get(entry.group);
    if (group) group.push(entry);
    else groups.set(entry.group, [entry]);
  }
  const current =
    categories.find(({ name }) => name === value) ??
    (value ? { name: value, group: "" } : null);
  return (
    <Combobox.Root<FinancialCategory>
      items={[...groups].map(([group, items]) => ({ group, items }))}
      value={current}
      disabled={disabled}
      itemToStringLabel={({ name }) => name}
      itemToStringValue={({ name }) => name}
      isItemEqualToValue={(item, selected) => item.name === selected.name}
      filter={({ name, group }, query) =>
        query
          .trim()
          .toLocaleLowerCase("en-CA")
          .split(/\s+/)
          .every((word) =>
            `${name} ${group}`.toLocaleLowerCase("en-CA").includes(word),
          )
      }
      onValueChange={(selected) => {
        if (selected) onChange(selected.name);
      }}
    >
      <div className="pulse-financial-field">
        <label htmlFor={id}>{label}</label>
        <Combobox.InputGroup className="pulse-adorned-input">
          <Combobox.Input
            ref={attachInput}
            id={id}
            placeholder="Choose category"
          />
          <Combobox.Trigger
            render={<Button type="button" variant="ghost" size="icon" />}
            aria-label={`Show ${label.toLowerCase()} options`}
          >
            <ChevronDown aria-hidden size={16} />
          </Combobox.Trigger>
        </Combobox.InputGroup>
      </div>
      <Combobox.Portal container={portal ?? undefined}>
        <Combobox.Positioner
          className="pulse-select-positioner"
          sideOffset={4}
          collisionPadding={12}
        >
          <Combobox.Popup className="pulse-dashboard-ui pulse-select-popup">
            <Combobox.Empty className="tw:p-2 tw:text-subtle">
              No matching categories.
            </Combobox.Empty>
            <Combobox.List>
              {(group: { group: string; items: FinancialCategory[] }) => (
                <Combobox.Group key={group.group} items={group.items}>
                  <Combobox.GroupLabel className="tw:px-2 tw:py-1 tw:text-xs tw:font-semibold tw:text-subtle">
                    {group.group}
                  </Combobox.GroupLabel>
                  <Combobox.Collection>
                    {(item: FinancialCategory) => (
                      <Combobox.Item
                        key={item.name}
                        value={item}
                        className="pulse-select-item"
                      >
                        <Combobox.ItemIndicator>
                          <Check aria-hidden size={15} />
                        </Combobox.ItemIndicator>
                        <CategoryLabel
                          name={item.name}
                          group={item.group}
                          customIcon={item.customIcon}
                          color={item.color}
                        />
                      </Combobox.Item>
                    )}
                  </Combobox.Collection>
                </Combobox.Group>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
