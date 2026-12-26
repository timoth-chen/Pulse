import { useQuery } from "@tanstack/react-query";
import { FileUp } from "lucide-react";
import { type FormEvent, useState } from "react";
import {
  CategorySelect,
  type FinancialCategory,
} from "../../components/financial/category-select";
import { cadAmount } from "../../components/financial/currency-input";
import { Disclosure } from "../../components/financial/display";
import { FinancialDate } from "../../components/financial/financial-date";
import {
  AmountField,
  SelectField,
} from "../../components/financial/financial-fields";
import { dateText, money } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";
import { readUploadBase64 } from "../imports/upload-routing";
import { billsRequest } from "./api";
import type { Account, Bill } from "./types";

type Fields = {
  kind: "card" | "utility";
  provider?: string;
  billingAccount?: string;
  statementDate?: string;
  dueDate?: string;
  periodStart?: string;
  periodEnd?: string;
  currency?: string;
  amount?: number;
  statementBalance?: number;
  minimum?: number;
};
type Document = {
  id: string;
  person: string;
  name: string;
  status: "review" | "attached" | "approved" | "rejected";
  revision: number;
  fields: Fields;
  reviewed?: Fields;
  warnings: string[];
  billId?: string;
  accountId?: string;
};
type Props = {
  profile: string;
  owner: string;
  people: string[];
  defaultOwner: string;
  bills: Bill[];
  accounts: Account[];
  categories: FinancialCategory[];
  changed: (message: string) => Promise<void>;
};
const status = {
  review: "Needs review",
  attached: "Attachment",
  approved: "Approved",
  rejected: "Rejected",
};

function Review({
  document,
  bills,
  accounts,
  categories,
  busy,
  decide,
}: Pick<Props, "bills" | "accounts" | "categories"> & {
  document: Document;
  busy: boolean;
  decide: (body: object) => Promise<void>;
}) {
  const [fields, setFields] = useState(document.fields);
  const [amount, setAmount] = useState(String(fields.amount ?? ""));
  const [balance, setBalance] = useState(String(fields.statementBalance ?? ""));
  const [minimum, setMinimum] = useState(String(fields.minimum ?? ""));
  const [category, setCategory] = useState("");
  const [frequency, setFrequency] = useState("one-time");
  const [billId, setBillId] = useState("");
  const [accountId, setAccountId] = useState("");
  const [action, setAction] = useState("");
  const [error, setError] = useState("");
  const card = fields.kind === "card";
  const choices = bills.filter(
    (row) =>
      row.person === document.person &&
      row.direction !== "incoming" &&
      row.status !== "cancelled" &&
      row.status !== "paused" &&
      !row.settlementCounterparty,
  );
  const options = accounts.filter(
    (row) =>
      !row.archived &&
      (card
        ? row.type === "credit"
        : ["credit", "checking", "savings", "cash"].includes(row.type)),
  );
  const updating = action === "update";
  const posting = action !== "attach" && action !== "";
  const change = (key: keyof Fields, value: string) =>
    setFields((current) => ({ ...current, [key]: value }));
  const selectBill = (id: string) => {
    setBillId(id);
    setAccountId(choices.find((row) => row.id === id)?.payFromAccountId || "");
  };
  function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      if (!action) throw Error("Choose how to use this document.");
      const values = posting
        ? {
            ...fields,
            amount: amount ? cadAmount(amount) : undefined,
            ...(card && {
              statementBalance: cadAmount(balance),
              minimum: minimum ? cadAmount(minimum) : undefined,
            }),
          }
        : undefined;
      void decide({
        action,
        fields: values,
        accountId,
        category,
        frequency,
        billId,
        confirmed: true,
      });
    } catch (failure) {
      setError((failure as Error).message);
    }
  }
  return (
    <form
      className="tw:grid tw:min-h-0 tw:grid-rows-[minmax(0,1fr)_auto] tw:gap-3"
      onSubmit={submit}
    >
      <div className="tw:grid tw:gap-3 tw:overflow-y-auto tw:px-1">
        <div className="tw:text-sm tw:text-subtle tw:wrap-anywhere">
          {document.person} · {document.name}
        </div>
        {fields.dueDate && (
          <p className="tw:font-medium">
            {fields.provider} · Due {dateText(fields.dueDate)}
            {(card ? balance : amount) && (
              <>
                {" "}
                · {fields.currency} {card ? balance : amount}
              </>
            )}
          </p>
        )}
        {document.warnings.map((message) => (
          <p key={message} className="tw:text-sm">
            {message}
          </p>
        ))}
        <SelectField
          label="Document type"
          value={fields.kind}
          options={[
            { value: "utility", label: "Utility bill" },
            { value: "card", label: "Credit-card statement" },
          ]}
          change={(value) => {
            change("kind", value);
            setAction("");
            setAccountId("");
            setBillId("");
          }}
        />
        <div className="tw:grid tw:gap-3 tw:sm:grid-cols-2">
          <label className="pulse-financial-field">
            Provider
            <input
              value={fields.provider || ""}
              onChange={(event) => change("provider", event.target.value)}
              maxLength={120}
            />
          </label>
          <label className="pulse-financial-field">
            Billing account
            <input
              value={fields.billingAccount || ""}
              onChange={(event) => change("billingAccount", event.target.value)}
              maxLength={100}
            />
          </label>
          <FinancialDate
            label="Statement date"
            value={fields.statementDate || ""}
            onChange={(value) => change("statementDate", value)}
          />
          <FinancialDate
            label="Due date"
            value={fields.dueDate || ""}
            onChange={(value) => change("dueDate", value)}
          />
          <FinancialDate
            label="Period start"
            value={fields.periodStart || ""}
            onChange={(value) => change("periodStart", value)}
          />
          <FinancialDate
            label="Period end"
            value={fields.periodEnd || ""}
            onChange={(value) => change("periodEnd", value)}
          />
          <SelectField
            label="Currency"
            value={fields.currency || ""}
            options={[
              { value: "", label: "Confirm currency" },
              { value: "CAD", label: "CAD" },
              { value: "USD", label: "USD · attachment only" },
            ]}
            change={(value) => change("currency", value)}
          />
          <AmountField
            label={card ? "Amount due (if shown)" : "Amount due"}
            placeholder="Not provided"
            value={amount}
            change={setAmount}
          />
          {card && (
            <>
              <AmountField
                label="Statement balance"
                placeholder="Enter balance"
                value={balance}
                change={setBalance}
              />
              <AmountField
                label="Minimum payment (if shown)"
                placeholder="Not provided"
                value={minimum}
                change={setMinimum}
              />
            </>
          )}
        </div>
        <SelectField
          label="Review action"
          value={action}
          options={[
            { value: "", label: "Choose an action" },
            ...(card
              ? [{ value: "card", label: "Apply card statement" }]
              : [
                  { value: "create", label: "Create a bill" },
                  { value: "update", label: "Update a bill occurrence" },
                ]),
            { value: "attach", label: "Keep as attachment only" },
          ]}
          change={(value) => {
            setAction(value);
            const matches = choices.filter(
              (row) =>
                (row.matchMerchant || row.name).toLowerCase() ===
                fields.provider?.toLowerCase(),
            );
            selectBill(
              value === "update" && matches.length === 1
                ? matches[0].id || ""
                : "",
            );
            if (value === "card") {
              const cards = options.filter(
                (row) =>
                  row.name.toLowerCase() === fields.provider?.toLowerCase(),
              );
              if (cards.length === 1) setAccountId(cards[0].id);
            }
          }}
        />
        {(updating || action === "attach") && (
          <SelectField
            label={updating ? "Existing bill" : "Attach to bill (optional)"}
            value={billId}
            options={[
              {
                value: "",
                label: updating ? "Choose a bill" : "Document only",
              },
              ...choices.map((row) => ({
                value: row.id || "",
                label: row.name,
              })),
            ]}
            change={selectBill}
          />
        )}
        {posting && (
          <SelectField
            label={card ? "Credit card" : "Payment account"}
            value={accountId}
            options={[
              { value: "", label: "Choose an account" },
              ...options.map((row) => ({ value: row.id, label: row.name })),
            ]}
            change={setAccountId}
            disabled={updating}
          />
        )}
        {action === "create" && (
          <>
            <CategorySelect
              label="Expense category"
              value={category}
              onChange={setCategory}
              categories={categories.filter((row) => row.type === "expense")}
            />
            <SelectField
              label="Frequency"
              value={frequency}
              change={setFrequency}
              options={[
                { value: "one-time", label: "One time" },
                { value: "monthly", label: "Monthly" },
              ]}
            />
          </>
        )}
        {posting && (
          <p className="tw:text-sm tw:text-subtle">
            {card
              ? "Only the statement fields change. The current balance and purchases stay as recorded."
              : updating
                ? "Only the selected due date changes."
                : "An obligation will be added to Bills."}{" "}
            Payment requires separate evidence.
          </p>
        )}
      </div>
      <footer className="tw:flex tw:flex-wrap tw:items-center tw:justify-end tw:gap-2">
        {error && (
          <p role="alert" className="tw:w-full tw:text-negative">
            {error}
          </p>
        )}
        <Button
          type="button"
          variant="ghost"
          disabled={busy}
          onClick={() => void decide({ action: "reject" })}
        >
          Reject
        </Button>
        <Button type="submit" disabled={busy || !action}>
          {busy
            ? "Saving…"
            : action === "attach"
              ? "Keep attachment"
              : "Approve"}
        </Button>
      </footer>
    </form>
  );
}

export function BillDocuments(props: Props) {
  const { profile, owner, defaultOwner, people, changed } = props;
  const [person, setPerson] = useState(
    people.includes(owner) ? owner : defaultOwner,
  );
  const [file, setFile] = useState<File>();
  const [open, setOpen] = useState(false);
  const [document, setDocument] = useState<Document>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const documents = useQuery({
    queryKey: ["bills", profile, owner, "documents"],
    queryFn: ({ signal }) =>
      billsRequest<{ items: Document[] }>("/api/bill-documents", owner, {
        signal,
      }),
  });
  const options = people.filter((name) => !owner || name === owner);
  const source = (id: string) =>
    "/api/bill-documents/" +
    encodeURIComponent(id) +
    "/source?scopeOwner=" +
    encodeURIComponent(owner);
  const close = () => {
    setOpen(false);
    setDocument(undefined);
    setFile(undefined);
    setError("");
  };
  async function upload(event: FormEvent) {
    event.preventDefault();
    if (!file || busy) return;
    setBusy(true);
    setError("");
    try {
      if (file.size > 5 * 1024 * 1024)
        throw Error("Choose a document up to 5 MB.");
      const { item } = await billsRequest<{ item: Document }>(
        "/api/bill-documents",
        owner,
        {
          method: "POST",
          body: JSON.stringify({
            name: file.name,
            data: await readUploadBase64(file),
            person,
          }),
        },
      );
      setDocument(item);
      await documents.refetch();
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function decide(body: object) {
    if (!document || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await billsRequest<{ status: Document["status"] }>(
        `/api/bill-documents/${encodeURIComponent(document.id)}/decision`,
        owner,
        {
          method: "POST",
          body: JSON.stringify({ ...body, revision: document.revision }),
        },
      );
      close();
      await changed(`${status[result.status]} · ${document.name}`);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="pulse-panel">
      <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-3">
        <h2 className="pulse-heading">Bill documents</h2>
        <Button variant="outline" onClick={() => setOpen(true)}>
          <FileUp aria-hidden /> Import bill or statement
        </Button>
      </div>
      {documents.error && <p role="alert">{documents.error.message}</p>}
      {!!documents.data?.items.length && (
        <Disclosure label="Document history">
          <ul className="tw:grid tw:gap-3 tw:py-2">
            {documents.data.items.map((item) => (
              <li
                key={item.id}
                className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2"
              >
                <div className="tw:min-w-0 tw:wrap-anywhere">
                  <a className="pulse-context-link" href={source(item.id)}>
                    {item.name}
                  </a>
                  <div>
                    {item.person} · {status[item.status]}{" "}
                    {item.reviewed &&
                      " · " +
                        dateText(item.reviewed.dueDate || "") +
                        " · " +
                        money(
                          item.reviewed.statementBalance ??
                            item.reviewed.amount ??
                            0,
                        )}
                  </div>
                </div>
                {item.status === "review" && (
                  <Button
                    size="compact"
                    onClick={() => {
                      setDocument(item);
                      setOpen(true);
                    }}
                  >
                    Review
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next && !busy) close();
        }}
      >
        <DialogContent>
          <div className="tw:pr-8">
            <DialogTitle>
              {document ? "Review bill document" : "Import bill or statement"}
            </DialogTitle>
            <DialogDescription>
              {document ? (
                <a href={source(document.id)} className="pulse-context-link">
                  Download original
                </a>
              ) : (
                "Local extraction · PDF, PNG or JPEG up to 5 MB"
              )}
            </DialogDescription>
          </div>
          {document ? (
            <Review
              {...props}
              document={document}
              busy={busy}
              decide={decide}
            />
          ) : (
            <form onSubmit={upload} className="tw:grid tw:gap-4">
              <SelectField
                label="Document owner"
                value={person}
                change={setPerson}
                options={options.map((name) => ({ value: name, label: name }))}
              />
              <label className="pulse-financial-field">
                Bill or card statement
                <input
                  type="file"
                  accept="application/pdf,image/png,image/jpeg"
                  disabled={busy}
                  onChange={(event) => setFile(event.currentTarget.files?.[0])}
                />
              </label>
              <Button type="submit" disabled={!file || !person || busy}>
                {busy ? "Reading document…" : "Review document"}
              </Button>
            </form>
          )}
          {error && (
            <p role="alert" className="tw:text-negative">
              {error}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
