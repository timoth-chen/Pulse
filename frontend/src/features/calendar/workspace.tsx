import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Ellipsis } from "lucide-react";
import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import type { FinancialCategory } from "../../components/financial/category-select";
import {
  CategoryEmoji,
  CategoryLabel,
} from "../../components/financial/financial-identity";
import { dateText, money } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import { type AmountScope, OccurrenceAmount } from "../bills/occurrence-amount";
import { CorrectBillPayment, RecordPayment } from "../bills/payment";
import { PaymentPicker } from "../bills/payment-picker";
import { BillPriorityBadge } from "../bills/priority-badge";
import { PaymentAction } from "../bills/rows";
import type { BillPriority } from "../bills/types";

import { InlineTransfer } from "./inline-transfer";
import type { Transfer, TransferOptions } from "./transfer-editor";

export { mountTransferEditor } from "./transfer-editor";

type ScheduleEvent = {
  key?: string;
  id?: string;
  date: string;
  label: string;
  kind: string;
  amount: number;
  baseAmount?: number;
  processingFee?: number;
  frequency?: string;
  remaining?: number;
  partial?: boolean;
  direction?: "in" | "out" | "card" | "shared";
  category?: string;
  categoryIdentity?: FinancialCategory;
  fromPerson?: string;
  toPerson?: string;
  paymentAccount?: string;
  paymentMethod?: string;
  providerDueDate?: string;
  statementCloseDate?: string;
  obligation?: string;
  paid?: boolean;
  estimated?: boolean;
  settlementStatus?: string;
  ownerConfirmedAsOf?: string;
  amountConfirmed?: boolean;
  transactionId?: string;
  billId?: string;
  person?: string;
  paymentId?: string;
  dueDate?: string;
  priority?: BillPriority;
  paymentAccountId?: string;
};
type CalendarData = TransferOptions & {
  events: ScheduleEvent[];
  transfers: Transfer[];
  unscheduled: Transfer[];
  unscheduledBills: ScheduleEvent[];
  undatedEntries: ScheduleEvent[];
  confirmedUndated: ScheduleEvent[];
  categories: FinancialCategory[];
};
type Context = {
  profile: string;
  owner: string;
  month: string;
  today: string;
  selectedDate: string;
  nav: HTMLElement;
  onMonth: (month: string, date?: string) => void;
  onDate: (date: string) => void;
  onEditBill: (id: string) => void;
  onCorrectBill: (
    id: string,
    paymentId: string,
    transactionId?: string,
  ) => Promise<void>;
  onBill: (
    id: string,
    dueDate: string,
    paidDate: string,
    amount: number,
  ) => Promise<void>;
  onBillAmount: (
    id: string,
    dueDate: string,
    amount: number,
    applyTo: AmountScope,
  ) => Promise<void>;
  onTransfer: (id: string, setDate?: boolean) => void;
  onInline: (
    id: string,
    field: string,
    value: string | number,
  ) => Promise<void>;
  onTransferPayment: (
    id: string,
    date: string | null,
    paid: boolean,
  ) => Promise<void>;
};

function eventAmount(event: ScheduleEvent, remaining = false) {
  const sign =
    event.direction === "in"
      ? "+"
      : event.direction === "out" || event.direction === "card"
        ? "−"
        : "";
  return (
    sign +
    money(
      remaining && event.partial
        ? (event.remaining ?? event.amount)
        : event.amount,
    )
  );
}
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const eventKey = (event: ScheduleEvent) =>
  event.key ||
  `${event.id || event.transactionId || event.billId || event.label}/${event.date}`;
const eventTones = {
  income: ["Money in", "tw:text-(--finance-income)"],
  payment: ["Cash payments", "tw:text-(--finance-expense)"],
  card: ["Card payments", "tw:text-(--finance-card)"],
  charge: ["Charges to cards", "tw:text-(--finance-card-charge)"],
  household: ["Household transfers", "tw:text-(--finance-household)"],
  transfer: ["Outside transfers", "tw:text-(--finance-external)"],
} as const;

function toneFor(event: ScheduleEvent) {
  if (event.kind === "Household e-transfer" || event.direction === "shared")
    return "household";
  if (event.kind === "Outside e-transfer") return "transfer";
  if (event.kind === "Card payment") return "card";
  if (event.direction === "card") return "charge";
  return event.direction === "in" ? "income" : "payment";
}
const titleFormat = new Intl.DateTimeFormat("en-CA", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function CalendarEvent({
  event,
  category,
  categories,
  context,
}: {
  event: ScheduleEvent;
  category?: FinancialCategory;
  categories: FinancialCategory[];
  context: Context;
}) {
  const {
    id,
    date,
    direction,
    label,
    transactionId,
    billId,
    paymentId,
    dueDate,
    obligation,
    paid,
  } = event;
  const [paying, setPaying] = useState(false);
  const [correct, setCorrect] = useState(false);
  const [recordPayment, setRecordPayment] = useState(false);
  const scheduledDate = dueDate || date;
  const canPay =
    billId &&
    (date || event.frequency === "one-time") &&
    !paid &&
    !transactionId &&
    event.settlementStatus !== "partial";
  const billRow = {
    id: billId || "",
    name: label,
    dueDate: scheduledDate,
    amount: event.amount,
    kind: event.estimated || event.amountConfirmed ? "variable" : "fixed",
    baseAmount: event.baseAmount,
    processingFee: event.processingFee,
  };
  const route =
    event.fromPerson && event.toPerson
      ? `${event.fromPerson} → ${event.toPerson}`
      : "";
  const details = [
    event.person,
    event.paymentAccount
      ? `${direction === "card" || (event.kind === "Card payment" && transactionId) ? "Card" : "From"} ${event.paymentAccount}`
      : "",
    event.paymentMethod === "chexy" && "Chexy",
    event.providerDueDate &&
      event.providerDueDate !== event.date &&
      `Provider due ${dateText(event.providerDueDate)}`,
    event.statementCloseDate &&
      `Statement closes ${dateText(event.statementCloseDate)}`,
    obligation && `Linked to ${obligation}`,
    event.ownerConfirmedAsOf && "Owner confirmed · awaiting bank match",
    (event.partial || event.settlementStatus === "partial") && "Partially paid",
  ].filter(Boolean);
  function edit(field: "label" | "amount" | "category", display: string) {
    if (!id || event.ownerConfirmedAsOf || paid || transactionId)
      return display;
    const value =
      field === "amount" ? event.amount.toFixed(2) : (event[field] ?? "");
    return (
      <InlineTransfer
        field={field}
        label={label}
        value={value}
        display={display}
        categories={categories}
        save={(next) => context.onInline(id, field, next)}
      />
    );
  }
  return (
    <div
      className="tw:grid tw:grid-cols-[minmax(0,1fr)_auto] tw:items-center tw:gap-x-3 tw:gap-y-1 tw:py-1.5 tw:md:grid-cols-[minmax(0,1fr)_minmax(0,.38fr)_max(7.5rem,13%)_10rem]"
      data-calendar-event
      data-direction={direction}
    >
      <div className="tw:min-w-0 tw:wrap-anywhere">
        {id ? edit("label", label) : <strong>{label}</strong>}
        <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-1.5 tw:text-xs tw:text-subtle">
          <span>
            {[event.kind, route, ...details].filter(Boolean).join(" · ")}
          </span>
          <BillPriorityBadge priority={event.priority} />
        </div>
      </div>
      <div className="tw:order-3 tw:md:order-0 tw:min-w-0">
        {id
          ? edit("category", event.category || "No category")
          : event.category && (
              <CategoryLabel {...category} name={event.category} />
            )}
      </div>
      <div
        className={`tw:text-right tw:text-sm tw:font-medium tw:tabular-nums ${eventTones[toneFor(event)][1]}`}
      >
        {id
          ? edit("amount", eventAmount(event, true))
          : eventAmount(event, true)}
        {(event.estimated || event.amountConfirmed) && (
          <span className="tw:block tw:text-xs tw:font-normal tw:text-subtle">
            {event.estimated ? "Estimated" : "Confirmed amount"}
          </span>
        )}
      </div>
      <div className="tw:order-4 tw:flex tw:flex-wrap tw:items-center tw:justify-end tw:gap-1 tw:md:order-0">
        {transactionId && (
          <a
            className="pulse-context-link tw:inline-flex tw:min-h-8 tw:items-center"
            href={`/transactions/${encodeURIComponent(transactionId)}`}
          >
            {id ? "Verified · view transaction" : "View payment"}
          </a>
        )}
        {id && !paid && !transactionId && direction && direction !== "card" && (
          <PaymentPicker
            name={label}
            direction={direction}
            scope={{ profile: context.profile, owner: context.owner }}
          />
        )}
        {id &&
          !transactionId &&
          (obligation ? (
            <span className="tw:text-xs tw:text-subtle">
              Settle from the posted transaction
            </span>
          ) : (
            <>
              <Button
                type="button"
                size="compact"
                variant="outline"
                disabled={paying}
                onClick={async () => {
                  setPaying(true);
                  try {
                    await context.onTransferPayment(id, date || null, !paid);
                  } finally {
                    setPaying(false);
                  }
                }}
              >
                {paid ? "Paid · undo" : "Mark paid"}
              </Button>
              {!date && !paid && (
                <Button
                  type="button"
                  size="compact"
                  variant="outline"
                  onClick={() => context.onTransfer(id, true)}
                >
                  Set date
                </Button>
              )}
            </>
          ))}
        {canPay && scheduledDate >= context.today && (
          <OccurrenceAmount
            row={billRow}
            recurring={event.frequency !== "one-time"}
            check={event.priority?.state === "statement"}
            save={(amount, applyTo) =>
              context.onBillAmount(billId, scheduledDate, amount, applyTo)
            }
          />
        )}
        {canPay && (
          <PaymentAction
            label={
              event.priority?.state === "confirmation"
                ? "Confirm payment"
                : "Mark paid"
            }
            name={label}
            confirm={event.priority?.state === "confirmation"}
            onClick={() => setRecordPayment(true)}
          />
        )}
        {canPay && recordPayment && (
          <RecordPayment
            row={billRow}
            submit={(paidDate, amount) =>
              context.onBill(billId, scheduledDate, paidDate, amount)
            }
            close={() => setRecordPayment(false)}
          />
        )}
        {billId && event.paymentId && (
          <Button
            size="compact"
            variant="ghost"
            onClick={() => setCorrect(true)}
          >
            {transactionId ? "Remove payment link" : "Undo confirmation"}
          </Button>
        )}
        {billId && paymentId && correct && (
          <CorrectBillPayment
            row={{ ...billRow, id: paymentId, transactionId }}
            close={() => setCorrect(false)}
            submit={() =>
              context.onCorrectBill(billId, paymentId, transactionId)
            }
          />
        )}
        {billId && !paid && (
          <Button
            size="compact"
            variant="ghost"
            aria-label={`${date ? "Edit" : "Set date for"} ${label}`}
            onClick={() => context.onEditBill(billId)}
          >
            {date ? "Edit bill" : "Set date"}
          </Button>
        )}
        {event.paymentAccountId && !transactionId && (
          <a
            className="pulse-context-link tw:inline-flex tw:min-h-8 tw:items-center"
            href={`/accounts/${encodeURIComponent(event.paymentAccountId)}`}
            aria-label={`Review card payment for ${label}`}
          >
            Review
          </a>
        )}
        {id && !paid && !transactionId && (
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="Edit transfer details"
            onClick={() => context.onTransfer(id)}
          >
            <Ellipsis aria-hidden />
          </Button>
        )}
      </div>
    </div>
  );
}

function DayScheduleTotals({
  date,
  today,
  events,
}: {
  date: string;
  today: string;
  events: ScheduleEvent[];
}) {
  if (date < today || events.length < 2) return null;
  let incoming = 0;
  let payments = 0;
  for (const event of events) {
    if (event.paid || event.transactionId) continue;
    const cents = Math.round((event.remaining ?? event.amount) * 100);
    if (event.kind === "Estimated pay") incoming += cents;
    else if (
      event.direction === "out" &&
      ["Bill", "Card payment", "Loan payment"].includes(event.kind)
    )
      payments += cents;
  }
  return (
    <div className="tw:flex tw:flex-wrap tw:gap-x-3 tw:gap-y-1 tw:text-xs tw:tabular-nums">
      {incoming > 0 && (
        <span className="tw:text-(--finance-income)">
          Expected pay {money(incoming / 100)}
        </span>
      )}
      {payments > 0 && (
        <span className="tw:text-(--finance-expense)">
          Scheduled payments {money(payments / 100)}
        </span>
      )}
    </div>
  );
}

function CalendarMonth({
  context,
  data,
}: {
  context: Context;
  data?: CalendarData;
}) {
  const { month, today, selectedDate, onDate, onMonth } = context;
  const first = new Date(`${month}-01T12:00:00Z`);
  const length = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  function step(offset: number) {
    const target = new Date(first);
    target.setUTCMonth(target.getUTCMonth() + offset);
    onMonth(target.toISOString().slice(0, 7));
  }
  const days = useMemo(() => {
    const grouped = new Map<string, ScheduleEvent[]>();
    for (const event of [...(data?.events ?? [])].sort(
      (a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label),
    )) {
      const items = grouped.get(event.date) ?? [];
      items.push(event);
      grouped.set(event.date, items);
    }
    return grouped;
  }, [data]);
  const categories = useMemo(
    () =>
      new Map(data?.categories.map((category) => [category.name, category])),
    [data],
  );
  const eventRow = (event: ScheduleEvent) => (
    <CalendarEvent
      key={eventKey(event)}
      event={event}
      category={event.categoryIdentity ?? categories.get(event.category || "")}
      categories={data?.categories ?? []}
      context={context}
    />
  );
  return (
    <>
      {createPortal(
        <div className="pulse-dashboard-ui tw:flex tw:items-center tw:gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Previous month"
            onClick={() => step(-1)}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <strong className="tw:whitespace-nowrap tw:text-sm">
            {titleFormat.format(first)}
          </strong>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Next month"
            onClick={() => step(1)}
          >
            <ChevronRight aria-hidden />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="compact"
            onClick={() => onMonth(today.slice(0, 7), today)}
          >
            Today
          </Button>
        </div>,
        context.nav,
      )}
      {data && (
        <>
          <ul
            aria-label="Calendar colours"
            className="tw:m-0 tw:flex tw:list-none tw:flex-wrap tw:gap-x-4 tw:gap-y-1 tw:p-0 tw:text-xs tw:text-subtle"
          >
            {Object.entries(eventTones).map(([tone, [label, ink]]) => (
              <li
                key={tone}
                className="tw:inline-flex tw:items-center tw:gap-1.5"
              >
                <span
                  aria-hidden
                  className={`tw:size-2 tw:rounded-full tw:bg-current ${ink}`}
                />
                {label}
              </li>
            ))}
          </ul>
          <div className="tw:my-5 tw:grid tw:grid-cols-7 tw:overflow-hidden tw:rounded-lg tw:border tw:border-line">
            {weekdays.map((day) => (
              <span
                key={day}
                className="tw:py-2 tw:text-center tw:text-xs tw:text-subtle"
              >
                {day}
              </span>
            ))}
            {weekdays.slice(0, first.getUTCDay()).map((day) => (
              <span key={`padding-${day}`} aria-hidden />
            ))}
            {Array.from({ length }, (_, index) => {
              const date = `${month}-${String(index + 1).padStart(2, "0")}`;
              const events = days.get(date) ?? [];
              const preview = events.slice(0, 2);
              const more =
                events.length > 2 ? `+${events.length - 2} more` : "";
              return (
                <Button
                  key={date}
                  type="button"
                  variant="ghost"
                  data-calendar-date={date}
                  aria-pressed={date === selectedDate}
                  title={
                    events
                      .map((event) =>
                        [event.label, eventAmount(event), event.priority?.label]
                          .filter(Boolean)
                          .join(" · "),
                      )
                      .join("\n") || undefined
                  }
                  className="tw:flex! tw:h-auto! tw:min-h-14! tw:min-w-0 tw:flex-col tw:items-start! tw:justify-start! tw:gap-1 tw:rounded-none! tw:border-e tw:border-t tw:border-line tw:px-1! tw:py-2! tw:text-start tw:aria-pressed:bg-primary/12! tw:aria-pressed:inset-ring-2 tw:aria-pressed:inset-ring-primary tw:md:min-h-25! tw:md:px-2!"
                  onClick={() => onDate(date === selectedDate ? "" : date)}
                >
                  <span
                    aria-current={date === today ? "date" : undefined}
                    data-calendar-day-number
                    className="tw:inline-flex tw:size-6 tw:shrink-0 tw:items-center tw:justify-center tw:text-xs tw:aria-[current=date]:rounded-full tw:aria-[current=date]:bg-primary tw:aria-[current=date]:text-primary-foreground"
                  >
                    {index + 1}
                  </span>
                  {!!events.length && (
                    <span
                      aria-hidden
                      className="tw:flex tw:flex-wrap tw:items-center tw:gap-0.5 tw:md:hidden"
                    >
                      {[...new Set(events.map(toneFor))].map((tone) => (
                        <span
                          key={tone}
                          className={`tw:size-1.5 tw:rounded-full tw:bg-current ${eventTones[tone][1]}`}
                        />
                      ))}
                    </span>
                  )}
                  {preview.map((event) => {
                    const emoji = (
                      event.categoryIdentity ??
                      categories.get(event.category ?? "")
                    )?.resolvedEmoji;
                    return (
                      <span
                        key={eventKey(event)}
                        data-calendar-chip
                        className={`tw:hidden tw:min-h-5 tw:w-full tw:min-w-0 tw:shrink-0 tw:items-center tw:gap-1 tw:rounded-md tw:bg-current/10 tw:px-1 tw:text-[11px] tw:leading-5 tw:md:flex ${eventTones[toneFor(event)][1]}`}
                      >
                        {emoji && <CategoryEmoji emoji={emoji} />}
                        <span className="tw:truncate">{event.label}</span>
                      </span>
                    );
                  })}
                  {more && (
                    <span className="tw:hidden tw:text-[10px] tw:text-subtle tw:md:block">
                      {more}
                    </span>
                  )}
                  <span className="tw:sr-only">
                    {dateText(date)} · {events.length} scheduled events
                  </span>
                </Button>
              );
            })}
          </div>
          <div className="tw:mb-2 tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2">
            <h2 className="tw:m-0 tw:text-base tw:font-semibold">
              {selectedDate
                ? `Agenda for ${dateText(selectedDate)}`
                : "Month agenda"}
            </h2>
            {selectedDate && (
              <Button
                type="button"
                size="compact"
                variant="outline"
                onClick={() => onDate("")}
              >
                Show month
              </Button>
            )}
          </div>
          {days.size === 0 && !selectedDate && (
            <p className="tw:text-sm tw:text-subtle">
              No scheduled cash events for this month.
            </p>
          )}
          {selectedDate && !days.has(selectedDate) && (
            <p className="tw:text-sm tw:text-subtle">
              Nothing scheduled for this date.
            </p>
          )}
          {[...days]
            .filter(([date]) => !selectedDate || date === selectedDate)
            .map(([date, events]) => (
              <section
                key={date}
                data-calendar-section={date}
                className="tw:border-t tw:border-line tw:py-3"
              >
                <div className="tw:mb-1 tw:flex tw:flex-wrap tw:items-baseline tw:justify-between tw:gap-2">
                  <h3 className="tw:m-0 tw:text-base tw:font-semibold">
                    {dateText(date)}
                  </h3>
                  <DayScheduleTotals
                    date={date}
                    today={today}
                    events={events}
                  />
                </div>
                {events.map(eventRow)}
              </section>
            ))}
          {(data.unscheduled.length > 0 ||
            data.unscheduledBills.length > 0) && (
            <section
              aria-label="Unscheduled transfers"
              className="tw:mt-4 tw:border-t tw:border-line tw:pt-3"
            >
              <h3 className="tw:text-base tw:font-semibold">
                Unscheduled payments
              </h3>
              <p className="tw:text-sm tw:text-subtle">
                Set a date and link a cash account to include these in Cash
                Outlook.
              </p>
              {data.unscheduledBills.map(eventRow)}
              {data.undatedEntries.map((row) => eventRow({ ...row, date: "" }))}
            </section>
          )}
          {data.confirmedUndated.length > 0 && (
            <details className="tw:mt-3">
              <summary className="tw:cursor-pointer tw:text-sm tw:font-medium">
                Confirmed without a date
              </summary>
              {data.confirmedUndated.map((row) =>
                eventRow({ ...row, date: "" }),
              )}
            </details>
          )}
        </>
      )}
    </>
  );
}

export function mountCalendarWorkspace(host: HTMLElement) {
  const root = createRoot(host);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 120_000 } },
  });
  return {
    async read(context: Context, get: (url: string) => Promise<CalendarData>) {
      return client.fetchQuery({
        queryKey: [
          "calendar",
          context.profile,
          context.owner,
          context.month,
          context.today,
        ],
        queryFn: () =>
          get(
            `/api/cash-calendar?${new URLSearchParams({ month: context.month, today: context.today })}`,
          ),
      });
    },
    render(context: Context, data?: CalendarData) {
      root.render(
        <QueryClientProvider client={client}>
          <CalendarMonth
            key={`${context.profile}/${context.owner}/${context.month}`}
            context={context}
            data={data}
          />
        </QueryClientProvider>,
      );
    },
  };
}
