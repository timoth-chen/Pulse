import { type ReactNode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  CurrencyInput,
  positiveCad,
} from "../../components/financial/currency-input";
import { dateText, money } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import { FieldSelect } from "../../components/ui/select";

type Candidate = {
  id: string;
  account: string;
  date: string;
  amount: number;
  displayName: string;
};
type Transfer = {
  kind: "transfer";
  classified: boolean;
  load: () => Promise<Candidate[]>;
  link: (id: string) => Promise<void>;
  classify: () => Promise<void>;
};
type Purchase = {
  kind: "purchase";
  total: number;
  creditors: string[];
  people: string[];
  track: (creditor: string, debtor: string, amount: number) => Promise<void>;
};
type Props = Transfer | Purchase;
type Submit = (action: () => Promise<void>) => Promise<void>;

function TransferFields({
  props,
  submit,
  busy,
  portal,
}: {
  props: Transfer;
  submit: Submit;
  busy: boolean;
  portal: HTMLElement | null;
}) {
  const [choices, setChoices] = useState<Candidate[]>();
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const [read, setRead] = useState<() => Promise<Candidate[]>>(
    () => props.load,
  );
  useEffect(() => {
    let current = true;
    read()
      .then((result) => {
        if (current) setChoices(result);
      })
      .catch((cause: unknown) => {
        if (current)
          setError(
            cause instanceof Error
              ? cause.message
              : "Could not check for a matching transfer.",
          );
      });
    return () => {
      current = false;
    };
  }, [read]);
  return (
    <>
      {!choices && !error && <p role="status">Looking for a matching entry…</p>}
      {error && (
        <p role="alert">
          {error}{" "}
          <Button
            type="button"
            variant="link"
            onClick={() => {
              setError("");
              setRead(() => () => props.load());
            }}
          >
            Retry
          </Button>
        </p>
      )}
      {!!choices?.length && (
        <form
          className="tw:grid tw:gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (selected) void submit(() => props.link(selected));
          }}
        >
          <span id="transaction-transfer-match">Other account entry</span>
          <FieldSelect
            labelledBy="transaction-transfer-match"
            portal={portal}
            disabled={busy}
            value={selected}
            onChange={setSelected}
            options={choices.map((item) => ({
              value: item.id,
              label: [
                item.account,
                item.displayName,
                dateText(item.date),
                money(item.amount),
              ].join(" · "),
            }))}
          />
          <p className="tw:text-sm tw:text-subtle">
            Confirm both entries represent the same movement. Equal amounts can
            also be purchases, refunds or repayments.
          </p>
          <Button
            type="submit"
            disabled={!selected || busy}
            className="tw:justify-self-start"
          >
            Confirm transfer
          </Button>
        </form>
      )}
      {choices?.length === 0 && (
        <p role="status">No matching entry found within seven days.</p>
      )}
      <details>
        <summary className="tw:cursor-pointer tw:py-2">
          {props.classified
            ? "Change transfer classification"
            : "Other side missing?"}
        </summary>
        <p className="tw:text-sm tw:text-subtle">
          Changing this entry’s classification preserves the recorded account
          movement.
        </p>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => {
            void submit(props.classify);
          }}
        >
          {props.classified
            ? "Treat as income or spending"
            : "Classify this entry as transfer"}
        </Button>
      </details>
    </>
  );
}

function PurchaseFields({
  props,
  submit,
  busy,
  portal,
}: {
  props: Purchase;
  submit: Submit;
  busy: boolean;
  portal: HTMLElement | null;
}) {
  const [creditor, setCreditor] = useState(props.creditors[0] ?? "");
  const [debtor, setDebtor] = useState(
    props.people.find((name) => name !== creditor) ?? "",
  );
  const [amount, setAmount] = useState((props.total / 2).toFixed(2));
  return (
    <form
      className="tw:grid tw:gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (creditor && debtor && creditor !== debtor)
          void submit(async () => {
            const part = positiveCad(amount);
            if (part > props.total)
              throw Error(
                "Enter a portion within the original purchase total.",
              );
            await props.track(creditor, debtor, part);
          });
      }}
    >
      <p className="tw:text-sm tw:text-subtle">
        Assign the portion owed and track repayments separately.
      </p>
      <span id="shared-purchase-creditor">Paid by</span>
      <FieldSelect
        labelledBy="shared-purchase-creditor"
        portal={portal}
        value={creditor}
        options={props.creditors.map((name) => ({ value: name, label: name }))}
        disabled={busy}
        onChange={(next) => {
          setCreditor(next);
          if (debtor === next) setDebtor("");
        }}
      />
      <span id="shared-purchase-debtor">Owed by</span>
      <FieldSelect
        labelledBy="shared-purchase-debtor"
        portal={portal}
        value={debtor}
        options={props.people
          .filter((name) => name !== creditor)
          .map((name) => ({ value: name, label: name }))}
        disabled={busy}
        onChange={setDebtor}
      />
      <label htmlFor="shared-purchase-amount">
        Their portion
        <CurrencyInput
          id="shared-purchase-amount"
          value={amount}
          onChange={setAmount}
          disabled={busy}
        />
      </label>
      <Button
        type="submit"
        disabled={busy || !creditor || !debtor}
        className="tw:justify-self-start"
      >
        Track shared purchase
      </Button>
    </form>
  );
}

function Relationship({
  props,
  portal,
}: {
  props: Props;
  portal: HTMLElement | null;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const title =
    props.kind === "transfer"
      ? "Transfer between my accounts"
      : "Track a shared purchase";
  const submit: Submit = async (action) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not update this transaction relationship.",
      );
    } finally {
      setBusy(false);
    }
  };
  const content: ReactNode =
    props.kind === "transfer" ? (
      <TransferFields
        props={props}
        submit={submit}
        busy={busy}
        portal={portal}
      />
    ) : (
      <PurchaseFields
        props={props}
        submit={submit}
        busy={busy}
        portal={portal}
      />
    );
  return (
    <section aria-label={title} className="tw:grid tw:gap-2 tw:py-3">
      <h3 className="tw:text-sm tw:font-semibold">{title}</h3>
      {content}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

export function mountTransactionRelationship(host: HTMLElement, props: Props) {
  const root = createRoot(host);
  root.render(
    <Relationship props={props} portal={host.closest('[role="dialog"]')} />,
  );
  return () => root.unmount();
}
