import { Collapsible } from "@base-ui/react/collapsible";
import { ChevronDown } from "lucide-react";
import type { ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";
import { Checkbox } from "../../components/ui/checkbox";
import type { Inspection } from "./mapping";

const uploadKinds = {
  transactions: "Transactions · CSV",
  balances: "Account balances and history · CSV",
  payroll: "Pay stub · PDF or photo",
  investments: "Investments · holdings, statements and Flex reports",
  screenshot: "Transaction screenshot",
  receipt: "Receipt or document · attachment only",
};
export type UploadKind = keyof typeof uploadKinds;
type Choice = { value: string; label: string };
type Account = Inspection["accounts"][number];
type Fields = {
  kind: UploadKind;
  person: string;
  account: string;
  owner: string;
  explicitOwner: boolean;
  receiptId: string;
  hasHeader: boolean;
  dateFormat: string;
  amountSign: string;
  people: Choice[];
  accounts: Account[];
  pending: boolean;
};
const defaults: Fields = {
  kind: "transactions",
  person: "",
  account: "",
  owner: "",
  explicitOwner: false,
  receiptId: "",
  hasHeader: true,
  dateFormat: "auto",
  amountSign: "signed",
  people: [],
  accounts: [],
  pending: false,
};
const everyone = {
  value: "__everyone__",
  label: "Everyone · mixed-owner file",
};

export function createImportSetup() {
  let fields = defaults;
  return {
    read: () => fields,
    write(patch: Partial<Fields>) {
      fields = { ...fields, ...patch };
    },
  };
}

export function destinationAccounts(fields: Fields, info?: Inspection | null) {
  const accounts = info?.accounts ?? fields.accounts;
  const kind = fields.kind;
  if (kind === "investments")
    return accounts.filter(({ type }) => type === "investment");
  if (kind !== "transactions") return accounts;
  if (info?.kind === "credit")
    return accounts.filter(({ type }) => type === "credit");
  if (info?.kind === "chequing")
    return accounts.filter(({ type }) =>
      ["checking", "savings", "cash"].includes(type),
    );
  return accounts;
}

export function suggestedDestination(fields: Fields, info?: Inspection | null) {
  const accounts = destinationAccounts(fields, info);
  if (accounts.some(({ name }) => name === fields.account))
    return fields.account;
  if (fields.kind !== "transactions" || !info) return "";
  const bound = accounts.filter(({ sourceIdentifiers }) =>
    info.sources?.some(({ source }) =>
      sourceIdentifiers?.some(
        (entry) =>
          entry.provider === "wealthsimple" &&
          entry.kind === info.kind &&
          entry.source === source,
      ),
    ),
  );
  return bound.length === 1
    ? bound[0].name
    : (accounts.find(({ id }) => id === info.suggestedAccountId)?.name ?? "");
}

export function importAccountRequired(
  fields: Fields,
  info: Inspection | null,
  accountColumn: boolean,
) {
  if (fields.kind === "investments" || fields.kind === "screenshot")
    return true;
  if (fields.kind !== "transactions" || !info) return false;
  return info.kind
    ? ["credit", "chequing"].includes(info.kind)
    : !accountColumn;
}

type SelectProps = Omit<ComponentProps<"select">, "onChange"> & {
  label: string;
  choices: Choice[];
  onChange: (value: string) => void;
};
function SetupSelect({ label, choices, onChange, ...props }: SelectProps) {
  return (
    <div className="pulse-financial-field">
      <label htmlFor={props.id}>{label}</label>
      <select
        {...props}
        className="tw:w-full tw:min-w-0"
        onChange={(event) => onChange(event.currentTarget.value)}
      >
        {choices.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </div>
  );
}

type SetupProps = {
  fields: Fields;
  stage: number;
  busy: boolean;
  target: string;
  info: Inspection | null;
  accountColumn: boolean;
  change: (patch: Partial<Fields>) => void;
};

function ImportDestination({
  fields,
  stage,
  busy,
  target,
  info,
  accountColumn,
  change,
}: SetupProps) {
  if (stage === 1)
    return (
      <div className="pulse-financial-form tw:mb-4">
        <div className="pulse-financial-fields">
          <SetupSelect
            id="uploadPerson"
            label="Import for"
            value={fields.person}
            choices={[
              { value: "", label: "Choose a person" },
              ...fields.people,
              everyone,
            ]}
            disabled={busy || fields.pending}
            onChange={(person) => change({ person })}
          />
          <SetupSelect
            id="uploadKind"
            label="What are you uploading?"
            value={fields.kind}
            choices={Object.entries(uploadKinds).map(([value, label]) => ({
              value,
              label,
            }))}
            disabled={busy || !!target}
            onChange={(kind) => change({ kind: kind as UploadKind })}
          />
        </div>
        {fields.kind === "receipt" && (
          <p className="tw:mt-2 tw:text-sm tw:text-subtle">
            Attach a bill or statement to an existing transaction. Enter the
            obligation in Bills and import the posted payment separately.
          </p>
        )}
      </div>
    );
  if (stage !== 2) return null;
  const { kind, person, account, owner } = fields;
  if (kind === "transactions" && info?.kind === "investment") return null;
  const required = importAccountRequired(fields, info, accountColumn);
  const accounts = destinationAccounts(fields, info);
  const selected = accounts.find(({ name }) => name === account);
  const owners = selected?.owners?.length
    ? selected.owners
    : selected?.person
      ? [selected.person]
      : [];
  const payroll = kind === "payroll";
  const receipt = kind === "receipt";
  const ownerLabel =
    owner ||
    (payroll ? (person === everyone.value ? "" : person) : owners.join(" & "));
  const accountLabel =
    kind === "transactions" && info?.kind === "credit"
      ? "Credit card"
      : kind === "transactions" && info?.kind === "chequing"
        ? "Cash account"
        : kind === "investments"
          ? "Investment account"
          : receipt
            ? "Filter transactions by account"
            : "Destination account";
  const forceOpen = (required && !account) || (payroll && !ownerLabel);
  return (
    <Collapsible.Root
      key={`${kind}/${person}`}
      defaultOpen={forceOpen || receipt}
      className="tw:mb-4 tw:min-w-0 tw:rounded-lg tw:border tw:border-line tw:bg-panel tw:p-3"
    >
      <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2">
        <div className="tw:min-w-0">
          <p className="tw:text-sm tw:font-medium tw:wrap-anywhere">
            {payroll
              ? "Pay statement"
              : account ||
                (required
                  ? "Choose the destination account"
                  : receipt
                    ? "All accounts"
                    : "Use accounts in file")}
          </p>
          <p className="tw:text-xs tw:text-subtle tw:wrap-anywhere">
            {ownerLabel ||
              (payroll
                ? "Choose the employee"
                : "Owners from the file or matched accounts")}
          </p>
        </div>
        <Collapsible.Trigger render={<Button type="button" variant="ghost" />}>
          Change destination <ChevronDown aria-hidden size={14} />
        </Collapsible.Trigger>
      </div>
      <Collapsible.Panel className="pulse-financial-form tw:mt-3">
        <div className="pulse-financial-fields">
          {!payroll && (
            <SetupSelect
              id="bankImportAccount"
              label={accountLabel}
              required={required}
              value={account}
              choices={[
                {
                  value: "",
                  label: required
                    ? `Choose an account`
                    : receipt
                      ? "All accounts"
                      : "Use accounts in file",
                },
                ...accounts.map(({ name }) => ({ value: name, label: name })),
              ]}
              disabled={busy || !!target || fields.pending}
              onChange={(account) => change({ account })}
            />
          )}
          {!receipt && (
            <SetupSelect
              id="bankImportOwner"
              label={
                payroll ? "Pay-stub owner" : "Owner for rows without an owner"
              }
              required={payroll}
              value={owner}
              choices={[
                {
                  value: "",
                  label: payroll
                    ? "Choose the employee"
                    : "Use source or account owner",
                },
                ...fields.people,
              ]}
              disabled={busy}
              onChange={(owner) => change({ owner, explicitOwner: !!owner })}
            />
          )}
        </div>
      </Collapsible.Panel>
    </Collapsible.Root>
  );
}

function FileInterpretation({ fields, busy, change }: SetupProps) {
  return (
    <div className="pulse-financial-form tw:gap-3">
      <label
        htmlFor="bankHasHeader"
        className="tw:flex tw:items-center tw:gap-2 tw:text-sm"
      >
        <Checkbox
          id="bankHasHeader"
          checked={fields.hasHeader}
          disabled={busy}
          onCheckedChange={(hasHeader) => change({ hasHeader })}
        />
        CSV has a header row
      </label>
      <Collapsible.Root>
        <Collapsible.Trigger render={<Button type="button" variant="ghost" />}>
          Date &amp; amount settings <ChevronDown aria-hidden size={14} />
        </Collapsible.Trigger>
        <Collapsible.Panel className="pulse-financial-fields tw:mt-2">
          <SetupSelect
            id="bankDateFormat"
            label="Date format"
            value={fields.dateFormat}
            choices={[
              { value: "auto", label: "Detect automatically" },
              { value: "mdy", label: "Month / Day / Year" },
              { value: "dmy", label: "Day / Month / Year" },
            ]}
            disabled={busy}
            onChange={(dateFormat) => change({ dateFormat })}
          />
          <SetupSelect
            id="bankAmountSign"
            label="Amount direction"
            value={fields.amountSign}
            choices={[
              { value: "signed", label: "Negative expenses, positive income" },
              {
                value: "inverted",
                label: "Positive expenses, negative income",
              },
            ]}
            disabled={busy}
            onChange={(amountSign) => change({ amountSign })}
          />
        </Collapsible.Panel>
      </Collapsible.Root>
    </div>
  );
}

export function mountImportSetup(
  destination: HTMLElement,
  settings: HTMLElement,
) {
  const setupRoot = createRoot(destination);
  const settingsRoot = createRoot(settings);
  return (props: SetupProps) => {
    setupRoot.render(<ImportDestination {...props} />);
    settingsRoot.render(
      props.stage === 2 && props.fields.kind === "transactions" ? (
        <FileInterpretation {...props} />
      ) : null,
    );
  };
}
