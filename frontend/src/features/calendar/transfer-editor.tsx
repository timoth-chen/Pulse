import { type FormEvent, useId, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  CategorySelect,
  type FinancialCategory,
} from "../../components/financial/category-select";
import {
  CurrencyInput,
  positiveCad,
} from "../../components/financial/currency-input";
import { FinancialDate } from "../../components/financial/financial-date";
import { money } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";
import { FieldSelect } from "../../components/ui/select";

export type Frequency =
  | "once"
  | "weekly"
  | "biweekly"
  | "monthly"
  | "quarterly"
  | "yearly";
export type Transfer = {
  revision?: number;
  id: string;
  label: string;
  amount: number;
  date?: string | null;
  contact?: string;
  fromPerson?: string;
  toPerson?: string;
  fromAccountId?: string;
  toAccountId?: string;
  category?: string;
  frequency?: Frequency;
  startDate?: string | null;
  chargeAccountId?: string;
  processingFeePercent?: number;
  endDate?: string | null;
  obligationId?: string;
  note?: string;
  tags?: string;
  cancelledOn?: string;
};
export type TransferOptions = {
  people: string[];
  contacts: { from: string[]; to: string[] };
  purposes?: string[];
  categories: FinancialCategory[];
  accounts: { id: string; name: string; type: string; owners: string[] }[];
  obligations?: {
    id: string;
    name: string;
    from: string;
    to: string;
    remaining: number;
  }[];
};
type TransferUpdate = {
  revision?: number;
  label: string;
  amount: number;
  date: string | null;
  startDate?: string | null;
  chargeAccountId?: string;
  endDate: string | null;
  category: string;
  fromPerson: string;
  toPerson: string;
  contact: string;
  fromAccountId: string;
  toAccountId: string;
  frequency: Frequency;
  obligationId: string;
  note: string;
  tags: string;
};
type Editor = {
  existing?: Transfer;
  setDate?: boolean;
  date: string;
  profile: string;
  owner: string;
  options: TransferOptions;
  save: (payload: TransferUpdate) => Promise<void>;
  cancel: () => Promise<void>;
  close: () => void;
};
const frequencies: { value: Frequency; label: string }[] = [
  { value: "once", label: "One time" },
  { value: "weekly", label: "Weekly" },
  { value: "biweekly", label: "Every two weeks" },
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Quarterly" },
  { value: "yearly", label: "Yearly" },
];
const reminder = "__calendar__";
const plainChoices = (values: string[]) =>
  values.map((value) => ({ value, label: value }));
function accountsFor(options: TransferOptions, person: string) {
  return options.accounts.filter(({ owners }) => owners.includes(person));
}
function defaultAccount(
  options: TransferOptions,
  person: string,
  saved?: string,
) {
  const accounts = accountsFor(options, person).filter(
    (a) => a.type !== "credit" || a.id === saved,
  );
  if (saved === reminder || accounts.some(({ id }) => id === saved))
    return saved ?? "";
  const checking = accounts.filter(({ type }) => type === "checking");
  if (checking.length === 1) return checking[0].id;
  if (accounts.length === 1) return accounts[0].id;
  return accounts.length ? "" : reminder;
}

function AccountField({
  person,
  label,
  data,
  value,
  change,
}: {
  person: string;
  label: string;
  data: TransferOptions;
  value: string;
  change: (value: string) => void;
}) {
  if (!person) return null;
  const options = accountsFor(data, person)
    .filter((a) => a.type !== "credit" || a.id === value)
    .map(({ id, name }) => ({
      value: id,
      label: name,
    }));
  options.push({ value: reminder, label: "Calendar only" });
  return (
    <div className="pulse-financial-field">
      <span>{label}</span>
      <FieldSelect
        label={label}
        value={value}
        options={options}
        onChange={change}
      />
    </div>
  );
}

function TransferEditor({
  existing,
  setDate,
  date: initialDate,
  profile,
  owner,
  options,
  save,
  cancel,
  close,
}: Editor) {
  const firstPerson = options.people.includes(owner)
    ? owner
    : (options.people[0] ?? "");
  const [from, setFrom] = useState(existing?.fromPerson || firstPerson);
  const [to, setTo] = useState(
    existing?.toPerson ||
      options.people.find(
        (name) => name !== (existing?.fromPerson || firstPerson),
      ) ||
      "",
  );
  const [outside, setOutside] = useState(Boolean(existing?.contact));
  const [incoming, setIncoming] = useState(
    Boolean(existing && !existing.fromPerson),
  );
  const [undated, setUndated] = useState(
    !setDate && (existing ? !existing.date : !initialDate),
  );
  const [date, setDateValue] = useState(
    existing ? existing.date || "" : initialDate,
  );
  const [startDate, setStartDate] = useState(existing?.startDate || "");
  const [endDate, setEndDate] = useState(existing?.endDate || "");
  const [frequency, setFrequency] = useState<Frequency>(
    existing?.frequency || "once",
  );
  const [amount, setAmount] = useState(
    existing ? existing.amount.toFixed(2) : "",
  );
  const none = "No category";
  const [category, setCategory] = useState(existing?.category || none);
  const [link, setLink] = useState(existing?.obligationId || "");
  const payer = outside ? (incoming ? "" : profile) : from;
  const recipient = outside ? (incoming ? profile : "") : to;
  const [fromAccount, setFromAccount] = useState(() => ({
    person: payer,
    value: defaultAccount(
      options,
      payer,
      existing
        ? existing.chargeAccountId || existing.fromAccountId || reminder
        : undefined,
    ),
  }));
  const [toAccount, setToAccount] = useState(() => ({
    person: recipient,
    value: defaultAccount(
      options,
      recipient,
      existing ? existing.toAccountId || reminder : undefined,
    ),
  }));
  const payerAccount =
    fromAccount.person === payer
      ? fromAccount.value
      : defaultAccount(options, payer);
  const recipientAccount =
    toAccount.person === recipient
      ? toAccount.value
      : defaultAccount(options, recipient);
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [error, setError] = useState("");
  const id = useId();
  const linkChoices = (options.obligations ?? [])
    .filter((item) => item.from === payer && item.to === recipient)
    .map((item) => ({
      value: item.id,
      label: `${item.name} · ${money(item.remaining)}`,
    }));
  if (
    link &&
    link === existing?.obligationId &&
    !linkChoices.some(({ value }) => value === link) &&
    payer === existing.fromPerson &&
    recipient === existing.toPerson
  ) {
    linkChoices.push({ value: link, label: "Previously linked obligation" });
  }
  const linked =
    !outside &&
    (undated || frequency === "once") &&
    linkChoices.some(({ value }) => value === link)
      ? link
      : "";
  const names = [
    ...new Set(options.contacts[incoming ? "from" : "to"] ?? []),
  ].filter(
    (name) =>
      !options.people.some(
        (person) => person.toLowerCase() === name.toLowerCase(),
      ),
  );
  const categoryChoices = [
    { name: none, group: "Optional" },
    ...options.categories,
  ];
  if (!categoryChoices.some(({ name }) => name === category))
    categoryChoices.push({ name: category, group: "Previously selected" });

  async function run(operation: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await operation();
      close();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The transfer could not be saved.",
      );
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    void run(async () => {
      if ((payer && !payerAccount) || (recipient && !recipientAccount))
        throw new Error("Choose an account or Calendar only for each side.");
      if (!undated && !date) throw new Error("Choose the payment date.");
      if (endDate && !undated && frequency !== "once" && endDate < date)
        throw new Error(
          "Choose an end date on or after the first payment date.",
        );
      if (
        setDate &&
        existing?.frequency === "monthly" &&
        !existing.date &&
        !undated
      ) {
        await save({
          ...existing,
          date,
          startDate: null,
          endDate: endDate || null,
        } as TransferUpdate);
        close();
        return;
      }
      await save({
        ...(existing && { revision: existing.revision ?? 0 }),
        label: value("label"),
        amount: positiveCad(amount),
        date: undated ? null : date,
        startDate: undated && frequency === "monthly" ? startDate : null,
        endDate: frequency === "once" ? null : endDate || null,
        category: category === none ? "" : category,
        fromPerson: payer,
        toPerson: recipient,
        contact: outside ? value("contact") : "",
        chargeAccountId:
          payer === existing?.fromPerson &&
          payerAccount === existing?.chargeAccountId
            ? existing?.chargeAccountId
            : "",
        fromAccountId:
          payer &&
          payerAccount !== reminder &&
          payerAccount !== existing?.chargeAccountId
            ? payerAccount
            : "",
        toAccountId:
          recipient && recipientAccount !== reminder ? recipientAccount : "",
        frequency,
        obligationId: linked,
        note: value("note"),
        tags: value("tags"),
      });
    });
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent className="tw:max-w-[min(48rem,calc(100vw-2rem))]">
        <div>
          <DialogTitle className="pulse-heading">
            {existing ? "Edit transfer" : "Add e-transfer"}
          </DialogTitle>
          <DialogDescription className="tw:text-sm tw:text-subtle">
            Choose a cash account to include its side in Cash Outlook. Choose
            Calendar only for a reminder.
          </DialogDescription>
        </div>
        <form className="pulse-financial-form tw:mt-3" onSubmit={submit}>
          <div className="pulse-financial-fields">
            <div className="pulse-financial-field">
              <label htmlFor={`${id}-purpose`}>For what?</label>
              <input
                id={`${id}-purpose`}
                name="label"
                list={`${id}-purposes`}
                maxLength={120}
                defaultValue={existing?.label}
                required
              />
            </div>
            <div className="pulse-financial-field">
              <label htmlFor={`${id}-amount`}>Amount (CAD)</label>
              <CurrencyInput
                id={`${id}-amount`}
                value={amount}
                onChange={setAmount}
              />
            </div>
            <div className="pulse-financial-field">
              <span>Transfer type</span>
              <FieldSelect
                label="Transfer type"
                value={outside ? "outside" : "household"}
                onChange={(value) => setOutside(value === "outside")}
                options={[
                  { value: "household", label: "Within household" },
                  { value: "outside", label: "Outside contact" },
                ]}
              />
            </div>
            <CategorySelect
              label="Category"
              value={category}
              categories={categoryChoices}
              onChange={setCategory}
              disabled={busy}
            />
          </div>
          <fieldset className="tw:mt-3 tw:min-w-0 tw:border-0 tw:border-t tw:border-line tw:px-0 tw:pt-2">
            <legend className="tw:mb-1 tw:text-sm tw:font-semibold">
              People and accounts
            </legend>
            <div className="pulse-financial-fields">
              {outside ? (
                <>
                  <div className="pulse-financial-field">
                    <span>Direction</span>
                    <FieldSelect
                      label="Direction"
                      value={incoming ? "in" : "out"}
                      onChange={(value) => setIncoming(value === "in")}
                      options={[
                        { value: "out", label: "I’m sending money" },
                        { value: "in", label: "I’m expecting money" },
                      ]}
                    />
                  </div>
                  <div className="pulse-financial-field">
                    <label htmlFor={`${id}-contact`}>Contact name</label>
                    <input
                      id={`${id}-contact`}
                      name="contact"
                      list={`${id}-contacts`}
                      maxLength={120}
                      defaultValue={existing?.contact}
                      required
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="pulse-financial-field">
                    <span>Paid by</span>
                    <FieldSelect
                      label="Paid by"
                      options={plainChoices(options.people)}
                      value={from}
                      onChange={setFrom}
                    />
                  </div>
                  <div className="pulse-financial-field">
                    <span>Paid to</span>
                    <FieldSelect
                      label="Paid to"
                      options={plainChoices(options.people)}
                      value={to}
                      onChange={setTo}
                    />
                  </div>
                </>
              )}
              <AccountField
                person={payer}
                label="Payer’s account"
                data={options}
                value={payerAccount}
                change={(value) => setFromAccount({ person: payer, value })}
              />
              {existing?.chargeAccountId &&
                payerAccount === existing.chargeAccountId && (
                  <p className="tw:text-sm tw:text-subtle">
                    Chexy · estimated fee {existing.processingFeePercent}% ·
                    choose a bank account to pay directly
                  </p>
                )}
              <AccountField
                person={recipient}
                label="Recipient’s account"
                data={options}
                value={recipientAccount}
                change={(value) => setToAccount({ person: recipient, value })}
              />
              {!outside &&
                (undated || frequency === "once") &&
                linkChoices.length > 0 && (
                  <div className="pulse-financial-field">
                    <span>Linked obligation</span>
                    <FieldSelect
                      label="Linked obligation"
                      value={linked}
                      onChange={setLink}
                      options={[{ value: "", label: "None" }, ...linkChoices]}
                    />
                  </div>
                )}
            </div>
          </fieldset>
          <fieldset className="tw:mt-3 tw:min-w-0 tw:border-0 tw:border-t tw:border-line tw:px-0 tw:pt-2">
            <legend className="tw:mb-1 tw:text-sm tw:font-semibold">
              Payment timing
            </legend>
            <label className="tw:mb-2 tw:inline-flex tw:items-center tw:gap-2">
              <input
                type="checkbox"
                checked={undated}
                onChange={(event) => {
                  setUndated(event.target.checked);
                  if (event.target.checked && frequency !== "monthly")
                    setFrequency("once");
                }}
              />{" "}
              Payment date unknown
            </label>
            <div className="pulse-financial-fields">
              {undated && frequency === "monthly" && (
                <FinancialDate
                  label="Arrangement begins"
                  value={startDate}
                  onChange={setStartDate}
                  required
                />
              )}
              {!undated && (
                <FinancialDate
                  label="Due date"
                  value={date}
                  onChange={setDateValue}
                  required
                />
              )}
              <div className="pulse-financial-field">
                <span>Repeat</span>
                <FieldSelect
                  label="Repeat"
                  value={frequency}
                  options={
                    undated
                      ? frequencies.filter((item) =>
                          ["once", "monthly"].includes(item.value),
                        )
                      : frequencies
                  }
                  onChange={(value) => setFrequency(value as Frequency)}
                />
              </div>
              {frequency !== "once" && (
                <FinancialDate
                  label="End date (optional)"
                  value={endDate}
                  min={undated ? startDate : date}
                  onChange={setEndDate}
                />
              )}
            </div>
          </fieldset>
          <details className="tw:mt-3">
            <summary className="tw:cursor-pointer tw:text-sm tw:font-medium">
              Notes and tags
            </summary>
            <div className="pulse-financial-fields tw:mt-2">
              <div className="pulse-financial-field">
                <label htmlFor={`${id}-note`}>Note</label>
                <input
                  id={`${id}-note`}
                  name="note"
                  defaultValue={existing?.note}
                  maxLength={500}
                />
              </div>
              <div className="pulse-financial-field">
                <label htmlFor={`${id}-tags`}>Tags</label>
                <input
                  id={`${id}-tags`}
                  name="tags"
                  defaultValue={existing?.tags}
                  maxLength={300}
                />
              </div>
            </div>
          </details>
          <datalist id={`${id}-purposes`}>
            {(options.purposes ?? []).map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <datalist id={`${id}-contacts`}>
            {names.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          {existing?.date && existing.frequency !== "once" && (
            <p className="tw:text-sm tw:text-subtle">
              Changes apply to the recurring transfer series.
            </p>
          )}
          {error && (
            <p role="alert" className="tw:text-sm tw:text-negative">
              {error}
            </p>
          )}
          <div className="tw:mt-4 tw:flex tw:flex-wrap tw:justify-end tw:gap-2">
            {existing &&
              !existing.cancelledOn &&
              (confirmCancel ? (
                <Button
                  type="button"
                  variant="outline"
                  className="tw:text-negative"
                  disabled={busy}
                  onClick={() => void run(cancel)}
                >
                  Confirm cancellation
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setConfirmCancel(true)}
                >
                  Cancel transfer
                </Button>
              ))}
            <Button type="submit" disabled={busy}>
              {undated
                ? "Save without date"
                : existing?.date
                  ? "Save changes"
                  : "Schedule transfer"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function mountTransferEditor(host: HTMLElement) {
  const root = createRoot(host);
  return {
    open: (editor: Editor) =>
      root.render(
        <TransferEditor {...editor} key={editor.existing?.id || "new"} />,
      ),
    close: () => root.render(null),
  };
}
