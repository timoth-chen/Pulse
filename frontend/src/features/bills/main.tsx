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
import { Disclosure } from "../../components/financial/display";
import { dateText, money, today } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import { billsRequest, loadAgenda } from "./api";
import { RecurringCandidates } from "./candidates";
import { BillDocuments } from "./documents";
import { BillEditor } from "./editor";
import type { AmountScope } from "./occurrence-amount";
import { CorrectBillPayment, RecordPayment } from "./payment";
import { BillList, FormStatus } from "./rows";
import { ScheduledTransfers } from "./transfers";
import type { Account, AgendaRow, Bill, TransferSchedule } from "./types";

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
const activeSections = [
  ["overdue", "Overdue"],
  ["confirmation", "Past payments to confirm"],
  ["statement", "Amounts to confirm"],
  ["due-today", "Due today"],
  ["soon", "Due soon"],
  ["scheduled", "Upcoming"],
] as const;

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
  const [history, setHistory] = useState("30");
  const historyDays = mode === "paid" ? history : "30";
  const [order, setOrder] = useState("priority");
  const [editor, setEditor] = useState<Bill>();
  const [correction, setCorrection] = useState<{
    bill: Bill;
    row: AgendaRow;
  }>();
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
    queryKey: [...keyFor(profile, owner), days, historyDays, today()],
    queryFn: ({ signal }) => loadAgenda(owner, days, signal, historyDays),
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
  async function confirmPayment(
    bill: Bill,
    row: AgendaRow,
    date: string,
    amount: number,
  ) {
    const dueDate = row.dueDate || row.date;
    const result = await billsRequest<{ bill: Bill; payment?: AgendaRow }>(
      `/api/bills/${encodeURIComponent(bill.id || "")}/pay`,
      owner,
      { method: "POST", body: JSON.stringify({ date, amount, dueDate }) },
    );
    if (result.payment) {
      await queryClient.cancelQueries({ queryKey: keyFor(profile, owner) });
      const recorded = result.payment;
      const keep = (item: AgendaRow) =>
        (item.billId || item.id) !== bill.id ||
        (item.dueDate || item.date) !== (dueDate || date);
      queryClient.setQueriesData<Awaited<ReturnType<typeof loadAgenda>>>(
        { queryKey: keyFor(profile, owner) },
        (current) =>
          current && [
            {
              ...current[0],
              upcoming: current[0].upcoming.filter(keep),
              needsConfirmation: current[0].needsConfirmation.filter(keep),
              prioritized: current[0].prioritized?.filter(keep),
              paid: [
                ...current[0].paid.filter((item) => item.id !== recorded.id),
                recorded,
              ].sort((left, right) =>
                (right.date ?? "").localeCompare(left.date ?? ""),
              ),
            },
            {
              items: current[1].items.map((item) =>
                item.id === bill.id ? result.bill : item,
              ),
            },
            current[2],
          ],
      );
    }
    setNotice(
      `${row.name} marked paid. The recorded confirmation is in Completed payments.`,
    );
    context.changed();
    void queryClient.invalidateQueries({ queryKey: keyFor(profile, owner) });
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
        <div className="pulse-bill-navbar pulse-dashboard-ui tw:flex tw:gap-2">
          <Popover.Root>
            <Popover.Trigger
              render={
                <Button
                  variant="outline"
                  className="tw:max-[640px]:w-control! tw:max-[640px]:min-w-control! tw:max-[640px]:p-0!"
                />
              }
              aria-label="Bill filters"
            >
              <ListFilter aria-hidden />
              <span className="tw:max-[640px]:hidden">Filters</span>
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
                      <option value="upcoming">Active payments</option>
                      <option value="all">All schedules</option>
                      <option value="paid">Completed payments</option>
                    </select>
                  </label>
                  {mode === "paid" ? (
                    <label>
                      Payment history
                      <select
                        value={history}
                        onChange={(event) => setHistory(event.target.value)}
                      >
                        <option value="30">30 days</option>
                        <option value="90">90 days</option>
                        <option value="365">1 year</option>
                        <option value="all">All payments</option>
                      </select>
                    </label>
                  ) : (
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
                  )}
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
            className="tw:max-[640px]:w-control! tw:max-[640px]:min-w-control! tw:max-[640px]:p-0!"
            onClick={() =>
              setEditor({ name: "", amount: 0, person: defaultOwner })
            }
          >
            <Plus aria-hidden />
            <span className="tw:max-[640px]:hidden">Add bill</span>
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
  const priorityRows = (agenda?.prioritized ?? []).filter(
    (row) =>
      accepts(row) &&
      row.priority?.state !== "awaiting-bank-match" &&
      !row.manualConfirmation &&
      row.settlementStatus !== "asserted",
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
    correct: (bill: Bill, row: AgendaRow) => setCorrection({ bill, row }),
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
    scope: { profile, owner },
    accounts,
    bills,
    actions,
    categories: catalog?.categories ?? [],
    statementTarget: (row: AgendaRow) =>
      context.target?.id === row.id &&
      context.target.date === row.statement?.date
        ? target
        : undefined,
    confirmStatement,
    checking,
  };
  const transfers = agenda?.sharedTransfers ?? [];

  return (
    <div className="pulse-bills pulse-dashboard-ui tw:grid tw:gap-4 tw:[&_.pulse-financial-item[data-action=true]>.pulse-financial-row]:basis-48!">
      {toolbar}
      <p
        role="status"
        className="tw:m-0 tw:empty:hidden tw:text-sm tw:text-positive"
      >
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
          <BillDocuments
            {...{ profile, owner, people, defaultOwner, bills, accounts }}
            categories={list.categories}
            changed={async (message) => {
              setNotice(message);
              await queryClient.invalidateQueries({
                queryKey: keyFor(profile, owner),
              });
              context.changed();
            }}
          />
          <section className="pulse-panel">
            <h2 className="pulse-heading">Upcoming commitments</h2>
            <p className="tw:text-sm tw:text-subtle">
              {dateText(agenda.date)} – {dateText(agenda.end)}
            </p>
            <dl className="pulse-bills-summary tw:mt-3 tw:flex tw:flex-wrap tw:gap-x-8 tw:gap-y-3 tw:[&>div]:flex-[1_1_10rem] tw:[&_dt]:text-[0.8125rem] tw:[&_dt]:text-subtle">
              <div>
                <dt>Upcoming bills</dt>
                <dd className="pulse-money tw:text-xl tw:font-[650]">
                  {money(
                    tally(
                      charges.filter(
                        (row) =>
                          row.type === "bill" && row.direction !== "incoming",
                      ),
                    ),
                  )}
                </dd>
                <dd className="tw:text-sm tw:text-subtle">
                  Past amounts to check{" "}
                  {money(
                    tally(
                      priorityRows.filter(
                        (row) =>
                          row.type === "bill" &&
                          row.status === "unconfirmed" &&
                          row.direction !== "incoming",
                      ),
                    ),
                  )}
                </dd>
              </div>
              <div>
                <dt>Cash needed</dt>
                <dd className="pulse-money tw:text-xl tw:font-[650]">
                  {money(tally(direct) + tally(cards))}
                </dd>
                <dd className="pulse-bill-summary-note tw:text-[0.8125rem] tw:text-subtle">
                  <span className="pulse-money">{money(tally(direct))}</span>{" "}
                  direct ·{" "}
                  <span className="pulse-money">{money(tally(cards))}</span>{" "}
                  card payments
                </dd>
              </div>
              <div>
                <dt>New card charges</dt>
                <dd className="pulse-money tw:text-xl tw:font-[650]">
                  {money(tally(cardCharges))}
                </dd>
                <dd className="pulse-bill-summary-note tw:text-[0.8125rem] tw:text-subtle">
                  Paid through card statements
                </dd>
              </div>
              {!!unassigned.length && (
                <div>
                  <dt>Payment account needed</dt>
                  <dd className="pulse-money tw:text-xl tw:font-[650]">
                    {money(tally(unassigned))}
                  </dd>
                </div>
              )}
            </dl>
          </section>
          {mode === "upcoming" &&
            order === "priority" &&
            activeSections.map(([state, title]) => {
              const rows = priorityRows.filter(
                (row) => row.priority?.state === state,
              );
              return (
                rows.length > 0 && (
                  <BillList
                    key={state}
                    {...list}
                    title={title}
                    sectionState={state}
                    rows={rows}
                    canPay
                  />
                )
              );
            })}
          {mode === "upcoming" &&
            agenda.prioritized &&
            order === "date" &&
            !!priorityRows.length && (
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
            )}
          {mode === "upcoming" && !agenda.prioritized && (
            <>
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
              <BillList
                {...list}
                title="Completed payments"
                rows={paid}
                allowCorrections
              />
              <BillList
                {...list}
                title="Payment corrections"
                rows={(agenda?.corrections || []).filter(accepts)}
              />
              {!!agenda?.offsets?.length && (
                <BillList
                  {...list}
                  title="No-cash adjustments"
                  rows={agenda.offsets.filter(accepts)}
                />
              )}
            </>
          )}
          {mode === "upcoming" && !!paid.length && (
            <BillList
              {...list}
              title="Completed payments"
              rows={paid}
              allowCorrections
              collapsed
            />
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
            scope={list.scope}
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
          owner={owner}
          profile={profile}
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
      {correction && (
        <CorrectBillPayment
          row={correction.row}
          close={() => setCorrection(undefined)}
          submit={() =>
            write(
              `/api/bills/${encodeURIComponent(correction.bill.id || "")}/payments/${encodeURIComponent(correction.row.id)}/correct`,
              "POST",
              { transactionId: correction.row.transactionId },
            )
          }
        />
      )}
      {payment && (
        <RecordPayment
          row={payment.row}
          close={() => setPayment(undefined)}
          submit={(date, amount) =>
            confirmPayment(payment.bill, payment.row, date, amount)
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
