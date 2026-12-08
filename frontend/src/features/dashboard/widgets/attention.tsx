import { useRef, useState } from "react";
import { Button } from "../../../components/ui/button";
import { dateText, money } from "../reporting/format";
import { useAlertUpdate } from "../reporting/queries";
import type { AlertAction, AlertState, DashboardReport } from "../types";
import {
  DisclosedRows,
  Disclosure,
  LedgerRow,
  Panel,
  type Run,
} from "./widget-ui";

const active = ({ state }: { state?: AlertState }) =>
  !state || state.status === "active";

export function Attention({
  report,
  profile,
  owner,
  run,
}: {
  report: DashboardReport;
  profile: string;
  owner: string;
  run: Run;
}) {
  const {
    billsNeedingConfirmation,
    statementReviews,
    reviewTransactions,
    staleAccounts,
    unusual,
  } = report.attention;
  const balances = staleAccounts.filter(active);
  const expenses = unusual.filter(active);
  const savedBalances = staleAccounts.filter((row) => !active(row));
  const savedExpenses = unusual.filter((row) => !active(row));
  const savedCount = savedBalances.length + savedExpenses.length;
  const hasItems =
    statementReviews.length +
      reviewTransactions +
      balances.length +
      billsNeedingConfirmation >
    0;
  const update = useAlertUpdate(profile, owner);
  const [message, setMessage] = useState("");
  const status = useRef<HTMLParagraphElement>(null);

  function alertButton(
    state: AlertState,
    action: AlertAction,
    subject: string,
  ) {
    const labels = {
      acknowledge: "Looks right",
      snooze: "Snooze 7 days",
      restore: "Restore",
    };
    return (
      <Button
        variant="link"
        disabled={update.isPending}
        aria-label={`${labels[action]} · ${subject}`}
        onClick={(event) => {
          if (event.currentTarget === document.activeElement)
            status.current?.focus();
          setMessage("Saving…");
          update.mutate(
            { state, action },
            {
              onSuccess: () =>
                setMessage(
                  action === "acknowledge"
                    ? "Expense acknowledged"
                    : action === "snooze"
                      ? "Balance reminder snoozed for 7 days"
                      : "Item restored",
                ),
            },
          );
        }}
      >
        {labels[action]}
      </Button>
    );
  }

  function balanceRow({
    id,
    name,
    balanceAsOf,
    state,
  }: (typeof balances)[number]) {
    const recorded = balanceAsOf
      ? `Verified ${dateText(balanceAsOf)}`
      : "No verified balance date";
    return (
      <LedgerRow
        key={id}
        name={name}
        detail={
          state?.until
            ? `${recorded} · Snoozed until ${dateText(state.until)}`
            : recorded
        }
        open={() => run({ type: "account", id })}
        action={
          state &&
          alertButton(
            state,
            state.status === "snoozed" ? "restore" : "snooze",
            name,
          )
        }
      />
    );
  }

  function expenseRow({
    id,
    merchant,
    category,
    amount,
    date,
    median,
    state,
  }: (typeof expenses)[number]) {
    const name = merchant || category;
    return (
      <LedgerRow
        key={id}
        name={name}
        detail={`${category} · ${dateText(date)} · typical category expense ${money(median)}${state?.status === "reviewed" ? " · Acknowledged" : ""}`}
        value={money(amount)}
        open={() => run({ type: "transaction", id })}
        action={
          state &&
          alertButton(
            state,
            state.status === "reviewed" ? "restore" : "acknowledge",
            name,
          )
        }
      />
    );
  }

  return (
    <Panel id="attention">
      <p
        ref={status}
        role="status"
        tabIndex={-1}
        className="pulse-action-status"
      >
        {update.isError ? "" : message}
      </p>
      {update.isError && (
        <p role="alert" className="tw:text-sm tw:text-negative">
          {update.error.message}
        </p>
      )}
      {hasItems ? (
        <div className="pulse-attention-groups">
          {!!statementReviews.length && (
            <section
              className="pulse-attention-statements"
              aria-label="Statements requiring review"
            >
              <h3>
                Check statement amounts <span>{statementReviews.length}</span>
              </h3>
              <ul>
                {statementReviews.map(
                  ({ id, name, chargeDate, statementDate }) => (
                    <LedgerRow
                      key={`${id}/${chargeDate}`}
                      name={name}
                      detail={`Confirm the ${dateText(statementDate)} statement before the ${dateText(chargeDate)} charge`}
                      open={() => run({ type: "statement", id, statementDate })}
                    />
                  ),
                )}
              </ul>
            </section>
          )}
          {!!billsNeedingConfirmation && (
            <ul>
              <LedgerRow
                name={`${billsNeedingConfirmation} ${billsNeedingConfirmation === 1 ? "bill needs" : "bills need"} confirmation`}
                detail="Check payment status and posted transactions in Bills"
                open={() => run({ type: "navigate", view: "bills" })}
              />
            </ul>
          )}
          {!!reviewTransactions && (
            <ul>
              <LedgerRow
                name={`${reviewTransactions} ${reviewTransactions === 1 ? "transaction needs" : "transactions need"} review`}
                detail="Check the flagged records in Transactions"
                open={() => run({ type: "review" })}
              />
            </ul>
          )}
          {!!balances.length && (
            <Disclosure label={`Balance reminders · ${balances.length}`}>
              <p className="tw:mb-2">
                Refresh old balances to keep account totals current. Cash
                Outlook shows the verified date for its funding account.
              </p>
              <ul>{balances.map(balanceRow)}</ul>
            </Disclosure>
          )}
        </div>
      ) : (
        <p className="pulse-attention-empty tw:text-sm tw:text-subtle">
          No open actions
        </p>
      )}
      {!!expenses.length && (
        <Disclosure label="Optional expense outliers">
          <p>Review payments unusually large for their category.</p>
          <DisclosedRows
            rows={expenses}
            visibleCount={2}
            label="expenses"
            singular="expense"
            render={expenseRow}
          />
        </Disclosure>
      )}
      {!!savedCount && (
        <Disclosure label={`Reviewed and snoozed · ${savedCount}`}>
          <ul>
            {savedExpenses.map(expenseRow)}
            {savedBalances.map(balanceRow)}
          </ul>
        </Disclosure>
      )}
    </Panel>
  );
}
