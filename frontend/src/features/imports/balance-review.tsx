import { type FormEvent, useId, useState } from "react";
import { createRoot } from "react-dom/client";
import { dateText, money } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import { Checkbox } from "../../components/ui/checkbox";
import type { SelectOption } from "../../components/ui/select";

type AccountMapping = {
  name: string;
  type: string;
  owner: string;
  include: boolean;
  historyOnly: boolean;
  latestSourceCents: number;
  lastDate: string;
  stale?: boolean;
  needsReview?: boolean;
  possibleUSD?: boolean;
};
type Draft = {
  id: string;
  filename: string;
} & (
  | {
      status: "imported";
      requiresHouseholdReview?: false;
      result: {
        snapshotsAdded: number;
        accountsCreated: number;
        accountsMatched: number;
      };
    }
  | {
      status: "review";
      requiresHouseholdReview: true;
      totalRows: number;
      totalAccounts: number;
    }
  | {
      status: "review";
      requiresHouseholdReview?: false;
      scoped?: boolean;
      rowCount: number;
      from: string;
      to: string;
      mapping: AccountMapping[];
    }
);
type Approval = {
  mapping: AccountMapping[];
  currencyBasis: "CAD";
  reviewed: true;
  acknowledgeStale: boolean;
};
type Data = {
  items: Draft[];
  accountTypes: SelectOption[];
  owners: SelectOption[];
  commit: (id: string, approval: Approval) => Promise<void>;
  showEveryone: () => Promise<void>;
};
const choices = [
  { value: "include", label: "Include latest and history" },
  { value: "history", label: "Closed · history only" },
  { value: "exclude", label: "Exclude" },
] as const;

function HouseholdReview({ showEveryone }: Pick<Data, "showEveryone">) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function open() {
    setPending(true);
    setError("");
    try {
      await showEveryone();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Could not open the household review.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="tw:grid tw:justify-items-start tw:gap-2">
      <p className="tw:text-sm tw:text-subtle">
        Choose Everyone to review the complete file before importing.
      </p>
      <Button
        type="button"
        variant="outline"
        disabled={pending}
        onClick={() => void open()}
      >
        Review in Everyone
      </Button>
      {error && (
        <p role="alert" className="tw:text-negative">
          {error}
        </p>
      )}
    </div>
  );
}

function BalanceDraft({
  item,
  owners,
  accountTypes,
  commit,
  showEveryone,
}: Omit<Data, "items"> & {
  item: Extract<Draft, { mapping: AccountMapping[] }>;
}) {
  const id = useId();
  const [reviewed, setReviewed] = useState(false);
  const [currency, setCurrency] = useState(false);
  const [older, setOlder] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [includes, setIncludes] = useState(() =>
    item.mapping.map(({ include, historyOnly }) =>
      !include ? "exclude" : historyOnly ? "history" : "include",
    ),
  );
  const includesOlder = item.mapping.some(
    ({ stale }, index) => stale && includes[index] === "include",
  );
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      saving ||
      item.scoped ||
      !reviewed ||
      !currency ||
      (includesOlder && !older)
    )
      return;
    const data = new FormData(event.currentTarget);
    const mapping = item.mapping.map((entry, index) => ({
      ...entry,
      type: String(data.get(`type-${index}`) ?? entry.type),
      owner: String(data.get(`owner-${index}`) ?? "").trim(),
      include: includes[index] !== "exclude",
      historyOnly: includes[index] === "history",
    }));
    setSaving(true);
    setError("");
    try {
      await commit(item.id, {
        mapping,
        currencyBasis: "CAD",
        reviewed: true,
        acknowledgeStale: older,
      });
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Could not import the reviewed balances.",
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <details open className="tw:rounded-lg tw:border tw:border-line tw:p-3">
      <summary className="tw:cursor-pointer tw:text-sm tw:font-medium tw:wrap-anywhere">
        {item.filename} · {item.rowCount.toLocaleString()} balances ·{" "}
        {item.mapping.length} accounts
      </summary>
      <form className="pulse-financial-form tw:mt-3 tw:gap-3" onSubmit={save}>
        <p className="tw:text-sm tw:text-subtle">
          {dateText(item.from)} to {dateText(item.to)}. Debt balances are
          recorded as positive amounts owed.
        </p>
        <div className="tw:min-w-0 tw:overflow-x-auto">
          <table
            aria-label="Balance account mapping"
            className="tw:w-full tw:min-w-[43rem] tw:border-collapse tw:text-sm"
          >
            <thead>
              <tr className="tw:border-b tw:border-line">
                {[
                  "Account / latest balance",
                  "Account type",
                  "Owner",
                  "Import",
                ].map((label) => (
                  <th key={label} scope="col" className="tw:p-2 tw:text-start">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {item.mapping.map((account, index) => (
                <tr key={account.name} className="tw:border-b tw:border-line">
                  <th
                    scope="row"
                    className="tw:min-w-40 tw:p-2 tw:text-start tw:wrap-anywhere"
                  >
                    {account.name}
                    <small className="tw:block tw:font-normal tw:text-subtle">
                      {money(account.latestSourceCents / 100)} ·{" "}
                      {dateText(account.lastDate)}
                      {account.needsReview && " · Review type"}
                      {account.possibleUSD && " · Verify currency"}
                      {account.stale && " · Older balance"}
                    </small>
                  </th>
                  <td className="tw:min-w-32 tw:p-1">
                    <select
                      className="tw:max-w-[250px]"
                      name={`type-${index}`}
                      aria-label={`Account type for ${account.name}`}
                      defaultValue={account.type}
                      disabled={saving || !!item.scoped}
                    >
                      {accountTypes.map(({ value, label }) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="tw:min-w-36 tw:p-1">
                    <select
                      className="tw:max-w-[250px]"
                      name={`owner-${index}`}
                      aria-label={`Owner for ${account.name}`}
                      defaultValue={
                        account.owner === "Joint"
                          ? "Household / Joint"
                          : account.owner
                      }
                      disabled={saving || !!item.scoped}
                    >
                      <option value="">Choose owner</option>
                      {owners.map(({ value, label }) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                      <option value="Household / Joint">Joint household</option>
                    </select>
                  </td>
                  <td className="tw:min-w-32 tw:p-1">
                    <select
                      className="tw:max-w-[250px]"
                      aria-label={`Include ${account.name}`}
                      value={includes[index]}
                      disabled={saving || !!item.scoped}
                      onChange={(event) => {
                        const selection = choices.find(
                          (choice) =>
                            choice.value === event.currentTarget.value,
                        );
                        if (!selection) return;
                        setIncludes((current) =>
                          current.map((choice, position) =>
                            position === index ? selection.value : choice,
                          ),
                        );
                      }}
                    >
                      {choices.map(({ value, label }) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {item.scoped ? (
          <HouseholdReview showEveryone={showEveryone} />
        ) : (
          <>
            <label
              htmlFor={`${id}-cad`}
              className="tw:flex tw:items-start tw:gap-2 tw:text-sm"
            >
              <Checkbox
                id={`${id}-cad`}
                checked={currency}
                disabled={saving}
                onCheckedChange={setCurrency}
              />
              All exported amounts are already CAD, including USD-named
              accounts.
            </label>
            <label
              htmlFor={`${id}-mapping`}
              className="tw:flex tw:items-start tw:gap-2 tw:text-sm"
            >
              <Checkbox
                id={`${id}-mapping`}
                checked={reviewed}
                disabled={saving}
                onCheckedChange={setReviewed}
              />
              I reviewed account types, owners and inclusion choices.
            </label>
            {includesOlder && (
              <label
                htmlFor={`${id}-older`}
                className="tw:flex tw:items-start tw:gap-2 tw:text-sm"
              >
                <Checkbox
                  id={`${id}-older`}
                  checked={older}
                  disabled={saving}
                  onCheckedChange={setOlder}
                />
                Keep the last known balance as current for included older
                accounts.
              </label>
            )}
            {error && (
              <p role="alert" className="tw:text-negative">
                {error}
              </p>
            )}
            <div>
              <Button
                type="submit"
                disabled={
                  saving || !reviewed || !currency || (includesOlder && !older)
                }
              >
                Import reviewed balances
              </Button>
            </div>
          </>
        )}
      </form>
    </details>
  );
}

export function mountBalanceReview(host: HTMLElement) {
  const root = createRoot(host);
  return (data?: Data & { scope: string }) =>
    root.render(
      data && (
        <div className="tw:grid tw:gap-3" key={data.scope}>
          {!data.items.length && (
            <p className="tw:text-sm tw:text-subtle">
              Choose a balance CSV to start your account history.
            </p>
          )}
          {data.items.map((item) =>
            item.requiresHouseholdReview ? (
              <section key={item.id} className="pulse-panel tw:grid tw:gap-2">
                <h3>Balance upload ready for review</h3>
                <p className="tw:wrap-anywhere">
                  {item.filename} · {item.totalRows.toLocaleString()} balances ·{" "}
                  {item.totalAccounts} accounts
                </p>
                <HouseholdReview showEveryone={data.showEveryone} />
              </section>
            ) : item.status === "imported" ? (
              <div key={item.id} className="tw:border-b tw:border-line tw:py-2">
                <strong className="tw:wrap-anywhere">{item.filename}</strong>
                <p className="tw:text-sm tw:text-subtle">
                  Imported {item.result.snapshotsAdded.toLocaleString()}{" "}
                  snapshots · {item.result.accountsCreated} accounts created ·{" "}
                  {item.result.accountsMatched} matched.
                </p>
              </div>
            ) : (
              <BalanceDraft key={item.id} item={item} {...data} />
            ),
          )}
        </div>
      ),
    );
}
