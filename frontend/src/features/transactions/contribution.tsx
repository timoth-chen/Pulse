import { useState } from "react";
import { createRoot } from "react-dom/client";
import { money, monthText } from "../../components/financial/format";
import { Button } from "../../components/ui/button";

type Bill = { id: string; name: string; people: string[] };
type Props = {
  amount: number;
  postingMonth: string;
  load: () => Promise<Bill[]>;
  save: (link: {
    billId: string;
    person: string;
    month: string;
  }) => Promise<void>;
};

function Contribution({ amount, postingMonth, load, save }: Props) {
  const [bills, setBills] = useState<Bill[]>();
  const [billId, setBillId] = useState("");
  const [person, setPerson] = useState("");
  const [month, setMonth] = useState(postingMonth);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const bill = bills?.find(({ id }) => id === billId);
  return (
    <section aria-label="Shared contribution" className="tw:grid tw:gap-2">
      {!bills && !notice && (
        <Button
          type="button"
          variant="ghost"
          size="compact"
          className="tw:justify-self-start"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              setBills(await load());
            } catch (cause) {
              setError(
                cause instanceof Error
                  ? cause.message
                  : "Could not load shared bills",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Loading shared bills…" : "Link shared contribution"}
        </Button>
      )}
      {bills && !bills.length && (
        <p role="status">No shared bill uses this transaction’s category</p>
      )}
      {!!bills?.length && (
        <form
          className="tw:grid tw:gap-3"
          onSubmit={async (event) => {
            event.preventDefault();
            if (
              busy ||
              !bill ||
              !bill.people.includes(person) ||
              !/^\d{4}-\d{2}$/.test(month)
            )
              return;
            setBusy(true);
            setError("");
            try {
              await save({ billId, person, month });
              setNotice(
                `${money(amount)} linked to ${bill.name} for ${monthText(month)}`,
              );
              setBills(undefined);
            } catch (cause) {
              setError(
                cause instanceof Error
                  ? cause.message
                  : "Could not link the contribution",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <p>
            Link this {money(amount)} deposit to an explicit bill month. Its
            recorded cash amount stays the same.
          </p>
          <label>
            Shared bill
            <select
              aria-label="Shared bill"
              value={billId}
              required
              disabled={busy}
              onChange={(event) => {
                setBillId(event.currentTarget.value);
                setPerson("");
              }}
            >
              <option value="">Choose a shared bill</option>
              {bills.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Sent by
            <select
              aria-label="Sent by"
              value={person}
              required
              disabled={busy || !bill}
              onChange={(event) => setPerson(event.currentTarget.value)}
            >
              <option value="">Choose the sender</option>
              {bill?.people.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <label>
            Bill month
            <input
              aria-label="Bill month"
              type="month"
              value={month}
              required
              disabled={busy}
              onChange={(event) => setMonth(event.currentTarget.value)}
            />
          </label>
          <div className="tw:flex tw:flex-wrap tw:gap-2">
            <Button
              type="submit"
              size="compact"
              disabled={busy || !bill || !person || !month}
            >
              Confirm contribution
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="compact"
              disabled={busy}
              onClick={() => {
                setBills(undefined);
                setBillId("");
                setPerson("");
                setError("");
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}

export function mountTransactionContribution(host: HTMLElement, props: Props) {
  const root = createRoot(host);
  root.render(<Contribution {...props} />);
  return () => root.unmount();
}
