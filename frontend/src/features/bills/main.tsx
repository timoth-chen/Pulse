import { Popover } from "@base-ui/react/popover";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { ListFilter, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";
import { dateText, money, today } from "../dashboard/reporting/format";
import { Disclosure, LedgerRow } from "../dashboard/widgets/widget-ui";
import { billsRequest, loadAgenda } from "./api";
import { RecurringCandidates } from "./candidates";
import { BillEditor } from "./editor";
import type { AmountScope } from "./occurrence-amount";
import { RecordPayment } from "./payment";
import { BillList, FormStatus } from "./rows";
import { ScheduledTransfers } from "./transfers";
import type { Account, AgendaRow, Bill, TransferSchedule } from "./types";
import "../../components/financial-form.css";
import "./theme.css";

type Target = { id: string; date: string; action?: "pay" };
type Context = {
  active: boolean;
  profile: string;
  owner: string;
  defaultOwner: string;
  people: string[];
  request: number;
  initialBill?: Bill;
  target?: Target;
  changed: () => void;
  repayments: (id: string) => void;
  openTransfer: (row?: TransferSchedule) => void;
};
type Mode = "upcoming" | "all" | "paid";

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 15_000 } },
});
const keyFor = (profile: string, owner: string) =>
  ["bills", profile, owner] as const;
const tally = (rows: AgendaRow[]) =>
  rows.reduce((sum, row) => sum + Math.round(row.amount * 100), 0) / 100;
const isDirect = (account?: Account) =>
  !!account && ["checking", "cash", "savings"].includes(account.type);

function fromSchedule(bill: Bill): AgendaRow {
  return {
    id: bill.id || "",
    name: bill.name,
    date: bill.nextDueDate,
    endDate: bill.endDate,
    note: bill.note,
    baseAmount: bill.amount,
    amount:
      (Math.round(bill.amount * 100) +
        Math.round(bill.amount * (bill.processingFeePercent || 0))) /
      100,
    kind: bill.kind,
    group: bill.billGroup,
    accountId: bill.payFromAccountId,
    type: "bill",
    status: bill.status,
    paymentMethod: bill.paymentMethod,
    providerDueDate: bill.providerDueDate,
  };
}

function BillsWorkspace({ context }: { context: Context }) {
  const { active, profile, owner, defaultOwner, people } = context;
  const [mode, setMode] = useState<Mode>("upcoming");
  const [group, setGroup] = useState("");
  const [kind, setKind] = useState("");
  const [days, setDays] = useState("30");
  const [order, setOrder] = useState("priority");
  const [editor, setEditor] = useState<Bill>();
  const [payment, setPayment] = useState<{ bill: Bill; row: AgendaRow }>();
  const [checking, setChecking] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const target = useRef<HTMLButtonElement>(null);
  const handledTarget = useRef(0);
  useEffect(() => {
    if (context.initialBill) setEditor(context.initialBill);
    if (context.target) {
      setMode("upcoming");
      setKind("");
      setGroup("");
      setOrder("priority");
      setDays(context.target.action ? "90" : "30");
    }
  }, [context.initialBill, context.target]);

  const query = useQuery({
    queryKey: [...keyFor(profile, owner), days, today()],
    queryFn: ({ signal }) => loadAgenda(owner, days, signal),
  });
  useEffect(() => {
    if (
      context.target?.action === "pay" &&
      query.data &&
      handledTarget.current !== context.request
    ) {
      const [agenda, schedule] = query.data;
      const { id, date } = context.target;
      const row = [...agenda.upcoming, ...agenda.needsConfirmation].find(
        (item) =>
          (item.billId || item.id) === id &&
          (item.dueDate || item.date) === date &&
          item.type === "bill" &&
          item.settlementStatus !== "partial",
      );
      const bill = schedule.items.find((item) => item.id === id);
      if (row && bill) {
        handledTarget.current = context.request;
        setPayment({ bill, row });
      }
      return;
    }
    if (
      context.target &&
      query.data &&
      handledTarget.current !== context.request &&
      target.current
    ) {
      handledTarget.current = context.request;
      target.current.focus();
    }
  }, [context.request, context.target, query.data]);

  async function write(path: string, method: string, data?: unknown) {
    await billsRequest(path, owner, {
      method,
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    await queryClient.invalidateQueries({ queryKey: keyFor(profile, owner) });
    context.changed();
  }
  async function confirmStatement(row: AgendaRow) {
    if (!row.statement) return;
    setChecking(row.id);
    setError("");
    setNotice("");
    try {
      await write(`/api/bills/${encodeURIComponent(row.id)}`, "PUT", {
        amountReviewedStatementDate: row.statement.date,
      });
      setNotice(`${row.name} statement checked`);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Could not check statement",
      );
    } finally {
      setChecking("");
    }
  }

  const toolbar = active
    ? createPortal(
        <div className="pulse-bill-navbar pulse-dashboard-ui">
          <Popover.Root>
            <Popover.Trigger
              render={<Button variant="outline" />}
              aria-label="Bill filters"
            >
              <ListFilter aria-hidden />
              <span>Filters</span>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Positioner
                sideOffset={8}
                align="end"
                className="tw:z-[150]"
              >
                <Popover.Popup className="pulse-dashboard-ui pulse-panel pulse-financial-form tw:w-64 tw:shadow-xl">
                  <label>
                    Show
                    <select
                      id="billsView"
                      value={mode}
                      onChange={(event) => setMode(event.target.value as Mode)}
                    >
                      <option value="upcoming">Upcoming</option>
                      <option value="all">All schedules</option>
                      <option value="paid">Recorded payments</option>
                    </select>
                  </label>
                  <label>
                    Look ahead
                    <select
                      id="billsDays"
                      value={days}
                      onChange={(event) => setDays(event.target.value)}
                    >
                      <option value="30">30 days</option>
                      <option value="60">60 days</option>
                      <option value="90">90 days</option>
                    </select>
                  </label>
                  <label>
                    Order
                    <select
                      value={order}
                      onChange={(event) => setOrder(event.target.value)}
                    >
                      <option value="priority">Priority</option>
                      <option value="date">Due date</option>
                    </select>
                  </label>
                  <label>
                    Group
                    <select
                      id="billsGroup"
                      value={group}
                      onChange={(event) => setGroup(event.target.value)}
                    >
                      <option value="">Household & personal</option>
                      <option value="household">Household</option>
                      <option value="personal">Personal</option>
                    </select>
                  </label>
                  <label>
                    Amount type
                    <select
                      id="billsAmountType"
                      value={kind}
                      onChange={(event) => setKind(event.target.value)}
                    >
                      <option value="">Fixed & variable</option>
                      <option value="fixed">Fixed</option>
                      <option value="variable">Variable</option>
                    </select>
                  </label>
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
          <Button
            aria-label="Add bill"
            onClick={() =>
              setEditor({ name: "", amount: 0, person: defaultOwner })
            }
          >
            <Plus aria-hidden />
            <span>Add bill</span>
          </Button>
        </div>,
        document.getElementById("billsHeaderActions") as HTMLElement,
      )
    : null;

  const [agenda, schedule, catalog] = query.data ?? [];
  const bills = (schedule?.items ?? []).map((bill) => ({
    ...bill,
    lastChargeAccount: agenda?.lastChargeAccounts?.[bill.id || ""],
  }));
  const accounts = agenda?.accounts ?? [];
  const accepts = (row: AgendaRow) =>
    (!group || (row.group || "personal") === group) &&
    (!kind || (row.kind || "fixed") === kind);
  const upcoming = (agenda?.upcoming ?? []).filter(
    (row) => row.status === "upcoming" && accepts(row),
  );
  const cards = upcoming.filter(({ type }) => type === "credit-card");
  const overdueCards = (agenda?.upcoming ?? []).filter(
    (row) =>
      row.type === "credit-card" && row.status === "overdue" && accepts(row),
  );
  const charges = upcoming.filter(({ type }) => type !== "credit-card");
  const accountFor = (row: AgendaRow) =>
    accounts.find(({ id }) => row.accountId === id);
  const cardCharges = charges.filter(
    (charge) => accountFor(charge)?.type === "credit",
  );
  const direct = charges.filter(
    (charge) =>
      charge.direction !== "incoming" &&
      (isDirect(accountFor(charge)) ||
        (!charge.accountId &&
          bills.some(
            (bill) => bill.id === charge.id && bill.frequency === "one-time",
          ))),
  );
  const incoming = charges.filter((row) => row.direction === "incoming");
  const unassigned = charges.filter(
    (charge) =>
      charge.direction !== "incoming" &&
      !cardCharges.includes(charge) &&
      !direct.includes(charge),
  );
  const all = bills.map(fromSchedule).filter(accepts);
  const undated = all.filter(
    (row) =>
      !row.date &&
      bills.some(
        (bill) =>
          bill.id === row.id &&
          bill.frequency === "one-time" &&
          (!bill.status || bill.status === "active"),
      ),
  );
  const paid = (agenda?.paid ?? [])
    .map((row) => {
      const bill = bills.find(({ id }) => id === row.billId);
      return {
        ...row,
        type: "paid",
        kind: bill?.kind || row.kind,
        group: bill?.billGroup || row.group,
      };
    })
    .filter(accepts);
  const statements = upcoming.filter((row) => row.statement?.needsReview);
  const priorityRows = (agenda?.prioritized ?? []).filter(accepts);
  const urgent = priorityRows.filter(
    (row) => row.priority && row.priority.rank < 2,
  );
  const unresolved = (agenda?.prioritized ?? agenda?.needsConfirmation ?? [])
    .filter(accepts)
    .filter((row) => row.priority?.state === "confirmation" || !row.priority);
  const remainingRows = priorityRows.filter(
    (row) => row.priority && row.priority.rank > 3,
  );
  const inactive = (agenda?.inactive ?? [])
    .filter((bill) => !undated.some((row) => row.id === bill.id))
    .map((bill) => ({
      ...fromSchedule(bill),
      status:
        bill.status && bill.status !== "active" ? bill.status : bill.state,
    }))
    .filter(accepts);
  const actions = {
    edit: setEditor,
    pay: (bill: Bill, row: AgendaRow) => setPayment({ bill, row }),
    saveAmount: async (
      id: string,
      dueDate: string,
      amount: number,
      applyTo: AmountScope,
    ) => {
      await write(
        `/api/bills/${encodeURIComponent(id)}/occurrence-amount`,
        "PUT",
        { dueDate, amount, applyTo },
      );
      setNotice("Bill amount updated in Bills, Calendar and Cash Outlook.");
    },
  };
  const list = {
    accounts,
    bills,
    actions,
    categories: catalog?.categories ?? [],
  };
  const transfers = agenda?.sharedTransfers ?? [];

  return (
    <div className="pulse-bills pulse-dashboard-ui">
      {toolbar}
      <p role="status" className="tw:sr-only">
        {notice}
      </p>
      {query.isPending && active && <p role="status">Loading bills…</p>}
      {query.isError && (
        <div className="pulse-status">
          <FormStatus>{query.error.message}</FormStatus>
          <Button variant="outline" onClick={() => query.refetch()}>
            Retry bills
          </Button>
        </div>
      )}
      {error && <FormStatus>{error}</FormStatus>}
      {active && agenda && (
        <>
          <section className="pulse-panel">
            <h2 className="pulse-heading">Upcoming commitments</h2>
            <p className="tw:text-sm tw:text-subtle">
              {dateText(agenda.date)} – {dateText(agenda.end)}
            </p>
            <dl className="pulse-bills-summary">
              <div>
                <dt>Cash needed</dt>
                <dd className="pulse-money">
                  {money(tally(direct) + tally(cards))}
                </dd>
                <dd className="pulse-bill-summary-note">
                  <span className="pulse-money">{money(tally(direct))}</span>{" "}
                  direct ·{" "}
                  <span className="pulse-money">{money(tally(cards))}</span>{" "}
                  card payments
                </dd>
              </div>
              <div>
                <dt>New card charges</dt>
                <dd className="pulse-money">{money(tally(cardCharges))}</dd>
                <dd className="pulse-bill-summary-note">
                  Paid through card statements
                </dd>
              </div>
              {!!unassigned.length && (
                <div>
                  <dt>Payment account needed</dt>
                  <dd className="pulse-money">{money(tally(unassigned))}</dd>
                </div>
              )}
            </dl>
          </section>
          {mode === "upcoming" && order === "priority" && !!urgent.length && (
            <BillList
              {...list}
              title="Overdue and due today"
              rows={urgent}
              canPay
            />
          )}
          {mode === "upcoming" &&
            order === "priority" &&
            !!statements.length && (
              <section className="pulse-panel">
                <h2 className="pulse-heading">Check statement amounts</h2>
                <ul>
                  {statements.map((row) => {
                    const bill = bills.find(({ id }) => id === row.id);
                    const match =
                      context.target?.id === row.id &&
                      context.target.date === row.statement?.date;
                    return (
                      <LedgerRow
                        key={`${row.id}/${row.date}`}
                        name={row.name}
                        value={money(row.amount)}
                        detail={`Statement ${dateText(row.statement?.date || agenda.date)} · Charge ${dateText(row.date || agenda.date)}`}
                        action={
                          <div className="tw:flex tw:flex-wrap tw:gap-2">
                            {bill && (
                              <Button
                                ref={match ? target : undefined}
                                data-review-statement={row.id}
                                variant="outline"
                                onClick={() => setEditor(bill)}
                              >
                                Review amount
                              </Button>
                            )}
                            <Button
                              data-confirm-statement={row.id}
                              variant="ghost"
                              disabled={checking === row.id}
                              onClick={() => confirmStatement(row)}
                            >
                              Amount checked
                            </Button>
                          </div>
                        }
                      />
                    );
                  })}
                </ul>
              </section>
            )}
          {mode === "upcoming" &&
            order === "priority" &&
            !!unresolved.length && (
              <BillList
                {...list}
                title="Needs confirmation"
                rows={unresolved}
                canPay
              />
            )}
          {mode === "upcoming" &&
            agenda.prioritized &&
            (order === "priority" ? (
              <BillList
                {...list}
                title="Scheduled bills"
                rows={remainingRows}
                canPay
              />
            ) : (
              <BillList
                {...list}
                title="Bills by due date"
                rows={[...priorityRows].sort(
                  (a, b) =>
                    (a.dueDate || a.date || "").localeCompare(
                      b.dueDate || b.date || "",
                    ) || a.name.localeCompare(b.name),
                )}
                canPay
              />
            ))}
          {mode === "upcoming" && !agenda.prioritized && (
            <>
              {!!overdueCards.length && (
                <BillList
                  {...list}
                  title="Past-due card payments"
                  rows={overdueCards}
                />
              )}
              <BillList {...list} title="Cash payments" rows={direct} canPay />
              {!!incoming.length && (
                <BillList
                  {...list}
                  title="Expected receipts"
                  rows={incoming}
                  canPay
                />
              )}
              <BillList {...list} title="Credit-card payments" rows={cards} />
              <BillList
                {...list}
                title="Charges to credit cards"
                rows={cardCharges}
                canPay
              />
              {!!unassigned.length && (
                <BillList
                  {...list}
                  title="Payment account needed"
                  rows={unassigned}
                  canPay
                />
              )}
            </>
          )}
          {mode === "paid" && (
            <>
              <BillList {...list} title="Recorded payments" rows={paid} />
              {!!agenda?.offsets?.length && (
                <BillList
                  {...list}
                  title="No-cash adjustments"
                  rows={agenda.offsets.filter(accepts)}
                />
              )}
            </>
          )}
          {mode === "all" && (
            <BillList
              {...list}
              title="All schedules"
              rows={all.filter((row) => !undated.includes(row))}
            />
          )}
          {!!undated.length && (
            <BillList {...list} title="No due date" rows={undated} canPay />
          )}
          {mode !== "all" && !!inactive.length && (
            <BillList
              {...list}
              title="Later, paused and ended"
              rows={inactive}
              collapsed
            />
          )}
          {!!agenda.unscheduledCards?.length && (
            <Disclosure label="Cards missing payment details">
              <ul>
                {agenda.unscheduledCards.map((card) => (
                  <li key={card.id}>
                    <a href={`/accounts/${encodeURIComponent(card.id)}`}>
                      {card.name}
                    </a>{" "}
                    · {card.reason}
                  </li>
                ))}
              </ul>
            </Disclosure>
          )}
          <ScheduledTransfers
            entries={transfers}
            categories={list.categories}
            open={context.openTransfer}
          />
          <RecurringCandidates
            queryKey={keyFor(profile, owner)}
            owner={owner}
            edit={setEditor}
          />
        </>
      )}
      {editor && (
        <BillEditor
          key={editor.id ?? "new"}
          bill={editor}
          accounts={accounts}
          people={people}
          save={(change) =>
            editor.id
              ? write(
                  `/api/bills/${encodeURIComponent(editor.id)}`,
                  "PUT",
                  change,
                )
              : write("/api/bills", "POST", change)
          }
          close={() => setEditor(undefined)}
          remove={() =>
            write(`/api/bills/${encodeURIComponent(editor.id || "")}`, "DELETE")
          }
          repayments={() => editor.id && context.repayments(editor.id)}
        />
      )}
      {payment && (
        <RecordPayment
          row={payment.row}
          close={() => setPayment(undefined)}
          submit={(date, amount) =>
            write(
              `/api/bills/${encodeURIComponent(payment.bill.id || "")}/pay`,
              "POST",
              {
                date,
                amount,
                dueDate: payment.row.dueDate || payment.row.date,
              },
            )
          }
        />
      )}
    </div>
  );
}

export function mountBills(element: HTMLElement) {
  const root = createRoot(element);
  return {
    render: (context: Context) =>
      flushSync(() =>
        root.render(
          <QueryClientProvider client={queryClient}>
            <BillsWorkspace
              key={JSON.stringify([context.profile, context.owner])}
              context={context}
            />
          </QueryClientProvider>,
        ),
      ),
    refresh: (profile: string, owner: string) =>
      queryClient.invalidateQueries({ queryKey: keyFor(profile, owner) }),
    clear: () => flushSync(() => root.render(null)),
  };
}
