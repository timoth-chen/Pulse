import type { mountTransactionAttachments } from "./attachments";
import type { mountTransactionContribution } from "./contribution";
import type { mountTransactionRelationship } from "./relationships";

type Attachments = Parameters<typeof mountTransactionAttachments>[1];
type Attachment = Awaited<ReturnType<Attachments["add"]>>;
type Contribution = Parameters<typeof mountTransactionContribution>[1];
type Transfer = Extract<
  Parameters<typeof mountTransactionRelationship>[1],
  { kind: "transfer" }
>;
type Purchase = Extract<
  Parameters<typeof mountTransactionRelationship>[1],
  { kind: "purchase" }
>;
type Candidate = Awaited<ReturnType<Transfer["load"]>>[number];

type Transaction = {
  id: string;
  amount: number;
  date: string;
  category?: string;
  accountOwners?: string[];
  personResolved?: string;
  person?: string;
  transferLinkId?: string;
  isTransfer?: boolean;
};
type Transport = {
  read: <Result>(url: string) => Promise<Result>;
  send: <Result>(
    url: string,
    value: Record<string, unknown>,
  ) => Promise<Result>;
  change: (url: string, value: Record<string, unknown>) => Promise<unknown>;
  remove: (url: string) => Promise<unknown>;
};

export function transactionDetailRequests<RecordType extends Transaction>(
  transaction: RecordType,
  owner: string,
  current: () => boolean,
  transport: Transport,
) {
  const { id, amount, date, isTransfer } = transaction;
  const url = `/api/transactions/${encodeURIComponent(id)}`;
  const scope = `?scopeOwner=${encodeURIComponent(owner)}`;
  const attachmentUrl = `${url}/attachments${scope}`;
  const postingMonth = date.slice(0, 7);
  const ensureCurrent = () => {
    if (!current())
      throw new Error("Open the current transaction to continue.");
  };
  const change = (values: Record<string, unknown>) => {
    ensureCurrent();
    return transport.change(url + scope, values);
  };

  return {
    async read() {
      ensureCurrent();
      return (await transport.read<{ transaction: RecordType }>(url + scope))
        .transaction;
    },
    change,
    remove() {
      ensureCurrent();
      return transport.remove(url + scope);
    },
    unlink() {
      ensureCurrent();
      return transport.remove(
        `/api/transfer-links/${encodeURIComponent(transaction.transferLinkId ?? "")}${scope}`,
      );
    },
    transfer(
      update: (write: () => Promise<unknown>) => Promise<void>,
    ): Transfer {
      return {
        kind: "transfer",
        classified: !!isTransfer,
        async load() {
          ensureCurrent();
          return (
            await transport.read<{ candidates: Candidate[] }>(
              `${url}/transfer-candidates${scope}`,
            )
          ).candidates;
        },
        link: (other) =>
          update(() =>
            transport.send(`/api/transfer-links${scope}`, {
              fromTransactionId: amount < 0 ? id : other,
              toTransactionId: amount > 0 ? id : other,
            }),
          ),
        classify: () =>
          update(() =>
            change({
              manualTransfer: !isTransfer,
              category: isTransfer
                ? amount > 0
                  ? "Other Income"
                  : "Uncategorized"
                : "Transfer",
            }),
          ),
      };
    },
    async purchase(
      update: (write: () => Promise<unknown>) => Promise<void>,
    ): Promise<Purchase> {
      ensureCurrent();
      const { profiles } = await transport.read<{
        profiles: { name: string }[];
      }>("/api/profiles");
      ensureCurrent();
      const people = profiles.map(({ name }) => name);
      const owners = transaction.accountOwners?.length
        ? transaction.accountOwners
        : [transaction.personResolved || transaction.person];
      return {
        kind: "purchase",
        total: Math.abs(amount),
        people,
        creditors: people.filter((name) => owners.includes(name)),
        track: (creditor, debtor, amount) =>
          update(() =>
            transport.send(`/api/reimbursements${scope}`, {
              transactionId: id,
              creditor,
              debtor,
              amount,
            }),
          ),
      };
    },
    attachments: {
      async list() {
        ensureCurrent();
        return (
          await transport.read<{ attachments: Attachment[] }>(attachmentUrl)
        ).attachments;
      },
      async add(file, data) {
        ensureCurrent();
        return (
          await transport.send<{ attachment: Attachment }>(attachmentUrl, {
            name: file.name,
            data,
          })
        ).attachment;
      },
      download: (attachment) =>
        `/api/attachments/${encodeURIComponent(attachment)}${scope}`,
    } satisfies Attachments,
    contribution(refresh: () => Promise<unknown>): Contribution {
      return {
        amount,
        postingMonth,
        async load() {
          ensureCurrent();
          const { sharedBills } = await transport.read<{
            sharedBills: {
              id: string;
              name: string;
              shared?: boolean;
              category?: string;
              shares?: Record<string, number>;
            }[];
          }>(`/api/budget-workspace${scope}&month=${postingMonth}`);
          ensureCurrent();
          const receiver = transaction.personResolved || transaction.person;
          return sharedBills
            .filter(
              ({ shared, category }) =>
                shared && category === transaction.category,
            )
            .map(({ id, name, shares }) => ({
              id,
              name,
              people: Object.entries(shares ?? {})
                .filter(([name, portion]) => portion > 0 && name !== receiver)
                .map(([name]) => name),
            }))
            .filter(({ people }) => people.length);
        },
        async save(link) {
          ensureCurrent();
          await transport.send(`/api/budget-workspace/repayment${scope}`, {
            ...link,
            transactionId: id,
          });
          if (current()) await refresh();
        },
      };
    },
  };
}
