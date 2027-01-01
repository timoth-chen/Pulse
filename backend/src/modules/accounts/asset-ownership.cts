/** Recorded asset identity and allocation are independent of cash payment allocation. */
type Shares = Record<string, number>;
type RecordIdentity = {
  id?: string;
  person?: string;
  owners?: string[];
  ownershipShares?: Shares | null;
  reportingShares?: Shares | null;
};
type RecordFields = RecordIdentity & Record<string, unknown>;
type AssetDb = {
  users: { name: string }[];
  accounts: RecordFields[];
  loans: RecordFields[];
};
const { allocate } = require("../../../../shared/budget-share-cents.mjs") as {
  allocate(
    amount: number,
    shares: Shares,
    fallback: string,
  ): { person: string; amount: number }[];
};
const { ownerKey, ownerMatches } = require("../../app/owner-scope") as {
  ownerKey(value: string): string;
  ownerMatches(person: string | string[] | undefined, owner: string): boolean;
};
const validDate = (value: unknown): value is string =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;
const text = (value: unknown) =>
  typeof value === "string" && value.trim().length > 0 && value.length <= 250;
const amount = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("Enter valid asset or contract details.");
  return value as Record<string, unknown>;
}
function validateShares(db: AssetDb, value: unknown, legalOwners?: string[]) {
  if (value == null) return;
  const entries = Object.entries(object(value));
  if (!entries.length) return;
  let total = 0;
  for (const [person, percentage] of entries) {
    if (
      !db.users.some((user) => user.name === person) ||
      (legalOwners && !legalOwners.includes(person)) ||
      typeof percentage !== "number" ||
      !Number.isFinite(percentage) ||
      percentage <= 0 ||
      percentage > 100 ||
      Math.abs(percentage * 100 - Math.round(percentage * 100)) > 0.00001
    )
      throw Error(
        "Choose household participants and positive reporting percentages with up to two decimals.",
      );
    total += Math.round(percentage * 100);
  }
  if (total !== 10000 || (legalOwners && legalOwners.length !== entries.length))
    throw Error(
      "Reporting percentages must include all selected asset owners and add up to 100%.",
    );
}
function validateAccount(db: AssetDb, account: RecordFields) {
  if (account.assetDetails != null) {
    const details = object(account.assetDetails);
    if (
      account.type !== "other" ||
      !["vehicle", "property"].includes(String(details.kind)) ||
      !text(details.identity) ||
      (details.odometerKm != null &&
        (details.kind !== "vehicle" ||
          !Number.isInteger(details.odometerKm) ||
          Number(details.odometerKm) < 0 ||
          Number(details.odometerKm) > 2000000)) ||
      (details.odometerDate != null && !validDate(details.odometerDate)) ||
      (details.personalUseEnds != null &&
        !validDate(details.personalUseEnds)) ||
      (details.replacement != null && !text(details.replacement)) ||
      (details.odometerEstimated != null &&
        typeof details.odometerEstimated !== "boolean") ||
      (details.vin != null &&
        (details.kind !== "vehicle" ||
          !/^[A-HJ-NPR-Z0-9]{17}$/.test(String(details.vin)))) ||
      !amount(Number(account.balance)) ||
      (details.purchaseDate &&
        (!validDate(details.purchaseDate) ||
          details.purchaseDate >
            new Intl.DateTimeFormat("en-CA", {
              timeZone: "America/Toronto",
            }).format(new Date()))) ||
      (details.purchasePrice != null && !amount(details.purchasePrice)) ||
      (details.propertyType && !text(details.propertyType)) ||
      (details.valuationEvidence && !text(details.valuationEvidence))
    )
      throw Error(
        "Check the asset identity, purchase date, price and valuation evidence.",
      );
  }
  if (
    Object.keys(account.ownershipShares || {}).length &&
    account.type !== "other"
  )
    throw Error("Explicit ownership shares are available for owned assets.");
  validateShares(
    db,
    account.ownershipShares,
    account.owners?.length ? account.owners : [account.person || ""],
  );
  if (
    account.id &&
    account.type !== "other" &&
    db.loans.some((loan) => loan.assetAccountId === account.id)
  )
    throw Error("Unlink financing before changing this asset’s account type.");
}
function validateLoan(db: AssetDb, loan: RecordFields) {
  if (
    loan.owners !== undefined &&
    (!Array.isArray(loan.owners) ||
      new Set(loan.owners).size !== loan.owners.length ||
      loan.owners.some((name) => !db.users.some((user) => user.name === name)))
  )
    throw Error("Choose contractual borrowers from household profiles.");
  validateShares(db, loan.reportingShares);
  if (
    loan.assetAccountId &&
    !db.accounts.some(
      (account) =>
        account.id === loan.assetAccountId &&
        account.type === "other" &&
        !account.archived,
    )
  )
    throw Error("Choose an existing owned asset for this financing.");
  if (loan.renewalDate && !validDate(loan.renewalDate))
    throw Error("Enter a valid mortgage renewal date.");
  for (const field of ["amortizationMonths", "mortgageTermMonths"]) {
    const value = loan[field];
    if (
      value != null &&
      (!amount(value) || !Number.isInteger(value) || value <= 0)
    )
      throw Error("Enter positive whole months for mortgage terms.");
  }
}
function validateLease(db: AssetDb, bill: RecordFields) {
  if (bill.lease == null) return;
  const lease = object(bill.lease);
  if (
    !text(lease.provider) ||
    !text(lease.identity) ||
    !validDate(bill.startDate) ||
    !validDate(bill.endDate) ||
    bill.startDate > bill.endDate ||
    bill.linkedLoanId ||
    bill.direction === "incoming" ||
    bill.frequency === "one-time" ||
    (lease.buyoutAmount != null && !amount(lease.buyoutAmount))
  )
    throw Error(
      "Enter a lease provider, identity, recurring outgoing schedule and contract dates. A lease cannot also be a loan payment.",
    );
  if (
    !Array.isArray(lease.lessees) ||
    !lease.lessees.length ||
    new Set(lease.lessees).size !== lease.lessees.length ||
    lease.lessees.some((name) => !db.users.some((user) => user.name === name))
  )
    throw Error("Choose the contractual lessees from household profiles.");
}
function shares(record: RecordIdentity): Shares | undefined {
  const value = record.ownershipShares || record.reportingShares;
  return value && Object.keys(value).length ? value : undefined;
}
function reportingMatch(record: RecordIdentity, owner: string): boolean {
  const allocation = shares(record);
  return ownerMatches(
    allocation
      ? Object.keys(allocation)
      : record.owners?.length
        ? record.owners
        : record.person,
    owner,
  );
}
function reportingCents(
  record: RecordIdentity,
  balanceCents: number,
  owner: string,
): number {
  const allocation = shares(record);
  if (!allocation || !owner || ownerKey(owner) === "__joint__")
    return balanceCents;
  return Math.round(
    (allocate(balanceCents / 100, allocation, "").find(
      (part) => ownerKey(part.person) === ownerKey(owner),
    )?.amount || 0) * 100,
  );
}
function observationIdentity(record: RecordIdentity) {
  return {
    person: record.person || "",
    owners: record.owners?.slice(),
    ownershipShares: record.ownershipShares
      ? { ...record.ownershipShares }
      : undefined,
    reportingShares: record.reportingShares
      ? { ...record.reportingShares }
      : undefined,
  };
}
function identityAt(
  history: (RecordIdentity & {
    key: string;
    at: string;
    source?: string;
    deleted?: boolean;
  })[],
  record: RecordIdentity,
  key: string,
  at: string,
) {
  const observation = history
    .filter(
      (point) =>
        point.key === key &&
        !point.deleted &&
        point.source !== "loan-payment-ledger" &&
        point.at <= at,
    )
    .sort((left, right) => right.at.localeCompare(left.at))[0];
  // An allocation configured after the valuation or payment cannot establish its historic ownership.
  return observationIdentity(
    observation || { person: record.person, owners: record.owners },
  );
}
function assetPosition(db: AssetDb, account: RecordFields, owner: string) {
  const recordedCents = Math.round(Number(account.balance) * 100);
  const linked = db.loans.filter((loan) => loan.assetAccountId === account.id);
  const loans = linked
    .filter((loan) => reportingMatch(loan, owner))
    .map((loan) => ({
      id: loan.id,
      name: loan.name,
      recordedBalance: Number(loan.balance),
      reportingBalance:
        reportingCents(loan, Math.round(Number(loan.balance) * 100), owner) /
        100,
    }));
  const attributed = reportingCents(account, recordedCents, owner);
  const outstanding = loans.reduce(
    (sum, loan) => sum + Math.round(loan.reportingBalance * 100),
    0,
  );
  return {
    recordedBalance: recordedCents / 100,
    reportingBalance: attributed / 100,
    outstanding: outstanding / 100,
    equity: (attributed - outstanding) / 100,
    valuationDate: account.balanceAsOf || null,
    valuationEvidence:
      account.assetDetails && typeof account.assetDetails === "object"
        ? (account.assetDetails as Record<string, unknown>).valuationEvidence ||
          null
        : null,
    loans,
  };
}
function validatePurchasePlan(goal: RecordFields) {
  if (goal.purchasePlan == null) return;
  const plan = object(goal.purchasePlan);
  if (
    !["vehicle", "property"].includes(String(plan.kind)) ||
    !amount(plan.expectedPrice) ||
    plan.expectedPrice < Number(goal.targetAmount) ||
    !validDate(goal.targetDate)
  )
    throw Error(
      "Choose a purchase type, planned date and expected price at least equal to the down payment.",
    );
  if (plan.apr != null && (!amount(plan.apr) || plan.apr > 100))
    throw Error("Enter a valid annual interest rate.");
  if (
    plan.termMonths != null &&
    (!amount(plan.termMonths) ||
      !Number.isInteger(plan.termMonths) ||
      plan.termMonths <= 0)
  )
    throw Error("Enter a positive financing term in whole months.");
  if (plan.monthlyPayment != null && !amount(plan.monthlyPayment))
    throw Error("Enter a nonnegative estimated monthly payment.");
}
module.exports = {
  validatePurchasePlan,
  assetPosition,
  identityAt,
  validateAccount,
  validateLoan,
  validateLease,
  reportingMatch,
  reportingCents,
  observationIdentity,
};
