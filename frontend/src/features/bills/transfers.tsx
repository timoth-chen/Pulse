import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Plus,
} from "lucide-react";
import { useState } from "react";
import type { FinancialCategory } from "../../components/financial/category-select";
import { LedgerRow, Metric } from "../../components/financial/display";
import {
  CategoryGlyph,
  IdentityGlyph,
} from "../../components/financial/financial-identity";
import {
  dateText,
  money,
  signedMoney,
  today,
} from "../../components/financial/format";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { FieldSelect } from "../../components/ui/select";
import { PaymentPicker } from "./payment-picker";
import type { TransferEntry, TransferSchedule } from "./types";

const views = [
  { value: "upcoming", label: "Outstanding" },
  { value: "one-time", label: "One-time" },
  { value: "recurring", label: "Recurring" },
  { value: "undated", label: "No date" },
  { value: "history", label: "Payment and cancellation history" },
];

export function ScheduledTransfers({
  scope,
  entries,
  categories,
  open,
  changePayment,
}: {
  scope: { profile: string; owner: string };
  entries: TransferEntry[];
  categories: FinancialCategory[];
  open: (row?: TransferSchedule, setDate?: boolean) => void;
  changePayment: (
    id: string,
    date: string | null,
    paid: boolean,
  ) => Promise<void>;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState("upcoming");
  const catalogue = new Map(categories.map((item) => [item.name, item]));
  const rows = entries.filter((row) => {
    if (view === "history") return row.paid || row.cancelled;
    if (row.paid || row.cancelled) return false;
    if (view === "recurring") return row.frequency !== "once";
    if (view === "one-time") return row.frequency === "once";
    if (view === "undated") return !row.date;
    return true;
  });
  if (view === "history") rows.reverse();
  const expected = entries.filter((row) => !row.cancelled && !row.paid);
  const sum = (direction: TransferEntry["direction"]) =>
    expected
      .filter(
        (row) => row.direction === direction || row.direction === "shared",
      )
      .reduce((total, row) => total + Math.round(row.remaining * 100), 0) / 100;
  const incomingTotal = sum("in");
  const outgoingTotal = sum("out");
  const outstandingNet =
    (Math.round(incomingTotal * 100) - Math.round(outgoingTotal * 100)) / 100;
  const householdNet =
    expected
      .filter((row) => !row.transfer.contact)
      .reduce(
        (total, row) =>
          total +
          Math.round(row.remaining * 100) *
            (row.direction === "in" ? 1 : row.direction === "out" ? -1 : 0),
        0,
      ) / 100;
  return (
    <section className="pulse-panel">
      <div className="pulse-widget-header tw:flex-wrap tw:gap-2">
        <h2 className="pulse-heading">Expected e-transfers</h2>
        <Button variant="outline" size="compact" onClick={() => open()}>
          <Plus aria-hidden />
          Add e-transfer
        </Button>
      </div>
      <dl className="pulse-summary tw:my-3 tw:@min-[40rem]:[--summary-basis:calc((100%_-_2.25rem)/4)]">
        <Metric label="Outstanding in">{money(incomingTotal)}</Metric>
        <Metric label="Outstanding out">{money(outgoingTotal)}</Metric>
        <Metric label="Net outstanding" tone={outstandingNet}>
          {signedMoney(outstandingNet)}
        </Metric>
        <Metric label="Household only" tone={householdNet}>
          {signedMoney(householdNet)}
        </Metric>
      </dl>
      <div className="tw:my-2 tw:flex tw:flex-wrap tw:items-center tw:gap-3">
        <FieldSelect
          label="Show e-transfers"
          value={view}
          options={views}
          onChange={setView}
          compact
        />
        <a className="pulse-context-link" href="/calendar">
          Calendar
        </a>
      </div>
      {error && (
        <p role="alert" className="tw:text-negative">
          {error}
        </p>
      )}
      {rows.length ? (
        <ul>
          {rows.map((row) => {
            const incoming = row.direction === "in";
            const outgoing = row.direction === "out";
            const Icon = incoming
              ? ArrowDownLeft
              : outgoing
                ? ArrowUpRight
                : ArrowLeftRight;
            const status = row.cancelled
              ? "Cancelled"
              : row.counterpartPending
                ? "Other side awaiting evidence"
                : row.recorded
                  ? "Recorded"
                  : row.ownerConfirmedAsOf
                    ? "Owner confirmed · awaiting bank match"
                    : row.settled
                      ? "Settled obligation"
                      : row.paid
                        ? "Awaiting bank transaction"
                        : row.partial
                          ? "Partial"
                          : row.date
                            ? row.date < today()
                              ? "Overdue"
                              : row.date === today()
                                ? "Due today"
                                : "Expected"
                            : "No date";
            const detail = [
              row.date && dateText(row.date),
              row.period,
              row.processingFee && `Card fee ≈ ${money(row.processingFee)}`,
              row.processingFee &&
                `Card total ≈ ${money(row.amount + row.processingFee)}`,
              `${row.fromPerson} → ${row.toPerson}`,
              row.frequency === "once" ? "One-time" : "Recurring",
              row.category,
              row.obligation,
            ]
              .filter(Boolean)
              .join(" · ");
            const amount = row.partial ? row.remaining : row.amount;
            return (
              <LedgerRow
                key={`${row.id}/${row.date || row.period}`}
                name={row.label}
                detail={detail}
                icon={
                  row.category ? (
                    <CategoryGlyph {...catalogue.get(row.category)} />
                  ) : (
                    <IdentityGlyph>
                      <Icon size={15} />
                    </IdentityGlyph>
                  )
                }
                value={
                  incoming || outgoing
                    ? signedMoney(outgoing ? -amount : amount)
                    : money(amount)
                }
                tone={incoming && row.recorded ? amount : 0}
                valueDetail={
                  <span className="tw:flex tw:items-center tw:justify-end tw:gap-1">
                    <span
                      role="img"
                      aria-label={
                        incoming
                          ? "Incoming"
                          : outgoing
                            ? "Outgoing"
                            : "Household transfer"
                      }
                    >
                      <Icon size={13} aria-hidden />
                    </span>
                    {status && (
                      <Badge
                        tone={
                          row.recorded
                            ? "success"
                            : row.partial
                              ? "warning"
                              : "neutral"
                        }
                      >
                        {status}
                      </Badge>
                    )}
                  </span>
                }
                action={
                  row.transactionId && !row.partial ? (
                    <a
                      href={`/transactions/${encodeURIComponent(row.transactionId)}`}
                      className="pulse-context-link tw:text-sm"
                    >
                      View payment
                    </a>
                  ) : !row.cancelled ? (
                    <div className="tw:flex tw:flex-wrap tw:justify-end tw:gap-1">
                      {!row.paid && (
                        <PaymentPicker
                          name={row.label}
                          direction={row.direction}
                          scope={scope}
                        />
                      )}
                      {!row.obligation && !row.partial && !row.period && (
                        <Button
                          size="compact"
                          variant="outline"
                          disabled={busy}
                          onClick={async () => {
                            setError("");
                            setBusy(true);
                            try {
                              await changePayment(row.id, row.date, !row.paid);
                            } catch (reason) {
                              setError(
                                reason instanceof Error
                                  ? reason.message
                                  : "Unable to update payment.",
                              );
                            } finally {
                              setBusy(false);
                            }
                          }}
                        >
                          {row.paid ? "Undo confirmation" : "Mark paid"}
                        </Button>
                      )}
                      {!row.paid && (
                        <Button
                          variant="ghost"
                          size="compact"
                          aria-label={`Edit ${row.label}`}
                          onClick={() => open(row.transfer, !row.date)}
                        >
                          {row.date ? "Edit" : "Set date"}
                        </Button>
                      )}
                    </div>
                  ) : undefined
                }
              />
            );
          })}
        </ul>
      ) : (
        <p className="tw:m-0 tw:text-sm tw:text-subtle">
          No e-transfers in this view
        </p>
      )}
    </section>
  );
}
