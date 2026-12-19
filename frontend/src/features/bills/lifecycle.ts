import type { mountBills } from "./main";

type MountedBills = ReturnType<typeof mountBills>;
type Context = Parameters<MountedBills["render"]>[0];
type Scope = Pick<Context, "profile" | "owner" | "defaultOwner" | "people">;

export function createBillsLifecycle({
  element,
  error,
  scope,
  active,
  repayments,
  openTransfer,
}: {
  element: HTMLElement;
  error: HTMLElement;
  scope: () => Scope | undefined;
  active: () => boolean;
  repayments: Context["repayments"];
  openTransfer: Context["openTransfer"];
}) {
  let pending: Promise<typeof import("./main")> | undefined;
  let workspace: MountedBills | undefined;
  let revision = 0;

  async function render(
    initialBill?: Context["initialBill"],
    target?: Context["target"],
  ) {
    const context = scope();
    if (!context) return;
    const request = ++revision;
    const current = () => {
      const latest = scope();
      return (
        request === revision &&
        latest?.profile === context.profile &&
        latest.owner === context.owner
      );
    };
    try {
      pending ??= import("./main").catch((reason) => {
        pending = undefined;
        throw reason;
      });
      const { mountBills } = await pending;
      if (!current()) return;
      workspace ??= mountBills(element);
      error.textContent = "";
      workspace.render({
        ...context,
        request,
        active: active(),
        initialBill,
        target,
        repayments,
        openTransfer,
        changed: () => {
          document.dispatchEvent(new Event("pulse:financial-records-changed"));
          document.dispatchEvent(new Event("pulse-bill-saved"));
        },
      });
      await workspace.refresh(context.profile, context.owner);
    } catch (reason) {
      if (!current()) return;
      if (initialBill && !active()) throw reason;
      error.textContent =
        reason instanceof Error
          ? reason.message
          : "Bills could not load. Try again.";
    }
  }

  return {
    enter: (target?: Context["target"]) => render(undefined, target),
    edit: (bill: NonNullable<Context["initialBill"]>) => render(bill),
    clear() {
      revision++;
      workspace?.clear();
      error.textContent = "";
    },
  };
}
