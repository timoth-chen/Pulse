import { createRoot } from "react-dom/client";
import {
  dateText,
  day,
  iso,
  money,
  today,
} from "../../components/financial/format";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";

type Statement = {
  asOf?: string;
  cycleStart?: string;
  statementCloseDate?: string;
  statementIssueDate?: string;
  paymentDueDate?: string;
  nextCloseDate?: string;
  nextStatementIssueDate?: string;
  nextPaymentDueDate?: string;
  statementRemaining: number;
  unbilled: number;
  nextCycleRewards?: number;
  estimated?: boolean;
  paidDate?: string;
  paidAmount?: number;
  warning?: string;
};
type Card = {
  balance: number;
  statementBalance?: number | null;
  statementBalanceAsOf?: string;
  paymentDueDate?: string;
  creditLimitType?: string;
  creditLimit?: number | null;
  minimumPayment?: number;
};
type Props = {
  card: Card;
  statement?: Statement | null;
  funding?: string;
  transactions: {
    amount: number;
    date: string;
    bankPostedDate?: string;
    pending?: boolean;
    category?: string;
  }[];
  edit: () => void;
};

const date = (value?: string) => (value ? dateText(value) : "Not recorded");
function range(from?: string, to?: string) {
  return from && to ? `${date(from)} – ${date(to)}` : "Dates not recorded";
}

function settledEvidence({ card, transactions }: Props): Statement | null {
  const statement = card.statementBalance;
  const payment =
    typeof statement === "number" && statement > 0 && card.paymentDueDate
      ? transactions.find(
          (row) =>
            !row.pending &&
            row.category === "Credit Card Payment" &&
            (row.bankPostedDate || row.date) === card.paymentDueDate &&
            Math.round(row.amount * 100) === Math.round(statement * 100),
        )
      : undefined;
  if (!payment) return null;
  return {
    paymentDueDate: card.paymentDueDate,
    statementRemaining: 0,
    unbilled: card.balance,
    paidAmount: statement ?? undefined,
    paidDate: payment.bankPostedDate || payment.date,
  };
}

function CardCycles(props: Props) {
  const { card, funding, edit } = props;
  const statement = props.statement || settledEvidence(props);
  if (!statement)
    return (
      <div className="tw:mt-4 tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2 tw:rounded-lg tw:border tw:border-line tw:p-3">
        <p className="tw:text-sm tw:text-subtle">
          Set your statement cycle to estimate payments.
        </p>
        <Button variant="outline" onClick={edit}>
          Set up card details
        </Button>
      </div>
    );
  const nextStart = statement.statementCloseDate
    ? day(statement.statementCloseDate)
    : undefined;
  nextStart?.setUTCDate(nextStart.getUTCDate() + 1);
  const asOf = statement.asOf || today();
  const isPast = !!statement.paymentDueDate && statement.paymentDueDate < asOf;
  const overdue =
    isPast &&
    !statement.estimated &&
    !!card.statementBalanceAsOf &&
    card.statementBalanceAsOf >= (statement.paymentDueDate || "");
  const settled = statement.statementRemaining <= 0;
  const badge = settled
    ? statement.paidAmount
      ? "Paid"
      : "No payment due"
    : overdue
      ? "Overdue"
      : isPast
        ? "Needs confirmation"
        : statement.paymentDueDate === asOf
          ? "Due today"
          : "Payment due";
  const caption = settled
    ? "Statement amount remaining"
    : statement.estimated
      ? "Estimated statement amount"
      : "Statement amount remaining";
  return (
    <section
      aria-label="Card payment cycles"
      className="tw:mt-4 tw:grid tw:min-w-0 tw:gap-3"
    >
      <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2">
        <p className="tw:min-w-0 tw:text-sm tw:wrap-anywhere">
          Pay from <strong>{funding || "Not set"}</strong>
        </p>
        <Button variant="outline" onClick={edit}>
          Edit cycle
        </Button>
      </div>
      <div className="tw:grid tw:gap-3 tw:md:grid-cols-2">
        <section className="tw:grid tw:min-w-0 tw:content-start tw:gap-2 tw:rounded-lg tw:border tw:border-line tw:p-3">
          <div>
            <h3 className="tw:font-medium">Last cycle</h3>
            <p className="tw:text-xs tw:text-subtle">
              {range(statement.cycleStart, statement.statementCloseDate)}
            </p>
          </div>
          <div>
            <Badge
              tone={
                overdue
                  ? "danger"
                  : isPast && !settled
                    ? "warning"
                    : settled
                      ? "neutral"
                      : "active"
              }
            >
              {badge}
            </Badge>
          </div>
          <div>
            <strong className="tw:block tw:text-xl tw:tabular-nums">
              {money(statement.statementRemaining)}
            </strong>
            <span className="tw:text-xs tw:text-subtle">{caption}</span>
          </div>
          <dl className="tw:grid tw:grid-cols-[minmax(0,1fr)_auto] tw:gap-x-2 tw:gap-y-1 tw:text-sm">
            <dt className="tw:text-subtle">Statement issued</dt>
            <dd>{date(statement.statementIssueDate)}</dd>
            {statement.paymentDueDate && (
              <>
                <dt className="tw:text-subtle">Payment due</dt>
                <dd>{date(statement.paymentDueDate)}</dd>
              </>
            )}
            {!!statement.paidAmount && (
              <>
                <dt className="tw:text-subtle">
                  Paid {date(statement.paidDate)}
                </dt>
                <dd>{money(statement.paidAmount)}</dd>
              </>
            )}
          </dl>
          {statement.warning && (
            <p className="tw:text-xs tw:text-subtle">{statement.warning}</p>
          )}
        </section>
        <section className="tw:grid tw:min-w-0 tw:content-start tw:gap-2 tw:rounded-lg tw:border tw:border-line tw:p-3">
          <div>
            <h3 className="tw:font-medium">Current cycle</h3>
            <p className="tw:text-xs tw:text-subtle">
              {range(
                nextStart ? iso(nextStart) : undefined,
                statement.nextCloseDate,
              )}
            </p>
          </div>
          <div>
            <strong className="tw:block tw:text-xl tw:tabular-nums">
              {money(statement.unbilled)}
            </strong>
            <span className="tw:text-xs tw:text-subtle">
              {statement.paidAmount
                ? "Current posted balance"
                : "Estimated statement so far"}
            </span>
          </div>
          {!!statement.nextCycleRewards && (
            <p className="tw:text-xs tw:text-subtle">
              {money(statement.nextCycleRewards)} cashback applied to this cycle
            </p>
          )}
          <dl className="tw:grid tw:grid-cols-[minmax(0,1fr)_auto] tw:gap-x-2 tw:gap-y-1 tw:text-sm">
            <dt className="tw:text-subtle">Cycle ends</dt>
            <dd>{date(statement.nextCloseDate)}</dd>
            <dt className="tw:text-subtle">Statement issued</dt>
            <dd>{date(statement.nextStatementIssueDate)}</dd>
            <dt className="tw:text-subtle">Payment due</dt>
            <dd>{date(statement.nextPaymentDueDate)}</dd>
          </dl>
        </section>
      </div>
    </section>
  );
}
function CreditDetails({ card, edit }: Pick<Props, "card" | "edit">) {
  const limit =
    card.creditLimitType === "fixed" && Number(card.creditLimit) > 0
      ? Number(card.creditLimit)
      : null;
  const used = Math.max(0, card.balance);
  const utilization = limit === null ? null : (used / limit) * 100;
  return (
    <section className="pulse-panel tw:mb-3 tw:grid tw:gap-3">
      <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2">
        <h3 className="tw:font-semibold">Credit details</h3>
        <Button variant="ghost" onClick={edit}>
          Edit credit details
        </Button>
      </div>
      {utilization !== null && (
        <div className="tw:grid tw:gap-1">
          <p className="tw:text-sm">
            Credit used <strong>{Math.round(utilization)}%</strong>
          </p>
          <progress
            aria-label="Credit used"
            value={Math.min(100, utilization)}
            max={100}
            className="tw:h-2 tw:w-full tw:accent-primary"
          />
        </div>
      )}
      <dl className="tw:grid tw:grid-cols-[minmax(0,1fr)_auto] tw:gap-x-2 tw:gap-y-1 tw:text-sm">
        <dt className="tw:text-subtle">Credit limit</dt>
        <dd>
          {limit === null
            ? card.creditLimitType === "none"
              ? "No preset limit"
              : "Not set"
            : money(limit)}
        </dd>
        {limit !== null && (
          <>
            <dt className="tw:text-subtle">
              {used > limit ? "Over limit" : "Credit available"}
            </dt>
            <dd>{money(Math.abs(limit - used))}</dd>
          </>
        )}
        <dt className="tw:text-subtle">Minimum payment</dt>
        <dd>{card.minimumPayment ? money(card.minimumPayment) : "Not set"}</dd>
      </dl>
    </section>
  );
}
export function mountCardCycles(
  cycles: HTMLElement,
  details: HTMLElement,
  props: Props,
) {
  const cycleRoot = createRoot(cycles);
  const detailRoot = createRoot(details);
  cycleRoot.render(<CardCycles {...props} />);
  detailRoot.render(<CreditDetails {...props} />);
  return () => {
    cycleRoot.unmount();
    detailRoot.unmount();
  };
}
