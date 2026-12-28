import { type FormEvent, useId, useState } from "react";
import { createRoot } from "react-dom/client";
import { cadAmount } from "../../components/financial/currency-input";
import { FinancialDate } from "../../components/financial/financial-date";
import {
  AmountField,
  SelectField,
} from "../../components/financial/financial-fields";
import { dateText, today } from "../../components/financial/format";
import {
  OwnershipShares,
  ownershipDraft,
  ownershipValues,
} from "../../components/financial/ownership-shares";
import { Button } from "../../components/ui/button";
import { Checkbox } from "../../components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";
import type { SelectOption } from "../../components/ui/select";

type AssetDetails = {
  kind: "vehicle" | "property";
  identity: string;
  purchaseDate?: string;
  purchasePrice?: number | null;
  propertyType?: string;
  valuationEvidence?: string;
};
type Account = {
  assetDetails?: AssetDetails | null;
  ownershipShares?: Record<string, number>;
  id: string;
  name: string;
  sourceName?: string;
  type: string;
  institution?: string;
  owners?: string[];
  balance: number;
  balanceAsOf?: string;
  creditLimitType?: string;
  creditLimit?: number | null;
  minimumPayment?: number;
  payFromAccountId?: string;
  statementCloseDate?: string;
  statementIssueDate?: string;
  paymentDueDate?: string;
  statementBalance?: number | null;
  statementBalanceAsOf?: string;
};
type Write = {
  assetDetails?: AssetDetails | null;
  ownershipShares?: Record<string, number>;
  displayName: string;
  name: string;
  type: string;
  owners: string[];
  institution: string;
  balance: number;
  balanceAsOf: string;
  creditLimitType?: string;
  creditLimit?: number | null;
  minimumPayment: number;
  payFromAccountId: string;
  statementCloseDate?: string;
  statementIssueDate?: string;
  paymentDueDate?: string;
  statementBalance?: number | null;
  statementBalanceAsOf?: string;
};
type Props = {
  account?: Account;
  initialOwners: string[];
  statement?: boolean;
  ownerChoices: SelectOption[];
  fundingAccounts: SelectOption[];
  save: (values: Write) => Promise<void>;
  remove: (() => Promise<void>) | null;
  close: () => void;
};

const accountTypes = [
  { value: "checking", label: "Chequing" },
  { value: "savings", label: "Savings" },
  { value: "cash", label: "Cash" },
  { value: "credit", label: "Credit card" },
  { value: "investment", label: "Investment" },
  { value: "other", label: "Other asset" },
];
const limitTypes = [
  { value: "unknown", label: "Not set" },
  { value: "fixed", label: "Set amount" },
  { value: "none", label: "No preset limit" },
];
const nonnegative = (raw: string, label: string) => {
  const value = cadAmount(raw);
  if (value < 0) throw new Error(`${label} must be zero or more.`);
  return value;
};

function AccountEditor({
  account,
  initialOwners,
  ownerChoices,
  fundingAccounts,
  statement: openStatement,
  save,
  remove,
  close,
}: Props) {
  const id = useId();
  const [owners, setOwners] = useState(initialOwners);
  const [type, setType] = useState(account?.type || "checking");
  const [assetKind, setAssetKind] = useState<AssetDetails["kind"] | "">(
    account?.assetDetails?.kind || "",
  );
  const [purchaseDate, setPurchaseDate] = useState(
    account?.assetDetails?.purchaseDate || "",
  );
  const [purchasePrice, setPurchasePrice] = useState(
    String(account?.assetDetails?.purchasePrice ?? ""),
  );
  const [shares, setShares] = useState(
    ownershipDraft(account?.ownershipShares),
  );
  const [balance, setBalance] = useState(String(account?.balance ?? ""));
  const [balanceDate, setBalanceDate] = useState(account?.balanceAsOf || "");
  const [limitType, setLimitType] = useState(
    account?.creditLimitType || (account?.creditLimit ? "fixed" : "unknown"),
  );
  const [limit, setLimit] = useState(String(account?.creditLimit ?? ""));
  const [minimum, setMinimum] = useState(String(account?.minimumPayment ?? ""));
  const [funding, setFunding] = useState(account?.payFromAccountId || "");
  const [cycle, setCycle] = useState(account?.statementCloseDate || "");
  const [issued, setIssued] = useState(account?.statementIssueDate || "");
  const [due, setDue] = useState(account?.paymentDueDate || "");
  const [statement, setStatement] = useState(
    String(account?.statementBalance ?? ""),
  );
  const [open, setOpen] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [creditOpen, setCreditOpen] = useState(
    Boolean(
      openStatement ||
        account?.payFromAccountId ||
        account?.statementCloseDate ||
        account?.paymentDueDate,
    ),
  );
  const [error, setError] = useState("");
  const credit = type === "credit";

  async function perform(write: () => Promise<void>) {
    if (saving) return;
    setError("");
    setSaving(true);
    try {
      await write();
      setOpen(false);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Could not update the account.",
      );
      setSaving(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void perform(async () => {
      const name = String(data.get("name") ?? "").trim();
      if (!name) throw new Error("Enter an account name.");
      const statementBalance =
        credit && statement.trim()
          ? nonnegative(statement, "Statement amount")
          : null;
      const creditLimit =
        credit && limitType === "fixed"
          ? nonnegative(limit, "Credit limit")
          : null;
      if (creditLimit === 0) throw new Error("Enter a positive credit limit.");
      await save({
        name,
        displayName: name,
        type,
        owners,
        institution: String(data.get("institution") ?? "").trim(),
        balance: cadAmount(balance),
        balanceAsOf: balanceDate,
        minimumPayment:
          credit && minimum.trim()
            ? nonnegative(minimum, "Minimum payment")
            : 0,
        payFromAccountId: credit ? funding : "",
        ...(type === "other"
          ? {
              assetDetails: assetKind
                ? {
                    ...(account?.assetDetails?.kind === assetKind
                      ? account.assetDetails
                      : {}),
                    kind: assetKind,
                    identity: String(data.get("assetIdentity") ?? "").trim(),
                    purchaseDate,
                    purchasePrice: purchasePrice.trim()
                      ? nonnegative(purchasePrice, "Purchase price")
                      : null,
                    propertyType: String(data.get("propertyType") ?? "").trim(),
                    valuationEvidence: String(
                      data.get("valuationEvidence") ?? "",
                    ).trim(),
                  }
                : null,
              ownershipShares: ownershipValues(shares, owners),
            }
          : account?.assetDetails || account?.ownershipShares
            ? { assetDetails: null, ownershipShares: {} }
            : {}),
        ...(credit
          ? {
              creditLimitType: limitType,
              creditLimit,
              statementCloseDate: cycle,
              statementIssueDate: issued,
              paymentDueDate: due,
              statementBalance,
              statementBalanceAsOf:
                statementBalance === null
                  ? ""
                  : statementBalance === account?.statementBalance
                    ? account?.statementBalanceAsOf || today()
                    : today(),
            }
          : {}),
      });
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next, event) => {
        if (saving) event.cancel();
        else setOpen(next);
      }}
      onOpenChangeComplete={(next) => {
        if (!next) close();
      }}
    >
      <DialogContent>
        <div className="tw:pr-8">
          <DialogTitle>
            {confirmDelete
              ? "Delete account"
              : account
                ? "Edit account"
                : "Add an account"}
          </DialogTitle>
          <DialogDescription>
            {confirmDelete
              ? `Remove ${account?.name} from Accounts. Its existing transactions stay in your history.`
              : "Set the account’s identity, ownership and recorded balance."}
          </DialogDescription>
        </div>
        <form
          id={id}
          onSubmit={submit}
          className={
            confirmDelete
              ? "tw:hidden!"
              : "pulse-financial-form tw:flex! tw:flex-col tw:gap-3 tw:pr-1 tw:[&>*]:shrink-0"
          }
        >
          <div className="pulse-financial-fields">
            <div className="pulse-financial-field">
              <label htmlFor={`${id}-name`}>Display name</label>
              <input
                id={`${id}-name`}
                name="name"
                defaultValue={account?.name}
                required
                maxLength={200}
                disabled={saving}
              />
            </div>
            <SelectField
              label="Account type"
              value={type}
              change={(next) => {
                setType(next);
                if (next === "credit") setCreditOpen(true);
              }}
              options={accountTypes}
              disabled={saving}
            />
            <div className="pulse-financial-field">
              <label htmlFor={`${id}-institution`}>Institution</label>
              <input
                id={`${id}-institution`}
                name="institution"
                defaultValue={account?.institution}
                maxLength={200}
                disabled={saving}
              />
            </div>
            {account?.sourceName && (
              <div className="pulse-financial-field">
                <label htmlFor={`${id}-original`}>Imported name</label>
                <input
                  id={`${id}-original`}
                  value={account.sourceName}
                  readOnly
                />
              </div>
            )}
            <AmountField
              label={credit ? "Amount owed · CAD" : "Balance · CAD"}
              value={balance}
              change={setBalance}
              required
              disabled={saving}
            />
            <FinancialDate
              label="Balance as of"
              value={balanceDate}
              onChange={setBalanceDate}
              disabled={saving}
            />
          </div>
          <fieldset className="tw:min-w-0 tw:rounded-lg tw:border tw:border-line tw:p-3">
            <legend className="tw:px-1 tw:text-sm tw:font-medium">
              Owners
            </legend>
            <div className="tw:flex tw:flex-wrap tw:gap-3">
              {ownerChoices.map(({ value, label }, index) => (
                <label
                  key={value}
                  htmlFor={`${id}-owner-${index}`}
                  className="tw:flex tw:min-w-0 tw:items-start tw:gap-2 tw:text-sm tw:wrap-anywhere"
                >
                  <Checkbox
                    id={`${id}-owner-${index}`}
                    checked={owners.includes(value)}
                    disabled={saving}
                    onCheckedChange={(checked) =>
                      setOwners((previous) =>
                        checked
                          ? [...previous, value]
                          : previous.filter((name) => name !== value),
                      )
                    }
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          {type === "other" && (
            <>
              <fieldset className="tw:min-w-0 tw:rounded-lg tw:border tw:border-line tw:p-3">
                <legend className="tw:px-1 tw:text-sm tw:font-medium">
                  Owned asset details
                </legend>
                <div className="pulse-financial-fields">
                  <SelectField
                    label="Asset kind"
                    value={assetKind}
                    options={[
                      { value: "", label: "Other asset" },
                      { value: "vehicle", label: "Vehicle" },
                      { value: "property", label: "Property" },
                    ]}
                    change={(value) => setAssetKind(value as typeof assetKind)}
                    disabled={saving}
                  />
                  {assetKind && (
                    <>
                      <label className="pulse-financial-field">
                        Asset identity
                        <input
                          name="assetIdentity"
                          defaultValue={
                            account?.assetDetails?.identity || account?.name
                          }
                          required
                          maxLength={250}
                        />
                      </label>
                      {assetKind === "property" && (
                        <label className="pulse-financial-field">
                          Property type
                          <input
                            name="propertyType"
                            defaultValue={account?.assetDetails?.propertyType}
                            maxLength={250}
                          />
                        </label>
                      )}
                      <FinancialDate
                        label="Purchase date"
                        value={purchaseDate}
                        onChange={setPurchaseDate}
                        disabled={saving}
                      />
                      <AmountField
                        label="Purchase price · CAD"
                        value={purchasePrice}
                        change={setPurchasePrice}
                        disabled={saving}
                      />
                      <label className="pulse-financial-field">
                        Valuation evidence
                        <input
                          name="valuationEvidence"
                          defaultValue={
                            account?.assetDetails?.valuationEvidence
                          }
                          maxLength={250}
                          placeholder="Appraisal, provider or estimate source"
                        />
                      </label>
                    </>
                  )}
                </div>
              </fieldset>
              {owners.length > 0 && (
                <OwnershipShares
                  label="Ownership percentages"
                  people={owners}
                  draft={shares}
                  change={setShares}
                  disabled={saving}
                />
              )}
            </>
          )}
          {credit && (
            <details
              open={creditOpen}
              onToggle={(event) => setCreditOpen(event.currentTarget.open)}
              className="tw:rounded-lg tw:border tw:border-line tw:p-3"
            >
              <summary className="tw:cursor-pointer tw:text-sm tw:font-medium">
                Statement and payment details
              </summary>
              <div className="pulse-financial-fields tw:mt-3">
                <SelectField
                  label="Credit limit"
                  value={limitType}
                  change={setLimitType}
                  options={limitTypes}
                  disabled={saving}
                />
                {limitType === "fixed" && (
                  <AmountField
                    label="Credit limit · CAD"
                    value={limit}
                    change={setLimit}
                    required
                    disabled={saving}
                  />
                )}
                <AmountField
                  label="Minimum payment · CAD"
                  value={minimum}
                  change={setMinimum}
                  disabled={saving}
                />
                <SelectField
                  label="Pay from"
                  value={funding}
                  change={setFunding}
                  options={fundingAccounts}
                  disabled={saving}
                />
                <FinancialDate
                  label="Statement cycle end"
                  value={cycle}
                  onChange={setCycle}
                  disabled={saving}
                />
                <FinancialDate
                  label="Statement issue date"
                  value={issued}
                  onChange={setIssued}
                  disabled={saving}
                />
                <FinancialDate
                  label="Statement payment due"
                  value={due}
                  onChange={setDue}
                  disabled={saving}
                />
                <AmountField
                  label="Statement amount override · CAD"
                  value={statement}
                  change={setStatement}
                  disabled={saving}
                />
              </div>
              <p className="tw:mt-2 tw:text-xs tw:text-subtle">
                {statement.trim() && account?.statementBalanceAsOf
                  ? `Current override observed ${dateText(account.statementBalanceAsOf)}. Payments after that date reduce the amount owed.`
                  : "Leave the override blank to estimate the statement from posted activity and the cycle."}
              </p>
            </details>
          )}
        </form>
        <div className="tw:grid tw:gap-2">
          {error && (
            <p role="alert" className="tw:text-negative">
              {error}
            </p>
          )}
          <div className="tw:flex tw:flex-wrap tw:justify-end tw:gap-2">
            {confirmDelete && remove ? (
              <>
                <Button
                  variant="outline"
                  disabled={saving}
                  onClick={() => {
                    setError("");
                    setConfirmDelete(false);
                  }}
                >
                  Keep account
                </Button>
                <Button
                  variant="outline"
                  className="tw:text-negative"
                  disabled={saving}
                  onClick={() => void perform(remove)}
                >
                  Delete account
                </Button>
              </>
            ) : (
              <>
                {remove && (
                  <Button
                    variant="ghost"
                    className="tw:me-auto tw:text-negative"
                    disabled={saving}
                    onClick={() => {
                      setError("");
                      setConfirmDelete(true);
                    }}
                  >
                    Delete account
                  </Button>
                )}
                <Button
                  variant="outline"
                  disabled={saving}
                  onClick={() => setOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" form={id} disabled={saving}>
                  Save account
                </Button>
              </>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function openAccountForm(props: Omit<Props, "close">) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  function close() {
    if (host.isConnected) {
      root.unmount();
      host.remove();
    }
  }
  root.render(<AccountEditor {...props} close={close} />);
  return close;
}
