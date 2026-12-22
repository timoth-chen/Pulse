import type { Loan, Projection } from "./types";
import type { mountLoanWorkspace } from "./workspace";

type Scope = {
  profile: string;
  owner: string;
  person: string;
  version: number;
};
type Choice = { value: string; label: string };
type Account = { id: string; name: string; type?: string; archived?: boolean };

export function createLoansLifecycle({
  host,
  actions,
  status,
  scope,
  view,
  read,
  write,
  update,
  remove,
  owners,
  accountName,
  detail,
  currentDetail,
  refreshDetail,
  refreshAccounts,
  refreshForecast,
  navigate,
}: {
  host: HTMLElement;
  actions: HTMLElement;
  status: HTMLElement;
  scope: () => Scope | undefined;
  view: () => string;
  read: <T>(path: string, options?: RequestInit) => Promise<T>;
  write: (path: string, body: unknown) => Promise<unknown>;
  update: (path: string, body: unknown) => Promise<unknown>;
  remove: (path: string) => Promise<unknown>;
  owners: () => Choice[];
  accountName: (id: string) => string | undefined;
  detail: (key: string) => Promise<void>;
  currentDetail: () => string | null;
  refreshDetail: () => Promise<void>;
  refreshAccounts: () => Promise<void>;
  refreshForecast: () => void;
  navigate: (route: "payoff") => void;
}) {
  let render: ReturnType<typeof mountLoanWorkspace> | undefined;
  let closeEditor: (() => void) | undefined;
  let overviewRevision = 0;
  let editorRevision = 0;

  function session() {
    const selected = scope();
    if (!selected) return;
    const route = view();
    const path = location.pathname;
    return {
      ...selected,
      scoped: (url: string) =>
        `${url}?${new URLSearchParams({ scopeOwner: selected.owner })}`,
      current() {
        const next = scope();
        return (
          next?.profile === selected.profile &&
          next.owner === selected.owner &&
          next.version === selected.version &&
          view() === route &&
          location.pathname === path
        );
      },
    };
  }

  function clear() {
    overviewRevision++;
    editorRevision++;
    render?.();
    closeEditor?.();
    closeEditor = undefined;
  }

  const errorText = (error: unknown) =>
    error instanceof Error ? error.message : String(error);

  async function load() {
    const capture = session();
    if (!capture || view() !== "payoff") return;
    const number = ++overviewRevision;
    const current = () => overviewRevision === number && capture.current();
    const check = () => {
      if (!current())
        throw Error("The owner view changed. Reopen the payoff plan.");
    };
    try {
      const module = await import("./workspace");
      if (!current()) return;
      render ??= module.mountLoanWorkspace(host, actions);
      status.textContent = "";
      render({
        scope: [capture.profile, capture.owner],
        async read(signal) {
          check();
          const data = await read<{ loans: Loan[] }>(
            capture.scoped("/api/loans-overview"),
            { signal },
          );
          check();
          if (!Array.isArray(data.loans))
            throw Error("Could not read the recorded loans.");
          return data;
        },
        async preview(id, terms, signal) {
          check();
          const data = await read<Projection>(
            capture.scoped(`/api/loans/${encodeURIComponent(id)}/preview`),
            {
              method: "POST",
              body: JSON.stringify(terms),
              signal,
            },
          );
          check();
          if (!Array.isArray(data.schedule))
            throw Error("Could not read the payoff estimate.");
          return data;
        },
        async update(id, terms) {
          check();
          await update(
            capture.scoped(`/api/loans/${encodeURIComponent(id)}`),
            terms,
          );
          module.invalidateLoans(capture.profile);
          document.dispatchEvent(new Event("pulse:financial-records-changed"));
          if (current()) {
            refreshForecast();
            void refreshDetail();
          }
        },
        edit(loan) {
          if (current()) void edit(loan);
        },
        details(id) {
          if (current()) void detail(`loan:${id}`);
        },
        accountName: (id) =>
          id
            ? (accountName(id) ?? "Funding account outside this view")
            : "Not set",
      });
    } catch (error) {
      if (current()) status.textContent = errorText(error);
    }
  }

  async function edit(loan?: Loan) {
    const capture = session();
    if (!capture) return;
    const revision = ++editorRevision;
    const current = () => revision === editorRevision && capture.current();
    const check = () => {
      if (!current()) throw Error("The owner view changed. Reopen the loan.");
    };
    try {
      const [{ openLoanForm }, module, { items }] = await Promise.all([
        import("./loan-editor"),
        import("./workspace"),
        read<{ items: Account[] }>("/api/accounts"),
      ]);
      if (!current()) return;
      closeEditor?.();
      const available = items.filter((account) => !account.archived);
      const accounts = [
        { value: "", label: "Not set" },
        ...available.map(({ id, name }) => ({ value: id, label: name })),
      ];
      if (
        loan?.payFromAccountId &&
        !accounts.some(({ value }) => value === loan.payFromAccountId)
      )
        accounts.push({
          value: loan.payFromAccountId,
          label: "Current payment account",
        });
      const people = [
        { value: "", label: "Unassigned" },
        ...owners(),
        { value: "Household / Joint", label: "Joint household" },
      ];
      if (loan?.person && !people.some(({ value }) => value === loan.person))
        people.push({ value: loan.person, label: loan.person });
      const endpoint = loan
        ? capture.scoped(`/api/loans/${encodeURIComponent(loan.id)}`)
        : "/api/loans";
      const saved = (deleted = false) => {
        module.invalidateLoans(capture.profile);
        document.dispatchEvent(new Event("pulse:financial-records-changed"));
        if (!current()) return;
        if (deleted && loan && currentDetail() === `loan:${loan.id}`) {
          navigate("payoff");
          return;
        }
        void refreshDetail();
        if (view() === "accounts") void refreshAccounts();
        refreshForecast();
      };
      closeEditor = openLoanForm({
        loan,
        owner: capture.person,
        accounts,
        owners: people,
        assets: available
          .filter(({ type }) => type === "other")
          .map(({ id, name }) => ({ value: id, label: name })),
        async save(values) {
          check();
          await (loan ? update(endpoint, values) : write(endpoint, values));
          saved();
        },
        remove: loan
          ? async () => {
              check();
              await remove(endpoint);
              saved(true);
            }
          : null,
      });
    } catch (error) {
      if (current())
        (document.getElementById("detailMsg") ?? status).textContent =
          errorText(error);
    }
  }

  return { clear, edit, load };
}
