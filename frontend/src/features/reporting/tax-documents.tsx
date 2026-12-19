import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { type FormEvent, useId, useState } from "react";
import { createRoot } from "react-dom/client";
import { positiveCad } from "../../components/financial/currency-input";
import {
  AmountField,
  SelectField,
} from "../../components/financial/financial-fields";
import { money, today } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";
import type { SelectOption } from "../../components/ui/select";
import { readUploadBase64 } from "../imports/upload-routing";

type Item = {
  id: string;
  year: string;
  person: string;
  type: string;
  filename: string;
  outcome?: string;
  amount?: number;
  addedAt: string;
};
type Upload = {
  year: string;
  person: string;
  type: string;
  filename: string;
  data: string;
  outcome: string;
  amount?: number;
};
type Props = {
  scope: readonly [string, string];
  owners: SelectOption[];
  owner: string;
  read: (year: string, signal: AbortSignal) => Promise<{ items: Item[] }>;
  upload: (body: Upload) => Promise<void>;
  link: (item: Item) => string;
  close: () => void;
};
const client = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 0, gcTime: 30_000 } },
});
const types = [
  "Tax return",
  "Notice of assessment",
  "T4",
  "T4A",
  "T5",
  "T3",
  "T5008",
  "RRSP contribution receipt",
  "Tax slip",
  "Receipt",
  "Other",
];
const outcomes = [
  { value: "", label: "Leave blank" },
  { value: "refund", label: "Refund" },
  { value: "owing", label: "Balance owing" },
  { value: "even", label: "Neither" },
];
const errText = (error: unknown) =>
  error instanceof Error
    ? error.message
    : "The tax document could not be saved.";
function TaxDocuments(props: Props) {
  const id = useId();
  const [year, setYear] = useState(today().slice(0, 4));
  const [person, setPerson] = useState(
    props.owners.some((option) => option.value === props.owner)
      ? props.owner
      : props.owners[0]?.value || "",
  );
  const [type, setType] = useState("Tax return");
  const [outcome, setOutcome] = useState("");
  const [amount, setAmount] = useState("");
  const [file, setFile] = useState<File>();
  const [fileVersion, resetFile] = useState(0);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const query = useQueryClient();
  const valid = /^20\d{2}$/.test(year);
  const result = useQuery({
    queryKey: ["tax-documents", ...props.scope, year],
    enabled: valid,
    queryFn: ({ signal }) => props.read(year, signal),
  });
  const items = result.data?.items || [];
  const latest = new Map<string, Item>();
  for (const item of items) {
    if (!item.outcome) continue;
    const before = latest.get(item.person);
    if (
      !before ||
      (item.type === "Notice of assessment" &&
        before.type !== "Notice of assessment")
    )
      latest.set(item.person, item);
  }
  const total =
    [...latest.values()].reduce(
      (sum, item) =>
        sum +
        (item.outcome === "owing" ? -1 : 1) *
          Math.round((item.amount ?? 0) * 100),
      0,
    ) / 100;
  const canOutcome = type === "Tax return" || type === "Notice of assessment";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setStatus("");
    try {
      if (!valid || !person) throw Error("Choose a tax year and person.");
      if (!file || file.size > 10 * 1024 * 1024)
        throw Error("Choose a PDF up to 10 MB.");
      const value =
        outcome && outcome !== "even"
          ? positiveCad(amount)
          : outcome === "even"
            ? 0
            : undefined;
      await props.upload({
        year,
        person,
        type,
        filename: file.name,
        data: await readUploadBase64(file),
        outcome,
        ...(value === undefined ? {} : { amount: value }),
      });
      setFile(undefined);
      resetFile(fileVersion + 1);
      setType("Tax return");
      setOutcome("");
      setAmount("");
      await query.invalidateQueries({
        queryKey: ["tax-documents", ...props.scope, year],
      });
      setStatus("Document saved.");
    } catch (error) {
      setError(errText(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open, event) => {
        if (busy) event.cancel();
        else if (!open) props.close();
      }}
    >
      <DialogContent>
        <div className="tw:pr-8">
          <DialogTitle>Tax documents</DialogTitle>
          <DialogDescription>
            Store tax returns and supporting documents for the selected owner
            view.
          </DialogDescription>
        </div>
        <div className="tw:grid tw:min-h-0 tw:gap-3 tw:overflow-y-auto tw:pr-1">
          <div className="pulse-financial-form">
            <div className="pulse-financial-field">
              <label htmlFor={`${id}-year`}>Tax year</label>
              <input
                id={`${id}-year`}
                value={year}
                disabled={busy}
                type="number"
                min="2000"
                max="2099"
                step="1"
                onChange={(event) => {
                  setYear(event.currentTarget.value);
                  setError("");
                  setStatus("");
                }}
              />
            </div>
          </div>
          {!valid ? (
            <p className="tw:text-sm tw:text-negative" role="alert">
              Choose a tax year between 2000 and 2099.
            </p>
          ) : result.error ? (
            <div className="tw:flex tw:items-center tw:gap-2">
              <p role="alert" className="tw:text-negative">
                {result.error.message}
              </p>
              <Button variant="outline" onClick={() => void result.refetch()}>
                Retry
              </Button>
            </div>
          ) : result.isPending ? (
            <p role="status" className="tw:text-sm tw:text-subtle">
              Loading tax documents…
            </p>
          ) : (
            <>
              {!!latest.size && (
                <section className="tw:rounded-lg tw:border tw:border-line tw:p-3">
                  <h3 className="tw:m-0 tw:text-base">Recorded tax results</h3>
                  <ul className="tw:m-0 tw:my-2 tw:list-none tw:divide-y tw:divide-line tw:p-0">
                    {[...latest.values()].map((item) => (
                      <li
                        key={item.id}
                        className="tw:flex tw:flex-wrap tw:justify-between tw:gap-2 tw:py-1 tw:text-sm"
                      >
                        <strong>{item.person}</strong>
                        <span>
                          {item.outcome === "even"
                            ? "Neither refund nor balance owing"
                            : `${item.outcome === "refund" ? "Refund" : "Balance owing"} ${money(item.amount ?? 0)}`}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <strong className="tw:tabular-nums">
                    {total < 0
                      ? "Net balance owing"
                      : total > 0
                        ? "Net refund"
                        : "Net amount"}{" "}
                    {money(Math.abs(total))}
                  </strong>
                  <p className="tw:m-0 tw:text-xs tw:text-subtle">
                    Uses the latest recorded assessment per person when
                    available, or the latest return.
                  </p>
                </section>
              )}
              {items.length ? (
                <ul className="tw:m-0 tw:list-none tw:divide-y tw:divide-line tw:p-0">
                  {items.map((item) => (
                    <li
                      className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2 tw:py-2"
                      key={item.id}
                    >
                      <div className="tw:min-w-0">
                        <strong>{item.type}</strong>
                        <p className="tw:m-0 tw:text-xs tw:text-subtle tw:wrap-anywhere">
                          {item.person} · {item.filename}
                        </p>
                      </div>
                      <a
                        href={props.link(item)}
                        className="tw:text-sm tw:font-medium tw:text-accent"
                        aria-label={`Download ${item.filename}`}
                      >
                        Download
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="tw:text-sm tw:text-subtle">
                  No documents for this year.
                </p>
              )}
            </>
          )}
          <details
            className="tw:border-t tw:border-line tw:pt-2"
            open={open}
            onToggle={(event) => setOpen(event.currentTarget.open)}
          >
            <summary className="tw:cursor-pointer tw:font-medium">
              Add document
            </summary>
            <form
              className="pulse-financial-form tw:mt-2"
              onSubmit={(event) => void submit(event)}
            >
              <div className="pulse-financial-fields">
                <SelectField
                  label="Person"
                  value={person}
                  disabled={busy}
                  options={props.owners}
                  change={setPerson}
                />
                <SelectField
                  label="Document type"
                  value={type}
                  disabled={busy}
                  options={types.map((value) => ({ value, label: value }))}
                  change={(value) => {
                    setType(value);
                    setOutcome("");
                    setAmount("");
                  }}
                />
                <div className="pulse-financial-field tw:col-span-full">
                  <label htmlFor={`${id}-file`}>PDF document</label>
                  <input
                    id={`${id}-file`}
                    key={fileVersion}
                    type="file"
                    accept=".pdf,application/pdf"
                    disabled={busy}
                    required
                    onChange={(event) =>
                      setFile(event.currentTarget.files?.[0])
                    }
                  />
                </div>
                {canOutcome && (
                  <SelectField
                    label="Return result"
                    value={outcome}
                    disabled={busy}
                    options={outcomes}
                    change={setOutcome}
                  />
                )}
                {canOutcome &&
                  (outcome === "refund" || outcome === "owing") && (
                    <AmountField
                      label="Amount · CAD"
                      value={amount}
                      required
                      disabled={busy}
                      change={setAmount}
                    />
                  )}
              </div>
              <div>
                <Button type="submit" disabled={busy || !valid || !person}>
                  Save document
                </Button>
              </div>
            </form>
          </details>
          {error && (
            <p role="alert" className="tw:text-negative tw:text-sm">
              {error}
            </p>
          )}
          {status && (
            <p role="status" className="tw:text-positive tw:text-sm">
              {status}
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
export function openTaxDocumentReview(props: Omit<Props, "close">) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const close = () => {
    if (host.isConnected) {
      root.unmount();
      host.remove();
    }
  };
  root.render(
    <QueryClientProvider client={client}>
      <TaxDocuments {...props} close={close} />
    </QueryClientProvider>,
  );
  return close;
}
