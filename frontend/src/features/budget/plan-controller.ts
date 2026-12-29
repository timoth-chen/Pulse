import type { Bill } from "../bills/types";
import { mountAdvancedAllocation } from "./advanced-allocation";
import type { Plan } from "./category-rows";
import {
  type BudgetEntry,
  type BudgetSnapshot,
  billsForRow,
  modelPlan,
  orderRows,
  ownerForAllocation,
  planEntries,
  type RowIdentity,
  sharedCapEntry,
} from "./plan";
import { mountQuickAllocation } from "./quick-allocation";
import type { createBudgetReviewLifecycle } from "./review-lifecycle";

type Review = ReturnType<typeof createBudgetReviewLifecycle>;
type Session = {
  month: string;
  profile: string;
  owner: string;
  person: string;
  current: () => boolean;
};

export function createBudgetPlanController({
  status,
  session,
  owners,
  read,
  write,
  update,
  refresh,
  reviews,
  editBill,
}: {
  status: HTMLElement;
  session: () => Session | undefined;
  owners: () => { label: string; value: string }[];
  read: <T>(url: string) => Promise<T>;
  write: (url: string, value: unknown) => Promise<unknown>;
  update: (url: string, value: unknown) => Promise<unknown>;
  refresh: () => Promise<void>;
  reviews: Review;
  editBill: (bill: Bill) => Promise<unknown>;
}) {
  let quick: ReturnType<typeof mountQuickAllocation> | undefined;
  let closeAdvanced: ReturnType<typeof mountAdvancedAllocation> | undefined;
  let data: BudgetSnapshot | undefined;
  const collapsed = new Set<string>();

  function closeQuick() {
    quick?.close();
    quick = undefined;
  }

  function clear() {
    closeQuick();
    closeAdvanced?.();
    closeAdvanced = undefined;
    data = undefined;
  }

  const scoped = (path: string, owner: string) =>
    owner ? `${path}?${new URLSearchParams({ scopeOwner: owner })}` : path;

  function check(capture: Session) {
    if (!capture.current())
      throw Error(
        "The budget month or owner view changed. Reopen the allocation.",
      );
  }

  function fail(error: unknown, capture: Session) {
    if (capture.current())
      status.textContent =
        error instanceof Error ? error.message : String(error);
  }

  async function updated(capture: Session) {
    document.dispatchEvent(new Event("pulse:financial-records-changed"));
    if (capture.current()) await refresh();
  }

  function add(host: HTMLElement, section?: string) {
    const capture = session();
    const snapshot = data;
    if (!capture || !snapshot || !host.isConnected) return;
    if (quick?.host.isConnected && quick.host.parentElement === host) {
      quick.focus();
      return;
    }
    try {
      closeQuick();
      quick = mountQuickAllocation(host, {
        catalog: snapshot.catalog.filter((row) =>
          section ? row.type === "expense" : row.type !== "transfer",
        ),
        async save(entry, amount) {
          check(capture);
          if (data !== snapshot)
            throw Error("The Budget changed. Reopen the allocation.");
          await write(scoped("/api/budget-workspace/allocate", capture.owner), {
            ...entry,
            month: capture.month,
            apply: "month",
            person: ownerForAllocation(capture.owner, capture.person),
            group: section || "Flexible",
            amount,
          });
          await updated(capture);
        },
      });
      quick.focus();
    } catch (error) {
      fail(error, capture);
    }
  }

  function allocation(
    row: BudgetEntry,
    snapshot: BudgetSnapshot,
    capture: Session,
  ) {
    if (!capture.current()) return;
    const { owner, person, month } = capture;
    try {
      closeAdvanced?.();
      closeAdvanced = mountAdvancedAllocation({
        row: {
          ...row,
          person: row.person ?? ownerForAllocation(owner, person),
        },
        month,
        catalog: snapshot.catalog.filter(({ type }) => type !== "transfer"),
        owners: [
          { value: "", label: "Everyone" },
          { value: "Household / Joint", label: "Joint account spending" },
          ...owners(),
        ],
        related: snapshot.sharedBills.filter(
          ({ category }) => category === row.category,
        ),
        async editBill(id) {
          const { bill } = await read<{ bill: Bill }>(
            scoped(
              `/api/budget-workspace/shared-bills/${encodeURIComponent(id)}`,
              owner,
            ),
          );
          if (capture.current()) await editBill(bill);
        },
        async save(entry) {
          check(capture);
          await write(scoped("/api/budget-workspace/allocate", owner), {
            ...entry,
            ids: row.ids || [],
            month,
          });
          await updated(capture);
        },
        remove: row.ids?.length
          ? () => reviews.remove(row.category, row.ids ?? [])
          : undefined,
      });
    } catch (error) {
      fail(error, capture);
    }
  }

  function preference<T>(key: string, fallback: T): T {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback;
    } catch {
      return fallback;
    }
  }

  function store(key: string, value: unknown) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      return;
    }
  }

  function render(
    snapshot: BudgetSnapshot,
    draw: (plan: Plan) => void,
    showEmpty: boolean,
  ) {
    const capture = session();
    if (!capture) return;
    closeQuick();
    data = snapshot;
    const { owner, person, profile, month } = capture;
    const people = owners().map(({ value }) => value);
    const key = JSON.stringify([profile, owner, month]);
    const hiddenKey = `pulse-budget-hidden:${key}`;
    const sectionKey = `pulse-budget-sections:${profile}:${owner || "everyone"}`;
    const hidden = () => {
      const saved = preference<RowIdentity[]>(hiddenKey, []);
      return Array.isArray(saved) ? saved : [];
    };

    const repaint = () => {
      if (capture.current() && data === snapshot)
        render(snapshot, draw, showEmpty);
    };

    draw({
      ...modelPlan(snapshot, {
        owner,
        profile,
        person,
        people,
        showEmpty,
        collapsed,
        hidden: hidden(),
        openSections: preference(sectionKey, {}),
      }),
      key,
      onRestore(type, group) {
        store(
          hiddenKey,
          hidden().filter(
            (row) => row.budgetType !== type || (group && row.group !== group),
          ),
        );
        repaint();
      },
      onFamily(id, open) {
        if (open) collapsed.delete(id);
        else collapsed.add(id);
      },
      onSection(kind, open) {
        store(sectionKey, { ...preference(sectionKey, {}), [kind]: open });
      },
      onTransactions: reviews.ledger,
      async saveUtility(id, dueDate, amount, applyTo) {
        check(capture);
        await update(
          scoped(
            `/api/bills/${encodeURIComponent(id)}/occurrence-amount`,
            owner,
          ),
          { dueDate, amount, applyTo },
        );
        if (capture.current()) await refresh();
      },
      onAdd: (kind, host) => add(host, kind),
      onReviewCredit: reviews.repayments,
      onAllowance: () =>
        allocation(
          {
            targetType: "pool",
            category: "Flexible",
            budgetType: "expense",
            group: "Flexible",
            amount: 0,
          },
          snapshot,
          capture,
        ),
      actions({ entry }) {
        const row = sharedCapEntry(entry);
        const actions: ReturnType<Plan["actions"]> = [];
        const push = (label: string, run: () => void, danger = false) =>
          actions.push({ label, run, danger });
        push("Set budget limit or rollover", () =>
          allocation(row, snapshot, capture),
        );
        const bills = billsForRow(
          snapshot,
          entry.category,
          entry.person || "",
          entry.group,
        );
        for (const bill of bills) {
          const suffix = bills.length > 1 ? ` · ${bill.name}` : "";
          if (people.length >= 2)
            push(
              (bill.shared ? "Stop sharing bill" : "Share bill equally") +
                suffix,
              async () => {
                try {
                  check(capture);
                  const cents = Math.floor(10000 / people.length);
                  const remainder = 10000 - cents * people.length;
                  const budgetShares = bill.shared
                    ? {}
                    : Object.fromEntries(
                        people.map((name, index) => [
                          name,
                          (cents + (index < remainder ? 1 : 0)) / 100,
                        ]),
                      );
                  await update(
                    scoped(`/api/bills/${encodeURIComponent(bill.id)}`, owner),
                    { budgetShares },
                  );
                  if (capture.current()) await refresh();
                } catch (error) {
                  fail(error, capture);
                }
              },
            );
          if (bill.shared)
            push(`Manage shared contributions${suffix}`, () =>
              reviews.repayments(bill.id),
            );
          push(`Edit bill${suffix}`, async () => {
            try {
              check(capture);
              const { bill: record } = await read<{ bill: Bill }>(
                scoped(
                  `/api/budget-workspace/shared-bills/${encodeURIComponent(bill.id)}`,
                  owner,
                ),
              );
              if (capture.current()) await editBill(record);
            } catch (error) {
              fail(error, capture);
            }
          });
        }
        push("Hide row", () => {
          if (!capture.current()) return;
          const { category, person, budgetType, group } = entry;
          store(hiddenKey, [
            ...hidden(),
            { category, person, budgetType, group },
          ]);
          repaint();
          status.textContent = "Row hidden. Amounts still count in totals.";
        });
        if (
          entry.ids?.length ||
          (entry.sharedCap && (!owner || entry.sharedCap.person === person))
        )
          push(
            "Remove allocation",
            () => reviews.remove(row.category, row.ids ?? []),
            true,
          );
        return actions;
      },
      fields({ entry }) {
        return planEntries(snapshot, entry, owner, person, people).map(
          (entry) => ({
            label: entry.householdAmount
              ? "Household planned amount"
              : `${entry.person ? `${entry.person} ` : ""}planned amount`,
            value: Number(entry.amount ?? 0),
            entry,
          }),
        );
      },
      async save(fields, values) {
        check(capture);
        const allocations = fields.flatMap(({ entry, value }, index) =>
          value === values[index]
            ? []
            : [{ ...entry, amount: values[index], month, apply: "month" }],
        );
        if (allocations.length) {
          await write(scoped("/api/budget-workspace/allocate-inline", owner), {
            allocations,
          });
          await updated(capture);
        }
      },
      async saveShare(share, values) {
        check(capture);
        const budgetShares = Object.fromEntries(
          share.people.map(({ name }, index) => [name, values[index]]),
        );
        await update(
          scoped(
            `/api/budget-workspace/shared-bills/${encodeURIComponent(share.id)}/shares`,
            owner,
          ),
          { budgetShares, previous: share.previous },
        );
        await updated(capture);
      },
    });
  }

  return {
    render,
    clear,
    add,
    reorder: () => data && reviews.order(orderRows(data)),
  };
}
