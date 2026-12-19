import { useState } from "react";
import {
  DisclosedRows,
  Disclosure,
  Empty,
  LedgerRow,
} from "../../../components/financial/display";
import { CategoryGlyph } from "../../../components/financial/financial-identity";
import {
  dateText,
  money,
  signedMoney,
} from "../../../components/financial/format";
import { Button } from "../../../components/ui/button";
import { BillPriorityBadge } from "../../bills/priority-badge";
import type { DashboardHome, WidgetId } from "../types";
import { InvestmentHistory } from "./investment-history";
import { ActionLink, Panel, type Run } from "./widget-ui";
export function HomeWidget({
  id,
  home,
  compact,
  run,
  profile,
  owner,
}: {
  id: WidgetId;
  home: DashboardHome;
  compact: boolean;
  run: Run;
  profile: string;
  owner: string;
}) {
  const [showPortfolio, setShowPortfolio] = useState(false);
  switch (id) {
    case "activity":
      return (
        <Panel
          id={id}
          note="Latest recorded transactions"
          action={
            <ActionLink run={run} view="transactions">
              Transactions
            </ActionLink>
          }
        >
          {home.recent.length ? (
            <DisclosedRows
              rows={home.recent}
              visibleCount={compact ? 3 : 4}
              label="transactions"
              singular="transaction"
              render={(t) => (
                <LedgerRow
                  key={t.id}
                  name={t.merchant || "Transaction"}
                  icon={
                    <CategoryGlyph
                      {...home.recentCategoryIdentity?.[
                        t.category || "Uncategorized"
                      ]}
                    />
                  }
                  detail={`${t.category} · ${dateText(t.date)}${t.pending ? " · Pending" : ""}`}
                  value={signedMoney(t.amount)}
                  open={() => run({ type: "transaction", id: t.id })}
                />
              )}
            />
          ) : (
            <Empty>No recent transactions.</Empty>
          )}
        </Panel>
      );
    case "bills":
      return (
        <Panel
          id={id}
          note="Next 30 days"
          action={
            <ActionLink run={run} view="bills">
              Bills
            </ActionLink>
          }
        >
          {home.upcoming.length ? (
            <DisclosedRows
              rows={home.upcoming}
              visibleCount={compact ? 3 : 4}
              label="bills"
              singular="bill"
              render={(bill) => {
                const source =
                  bill.type === "credit-card"
                    ? "Card payment"
                    : bill.paymentMethod === "chexy"
                      ? "Chexy"
                      : "";
                return (
                  <LedgerRow
                    key={`${bill.type}/${bill.id}/${bill.date}`}
                    name={bill.name}
                    icon={<CategoryGlyph {...bill.categoryIdentity} />}
                    detail={[
                      dateText(bill.date),
                      source,
                      bill.estimate ? "Estimated" : "",
                      bill.direction === "incoming" ? "Incoming" : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    value={signedMoney(
                      bill.direction === "incoming"
                        ? bill.amount
                        : -bill.amount,
                    )}
                    valueDetail={<BillPriorityBadge priority={bill.priority} />}
                  />
                );
              }}
            />
          ) : (
            <Empty>No bills scheduled in the next 30 days.</Empty>
          )}
        </Panel>
      );
    case "investments":
      return (
        <Panel
          id={id}
          note="Current portfolio"
          action={
            <ActionLink run={run} view="investments">
              Holdings
            </ActionLink>
          }
        >
          <p className="pulse-amount pulse-money pulse-headline">
            {money(home.investments.value)}
          </p>
          <p className="tw:mt-1 tw:text-xs tw:text-subtle">
            Included investment account balances
          </p>
          {!compact && (
            <p className="tw:mt-3 tw:text-sm tw:text-subtle">
              {home.investments.gain === null ? (
                "Add holdings and cost basis to track gains."
              ) : (
                <>
                  Tracked holdings{" "}
                  <strong
                    className={
                      home.investments.gain < 0
                        ? "pulse-money tw:text-negative"
                        : "pulse-money tw:text-positive"
                    }
                  >
                    {signedMoney(home.investments.gain)}
                  </strong>{" "}
                  vs. cost basis
                </>
              )}
            </p>
          )}
          {!!home.investments.accounts?.length && (
            <Disclosure label="Investment accounts">
              <ul>
                {home.investments.accounts.map(
                  ({ id, name, value, valuedAsOf }) => (
                    <LedgerRow
                      key={id}
                      name={name}
                      value={money(value)}
                      detail={
                        valuedAsOf
                          ? `Valued ${dateText(valuedAsOf)}`
                          : "Valuation date unavailable"
                      }
                      open={() => run({ type: "account", id })}
                    />
                  ),
                )}
              </ul>
            </Disclosure>
          )}
          {!compact && !!home.investments.accounts?.length && (
            <details
              className="pulse-disclosure tw:mt-2 tw:border-t tw:border-line tw:pt-1"
              onToggle={(event) => setShowPortfolio(event.currentTarget.open)}
            >
              <summary>Portfolio value history</summary>
              {showPortfolio && (
                <InvestmentHistory profile={profile} owner={owner} />
              )}
            </details>
          )}
        </Panel>
      );
    case "savings":
      return (
        <Panel
          id={id}
          action={
            <ActionLink run={run} view="goals">
              Savings
            </ActionLink>
          }
        >
          {home.goals.length ? (
            <ul>
              {home.goals.map((goal) => (
                <li
                  key={goal.id}
                  className="tw:grid tw:gap-1.5 tw:border-b tw:border-line tw:py-3 tw:first:pt-0 tw:last:border-0"
                >
                  <div className="tw:flex tw:flex-wrap tw:justify-between tw:gap-x-3 tw:gap-y-1 tw:text-sm">
                    <strong className="tw:wrap-anywhere">{goal.name}</strong>
                    <span className="tw:tabular-nums">
                      <span className="pulse-money">
                        {money(goal.currentAmount)}
                      </span>{" "}
                      <span className="tw:text-subtle">
                        of{" "}
                        <span className="pulse-money">
                          {money(goal.targetAmount)}
                        </span>
                      </span>
                    </span>
                  </div>
                  {goal.targetAmount > 0 && (
                    <progress
                      className="pulse-progress"
                      aria-label={`${goal.name} progress`}
                      aria-valuetext={`${money(goal.currentAmount)} of ${money(goal.targetAmount)}`}
                      max={goal.targetAmount}
                      value={Math.max(
                        0,
                        Math.min(goal.currentAmount, goal.targetAmount),
                      )}
                    />
                  )}
                  <Button
                    variant="link"
                    size="compact"
                    className="pulse-goal-action tw:h-auto tw:min-h-8 tw:justify-self-start tw:whitespace-normal tw:text-left tw:max-sm:min-h-touch"
                    disabled={goal.currentAmount <= 0}
                    onClick={() => run({ type: "goal", goal })}
                  >
                    Spend from {goal.name}
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No savings goals yet.</Empty>
          )}
        </Panel>
      );
    default:
      return null;
  }
}
