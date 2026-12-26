import { Combobox } from "@base-ui/react/combobox";
import { Check, Search } from "lucide-react";
import { type ReactElement, type ReactNode, useRef, useState } from "react";

export type Choice = {
  value: string;
  label: string;
  group?: string;
  detail?: string;
  create?: boolean;
  content?: ReactNode;
};

export function ChoicePicker({
  label,
  value,
  trigger,
  choices,
  loading,
  error,
  retry,
  onOpen,
  onClose,
  choose,
  newNameLimit,
  matches,
}: {
  label: string;
  value: string;
  trigger: ReactElement;
  choices: Choice[];
  loading?: boolean;
  error?: string;
  retry?: () => void;
  onOpen?: () => void;
  onClose?: () => void;
  choose: (value: string) => void;
  newNameLimit?: number;
  matches?: (item: Choice, query: string) => boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const anchor = useRef<HTMLButtonElement>(null);
  const restoreOnEscape = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const typed = search.trim();
  const normalized = typed.toLocaleLowerCase("en-CA");
  const groups = new Map<string, Choice[]>();
  for (const option of choices) {
    const group = option.group ?? "";
    const items = groups.get(group) ?? [];
    items.push(option);
    groups.set(group, items);
  }
  if (
    newNameLimit &&
    typed &&
    typed.length <= newNameLimit &&
    !loading &&
    !error &&
    !choices.some(
      (item) => item.label.toLocaleLowerCase("en-CA") === normalized,
    )
  ) {
    groups.set("New name", [
      { value: typed, label: `Create merchant “${typed}”`, create: true },
    ]);
  }
  return (
    <Combobox.Root<Choice>
      open={open}
      onOpenChange={(next, details) => {
        restoreOnEscape.current = !next && details.reason === "escape-key";
        setOpen(next);
        if (next) onOpen?.();
        else {
          setSearch("");
          onClose?.();
        }
      }}
      onOpenChangeComplete={(next) => {
        // A containing dialog can take focus when the portalled input unmounts.
        if (!next && restoreOnEscape.current) anchor.current?.focus();
      }}
      items={[...groups].map(([group, items]) => ({ group, items }))}
      value={choices.find((item) => item.value === value) ?? null}
      itemToStringLabel={(item) => item.label}
      itemToStringValue={(item) => item.value}
      isItemEqualToValue={(left, right) =>
        left.value === right.value && left.create === right.create
      }
      filter={
        matches ??
        ((item, query) =>
          query
            .trim()
            .toLocaleLowerCase("en-CA")
            .split(/\s+/)
            .every((word) =>
              `${item.label} ${item.group ?? ""} ${item.detail ?? ""}`
                .toLocaleLowerCase("en-CA")
                .includes(word),
            ))
      }
      onInputValueChange={newNameLimit ? setSearch : undefined}
      onValueChange={(item) => {
        if (item) choose(item.value);
      }}
    >
      <Combobox.Trigger ref={anchor} render={trigger} />
      <Combobox.Portal
        container={
          anchor.current?.closest('dialog, [role="dialog"]') ?? undefined
        }
      >
        <Combobox.Positioner
          sideOffset={4}
          collisionPadding={12}
          className="tw:z-100"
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
                aria-label={`Search ${label.toLowerCase()}`}
                placeholder={`Search ${label.toLowerCase()}`}
                className="tw:h-control tw:w-full tw:min-w-0 tw:rounded-none! tw:border-0! tw:bg-transparent! tw:px-0! tw:text-sm tw:outline-none!"
              />
            </div>
            {loading && (
              <p role="status" className="tw:p-2 tw:text-sm">
                Loading options…
              </p>
            )}
            {error && (
              <p role="alert" className="tw:p-2 tw:text-sm">
                {error}{" "}
                {retry && (
                  <button type="button" onClick={retry}>
                    Retry
                  </button>
                )}
              </p>
            )}
            {!loading && !error && (
              <Combobox.Empty className="tw:p-2 tw:text-sm tw:text-subtle">
                No matching options
              </Combobox.Empty>
            )}
            <Combobox.List className="tw:max-h-[min(18rem,calc(var(--available-height)-3rem))] tw:overflow-y-auto tw:overscroll-contain">
              {(group: { group: string; items: Choice[] }) => (
                <Combobox.Group key={group.group} items={group.items}>
                  {group.group && (
                    <Combobox.GroupLabel className="tw:px-2 tw:py-1 tw:text-xs tw:font-medium tw:text-subtle">
                      {group.group}
                    </Combobox.GroupLabel>
                  )}
                  <Combobox.Collection>
                    {(item: Choice) => (
                      <Combobox.Item
                        key={`${item.create ? "new" : "existing"}:${item.value}`}
                        value={item}
                        className="tw:flex tw:min-h-8 tw:items-center tw:justify-between tw:gap-2 tw:rounded-md tw:px-2 tw:py-1 tw:text-sm tw:wrap-anywhere tw:data-highlighted:bg-quiet"
                      >
                        <span>
                          {item.content ?? item.label}
                          {item.detail && (
                            <small className="tw:block tw:text-subtle">
                              {item.detail}
                            </small>
                          )}
                        </span>
                        <Combobox.ItemIndicator>
                          <Check aria-hidden size={15} />
                        </Combobox.ItemIndicator>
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
