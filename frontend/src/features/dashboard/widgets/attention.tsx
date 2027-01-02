import { useRef, useState } from "react";
import { Disclosure, LedgerRow } from "../../../components/financial/display";
import { dateText } from "../../../components/financial/format";
import { Button } from "../../../components/ui/button";
import { useAlertUpdate } from "../reporting/queries";
import type { AlertAction, AlertState, DashboardReport } from "../types";
import { Panel, type Run } from "./widget-ui";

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
    flexReports = 0,
    investmentIssues = [],
    staleAccounts,
  } = report.attention;
  const balances = staleAccounts.filter(active);
  const savedBalances = staleAccounts.filter((row) => !active(row));
  const hasItems =
    statementReviews.length +
      reviewTransactions +
      flexReports +
      investmentIssues.length +
      balances.length +
      billsNeedingConfirmation >
    0;
  const update = useAlertUpdate(profile, owner);
  const [message, setMessage] = useState("");
  const status = useRef<HTMLParagraphElement>(null);

  function alertButton(
    state: AlertState,
    action: Exclude<AlertAction, "acknowledge">,
    subject: string,
  ) {
    const labels = {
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
                  action === "snooze"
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
        action={
          <>
            <Button
              variant="link"
              aria-label={`Update balance · ${name}`}
              onClick={() => run({ type: "update-balance", id })}
            >
              Update balance
            </Button>
            {state &&
              alertButton(
                state,
                state.status === "snoozed" ? "restore" : "snooze",
                name,
              )}
          </>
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
          {!!investmentIssues.length && (
            <ul aria-label="IBKR synchronization issues">
              {investmentIssues.map(({ id, name, detail }) => (
                <LedgerRow
                  key={id}
                  name={`${name} needs attention`}
                  detail={detail}
                  open={() => run({ type: "navigate", view: "investments" })}
                />
              ))}
            </ul>
          )}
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
          {!!flexReports && (
            <ul>
              <LedgerRow
                name={`${flexReports} ${flexReports === 1 ? "Flex report needs" : "Flex reports need"} approval`}
                detail="Review the retrieved reports in Imports"
                open={() => run({ type: "navigate", view: "import" })}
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
      {!!savedBalances.length && (
        <Disclosure label={`Snoozed balances · ${savedBalances.length}`}>
          <ul>{savedBalances.map(balanceRow)}</ul>
        </Disclosure>
      )}
    </Panel>
  );
}
