import { type FormEvent, useId, useState } from "react";
import { createRoot } from "react-dom/client";
import { cadAmount } from "../../components/financial/currency-input";
import { FinancialDate } from "../../components/financial/financial-date";
import {
  AmountField,
  SelectField,
} from "../../components/financial/financial-fields";
import {
  OwnershipShares,
  ownershipDraft,
  ownershipValues,
  ParticipantChoices,
} from "../../components/financial/ownership-shares";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";
import type { SelectOption } from "../../components/ui/select";
import type { Loan, LoanWrite } from "./types";

type Props = {
  loan?: Loan;
  owner: string;
  owners: SelectOption[];
  accounts: SelectOption[];
  assets?: SelectOption[];
  save: (write: LoanWrite) => Promise<void>;
  remove: (() => Promise<void>) | null;
  close: () => void;
};
function LoanEditor({
  loan,
  owner,
  owners,
  accounts,
  assets = [],
  save,
  remove,
  close,
}: Props) {
  const id = useId();
  const [loanType, setLoanType] = useState(loan?.type || "other");
  const [person, setPerson] = useState(loan?.person || owner);
  const [borrowers, setBorrowers] = useState(loan?.owners || []);
  const [shares, setShares] = useState(ownershipDraft(loan?.reportingShares));
  const [asset, setAsset] = useState(loan?.assetAccountId || "");
  const [renewal, setRenewal] = useState(loan?.renewalDate || "");
  const participants = owners
    .map((choice) => choice.value)
    .filter(
      (value) =>
        value && value !== "Household / Joint" && !value.startsWith("__"),
    );
  const [balance, setBalance] = useState(String(loan?.balance ?? ""));
  const [original, setOriginal] = useState(String(loan?.originalAmount ?? ""));
  const [amount, setAmount] = useState(String(loan?.monthlyPayment ?? ""));
  const [observed, setObserved] = useState(loan?.balanceAsOf || "");
  const [nextDue, setNextDue] = useState(loan?.nextDueDate || "");
  const [funding, setFunding] = useState(loan?.payFromAccountId || "");
  const [open, setOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState(false);

  async function perform(action: () => Promise<void>) {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await action();
      setOpen(false);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Could not update the loan.",
      );
      setBusy(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void perform(async () => {
      const name = String(fields.get("name") ?? "").trim();
      const apr = String(fields.get("apr") ?? "");
      const observedBalance = cadAmount(balance);
      if (!name) throw new Error("Enter the loan name.");
      if (observedBalance < 0) throw new Error("Enter a nonnegative balance.");
      await save({
        name,
        person,
        type: loanType,
        lender: String(fields.get("lender") ?? "").trim(),
        balance: observedBalance,
        balanceAsOf: observed,
        originalAmount: original.trim() ? cadAmount(original) : null,
        monthlyPayment: amount.trim() ? cadAmount(amount) : null,
        apr: apr === "" ? null : Number(apr),
        nextDueDate: nextDue,
        payFromAccountId: funding,
        owners: borrowers,
        reportingShares: ownershipValues(shares, participants),
        assetAccountId: asset,
        renewalDate: renewal,
        amortizationMonths: fields.get("amortization")
          ? Number(fields.get("amortization"))
          : null,
        mortgageTermMonths: fields.get("mortgageTerm")
          ? Number(fields.get("mortgageTerm"))
          : null,
      });
    });
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next, event) => {
        if (busy) event.cancel();
        else setOpen(next);
      }}
      onOpenChangeComplete={(next) => {
        if (!next) close();
      }}
    >
      <DialogContent>
        <div className="tw:pr-8">
          <DialogTitle>
            {removing
              ? "Delete loan"
              : loan
                ? "Edit payoff plan"
                : "Add a loan"}
          </DialogTitle>
          <DialogDescription>
            {removing
              ? `Remove ${loan?.name} and its current balance from Accounts?`
              : "Record the balance and your lender’s terms. Leave the payment or APR blank if it is unknown."}
          </DialogDescription>
        </div>
        <form
          id={id}
          onSubmit={submit}
          className={removing ? "tw:hidden!" : "pulse-financial-form tw:pr-1"}
        >
          <div className="pulse-financial-fields">
            <div className="pulse-financial-field">
              <label htmlFor={`${id}-name`}>Loan name</label>
              <input
                id={`${id}-name`}
                name="name"
                defaultValue={loan?.name}
                required
                disabled={busy}
              />
            </div>
            <div className="pulse-financial-field">
              <label htmlFor={`${id}-lender`}>Lender</label>
              <input
                id={`${id}-lender`}
                name="lender"
                defaultValue={loan?.lender}
                disabled={busy}
              />
            </div>
            <SelectField
              label="Loan type"
              value={loanType}
              options={[
                { value: "auto", label: "Vehicle financing" },
                { value: "mortgage", label: "Mortgage" },
                { value: "student", label: "Student loan" },
                { value: "personal", label: "Personal loan" },
                { value: "other", label: "Other loan" },
                ...(![
                  "auto",
                  "mortgage",
                  "student",
                  "personal",
                  "other",
                ].includes(loanType)
                  ? [{ value: loanType, label: loanType }]
                  : []),
              ]}
              change={setLoanType}
              disabled={busy}
            />
            <SelectField
              label="Owner"
              value={person}
              options={owners}
              change={setPerson}
              disabled={busy}
            />
            <AmountField
              label="Original principal · CAD"
              value={original}
              change={setOriginal}
              disabled={busy}
            />
            <AmountField
              label="Balance owed · CAD"
              value={balance}
              change={setBalance}
              required
              disabled={busy}
            />
            <FinancialDate
              label="Balance as of"
              value={observed}
              onChange={setObserved}
              disabled={busy}
            />
            <div className="pulse-financial-field">
              <label htmlFor={`${id}-apr`}>APR (%)</label>
              <input
                id={`${id}-apr`}
                name="apr"
                type="number"
                min="0"
                step="any"
                defaultValue={loan?.apr ?? ""}
                disabled={busy}
              />
            </div>
            <AmountField
              label="Scheduled monthly payment · CAD"
              value={amount}
              change={setAmount}
              disabled={busy}
            />
            <FinancialDate
              label="Next provider payment"
              value={nextDue}
              onChange={setNextDue}
              disabled={busy}
            />
            <SelectField
              label="Pay from"
              value={funding}
              options={accounts}
              change={setFunding}
              disabled={busy}
            />
          </div>
          <div className="tw:mt-3 tw:grid tw:gap-3">
            <ParticipantChoices
              label="Contractual borrowers"
              people={participants}
              selected={borrowers}
              change={setBorrowers}
              disabled={busy}
            />
            <OwnershipShares
              label="Liability reporting percentages"
              people={participants}
              draft={shares}
              change={setShares}
              disabled={busy}
            />
            <fieldset className="tw:min-w-0 tw:rounded-lg tw:border tw:border-line tw:p-3">
              <legend className="tw:px-1 tw:text-sm tw:font-medium">
                Asset financing
              </legend>
              <div className="pulse-financial-fields">
                <SelectField
                  label="Financed asset"
                  value={asset}
                  options={[{ value: "", label: "None" }, ...assets]}
                  change={setAsset}
                  disabled={busy}
                />
                <label className="pulse-financial-field">
                  Amortization (months)
                  <input
                    name="amortization"
                    type="number"
                    min="1"
                    step="1"
                    defaultValue={loan?.amortizationMonths ?? ""}
                    disabled={busy}
                  />
                </label>
                <label className="pulse-financial-field">
                  Mortgage term (months)
                  <input
                    name="mortgageTerm"
                    type="number"
                    min="1"
                    step="1"
                    defaultValue={loan?.mortgageTermMonths ?? ""}
                    disabled={busy}
                  />
                </label>
                <FinancialDate
                  label="Renewal date"
                  value={renewal}
                  onChange={setRenewal}
                  disabled={busy}
                />
              </div>
            </fieldset>
          </div>
        </form>
        <div className="tw:grid tw:gap-2">
          {error && (
            <p role="alert" className="tw:text-negative">
              {error}
            </p>
          )}
          <div className="tw:flex tw:flex-wrap tw:justify-end tw:gap-2">
            {removing && remove ? (
              <>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setRemoving(false);
                    setError("");
                  }}
                >
                  Keep loan
                </Button>
                <Button
                  variant="outline"
                  className="tw:text-negative"
                  disabled={busy}
                  onClick={() => void perform(remove)}
                >
                  Delete loan
                </Button>
              </>
            ) : (
              <>
                {remove && (
                  <Button
                    variant="ghost"
                    className="tw:me-auto tw:text-negative"
                    disabled={busy}
                    onClick={() => {
                      setRemoving(true);
                      setError("");
                    }}
                  >
                    Delete loan
                  </Button>
                )}
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => setOpen(false)}
                >
                  Cancel
                </Button>
                <Button form={id} type="submit" disabled={busy}>
                  Save loan
                </Button>
              </>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
export function openLoanForm(props: Omit<Props, "close">) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  function close() {
    if (host.isConnected) {
      root.unmount();
      host.remove();
    }
  }
  root.render(<LoanEditor {...props} close={close} />);
  return close;
}
