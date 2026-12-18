import { Combobox } from "@base-ui/react/combobox";
import { Check, Plus, Search, X } from "lucide-react";
import { useRef, useState } from "react";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";

const tagKey = (value: string) => value.trim().toLocaleLowerCase("en-CA");

export function uniqueTags(values: string[]) {
  const tags = new Map<string, string>();
  for (const value of values) {
    const key = tagKey(value);
    if (key && !tags.has(key)) tags.set(key, value.trim());
  }
  return [...tags.values()];
}

export function TagPicker({
  values,
  choices,
  error,
  retry,
  disabled,
  onChange,
}: {
  values: string[];
  choices?: string[];
  error?: string;
  retry: () => void;
  disabled: boolean;
  onChange: (values: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const typed = search.trim();
  const catalog = uniqueTags([...values, ...(choices ?? [])]);
  const allowCreate =
    !!typed &&
    typed.length <= 100 &&
    !/[,;]/.test(typed) &&
    !catalog.some((tag) => tagKey(tag) === tagKey(typed));
  const tooLong = [...values, typed].join(", ").length > 1000;
  const create = allowCreate && !tooLong ? typed : "";
  const items = catalog.filter((tag) => tagKey(tag).includes(tagKey(typed)));
  if (create) items.push(create);

  return (
    <div className="tw:grid tw:gap-1">
      <span className="tw:text-sm">Tags</span>
      <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-1.5">
        {values.map((tag) => (
          <Badge key={tag}>
            <span className="tw:min-w-0 tw:wrap-anywhere">{tag}</span>
            {!disabled && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="tw:size-6"
                aria-label={`Remove tag ${tag}`}
                onClick={() => {
                  onChange(values.filter((value) => value !== tag));
                  trigger.current?.focus();
                }}
              >
                <X aria-hidden />
              </Button>
            )}
          </Badge>
        ))}
        {!disabled && (
          <Combobox.Root
            multiple
            items={items}
            value={values}
            inputValue={search}
            onInputValueChange={setSearch}
            onOpenChange={(open) => {
              if (!open) setSearch("");
            }}
            onValueChange={(next) => {
              if (next.join(", ").length <= 1000) {
                onChange(uniqueTags(next));
                setSearch("");
              }
            }}
            filter={null}
          >
            <Combobox.Trigger
              ref={trigger}
              aria-label="Add tags"
              render={<Button type="button" variant="outline" size="compact" />}
            >
              <Plus aria-hidden /> Add tags
            </Combobox.Trigger>
            <Combobox.Portal
              container={
                trigger.current?.closest('[role="dialog"]') ?? undefined
              }
            >
              <Combobox.Positioner
                sideOffset={4}
                collisionPadding={12}
                className="pulse-select-positioner"
              >
                <Combobox.Popup
                  initialFocus={input}
                  className="pulse-dashboard-ui pulse-choice-popup tw:w-[min(19rem,var(--available-width))] tw:rounded-lg tw:border tw:border-control tw:bg-panel tw:p-1 tw:text-ink tw:shadow-lg"
                >
                  <div className="tw:flex tw:items-center tw:gap-2 tw:border-b tw:border-line tw:px-2">
                    <Search
                      size={15}
                      aria-hidden
                      className="tw:shrink-0 tw:text-subtle"
                    />
                    <Combobox.Input
                      ref={input}
                      aria-label="Search or create tags"
                      placeholder="Search or create tags"
                      className="tw:h-control tw:w-full tw:min-w-0 tw:rounded-none! tw:border-0! tw:bg-transparent! tw:px-0! tw:text-sm"
                    />
                  </div>
                  {error ? (
                    <p role="alert" className="tw:p-2 tw:text-sm">
                      {error}{" "}
                      <Button
                        type="button"
                        size="compact"
                        variant="link"
                        onClick={retry}
                      >
                        Retry
                      </Button>
                    </p>
                  ) : (
                    !choices && (
                      <p role="status" className="tw:p-2 tw:text-sm">
                        Loading tags…
                      </p>
                    )
                  )}
                  {typed && /[,;]/.test(typed) && (
                    <p role="status" className="tw:p-2 tw:text-sm">
                      Enter one tag without commas or semicolons.
                    </p>
                  )}
                  {typed.length > 100 && (
                    <p role="status" className="tw:p-2 tw:text-sm">
                      Use 100 characters or fewer per tag.
                    </p>
                  )}
                  {allowCreate && tooLong && (
                    <p role="status" className="tw:p-2 tw:text-sm">
                      The transaction’s tags exceed 1,000 characters.
                    </p>
                  )}
                  {choices && (
                    <Combobox.Empty className="tw:p-2 tw:text-sm tw:text-subtle">
                      {typed ? "No matching tags" : "Type to create a tag."}
                    </Combobox.Empty>
                  )}
                  <Combobox.List className="tw:max-h-[min(18rem,calc(var(--available-height)-3rem))] tw:overflow-y-auto tw:overscroll-contain">
                    {(tag: string) => (
                      <Combobox.Item
                        key={tag}
                        value={tag}
                        disabled={
                          !values.includes(tag) &&
                          [...values, tag].join(", ").length > 1000
                        }
                        className="tw:flex tw:min-h-8 tw:items-center tw:justify-between tw:gap-2 tw:rounded-md tw:px-2 tw:py-1 tw:text-sm tw:wrap-anywhere tw:data-highlighted:bg-quiet tw:data-disabled:text-subtle"
                      >
                        <span>{tag === create ? `Create “${tag}”` : tag}</span>
                        <Combobox.ItemIndicator>
                          <Check size={15} aria-hidden />
                        </Combobox.ItemIndicator>
                      </Combobox.Item>
                    )}
                  </Combobox.List>
                </Combobox.Popup>
              </Combobox.Positioner>
            </Combobox.Portal>
          </Combobox.Root>
        )}
        {disabled && !values.length && (
          <span className="tw:text-sm tw:text-subtle">No tags</span>
        )}
      </div>
    </div>
  );
}
