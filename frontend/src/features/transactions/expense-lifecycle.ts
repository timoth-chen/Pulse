import type { FinancialCategory } from "../../components/financial/category-select";
import { money } from "../../components/financial/format";
import { readUploadBase64 } from "../imports/upload-routing";

type Scope = {
  profile: string;
  owner: string;
  person: string;
  version: number;
};
type Account = { id: string; name: string; type: string; archived?: boolean };
type Read = <T>(url: string, options?: { signal: AbortSignal }) => Promise<T>;
type Post = <T>(url: string, payload: unknown) => Promise<T>;

function feedback(message: string) {
  const toast = document.createElement("div");
  toast.className =
    "pulse-dashboard-ui tw:fixed tw:bottom-7 tw:left-1/2 tw:z-200 tw:max-w-[85vw] tw:-translate-x-1/2 tw:rounded-xl tw:border tw:border-line tw:bg-panel tw:px-5 tw:py-3 tw:text-sm tw:text-ink tw:shadow-lg";
  toast.setAttribute("role", "status");
  toast.textContent = message;
  document.body.append(toast);
  setTimeout(() => toast.remove(), 5000);
}

export function createExpenseLifecycle({
  scope,
  read,
  post,
  openTransactionForm,
  changed,
}: {
  scope: () => Scope | undefined;
  read: Read;
  post: Post;
  openTransactionForm: () => void;
  changed: () => void;
}) {
  let pending: Promise<typeof import("./expense-entry")> | undefined;
  let close: (() => void) | undefined;
  let revision = 0;

  function clear() {
    revision++;
    close?.();
    close = undefined;
  }

  async function open() {
    clear();
    const context = scope();
    if (!context) return;
    const request = revision;
    const current = () => {
      const latest = scope();
      return (
        revision === request &&
        latest?.profile === context.profile &&
        latest.version === context.version
      );
    };
    const check = () => {
      if (!current())
        throw Error("Reopen expense entry in the selected owner view.");
    };
    try {
      pending ??= import("./expense-entry").catch((reason) => {
        pending = undefined;
        throw reason;
      });
      const { openExpenseDialog } = await pending;
      if (!current()) return;
      const memoryKey = `pulse-expense-account:${context.person}`;
      close = openExpenseDialog({
        async read(signal) {
          const [{ items }, { categories }] = await Promise.all([
            read<{ items: Account[] }>("/api/accounts", { signal }),
            read<{ categories: (FinancialCategory & { type: string })[] }>(
              "/api/transaction-options",
              { signal },
            ),
          ]);
          check();
          const accounts = items.filter(
            (account) =>
              !account.archived &&
              ["credit", "checking", "cash", "savings", "other"].includes(
                account.type,
              ),
          );
          let preferredAccount = "";
          try {
            preferredAccount = localStorage.getItem(memoryKey) || "";
          } catch {}
          return {
            accounts,
            categories: categories.filter(
              (category) =>
                category.type === "expense" ||
                category.name === "Uncategorized",
            ),
            preferredAccount: accounts.some(
              (account) => account.name === preferredAccount,
            )
              ? preferredAccount
              : "",
          };
        },
        openTransactionForm() {
          if (current()) openTransactionForm();
        },
        async save({ receipt, ...values }) {
          let attachment: { name: string; data: string } | undefined;
          if (receipt) {
            if (receipt.size > 5 * 1024 * 1024)
              throw Error("Choose a receipt up to 5 MB.");
            attachment = {
              name: receipt.name,
              data: await readUploadBase64(receipt),
            };
          }
          check();
          const result = await post<{ transaction: { amount: number } }>(
            "/api/expenses?" +
              new URLSearchParams({ scopeOwner: context.owner }),
            {
              ...values,
              person: context.person,
              receipt: attachment,
            },
          );
          if (!current()) return;
          try {
            localStorage.setItem(memoryKey, values.account);
          } catch {}
          feedback(
            `Expense saved · ${money(Math.abs(result.transaction.amount))}`,
          );
          changed();
        },
      });
    } catch (reason) {
      if (current())
        feedback(
          reason instanceof Error
            ? reason.message
            : "Expense entry could not open.",
        );
    }
  }
  return { open, clear };
}
