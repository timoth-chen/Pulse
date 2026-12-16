import { Popover } from "@base-ui/react/popover";
import { ArrowDownLeft, ArrowUpRight, Check, Ellipsis } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import type { FinancialCategory } from "../../components/ui/category-select";
import { financialColour } from "../../components/ui/financial-colour";
import {
  AccountLabel,
  CategoryGlyph,
} from "../../components/ui/financial-identity";
import {
  dateText,
  money,
  signedMoney,
  today,
} from "../dashboard/reporting/format";
import { Disclosure, LedgerRow } from "../dashboard/widgets/widget-ui";
import { type AmountScope, OccurrenceAmount } from "./occurrence-amount";
import { BillPriorityBadge } from "./priority-badge";
import type { Account, AgendaRow, Bill } from "./types";

export type RowActions = {
  edit: (bill: Bill) => void;
  pay: (bill: Bill, row: AgendaRow) => void;
  saveAmount: (
    id: string,
    dueDate: string,
    amount: number,
    applyTo: AmountScope,
  ) => Promise<void>;
};

type BillListProps = {
  title: string;
  rows: AgendaRow[];
  accounts: Account[];
  bills: Bill[];
  categories: FinancialCategory[];
  actions: RowActions;
  collapsed?: boolean;
  canPay?: boolean;
  confirmStatement?: (row: AgendaRow) => Promise<void>;
  checking?: string;
  statementTarget?: (row: AgendaRow) => Ref<HTMLButtonElement> | undefined;
};

const examples = [
  [/\brent\b/i, "Rent"],
  [/\b(?:utilit\w+|electric\w*|hydro|carma|water)\b/i, "Utilities"],
  [/\b(?:internet|wi-fi|broadband)\b/i, "Internet & Streaming"],
  [/\b(?:phone|mobile plan)\b/i, "Phone"],
  [/\b(?:furniture|cozey)\b/i, "Furniture & Housewares"],
  [/\bstudent\b/i, "Student Loans"],
  [/\b(?:financing|loan)\b/i, "Loan Repayment"],
  [/\bparking\b/i, "Parking & Tolls"],
  [/\bsubscription\b/i, "Subscriptions"],
] as const;

function billIdentity(
  row: AgendaRow,
  category: string | undefined,
  catalogue: Map<string, FinancialCategory>,
) {
  if (category) return catalogue.get(category);
  if (row.type === "credit-card" || row.paymentType === "credit-card") {
    return (
      catalogue.get("Credit Card Payment") ?? {
        iconName: "CreditCard",
        identityColor: financialColour("card"),
      }
    );
  }
  const suggested = examples.find(([matches]) => matches.test(row.name));
  if (suggested) return catalogue.get(suggested[1]);
  return row.type === "loan" ? catalogue.get("Loan Repayment") : undefined;
}

export function BillList({
  title,
  rows,
  accounts,
  bills,
  categories,
  actions,
  collapsed,
  canPay,
  confirmStatement,
  checking,
  statementTarget,
}: BillListProps) {
  const catalogue = new Map(
    categories.map((category) => [category.name, category]),
  );
  const schedules = new Map(bills.map((bill) => [bill.id, bill]));
  const funding = new Map(accounts.map((account) => [account.id, account]));
  const now = today();
  const contents = rows.length ? (
    <ul>
      {rows.map((row) => {
        const bill = schedules.get(row.billId || row.id);
        const account = funding.get(
          row.accountId || bill?.payFromAccountId || "",
        );
        const status =
          row.type === "paid" &&
          !row.transactionId &&
          (row.manualConfirmation || row.billId)
            ? "Awaiting bank match"
            : row.settlementStatus === "partial"
              ? "Partially paid"
              : row.status === "unconfirmed"
                ? "Needs confirmation"
                : row.type === "paid"
                  ? "Paid"
                  : row.amountConfirmed
                    ? "Confirmed amount"
                    : row.estimate
                      ? "Estimate"
                      : row.status === "upcoming" || row.status === "active"
                        ? ""
                        : row.status;
        const date = row.date || row.dueDate || bill?.nextDueDate;
        const due = row.dueDate || date;
        const incoming = (row.direction || bill?.direction) === "incoming";
        const DirectionIcon = incoming ? ArrowDownLeft : ArrowUpRight;
        const timing =
          row.timing === "early"
            ? "Paid early"
            : row.timing === "late"
              ? "Paid late"
              : "";
        const detail = [
          date && dateText(date),
          timing,
          account?.name || bill?.lastChargeAccount,
          row.type === "credit-card" && "Settled from posted card payments",
          row.statement?.needsReview &&
            `Statement ${dateText(row.statement.date)}`,
          row.type !== "paid" &&
            row.settlementStatus === "partial" &&
            `${money(row.settled ?? 0)} paid · ${money(row.amount)} outstanding`,
        ]
          .filter(Boolean)
          .join(" · ");
        const card = row.type === "credit-card";
        const loan = row.type === "loan";
        const past = row.priority?.state === "confirmation";
        const paymentAction = past ? "Confirm payment" : "Mark paid";
        const payable =
          bill &&
          canPay &&
          !card &&
          !loan &&
          row.type !== "paid" &&
          row.settlementStatus !== "partial" &&
          bill.status !== "cancelled" &&
          bill.status !== "paused";
        const canEditAmount =
          bill?.id &&
          due &&
          due >= now &&
          row.type === "bill" &&
          row.status === "upcoming" &&
          row.settlementStatus !== "partial";
        return (
          <LedgerRow
            key={`${row.id}/${date}/${row.type}`}
            name={row.name}
            detail={detail || "No due date"}
            icon={
              <CategoryGlyph
                {...billIdentity(
                  row,
                  row.category || bill?.category,
                  catalogue,
                )}
              />
            }
            value={signedMoney(incoming ? row.amount : -row.amount)}
            tone={incoming && row.type === "paid" ? row.amount : 0}
            valueDetail={
              <span className="tw:flex tw:flex-wrap tw:items-center tw:justify-end tw:gap-1">
                <span
                  role="img"
                  aria-label={incoming ? "Incoming" : "Outgoing"}
                >
                  <DirectionIcon size={13} aria-hidden />
                </span>
                {row.priority?.label ? (
                  <>
                    <BillPriorityBadge priority={row.priority} />
                    {row.settlementStatus === "partial" && (
                      <Badge tone="warning">Partially paid</Badge>
                    )}
                  </>
                ) : (
                  status && (
                    <Badge
                      tone={
                        row.status === "overdue" ||
                        row.status === "unconfirmed" ||
                        row.settlementStatus === "partial"
                          ? "warning"
                          : row.type === "paid" && row.transactionId
                            ? "success"
                            : "neutral"
                      }
                    >
                      {status}
                    </Badge>
                  )
                )}
              </span>
            }
            action={
              <div className="tw:ms-auto tw:flex tw:flex-wrap tw:items-center tw:justify-end tw:gap-1">
                {!canEditAmount &&
                  row.priority?.state === "statement" &&
                  row.statement?.needsReview &&
                  confirmStatement && (
                    <Button
                      ref={statementTarget?.(row)}
                      data-review-statement={row.id}
                      data-confirm-statement={row.id}
                      variant="outline"
                      size="compact"
                      disabled={checking === row.id}
                      onClick={() => void confirmStatement(row)}
                    >
                      Confirm amount checked
                    </Button>
                  )}
                {canEditAmount && (
                  <OccurrenceAmount
                    row={row}
                    focusTarget={statementTarget?.(row)}
                    checking={checking === row.id}
                    confirm={
                      row.statement?.needsReview && confirmStatement
                        ? () => confirmStatement(row)
                        : undefined
                    }
                    check={row.priority?.state === "statement"}
                    recurring={bill.frequency !== "one-time"}
                    save={(amount, applyTo) =>
                      actions.saveAmount(bill.id || "", due, amount, applyTo)
                    }
                  />
                )}
                {payable && (
                  <Button
                    variant={past ? "default" : "outline"}
                    size="compact"
                    aria-label={`${paymentAction} for ${row.name}`}
                    onClick={() => actions.pay(bill, row)}
                  >
                    <Check aria-hidden />
                    {paymentAction}
                  </Button>
                )}
                {row.transactionId ? (
                  <a
                    className="pulse-context-link tw:inline-flex tw:min-h-8 tw:items-center tw:max-sm:min-h-11"
                    href={`/transactions/${encodeURIComponent(row.transactionId)}`}
                    aria-label={`View matched payment for ${row.name}`}
                  >
                    View payment
                  </a>
                ) : (
                  (card || loan || row.settlementStatus === "partial") && (
                    <a
                      className="pulse-context-link tw:inline-flex tw:min-h-8 tw:items-center tw:max-sm:min-h-11"
                      href={
                        card
                          ? `/accounts/${encodeURIComponent(row.id)}`
                          : loan
                            ? `/accounts/loans/${encodeURIComponent(row.id)}`
                            : row.accountId
                              ? `/accounts/${encodeURIComponent(row.accountId)}`
                              : "/transactions"
                      }
                      aria-label={`${card ? "Review card payment" : "Review payments"} for ${row.name}`}
                    >
                      {card ? "Review card payment" : "Review payments"}
                    </a>
                  )
                )}
                {bill && (
                  <Popover.Root>
                    <Popover.Trigger
                      render={<Button variant="ghost" size="compact" />}
                      aria-label={`Details for ${row.name}`}
                      title="Bill details"
                    >
                      <Ellipsis aria-hidden />
                    </Popover.Trigger>
                    <Popover.Portal>
                      <Popover.Positioner
                        sideOffset={6}
                        align="end"
                        className="tw:z-[150]"
                      >
                        <Popover.Popup className="pulse-dashboard-ui pulse-panel tw:grid tw:w-72 tw:max-w-[calc(100vw-2rem)] tw:gap-2 tw:text-sm tw:shadow-xl">
                          <Popover.Title className="tw:m-0 tw:font-semibold">
                            {row.name}
                          </Popover.Title>
                          {account && (
                            <AccountLabel
                              name={account.name}
                              type={account.type}
                            />
                          )}
                          {row.dueDate && row.dueDate !== date && (
                            <span>Due {dateText(row.dueDate)}</span>
                          )}
                          {row.providerDueDate && (
                            <span>
                              Provider receives {dateText(row.providerDueDate)}
                            </span>
                          )}
                          {row.statementCloseDate && (
                            <span>
                              Statement closed{" "}
                              {dateText(row.statementCloseDate)}
                            </span>
                          )}
                          {row.statement && (
                            <span>
                              Statement {dateText(row.statement.date)}
                              {row.statement.needsReview
                                ? " · Review amount"
                                : row.statement.reviewed
                                  ? " · Checked"
                                  : ""}
                            </span>
                          )}
                          {!!row.offset && (
                            <span>
                              {money(row.offset)} settled through an offset
                            </span>
                          )}
                          {!!row.processingFee && (
                            <span>
                              Provider {money(row.baseAmount ?? 0)} · Fee{" "}
                              {money(row.processingFee)}
                            </span>
                          )}
                          {row.endDate && (
                            <span>Last charge {dateText(row.endDate)}</span>
                          )}
                          {row.note && (
                            <p className="tw:m-0 tw:wrap-anywhere">
                              {row.note}
                            </p>
                          )}
                          <div className="tw:flex tw:flex-wrap tw:gap-2">
                            {bill && (
                              <Popover.Close
                                render={
                                  <Button variant="outline" size="compact" />
                                }
                                onClick={() => actions.edit(bill)}
                              >
                                Edit bill
                              </Popover.Close>
                            )}
                          </div>
                        </Popover.Popup>
                      </Popover.Positioner>
                    </Popover.Portal>
                  </Popover.Root>
                )}
              </div>
            }
          />
        );
      })}
    </ul>
  ) : (
    <p className="tw:text-sm tw:text-subtle">Nothing scheduled</p>
  );
  return collapsed ? (
    <Disclosure label={`${title} · ${rows.length}`}>{contents}</Disclosure>
  ) : (
    <section className="pulse-panel">
      <h2 className="pulse-heading">{title}</h2>
      {contents}
    </section>
  );
}

export function FormStatus({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="tw:text-negative">
      {children}
    </p>
  );
}
