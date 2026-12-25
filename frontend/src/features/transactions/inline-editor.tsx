import { Popover } from "@base-ui/react/popover";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  type ReactElement,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { matches as matchesCategory } from "../../components/financial/category-search.mjs";
import type { FinancialCategory } from "../../components/financial/category-select";
import {
  CurrencyInput,
  cadAmount,
} from "../../components/financial/currency-input";
import {
  AccountLabel,
  CategoryLabel,
  FinancialAvatar,
} from "../../components/financial/financial-identity";
import { Button } from "../../components/ui/button";
import { type Choice, ChoicePicker } from "../../components/ui/choice-picker";
import { popupSurface } from "../../components/ui/choice-styles";

export type Field =
  | "displayName"
  | "category"
  | "account"
  | "person"
  | "amount";
export type EditorOptions = {
  categories: (FinancialCategory & { type?: string })[];
  merchants: string[];
  accounts: {
    id: string;
    name: string;
    person?: string;
    type?: string;
    owners?: string[];
  }[];
};
export type EditContext = {
  profile: string;
  scope: string;
  readOptions: () => Promise<EditorOptions>;
  save: (id: string, field: Field, value: string | number) => Promise<void>;
  owners: { value: string; label: string }[];
  categories: EditorOptions["categories"];
  retainEditor?: (id: string, field: Field, retain: boolean) => void;
};

const labels = {
  displayName: "Merchants",
  category: "Categories",
  account: "Accounts",
  person: "Owners",
};
export const editOptionsKey = (context: EditContext) => [
  "transaction-edit-options",
  context.profile,
  context.scope,
];
export function scopedEditOptions(context: EditContext) {
  return {
    queryKey: editOptionsKey(context),
    queryFn: context.readOptions,
    staleTime: 60_000,
  };
}

export function merchantChoices(value: string, merchants: string[]): Choice[] {
  const names = new Map<string, string>();
  for (const name of [value, ...merchants]) {
    const key = name.trim().toLocaleLowerCase("en-CA");
    if (key && !names.has(key)) names.set(key, name);
  }
  return [...names.values()].map((name) => ({ value: name, label: name }));
}

function optionsFor(
  field: Exclude<Field, "amount">,
  value: string,
  data: EditorOptions | undefined,
  { owners, categories }: Pick<EditContext, "owners" | "categories">,
): Choice[] {
  switch (field) {
    case "category":
      return categories.map((category) => ({
        value: category.name,
        label: category.name,
        group: category.group,
        content: <CategoryLabel {...category} />,
      }));
    case "account":
      return (data?.accounts ?? []).map((account) => ({
        value: account.name,
        label: account.name,
        content: <AccountLabel name={account.name} type={account.type} />,
        detail: [account.type, account.owners?.join(" & ") || account.person]
          .filter(Boolean)
          .join(" · "),
      }));
    case "person":
      return [
        { value: "", label: "Use account owner" },
        ...owners.map((owner) => ({
          value:
            owner.value === "__joint__" ? "Household / Joint" : owner.value,
          label: owner.label,
          content: (
            <span className="tw:inline-flex tw:items-center tw:gap-2">
              <FinancialAvatar owner name={owner.label} />
              {owner.label}
            </span>
          ),
        })),
      ];
    case "displayName":
      return merchantChoices(value, data?.merchants ?? []);
  }
}

export function InlineEditor({
  id,
  field,
  value,
  trigger,
  context,
}: {
  id: string;
  field: Field;
  value: string;
  trigger: (value: string, busy: boolean) => ReactElement;
  context: EditContext;
}) {
  const [requested, setRequested] = useState(false);
  const [remote, setRemote] = useState<{
    data?: EditorOptions;
    error?: string;
  }>({});
  const [optimistic, setOptimistic] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const request = useRef(0);
  const needsRemoteOptions = field === "account" || field === "displayName";
  const { categories, owners } = context;
  async function readOptions() {
    const version = ++request.current;
    const query = scopedEditOptions(context);
    setRemote({ data: queryClient.getQueryData(query.queryKey) });
    try {
      const data = await queryClient.fetchQuery(query);
      if (version === request.current) setRemote({ data });
    } catch (cause) {
      if (version === request.current)
        setRemote({
          error:
            cause instanceof Error ? cause.message : "Could not load options.",
        });
    }
  }
  const choices = useMemo(
    () =>
      requested && field !== "amount"
        ? optionsFor(field, value, remote.data, { categories, owners })
        : [],
    [categories, field, remote.data, owners, requested, value],
  );
  const mutation = useMutation({
    mutationKey: [
      "transaction-edit",
      context.profile,
      context.scope,
      id,
      field,
    ],
    scope: { id: JSON.stringify([context.profile, context.scope, id]) },
    mutationFn: (next: string | number) => context.save(id, field, next),
    onSettled: () => setOptimistic(null),
  });

  const retain = requested || mutation.isPending || mutation.isError;
  const retainEditor = context.retainEditor;
  useEffect(() => {
    if (!retain || !retainEditor) return;
    retainEditor(id, field, true);
    return () => retainEditor(id, field, false);
  }, [retainEditor, id, field, retain]);

  if (field === "amount")
    return (
      <AmountEditor
        value={value}
        trigger={trigger(value, false)}
        save={mutation.mutateAsync}
      />
    );

  const pending = mutation.isPending || optimistic !== null;
  function commit(next: string) {
    if (field === "displayName" || field === "category") setOptimistic(next);
    mutation.mutate(next);
  }
  return (
    <>
      <ChoicePicker
        label={labels[field]}
        value={value}
        choices={choices}
        trigger={trigger(optimistic ?? value, pending)}
        loading={needsRemoteOptions && !remote.data && !remote.error}
        error={needsRemoteOptions ? remote.error : undefined}
        retry={() => void readOptions()}
        onOpen={() => {
          setRequested(true);
          if (needsRemoteOptions) void readOptions();
        }}
        onClose={() => {
          request.current++;
          setRequested(false);
        }}
        choose={(next) => {
          if (!pending && next !== value) commit(next);
        }}
        newNameLimit={field === "displayName" ? 200 : undefined}
        matches={
          field === "category"
            ? (item, query) =>
                matchesCategory({ name: item.label, group: item.group }, query)
            : undefined
        }
      />
      {pending && (
        <span role="status" className="tw:sr-only">
          Saving change
        </span>
      )}
      {mutation.isError && (
        <span role="alert" className="tw:text-xs tw:text-ink">
          {mutation.error.message}{" "}
          <Button
            type="button"
            size="compact"
            variant="link"
            onClick={() => {
              if (mutation.variables !== undefined)
                mutation.mutate(mutation.variables);
            }}
          >
            Retry
          </Button>
        </span>
      )}
    </>
  );
}

function AmountEditor({
  value,
  trigger,
  save,
}: {
  value: string;
  trigger: ReactElement;
  save: (amount: number) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const id = useId();
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (next) {
          setDraft(value);
          setError("");
        }
        setOpen(next);
      }}
    >
      <Popover.Trigger render={trigger} />
      <Popover.Portal>
        <Popover.Positioner
          className="tw:z-100"
          sideOffset={4}
          collisionPadding={12}
        >
          <Popover.Popup
            className={`pulse-dashboard-ui ${popupSurface} pulse-transaction-cell-editor tw:w-[min(19rem,var(--available-width))]`}
          >
            <Popover.Title className="tw:mb-2 tw:font-medium">
              Edit amount
            </Popover.Title>
            <form
              onSubmit={async (event) => {
                event.preventDefault();
                if (busy) return;
                try {
                  const next = cadAmount(draft);
                  setBusy(true);
                  setError("");
                  await save(next);
                  setOpen(false);
                } catch (cause) {
                  setError(
                    cause instanceof Error
                      ? cause.message
                      : "Could not save amount",
                  );
                } finally {
                  setBusy(false);
                }
              }}
              className="tw:grid tw:gap-2"
            >
              <label htmlFor={id}>Amount</label>
              <CurrencyInput
                id={id}
                signed
                value={draft}
                onChange={setDraft}
                disabled={busy}
                invalid={!!error}
              />
              {error && <p role="alert">{error}</p>}
              <div className="tw:flex tw:justify-end tw:gap-2">
                <Popover.Close
                  render={
                    <Button
                      type="button"
                      variant="ghost"
                      size="compact"
                      disabled={busy}
                    />
                  }
                >
                  Cancel
                </Popover.Close>
                <Button type="submit" size="compact" disabled={busy}>
                  {busy ? "Saving…" : "Save"}
                </Button>
              </div>
            </form>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
