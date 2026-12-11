import { type FormEvent, type ReactNode, useState } from "react";
import { Button } from "../../components/ui/button";
import { FinancialDate } from "../../components/ui/financial-date";
import { dateText, money } from "../dashboard/reporting/format";
import { Disclosure, LedgerRow } from "../dashboard/widgets/widget-ui";
import type { Account, AgendaRow, Bill } from "./types";

export type RowActions = {
  edit: (bill: Bill) => void;
  pay: (bill: Bill, row: AgendaRow) => void;
  save: (id: string, changes: Partial<Bill>) => Promise<void>;
};

function RowEditor({
  bill,
  accounts,
  save,
}: {
  bill: Bill;
  accounts: Account[];
  save: RowActions["save"];
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const chexy = bill.paymentMethod === "chexy";
  const [date, setDate] = useState(
    (chexy ? bill.providerDueDate : bill.nextDueDate) || "",
  );
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!bill.id) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(false);
    setMessage("");
    try {
      await save(bill.id, {
        name: String(form.get("name")),
        amount: Number(form.get("amount")),
        payFromAccountId: String(form.get("funding") || ""),
        ...(chexy ? { providerDueDate: date } : { nextDueDate: date }),
      });
      setMessage("Bill updated");
    } catch (error) {
      setError(true);
      setMessage(error instanceof Error ? error.message : "Bill update failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="pulse-financial-form" onSubmit={submit}>
      <div className="pulse-financial-fields">
        <label>
          Bill name
          <input
            name="name"
            defaultValue={bill.name}
            required
            maxLength={200}
          />
        </label>
        <label>
          Base amount
          <input
            name="amount"
            type="number"
            min="0"
            step=".01"
            defaultValue={bill.amount}
            required
          />
        </label>
        <FinancialDate
          label={chexy ? "Provider payment date" : "Next due date"}
          value={date}
          onChange={setDate}
          required={chexy || bill.frequency !== "one-time"}
        />
        <label>
          Payment account
          <select name="funding" defaultValue={bill.payFromAccountId || ""}>
            <option value="">Unassigned</option>
            {accounts
              .filter(
                (account) =>
                  account.id === bill.payFromAccountId ||
                  (!account.archived &&
                    ["checking", "savings", "cash", "credit"].includes(
                      account.type,
                    )),
              )
              .map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
          </select>
        </label>
      </div>
      <Button type="submit" disabled={busy} variant="outline">
        Save row
      </Button>
      {message && <p role={error ? "alert" : "status"}>{message}</p>}
    </form>
  );
}

type BillListProps = {
  title: string;
  rows: AgendaRow[];
  accounts: Account[];
  bills: Bill[];
  actions: RowActions;
  collapsed?: boolean;
  canPay?: boolean;
};

export function BillList({
  title,
  rows,
  accounts,
  bills,
  actions,
  collapsed,
  canPay,
}: BillListProps) {
  const contents = rows.length ? (
    <ul>
      {rows.map((row) => {
        const bill = bills.find(({ id }) => id === (row.billId || row.id));
        const account = accounts.find(
          ({ id }) => id === (row.accountId || bill?.payFromAccountId),
        );
        const status = row.manualConfirmation
          ? "Marked paid · Awaiting posted transaction"
          : row.settlementStatus === "partial"
            ? row.transactionId
              ? "Part payment recorded"
              : `${money(row.settled ?? 0)} settled · Partially paid`
            : row.status === "unconfirmed"
              ? "Awaiting confirmation"
              : row.type === "paid"
                ? "Recorded payment"
                : row.estimate
                  ? "Estimated"
                  : row.status === "upcoming" || row.status === "active"
                    ? ""
                    : row.status;
        const date = row.date || row.dueDate || bill?.nextDueDate;
        const detail = [
          date && dateText(date),
          status,
          row.timing,
          account?.name || bill?.lastChargeAccount,
        ]
          .filter(Boolean)
          .join(" · ");
        const card = row.type === "credit-card",
          loan = row.type === "loan";
        const editable =
          bill &&
          !card &&
          !loan &&
          row.type !== "paid" &&
          bill.status !== "cancelled";
        const payable =
          bill &&
          canPay &&
          !card &&
          !loan &&
          row.type !== "paid" &&
          row.settlementStatus !== "partial" &&
          bill.status !== "cancelled" &&
          bill.status !== "paused";
        return (
          <LedgerRow
            key={`${row.id}/${date}/${row.type}`}
            name={row.name}
            detail={detail || "No due date"}
            value={`${(row.direction || bill?.direction) === "incoming" ? "+" : ""}${money(row.amount)}`}
            action={
              <Disclosure label={`Details for ${row.name}`}>
                <div className="pulse-bill-row-details">
                  {row.transactionId && row.dueDate && (
                    <p>Occurrence due {dateText(row.dueDate)}</p>
                  )}
                  {row.providerDueDate && (
                    <p>Provider receives {dateText(row.providerDueDate)}</p>
                  )}
                  {row.statementCloseDate && (
                    <p>Statement closed {dateText(row.statementCloseDate)}</p>
                  )}
                  {row.statement && (
                    <p>
                      Statement {dateText(row.statement.date)}
                      {row.statement.needsReview
                        ? " · Review amount"
                        : row.statement.reviewed
                          ? " · Checked"
                          : ""}
                    </p>
                  )}
                  {!!row.processingFee && (
                    <p>
                      Provider{" "}
                      <span className="pulse-money">
                        {money(row.baseAmount ?? 0)}
                      </span>{" "}
                      · Fee{" "}
                      <span className="pulse-money">
                        {money(row.processingFee)}
                      </span>
                    </p>
                  )}
                  {row.endDate && <p>Last charge {dateText(row.endDate)}</p>}
                  {row.note && <p>{row.note}</p>}
                  {editable && (
                    <RowEditor
                      key={JSON.stringify([
                        bill.id,
                        bill.amount,
                        bill.nextDueDate,
                        bill.payFromAccountId,
                        bill.name,
                        bill.providerDueDate,
                      ])}
                      bill={bill}
                      accounts={accounts}
                      save={actions.save}
                    />
                  )}
                  <div className="tw:flex tw:flex-wrap tw:gap-2">
                    {bill && (
                      <Button
                        variant="outline"
                        onClick={() => actions.edit(bill)}
                      >
                        Edit bill
                      </Button>
                    )}
                    {payable && (
                      <Button
                        variant="outline"
                        onClick={() => actions.pay(bill, row)}
                      >
                        Mark paid
                      </Button>
                    )}
                    {card && (
                      <a
                        className="pulse-context-link"
                        href={`/accounts/${encodeURIComponent(row.id)}`}
                      >
                        View account
                      </a>
                    )}
                    {loan && (
                      <a
                        className="pulse-context-link"
                        href={`/accounts/loans/${encodeURIComponent(row.id)}`}
                      >
                        View loan
                      </a>
                    )}
                    {row.transactionId && (
                      <a
                        className="pulse-context-link"
                        href={`/transactions/${encodeURIComponent(row.transactionId)}`}
                      >
                        View transaction
                      </a>
                    )}
                  </div>
                </div>
              </Disclosure>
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
