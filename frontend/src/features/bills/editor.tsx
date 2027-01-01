import { useQuery } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { cadAmount } from "../../components/financial/currency-input";
import { DecimalInput } from "../../components/financial/decimal-input";
import { Disclosure } from "../../components/financial/display";
import { FinancialDate } from "../../components/financial/financial-date";
import {
  AmountField,
  SelectField,
} from "../../components/financial/financial-fields";
import { dateText, money } from "../../components/financial/format";
import { ParticipantChoices } from "../../components/financial/ownership-shares";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";
import { billsRequest } from "./api";
import type { Account, Bill } from "./types";

const frequencies = [
  ["weekly", "Weekly"],
  ["biweekly", "Every two weeks"],
  ["monthly", "Monthly"],
  ["quarterly", "Quarterly"],
  ["semiannual", "Every six months"],
  ["yearly", "Yearly"],
  ["one-time", "One time"],
];
type Save = (bill: Bill) => Promise<void>;

export function BillEditor({
  bill,
  accounts,
  people,
  owner,
  profile,
  save,
  close,
  remove,
  repayments,
}: {
  bill: Bill;
  accounts: Account[];
  people: string[];
  owner: string;
  profile: string;
  save: Save;
  close: () => void;
  remove: () => Promise<void>;
  repayments: () => void;
}) {
  const [draft, setDraft] = useState<Bill>({
    kind: "fixed",
    frequency: "monthly",
    status: "active",
    billGroup: "household",
    paymentMethod: "direct",
    ...bill,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [sharing, setSharing] = useState(
    Object.keys(bill.budgetShares ?? {}).length > 0,
  );
  const [leaseOpen, setLeaseOpen] = useState(Boolean(bill.lease));
  const [financingOpen, setFinancingOpen] = useState(
    Boolean(bill.linkedLoanId),
  );
  const [buyout, setBuyout] = useState(String(bill.lease?.buyoutAmount ?? ""));
  const loanOptions = useQuery({
    queryKey: ["bill-linked-loans", profile, owner],
    enabled: financingOpen,
    queryFn: ({ signal }) =>
      billsRequest<{ items: { id: string; name: string }[] }>(
        "/api/loans",
        owner,
        { signal },
      ),
  });
  const chexy = draft.paymentMethod === "chexy";
  const oneTime = draft.frequency === "one-time";
  const preview = useQuery({
    queryKey: ["bill-charge-date", draft.providerDueDate],
    enabled: chexy && !!draft.providerDueDate,
    queryFn: ({ signal }) =>
      billsRequest<{ chargeDate: string }>(
        `/api/bill-charge-date?provider=${encodeURIComponent(draft.providerDueDate || "")}`,
        "",
        { signal },
      ),
  });
  const change = <K extends keyof Bill>(key: K, value: Bill[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));
  async function finish(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
      close();
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Bill could not be saved",
      );
    } finally {
      setBusy(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void finish(() =>
      save({
        ...draft,
        ...(leaseOpen
          ? {
              lease: {
                ...draft.lease,
                provider: draft.lease?.provider || "",
                identity: draft.lease?.identity || "",
                lessees: draft.lease?.lessees || [],
                buyoutAmount: buyout.trim() ? cadAmount(buyout) : null,
              },
              linkedLoanId: "",
            }
          : {
              lease: null,
              linkedLoanId: financingOpen ? draft.linkedLoanId || "" : "",
            }),
        nextDueDate: chexy
          ? preview.data?.chargeDate || draft.nextDueDate
          : draft.nextDueDate || "",
        budgetShares: sharing ? draft.budgetShares : {},
        budgetFeePerson: sharing ? draft.budgetFeePerson : "",
      }),
    );
  }

  const eligible = accounts.filter(
    (a) =>
      (a.id === draft.payFromAccountId || !a.archived) &&
      ["checking", "savings", "cash", "credit"].includes(a.type),
  );
  const ownerChoices = Array.from(
    new Set([...people, "Household / Joint", draft.person || ""]),
  ).filter(Boolean);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent>
        <div>
          <DialogTitle className="pulse-heading">
            {bill.id ? "Edit bill" : "Add bill"}
          </DialogTitle>
          <DialogDescription className="tw:text-sm tw:text-subtle">
            Set the amount, schedule and payment account.
          </DialogDescription>
        </div>
        <form
          id="pulse-bill-form"
          className="pulse-financial-form"
          onSubmit={submit}
        >
          <div className="pulse-financial-fields">
            <label>
              Bill name
              <input
                value={draft.name}
                required
                maxLength={200}
                onChange={(e) => change("name", e.target.value)}
              />
            </label>
            <label>
              Base amount
              <DecimalInput
                min="0"
                required
                value={draft.amount || ""}
                onChange={(e) => change("amount", Number(e.target.value))}
              />
            </label>
            <label>
              Repeat
              <select
                value={draft.frequency}
                onChange={(e) => change("frequency", e.target.value)}
              >
                {frequencies.map(([value, name]) => (
                  <option key={value} value={value}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Payment method
              <select
                value={draft.paymentMethod}
                onChange={(e) => change("paymentMethod", e.target.value)}
              >
                <option value="direct">Direct payment</option>
                <option value="chexy">Chexy</option>
              </select>
            </label>
            {chexy ? (
              <div>
                <FinancialDate
                  label="Provider payment date"
                  value={draft.providerDueDate || ""}
                  required
                  onChange={(date) => change("providerDueDate", date)}
                />
                {preview.data && (
                  <small>
                    Charge estimate {dateText(preview.data.chargeDate)}
                  </small>
                )}
              </div>
            ) : (
              <FinancialDate
                label="Next due date"
                value={draft.nextDueDate || ""}
                onChange={(date) => change("nextDueDate", date)}
              />
            )}
            <label>
              Payment account
              <select
                value={draft.payFromAccountId || ""}
                onChange={(e) => change("payFromAccountId", e.target.value)}
              >
                <option value="">Unassigned</option>
                {eligible.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Direction
              <select
                value={draft.direction || "outgoing"}
                onChange={(event) =>
                  change(
                    "direction",
                    event.currentTarget.value === "incoming"
                      ? "incoming"
                      : "outgoing",
                  )
                }
                disabled={chexy}
              >
                <option value="outgoing">Outgoing payment</option>
                <option value="incoming">Incoming payment</option>
              </select>
            </label>
            <label>
              Amount type
              <select
                value={draft.kind}
                onChange={(e) => change("kind", e.target.value)}
              >
                <option value="fixed">Fixed</option>
                <option value="variable">Variable</option>
              </select>
            </label>
            <label>
              Owner
              <select
                value={draft.person || ""}
                onChange={(e) => change("person", e.target.value)}
              >
                <option value="">Unassigned</option>
                {ownerChoices.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
          </div>
          <Disclosure label="More options">
            <div className="pulse-financial-fields">
              <label>
                Category
                <input
                  value={draft.category || ""}
                  onChange={(e) => change("category", e.target.value)}
                />
              </label>
              <label>
                Household settlement with
                <select
                  value={draft.settlementCounterparty || ""}
                  onChange={(event) =>
                    change("settlementCounterparty", event.currentTarget.value)
                  }
                  disabled={chexy}
                >
                  <option value="">No household settlement</option>
                  {people
                    .filter((name) => name !== draft.person)
                    .map((name) => (
                      <option key={name}>{name}</option>
                    ))}
                </select>
              </label>
              <label>
                Group
                <select
                  value={draft.billGroup}
                  onChange={(e) => change("billGroup", e.target.value)}
                >
                  <option value="household">Household bills</option>
                  <option value="personal">Personal bills</option>
                </select>
              </label>
              <label>
                Status
                <select
                  value={draft.status}
                  onChange={(e) => change("status", e.target.value)}
                >
                  <option value="active">Active</option>
                  <option value="paused">Paused</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </label>
              <label>
                Processing fee %
                <DecimalInput
                  min="0"
                  max="100"
                  value={draft.processingFeePercent ?? ""}
                  onChange={(e) =>
                    change("processingFeePercent", Number(e.target.value))
                  }
                />
              </label>
              {!oneTime && (
                <>
                  <FinancialDate
                    label="First eligible date"
                    value={draft.startDate || ""}
                    onChange={(date) => change("startDate", date)}
                  />
                  <FinancialDate
                    label="Last charge date"
                    value={draft.endDate || ""}
                    onChange={(date) => change("endDate", date)}
                  />
                  <FinancialDate
                    label="Statement issue date"
                    value={draft.statementDate || ""}
                    onChange={(date) => change("statementDate", date)}
                  />
                </>
              )}
              {chexy && !oneTime && (
                <label className="tw:flex tw:items-center tw:gap-2">
                  <input
                    type="checkbox"
                    checked={!!draft.providerEndOfMonth}
                    onChange={(e) =>
                      change("providerEndOfMonth", e.target.checked)
                    }
                  />{" "}
                  Provider due at month end
                </label>
              )}
              <label>
                Merchant to match
                <input
                  value={draft.matchMerchant || ""}
                  maxLength={200}
                  onChange={(e) => change("matchMerchant", e.target.value)}
                />
              </label>
              <label className="tw:flex tw:items-center tw:gap-2">
                <input
                  type="checkbox"
                  checked={!!draft.autopay}
                  onChange={(e) => change("autopay", e.target.checked)}
                />{" "}
                Autopay
              </label>
              <label>
                Note
                <textarea
                  value={draft.note || ""}
                  onChange={(e) => change("note", e.target.value)}
                />
              </label>
            </div>
            {!!draft.processingFeePercent && (
              <p>
                Total with fee{" "}
                <span className="pulse-money">
                  {money(
                    draft.amount +
                      Math.round(draft.amount * draft.processingFeePercent) /
                        100,
                  )}
                </span>
              </p>
            )}
          </Disclosure>
          <Disclosure label="Financing or lease contract">
            <SelectField
              label="Commitment type"
              value={leaseOpen ? "lease" : financingOpen ? "loan" : ""}
              options={[
                { value: "", label: "Ordinary bill" },
                { value: "loan", label: "Linked loan payment" },
                { value: "lease", label: "Vehicle lease" },
              ]}
              change={(value) => {
                setLeaseOpen(value === "lease");
                setFinancingOpen(value === "loan");
              }}
              disabled={busy}
            />
            {financingOpen && (
              <>
                <SelectField
                  label="Linked loan"
                  value={draft.linkedLoanId || ""}
                  options={[
                    { value: "", label: "Select a loan" },
                    ...(loanOptions.data?.items || []).map((loan) => ({
                      value: loan.id,
                      label: loan.name,
                    })),
                    ...(draft.linkedLoanId &&
                    !loanOptions.data?.items.some(
                      (loan) => loan.id === draft.linkedLoanId,
                    )
                      ? [
                          {
                            value: draft.linkedLoanId,
                            label: "Current linked loan",
                          },
                        ]
                      : []),
                  ]}
                  change={(value) => change("linkedLoanId", value)}
                  disabled={busy || loanOptions.isPending}
                />
                {loanOptions.isError && (
                  <p role="alert">
                    Unable to load loans. Reopen the editor to retry.
                  </p>
                )}
              </>
            )}
            {draft.insurancePolicy && (
              <div className="tw:grid tw:gap-1 tw:text-sm tw:text-subtle">
                <p>
                  Annual premium {money(draft.insurancePolicy.premium)} ·
                  expires {dateText(draft.insurancePolicy.expiry)}
                </p>
                <p>
                  First and last prepaid {money(draft.insurancePolicy.prepaid)}{" "}
                  · Journey {draft.insurancePolicy.journeyDiscount}%
                </p>
                <p>
                  Liability {money(draft.insurancePolicy.liability)} ·{" "}
                  {draft.insurancePolicy.coverage} deductible{" "}
                  {money(draft.insurancePolicy.deductible)}
                </p>
                <p>
                  Possible annual premium{" "}
                  {money(draft.insurancePolicy.scenarioPremium)} · estimate only
                </p>
              </div>
            )}
            {leaseOpen && draft.lease?.firstPayment && (
              <div className="tw:grid tw:gap-1 tw:text-sm tw:text-subtle">
                <p>
                  {draft.lease.identity} · {draft.lease.payments} payments
                </p>
                <p>
                  Signing {dateText(draft.lease.firstPayment)} ·{" "}
                  {money(draft.lease.signingTotal ?? 0)}
                </p>
                <p>Contract total {money(draft.lease.contractTotal ?? 0)}</p>
                <p>
                  {draft.lease.deliveryKm} km at delivery ·{" "}
                  {draft.lease.annualKm} km/year · {draft.lease.maximumKm} km
                  maximum
                </p>
                <p>
                  Additional kilometres {money(draft.lease.excessKm ?? 0)} each
                </p>
              </div>
            )}
            {leaseOpen && (
              <>
                <p className="tw:text-xs tw:text-subtle">
                  Set the first and last charge dates under More options. Lease
                  payments remain contractual commitments. The buyout is a
                  possible future purchase.
                </p>
                <div className="pulse-financial-fields">
                  <label>
                    Lease provider
                    <input
                      value={draft.lease?.provider || ""}
                      maxLength={250}
                      required
                      onChange={(event) =>
                        change("lease", {
                          provider: event.target.value,
                          identity: draft.lease?.identity || "",
                          lessees: draft.lease?.lessees || [],
                        })
                      }
                    />
                  </label>
                  <label>
                    Leased vehicle or contract
                    <input
                      value={draft.lease?.identity || ""}
                      maxLength={250}
                      required
                      onChange={(event) =>
                        change("lease", {
                          provider: draft.lease?.provider || "",
                          identity: event.target.value,
                          lessees: draft.lease?.lessees || [],
                        })
                      }
                    />
                  </label>
                  <AmountField
                    label="Optional buyout · CAD"
                    value={buyout}
                    change={setBuyout}
                    disabled={busy}
                  />
                </div>
                <ParticipantChoices
                  label="Contractual lessees"
                  people={people}
                  selected={draft.lease?.lessees || []}
                  change={(lessees) =>
                    change("lease", {
                      provider: draft.lease?.provider || "",
                      identity: draft.lease?.identity || "",
                      lessees,
                    })
                  }
                  disabled={busy}
                />
              </>
            )}
          </Disclosure>
          <Disclosure label="Budget ownership">
            <label className="tw:flex tw:items-center tw:gap-2">
              <input
                type="checkbox"
                checked={sharing}
                onChange={(e) => setSharing(e.target.checked)}
              />{" "}
              Split this bill across owners
            </label>
            {sharing && (
              <div className="pulse-financial-fields">
                {people.map((person) => (
                  <label key={person}>
                    {person} share %
                    <DecimalInput
                      min="0"
                      max="100"
                      value={draft.budgetShares?.[person] ?? ""}
                      onChange={(e) =>
                        change("budgetShares", {
                          ...draft.budgetShares,
                          [person]: Number(e.target.value),
                        })
                      }
                    />
                  </label>
                ))}
                <label>
                  Processing fee allocation
                  <select
                    value={draft.budgetFeePerson || ""}
                    onChange={(e) => change("budgetFeePerson", e.target.value)}
                  >
                    <option value="">Same shares as bill</option>
                    {people.map((person) => (
                      <option key={person}>{person}</option>
                    ))}
                  </select>
                </label>
                {bill.id && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      close();
                      repayments();
                    }}
                  >
                    Shared repayments
                  </Button>
                )}
              </div>
            )}
          </Disclosure>
          {confirmDelete && (
            <section
              aria-label="Confirm bill deletion"
              className="tw:mt-2 tw:grid tw:gap-2"
            >
              <p>
                Delete this bill schedule? Existing payment history is retained.
              </p>
              <div className="tw:flex tw:flex-wrap tw:gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setConfirmDelete(false)}
                >
                  Keep bill
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="tw:text-negative"
                  disabled={busy}
                  onClick={() => finish(remove)}
                >
                  Delete bill
                </Button>
              </div>
            </section>
          )}
          {error && (
            <p role="alert" className="tw:text-negative">
              {error}
            </p>
          )}
        </form>
        <div className="tw:flex tw:flex-wrap tw:justify-between tw:gap-2">
          {bill.id && !confirmDelete && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => setConfirmDelete(true)}
            >
              Delete bill
            </Button>
          )}
          <Button form="pulse-bill-form" type="submit" disabled={busy}>
            {bill.id ? "Save bill" : "Add bill"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
