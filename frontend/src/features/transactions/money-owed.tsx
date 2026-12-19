import { ArrowRight } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  CategorySelect,
  type FinancialCategory,
} from "../../components/financial/category-select";
import {
  CurrencyInput,
  cadAmount,
} from "../../components/financial/currency-input";
import { Disclosure } from "../../components/financial/display";
import { FinancialDate } from "../../components/financial/financial-date";
import {
  CategoryGlyph,
  FinancialAvatar,
} from "../../components/financial/financial-identity";
import { dateText, money, today } from "../../components/financial/format";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";
import { FieldSelect } from "../../components/ui/select";

type Offset = {
  id: string;
  otherClaimId: string;
  amount: number;
  reason: string;
  status:
    | "pending"
    | "confirmed"
    | "declined"
    | "withdrawn"
    | "reversal-pending"
    | "reversed";
  reversalRequestedBy?: string;
  proposedBy: string;
  decidedBy?: string;
};
type OffsetDecision =
  | "confirm"
  | "decline"
  | "withdraw"
  | "request-reversal"
  | "reverse"
  | "decline-reversal"
  | "withdraw-reversal";
type Claim = {
  id: string;
  transactionId?: string;
  billId?: string;
  asserted?: boolean;
  transferDate?: string;
  merchant: string;
  creditor: string;
  debtor: string;
  category?: string;
  tags?: string;
  source?: string;
  date: string;
  amount: number;
  originalAmount?: number;
  outstanding: number;
  offsets?: Offset[];
  allocations: {
    id: string;
    transactionId?: string;
    amount: number;
    date?: string;
    at?: string;
    source?: string;
  }[];
  adjustments?: {
    id: string;
    amount: number;
    kind: string;
    reason: string;
    actor: string;
    date: string;
  }[];
};
type Actions = {
  refresh: () => Promise<Claim[]>;
  record: (expense: {
    creditor: string;
    debtor: string;
    date: string;
    merchant: string;
    category: string;
    tags: string[];
    originalAmount: number;
    amount: number;
  }) => Promise<void>;
  adjust: (
    id: string,
    adjustment: { amount: number; kind: string; reason: string },
  ) => Promise<void>;
  proposeOffset: (
    id: string,
    proposal: { otherClaimId: string; amount: number; reason: string },
  ) => Promise<void>;
  decideOffset: (
    id: string,
    offset: string,
    decision: OffsetDecision,
  ) => Promise<void>;
  incoming: (creditor: string) => Promise<{ label: string; value: string }[]>;
  settle: (
    id: string,
    payment: { transactionId: string; amount: number },
  ) => Promise<void>;
  unlink: (id: string, allocation: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
};
type Options = {
  claims: Claim[];
  user: string;
  people: { value: string; label: string }[];
  categories: FinancialCategory[];
  actions: Actions;
};
type Operation =
  | { type: "add" }
  | {
      type: "adjust" | "settle" | "remove" | "unlink";
      claim: Claim;
      allocation?: string;
    }
  | { type: "propose-offset"; claim: Claim }
  | { type: "review-offset"; claim: Claim; offset: Offset };

function MoneyOwed({
  claims: initial,
  user,
  people,
  categories,
  actions,
}: Options) {
  const filterStatusId = useId();
  const originalAmountId = useId();
  const amountId = useId();
  const [claims, setClaims] = useState(initial);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [filters, setFilters] = useState({
    person: "",
    category: "",
    from: "",
    to: "",
    bills: false,
  });
  const [operation, setOperation] = useState<Operation>();
  const [party, setParty] = useState("");
  const [date, setDate] = useState(today());
  const [category, setCategory] = useState("");
  const [amount, setAmount] = useState("");
  const [originalAmount, setOriginalAmount] = useState("");
  const [kind, setKind] = useState("waiver");
  const [payment, setPayment] = useState("");
  const [otherClaimId, setOtherClaimId] = useState("");
  const [payments, setPayments] = useState<{ value: string; label: string }[]>(
    [],
  );
  const [loadingPayments, setLoadingPayments] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState("");
  const categoryByName = new Map(
    categories.map((category) => [category.name, category]),
  );
  const active = claims
    .filter((claim) => {
      const matches =
        `${claim.merchant} ${claim.creditor} ${claim.debtor} ${claim.category || ""} ${claim.tags || ""} ${claim.date}`
          .toLowerCase()
          .includes(search.trim().toLowerCase());
      return (
        matches &&
        (!filters.person ||
          claim.creditor === filters.person ||
          claim.debtor === filters.person) &&
        (!filters.category || claim.category === filters.category) &&
        (!filters.from || claim.date >= filters.from) &&
        (!filters.to || claim.date <= filters.to) &&
        (!filters.bills || !!claim.billId) &&
        (status === "all" ||
          (status === "open" ? claim.outstanding > 0 : claim.outstanding === 0))
      );
    })
    .sort((a, b) => b.date.localeCompare(a.date));
  const net = new Map<string, number>();
  for (const claim of active) {
    if (claim.billId && claim.date > today()) continue;
    const parties = [claim.debtor, claim.creditor].sort();
    const key = JSON.stringify(parties);
    const sign = parties[0] === claim.debtor ? 1 : -1;
    net.set(
      key,
      (net.get(key) || 0) + sign * Math.round(claim.outstanding * 100),
    );
  }
  const opposite = (claim: Claim) =>
    claims.filter(
      (candidate) =>
        (!candidate.billId || candidate.date <= today()) &&
        !candidate.asserted &&
        candidate.outstanding > 0 &&
        candidate.creditor === claim.debtor &&
        candidate.debtor === claim.creditor,
    );
  function open(next: Operation) {
    setOperation(next);
    setError("");
    setSuccess("");
    setAmount(next.type === "add" ? "" : next.claim.outstanding.toFixed(2));
    setPayment("");
    setOtherClaimId("");
    setPayments([]);
    if (next.type !== "settle") return;
    setLoadingPayments(true);
    actions
      .incoming(next.claim.creditor)
      .then(setPayments)
      .catch((error: Error) => setError(error.message))
      .finally(() => setLoadingPayments(false));
  }
  async function saveDecision(
    claim: Claim,
    offset: Offset,
    decision: OffsetDecision,
  ) {
    setBusy(true);
    setError("");
    try {
      await actions.decideOffset(claim.id, offset.id, decision);
      setClaims(await actions.refresh());
      setOperation(undefined);
      setSuccess(
        decision === "confirm"
          ? "Both obligations were offset. Recorded cash is unchanged."
          : decision === "request-reversal"
            ? "Reversal requested. Balances change after the other creditor confirms."
            : decision === "reverse"
              ? "Offset reversed. Both balances were restored without changing recorded cash."
              : "Offset request closed.",
      );
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!operation || operation.type === "review-offset") return;
    setBusy(true);
    setError("");
    const fields = new FormData(event.currentTarget);
    try {
      if (operation.type === "add") {
        await actions.record({
          creditor: user,
          debtor: party,
          date,
          category,
          merchant: String(fields.get("description")),
          tags: String(fields.get("tags")).split(","),
          originalAmount: cadAmount(originalAmount),
          amount: cadAmount(amount),
        });
      } else if (operation.type === "adjust") {
        await actions.adjust(operation.claim.id, {
          amount: cadAmount(amount),
          kind,
          reason: String(fields.get("reason")),
        });
      } else if (operation.type === "propose-offset") {
        await actions.proposeOffset(operation.claim.id, {
          otherClaimId,
          amount: cadAmount(amount),
          reason: String(fields.get("reason")),
        });
      } else if (operation.type === "settle") {
        await actions.settle(operation.claim.id, {
          transactionId: payment,
          amount: cadAmount(amount),
        });
      } else if (operation.type === "unlink" && operation.allocation) {
        await actions.unlink(operation.claim.id, operation.allocation);
      } else {
        await actions.remove(operation.claim.id);
      }
      setOperation(undefined);
      setSuccess("Money owed updated.");
      setClaims(await actions.refresh());
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const title =
    operation &&
    {
      add: "Record outside expense",
      adjust: "Record credit or waiver",
      "propose-offset": "Propose an offset",
      "review-offset": "Review offset request",
      settle: "Link repayment",
      remove: "Stop tracking obligation",
      unlink: "Unlink repayment",
    }[operation.type];
  return (
    <section
      className="pulse-dashboard-ui tw:grid tw:gap-3"
      aria-labelledby="money-owed-heading"
    >
      <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2">
        <h2 id="money-owed-heading" className="pulse-heading">
          Money owed
        </h2>
        <Button variant="outline" onClick={() => open({ type: "add" })}>
          Record outside expense
        </Button>
      </div>
      <div className="pulse-financial-fields">
        <label>
          Search expenses, people or tags
          <input
            className="pulse-field"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.currentTarget.value)}
          />
        </label>
        <div className="pulse-financial-field">
          <label htmlFor={filterStatusId}>Obligation status</label>
          <FieldSelect
            id={filterStatusId}
            value={status}
            options={[
              { value: "all", label: "All statuses" },
              { value: "open", label: "Outstanding" },
              { value: "closed", label: "Closed" },
            ]}
            onChange={setStatus}
          />
        </div>
      </div>
      <Disclosure label="Filter obligations">
        <div className="pulse-financial-fields">
          <FieldSelect
            label="Person"
            value={filters.person}
            options={[{ value: "", label: "All people" }, ...people]}
            onChange={(person) => setFilters({ ...filters, person })}
          />
          <FieldSelect
            label="Category"
            value={filters.category}
            options={[
              { value: "", label: "All categories" },
              ...[
                ...new Set(
                  claims.flatMap((claim) =>
                    claim.category ? [claim.category] : [],
                  ),
                ),
              ]
                .sort()
                .map((name) => ({ value: name, label: name })),
            ]}
            onChange={(category) => setFilters({ ...filters, category })}
          />
          <FinancialDate
            label="From date"
            value={filters.from}
            onChange={(from) => setFilters({ ...filters, from })}
          />
          <FinancialDate
            label="Through date"
            value={filters.to}
            onChange={(to) => setFilters({ ...filters, to })}
          />
          <label className="tw:flex tw:items-center tw:gap-2">
            <input
              type="checkbox"
              checked={filters.bills}
              onChange={(event) =>
                setFilters({ ...filters, bills: event.currentTarget.checked })
              }
            />{" "}
            Dated Bills only
          </label>
        </div>
      </Disclosure>
      <ul
        className="tw:mx-0 tw:list-none tw:p-0"
        aria-label="Net balances for matching obligations"
      >
        {[...net]
          .filter(([, value]) => value)
          .map(([key, value]) => {
            const [first, second] = JSON.parse(key) as [string, string];
            return (
              <li key={key}>
                {value > 0 ? first : second} owes {value > 0 ? second : first}{" "}
                <strong className="pulse-money">
                  {money(Math.abs(value) / 100)}
                </strong>
              </li>
            );
          })}
      </ul>
      <ul className="tw:m-0 tw:list-none tw:divide-y tw:divide-line tw:p-0">
        {active.map((claim) => (
          <li key={claim.id} className="tw:py-2">
            <div className="tw:flex tw:items-baseline tw:justify-between tw:gap-3">
              <strong className="tw:inline-flex tw:min-w-0 tw:items-center tw:gap-2 tw:wrap-anywhere">
                <CategoryGlyph {...categoryByName.get(claim.category ?? "")} />
                {claim.merchant}
              </strong>
              <strong className="pulse-money">
                {money(claim.outstanding)} remaining
              </strong>
            </div>
            <div className="tw:mt-1 tw:flex tw:flex-wrap tw:items-center tw:gap-2 tw:text-sm tw:text-subtle">
              <FinancialAvatar owner name={claim.debtor} />
              <span>{claim.debtor}</span>
              <ArrowRight size={14} aria-hidden />
              <FinancialAvatar owner name={claim.creditor} />
              <span>{claim.creditor}</span>
              <span>· {dateText(claim.date)}</span>
              {claim.category && <span>· {claim.category}</span>}
              {claim.transferDate && claim.outstanding > 0 && (
                <a className="pulse-context-link" href="/recurring">
                  Transfer {dateText(claim.transferDate)}
                </a>
              )}
              <Badge
                tone={
                  claim.outstanding === 0
                    ? "success"
                    : claim.outstanding < claim.amount
                      ? "warning"
                      : "neutral"
                }
              >
                {claim.outstanding === 0
                  ? "Settled"
                  : claim.outstanding < claim.amount
                    ? "Partially settled"
                    : "Outstanding"}
              </Badge>
            </div>
            <Disclosure label={`Details for ${claim.merchant}`}>
              {claim.billId && (
                <p>
                  Bill due {dateText(claim.date)} ·{" "}
                  <a className="pulse-context-link" href="/recurring">
                    View Bills
                  </a>
                  {claim.asserted && " · Marked paid, awaiting bank activity"}
                </p>
              )}
              <p>
                {claim.originalAmount !== undefined &&
                  `${money(claim.originalAmount)} original expense · `}
                {money(claim.amount)} shared
                {claim.source === "outside-account" &&
                  " · Outside tracked accounts"}
              </p>
              {claim.tags && <p>{claim.tags}</p>}
              {claim.transactionId && (
                <a
                  className="pulse-context-link"
                  href={`/transactions/${encodeURIComponent(claim.transactionId)}`}
                >
                  View original expense
                </a>
              )}
              {!!claim.allocations.length && (
                <ul>
                  {claim.allocations.map((row) => (
                    <li
                      key={row.id}
                      className="tw:flex tw:flex-wrap tw:items-center tw:gap-2"
                    >
                      {money(row.amount)} received or paid
                      {(row.date || row.at) &&
                        ` · ${dateText((row.date || row.at || "").slice(0, 10))}`}
                      {row.transactionId && (
                        <a
                          className="pulse-context-link"
                          href={`/transactions/${encodeURIComponent(row.transactionId)}`}
                        >
                          {row.source === "split-settlement"
                            ? "Open linked split"
                            : "View payment"}
                        </a>
                      )}
                      {row.transactionId &&
                        row.source !== "split-settlement" && (
                          <Button
                            variant="ghost"
                            size="compact"
                            onClick={() =>
                              open({
                                type: "unlink",
                                claim,
                                allocation: row.id,
                              })
                            }
                          >
                            Unlink
                          </Button>
                        )}
                    </li>
                  ))}
                </ul>
              )}
              {!!claim.adjustments?.length && (
                <ul>
                  {claim.adjustments.map((row) => (
                    <li key={row.id}>
                      {money(row.amount)} · {row.kind} · {row.reason} ·{" "}
                      {row.actor} · {dateText(row.date)}
                    </li>
                  ))}
                </ul>
              )}
              {!!claim.offsets?.length && (
                <ul>
                  {claim.offsets.map((offset) => (
                    <li
                      key={offset.id}
                      className="tw:flex tw:flex-wrap tw:items-center tw:gap-2"
                    >
                      <span>
                        {money(offset.amount)} offset ·{" "}
                        {offset.status === "pending"
                          ? "Awaiting the other creditor"
                          : offset.status === "reversal-pending"
                            ? "Reversal awaiting the other creditor"
                            : offset.status}{" "}
                        · {offset.proposedBy}
                      </span>
                      {["pending", "confirmed", "reversal-pending"].includes(
                        offset.status,
                      ) &&
                        [claim.creditor, claim.debtor].includes(user) && (
                          <Button
                            variant="outline"
                            size="compact"
                            onClick={() =>
                              open({ type: "review-offset", claim, offset })
                            }
                          >
                            {offset.status === "confirmed"
                              ? "Review reversal"
                              : "Review offset"}
                          </Button>
                        )}
                    </li>
                  ))}
                </ul>
              )}
              <div className="tw:flex tw:flex-wrap tw:gap-2">
                {!claim.billId && claim.outstanding > 0 && (
                  <Button
                    variant="outline"
                    onClick={() => open({ type: "settle", claim })}
                  >
                    Link repayment
                  </Button>
                )}
                {!claim.billId &&
                  claim.outstanding > 0 &&
                  user === claim.creditor && (
                    <Button
                      variant="outline"
                      onClick={() => open({ type: "adjust", claim })}
                    >
                      Credit or waiver
                    </Button>
                  )}
                {(!claim.billId || claim.date <= today()) &&
                  !claim.asserted &&
                  claim.outstanding > 0 &&
                  user === claim.creditor &&
                  opposite(claim).length > 0 && (
                    <Button
                      variant="outline"
                      onClick={() => open({ type: "propose-offset", claim })}
                    >
                      Offset an obligation
                    </Button>
                  )}
                {!claim.billId &&
                  !claim.allocations.length &&
                  !claim.adjustments?.length &&
                  !claim.offsets?.some(({ status }) => status === "pending") &&
                  (claim.transactionId || user === claim.creditor) && (
                    <Button
                      variant="ghost"
                      onClick={() => open({ type: "remove", claim })}
                    >
                      Stop tracking
                    </Button>
                  )}
              </div>
            </Disclosure>
          </li>
        ))}
      </ul>
      {!active.length && <p>No matching obligations.</p>}
      {success && <p role="status">{success}</p>}
      {error && !operation && <p role="alert">{error}</p>}
      {!!operation && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) setOperation(undefined);
          }}
        >
          <DialogContent>
            <DialogTitle className="pulse-heading">{title}</DialogTitle>
            <DialogDescription>
              {operation.type === "add"
                ? "Record an obligation for an expense you paid outside tracked accounts."
                : operation.claim.merchant}
            </DialogDescription>
            {operation.type === "review-offset" ? (
              <div className="pulse-financial-form">
                <p>
                  {money(operation.offset.amount)} against{" "}
                  {claims.find(({ id }) => id === operation.offset.otherClaimId)
                    ?.merchant ?? "the reciprocal obligation"}
                  .
                </p>
                <p>{operation.offset.reason}</p>
                <p>
                  {operation.offset.status === "pending"
                    ? "Confirming reduces both balances by the same amount. No bank transaction is created."
                    : "Both creditors must approve a reversal. Confirming restores the same amount to both obligations."}
                </p>
                {error && <p role="alert">{error}</p>}
                <div className="tw:flex tw:flex-wrap tw:gap-2">
                  {operation.offset.status === "confirmed" ? (
                    <Button
                      disabled={busy}
                      onClick={() =>
                        void saveDecision(
                          operation.claim,
                          operation.offset,
                          "request-reversal",
                        )
                      }
                    >
                      Request reversal
                    </Button>
                  ) : operation.offset.status === "reversal-pending" ? (
                    user === operation.offset.reversalRequestedBy ? (
                      <Button
                        disabled={busy}
                        onClick={() =>
                          void saveDecision(
                            operation.claim,
                            operation.offset,
                            "withdraw-reversal",
                          )
                        }
                      >
                        Withdraw reversal request
                      </Button>
                    ) : (
                      <>
                        <Button
                          disabled={busy}
                          onClick={() =>
                            void saveDecision(
                              operation.claim,
                              operation.offset,
                              "reverse",
                            )
                          }
                        >
                          Confirm reversal
                        </Button>
                        <Button
                          disabled={busy}
                          variant="outline"
                          onClick={() =>
                            void saveDecision(
                              operation.claim,
                              operation.offset,
                              "decline-reversal",
                            )
                          }
                        >
                          Decline reversal
                        </Button>
                      </>
                    )
                  ) : user === operation.offset.proposedBy ? (
                    <Button
                      disabled={busy}
                      onClick={() =>
                        void saveDecision(
                          operation.claim,
                          operation.offset,
                          "withdraw",
                        )
                      }
                    >
                      Withdraw request
                    </Button>
                  ) : (
                    <>
                      <Button
                        disabled={busy}
                        onClick={() =>
                          void saveDecision(
                            operation.claim,
                            operation.offset,
                            "confirm",
                          )
                        }
                      >
                        Confirm offset
                      </Button>
                      <Button
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          void saveDecision(
                            operation.claim,
                            operation.offset,
                            "decline",
                          )
                        }
                      >
                        Decline offset
                      </Button>
                    </>
                  )}
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onClick={() => setOperation(undefined)}
                  >
                    Close review
                  </Button>
                </div>
              </div>
            ) : (
              <form className="pulse-financial-form" onSubmit={submit}>
                {operation.type === "add" && (
                  <div className="pulse-financial-fields">
                    <label>
                      Description
                      <input name="description" required maxLength={200} />
                    </label>
                    <FinancialDate
                      label="Expense date"
                      value={date}
                      onChange={setDate}
                      required
                    />
                    <CategorySelect
                      label="Category"
                      value={category}
                      onChange={setCategory}
                      categories={categories}
                    />
                    <FieldSelect
                      label="Person who owes you"
                      value={party}
                      onChange={setParty}
                      options={people.filter(({ value }) => value !== user)}
                    />
                    <label htmlFor={originalAmountId}>
                      Original expense amount
                      <CurrencyInput
                        id={originalAmountId}
                        value={originalAmount}
                        onChange={setOriginalAmount}
                      />
                    </label>
                    <label>
                      Tags (comma separated)
                      <input name="tags" />
                    </label>
                  </div>
                )}
                {operation.type === "adjust" && (
                  <>
                    <FieldSelect
                      label="Adjustment"
                      value={kind}
                      onChange={setKind}
                      options={[
                        { value: "waiver", label: "Waiver" },
                        { value: "credit", label: "Credit" },
                      ]}
                    />
                    <label>
                      Reason
                      <input name="reason" required maxLength={500} />
                    </label>
                  </>
                )}
                {operation.type === "propose-offset" && (
                  <>
                    <p>
                      {operation.claim.debtor} must confirm the offset before
                      either balance changes.
                    </p>
                    <FieldSelect
                      label="Reciprocal obligation"
                      value={otherClaimId}
                      onChange={(id) => {
                        setOtherClaimId(id);
                        const other = claims.find((claim) => claim.id === id);
                        if (other)
                          setAmount(
                            Math.min(
                              other.outstanding,
                              operation.claim.outstanding,
                            ).toFixed(2),
                          );
                      }}
                      options={opposite(operation.claim).map((claim) => ({
                        value: claim.id,
                        label: `${claim.merchant} · ${money(claim.outstanding)}`,
                      }))}
                    />
                    <label>
                      Reason
                      <input name="reason" required maxLength={500} />
                    </label>
                  </>
                )}
                {operation.type === "settle" && (
                  <FieldSelect
                    label="Incoming payment"
                    value={payment}
                    options={payments}
                    onChange={setPayment}
                    disabled={loadingPayments}
                  />
                )}
                {["add", "adjust", "settle", "propose-offset"].includes(
                  operation.type,
                ) && (
                  <label htmlFor={amountId}>
                    {operation.type === "add"
                      ? "Amount owed"
                      : "Amount to apply"}
                    <CurrencyInput
                      id={amountId}
                      value={amount}
                      onChange={setAmount}
                    />
                  </label>
                )}
                {error && <p role="alert">{error}</p>}
                <div className="tw:flex tw:gap-2">
                  <Button
                    type="submit"
                    disabled={
                      busy ||
                      (operation.type === "settle" && !payment) ||
                      (operation.type === "propose-offset" && !otherClaimId) ||
                      (operation.type === "add" && (!category || !party))
                    }
                  >
                    {title}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => setOperation(undefined)}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            )}
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}

export function mountMoneyOwed(element: HTMLElement, options: Options) {
  const root = createRoot(element);
  root.render(<MoneyOwed {...options} />);
  return () => root.unmount();
}
