import { Popover } from "@base-ui/react/popover";
import { Check, Ellipsis } from "lucide-react";
import type { ReactNode, Ref } from "react";
import type { FinancialCategory } from "../../components/financial/category-select";
import { Disclosure, LedgerRow } from "../../components/financial/display";
import { financialColour } from "../../components/financial/financial-colour";
import {
  AccountLabel,
  CategoryGlyph,
} from "../../components/financial/financial-identity";
import {
  dateText,
  money,
  signedMoney,
  today,
} from "../../components/financial/format";
import { ActionTooltip } from "../../components/ui/action-tooltip";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Menu, MenuActions, menuItemClass } from "../../components/ui/menu";
import { type AmountScope, OccurrenceAmount } from "./occurrence-amount";
import { PaymentPicker } from "./payment-picker";
import { BillPriorityBadge } from "./priority-badge";
import type { Account, AgendaRow, Bill, BillPriority } from "./types";

export function PaymentAction({
  label,
  name,
  confirm,
  onClick,
}: {
  label: string;
  name: string;
  confirm?: boolean;
  onClick: () => void;
}) {
  return (
    <ActionTooltip label={label}>
      <Button
        type="button"
        variant={confirm ? "default" : "outline"}
        size="icon"
        aria-label={`${label} for ${name}`}
        onClick={onClick}
      >
        <Check aria-hidden />
      </Button>
    </ActionTooltip>
  );
}

export type RowActions = {
  edit: (bill: Bill) => void;
  correct: (bill: Bill, row: AgendaRow) => void;
  pay: (bill: Bill, row: AgendaRow) => void;
  saveAmount: (
    id: string,
    dueDate: string,
    amount: number,
    applyTo: AmountScope,
  ) => Promise<void>;
};

type BillListProps = {
  scope: { profile: string; owner: string };
  title: string;
  rows: AgendaRow[];
  accounts: Account[];
  bills: Bill[];
  categories: FinancialCategory[];
  actions: RowActions;
  collapsed?: boolean;
  sectionState?: BillPriority["state"];
  canPay?: boolean;
  allowCorrections?: boolean;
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
        resolvedEmoji: "💳",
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
  sectionState,
  scope,
  canPay,
  allowCorrections,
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
    <ul className="tw:[&>.pulse-financial-item]:border-t-line! tw:[&>.pulse-financial-item]:border-t-0 tw:[&>.pulse-financial-item+.pulse-financial-item]:border-t! tw:sm:[&>.pulse-financial-item]:grid! tw:sm:[&>.pulse-financial-item]:grid-cols-[minmax(0,1fr)_9rem]">
      {rows.map((row) => {
        const bill = schedules.get(row.billId || row.id);
        const account = funding.get(
          row.accountId || bill?.payFromAccountId || "",
        );
        const repeatedStatus =
          row.priority?.state === sectionState && sectionState !== undefined;
        const partial = row.settlementStatus === "partial";
        const status = row.ownerConfirmedAsOf
          ? "Owner confirmed · awaiting bank match"
          : row.type === "paid" &&
              !row.transactionId &&
              (row.manualConfirmation || row.billId)
            ? "Awaiting bank match"
            : row.type === "paid" ||
                repeatedStatus ||
                row.priority?.label ||
                row.status === "upcoming" ||
                row.status === "active"
              ? ""
              : row.status;
        const date = row.date || row.dueDate || bill?.nextDueDate;
        const due = row.dueDate || date;
        const incoming = (row.direction || bill?.direction) === "incoming";
        const timing =
          row.timing === "early"
            ? "Paid early"
            : row.timing === "late"
              ? "Paid late"
              : "";
        const detail = [
          date &&
            (row.ownerConfirmedAsOf ? `Due ${dateText(date)}` : dateText(date)),
          timing,
          bill?.providerMethod,
          bill?.insurancePolicy && !date && "Withdrawal date pending",
          bill?.coveredFrom &&
            date &&
            date >= bill.coveredFrom &&
            "Reimbursement expected",
          bill?.lease?.personalUseFrom &&
            `Personal use from ${dateText(bill.lease.personalUseFrom)}`,
          row.processingFee &&
            `Base ${money(row.baseAmount ?? 0)} · fee ${money(row.processingFee)}`,
          row.kind === "variable" &&
            row.estimatedBase != null &&
            `Estimated ${money(row.estimatedBase)}`,
          row.kind === "variable" &&
            row.amountConfirmed &&
            `Billed ${money(row.baseAmount ?? row.amount)}`,
          account?.name || bill?.lastChargeAccount,
          row.paymentType === "credit-card" &&
            row.transactionId &&
            "Posted card payment",
          row.type === "credit-card" &&
            (row.estimate
              ? "Estimated remaining"
              : "Statement balance remaining"),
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
          (due || bill.frequency === "one-time") &&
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
          (row.settlementStatus !== "partial" || bill.kind === "variable");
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
              <>
                {!repeatedStatus && (
                  <BillPriorityBadge priority={row.priority} />
                )}
                {row.type === "paid" && partial && (
                  <Badge tone="warning">Partially paid</Badge>
                )}
                {status && status !== row.priority?.label && (
                  <Badge>{status}</Badge>
                )}
              </>
            }
            action={
              <div className="tw:ms-auto tw:flex tw:flex-wrap tw:items-center tw:justify-end tw:gap-1">
                {bill?.settlementCounterparty &&
                  row.type === "bill" &&
                  !row.transactionId && (
                    <PaymentPicker
                      name={row.name}
                      direction={bill.direction === "incoming" ? "in" : "out"}
                      scope={scope}
                    />
                  )}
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
                  <PaymentAction
                    label={paymentAction}
                    name={row.name}
                    confirm={past}
                    onClick={() => actions.pay(bill, row)}
                  />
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
                      {card ? "Review" : "Review payments"}
                    </a>
                  )
                )}
                {allowCorrections &&
                bill &&
                row.billId &&
                !row.correction &&
                !row.ownerConfirmedAsOf ? (
                  <MenuActions label={`Payment actions for ${row.name}`}>
                    <Menu.Item
                      className={menuItemClass}
                      onClick={() => actions.correct(bill, row)}
                    >
                      {row.transactionId
                        ? "Remove payment link"
                        : "Undo payment confirmation"}
                    </Menu.Item>
                    {typeof row.manualConfirmation === "object" &&
                      row.manualConfirmation.id && (
                        <Menu.Item
                          className={menuItemClass}
                          onClick={() => {
                            const manual =
                              typeof row.manualConfirmation === "object"
                                ? row.manualConfirmation.id
                                : undefined;
                            if (manual)
                              actions.correct(bill, {
                                ...row,
                                id: manual,
                                transactionId: undefined,
                              });
                          }}
                        >
                          Undo payment confirmation
                        </Menu.Item>
                      )}
                  </MenuActions>
                ) : (
                  bill && (
                    <Popover.Root>
                      <ActionTooltip label="Bill details">
                        <Popover.Trigger
                          render={<Button variant="ghost" size="icon" />}
                          aria-label={`Details for ${row.name}`}
                        >
                          <Ellipsis aria-hidden />
                        </Popover.Trigger>
                      </ActionTooltip>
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
                                Provider receives{" "}
                                {dateText(row.providerDueDate)}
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
                  )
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
