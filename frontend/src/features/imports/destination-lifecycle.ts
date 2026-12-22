import type { createImportSetup } from "./setup";

type Setup = ReturnType<typeof createImportSetup>;
type Fields = ReturnType<Setup["read"]>;
type Current = () => boolean;
type Scope = { profile: string; version: number };
type ReceiptTransaction = { id: string; scopePartial?: boolean };

export function createImportDestination({
  setup,
  read,
  scope,
  preferredOwner,
  publish,
}: {
  setup: Setup;
  read: <T>(url: string) => Promise<T>;
  scope: () => Scope | undefined;
  preferredOwner: () => string;
  publish: () => void;
}) {
  let revision = 0;

  function scopedUrl(url: string) {
    const person = setup.read().person;
    const path = new URL(url, location.origin);
    if (person) {
      path.searchParams.set("importOwner", person);
      path.searchParams.set(
        "scopeOwner",
        person === "__everyone__" ? "" : person,
      );
    }
    return path.pathname + path.search;
  }

  async function refreshAccounts(current: Current) {
    const session = scope();
    const { person } = setup.read();
    const valid = () => {
      const active = scope();
      return (
        !!session &&
        current() &&
        active?.profile === session.profile &&
        active.version === session.version &&
        setup.read().person === person
      );
    };
    try {
      if (!valid()) return;
      if (!person) {
        setup.write({
          accounts: [],
          account: "",
          owner: "",
          explicitOwner: false,
        });
        return;
      }
      const { items } = await read<{ items: Fields["accounts"] }>(
        scopedUrl("/api/accounts"),
      );
      if (valid()) setup.write({ accounts: items });
    } finally {
      if (valid()) {
        setup.write({ pending: false });
        publish();
      }
    }
  }

  function supersede() {
    const selection = ++revision;
    return () => selection === revision;
  }

  async function loadPeople(
    reset: boolean,
    incomingOwner: string | undefined,
    current: Current,
  ) {
    const selection = supersede();
    const valid = () => selection() && current();
    const { items } = await read<{ items: Fields["people"] }>("/api/owners");
    if (!valid()) return;
    const people = items.filter(
      ({ value }) => value && !value.startsWith("__"),
    );
    const previous = reset ? "" : setup.read().person;
    const desired = incomingOwner || previous || preferredOwner();
    const person =
      desired === "__everyone__" ||
      people.some(({ value }) => value === desired)
        ? desired
        : people.length === 1
          ? people[0].value
          : "";
    setup.write({ people, person, accounts: [], pending: true });
    publish();
    await refreshAccounts(valid);
  }

  async function receipt<Transaction extends ReceiptTransaction>(
    id: string,
    current: Current,
  ) {
    const person = setup.read().person;
    const { transaction } = await read<{ transaction: Transaction }>(
      scopedUrl(`/api/transactions/${encodeURIComponent(id)}`),
    );
    if (!current() || setup.read().person !== person) return;
    return transaction;
  }

  return { scopedUrl, loadPeople, refreshAccounts, supersede, receipt };
}
