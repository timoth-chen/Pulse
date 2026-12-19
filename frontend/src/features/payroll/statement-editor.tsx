import { type FormEvent, type ReactNode, useId, useState } from "react";
import { createRoot } from "react-dom/client";
import { FinancialDate } from "../../components/financial/financial-date";
import { money } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import { Checkbox } from "../../components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";
import { FieldSelect, type SelectOption } from "../../components/ui/select";

type Amounts = Record<string, number | null>;
type Detail = { label: string; current: number | null; ytd: number | null };
type Statement = {
  employer?: string;
  person?: string;
  frequency?: number;
  payDate?: string;
  periodStart?: string;
  periodEnd?: string;
  hourlyRate?: number;
  regularHours?: number;
  notes?: string;
  current?: Amounts;
  ytd?: Amounts;
  deductionDetails?: Detail[];
  employerBenefitDetails?: Detail[];
  evidence?: Record<string, string>;
  warnings?: string[];
  text?: string;
};
type Props = {
  record: Statement;
  editing: boolean;
  source?: { url: string; name: string; mime: string };
  extractionError?: string;
  owner: string;
  owners: SelectOption[];
  fields: Record<string, string>;
  save: (body: { record: Statement; verified: true }) => Promise<void>;
  close: () => void;
};

const frequencies: SelectOption[] = [
  { value: "0", label: "Unknown or irregular" },
  { value: "52", label: "Weekly" },
  { value: "26", label: "Every two weeks" },
  { value: "24", label: "Twice monthly" },
  { value: "12", label: "Monthly" },
];
const periods = ["current", "ytd"] as const;
const amountFrom = (data: FormData, key: string) => {
  const value = data.get(key);
  return value ? Number(value) : null;
};

function StatementEditor({
  record,
  editing,
  source,
  extractionError,
  owner,
  owners,
  fields,
  save,
  close,
}: Props) {
  const id = useId();
  const [person, setPerson] = useState(owner);
  const [frequency, setFrequency] = useState(String(record.frequency || 0));
  const [payDate, setPayDate] = useState(record.payDate || "");
  const [periodStart, setPeriodStart] = useState(record.periodStart || "");
  const [periodEnd, setPeriodEnd] = useState(record.periodEnd || "");
  const [verified, setVerified] = useState(false);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(true);
  const [error, setError] = useState("");
  const [current, setCurrent] = useState(record.current || {});
  const details = record.deductionDetails || [];
  const deductions =
    current.gross != null && current.net != null
      ? (Math.round(current.gross * 100) +
          Math.round((current.reimbursements ?? 0) * 100) -
          Math.round(current.net * 100)) /
        100
      : null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!verified || saving) return;
    const data = new FormData(event.currentTarget);
    const readAmounts = (period: (typeof periods)[number]) =>
      Object.fromEntries(
        Object.keys(fields).map((key) => [
          key,
          amountFrom(data, `${period}-${key}`),
        ]),
      );
    setSaving(true);
    setError("");
    try {
      await save({
        verified: true,
        record: {
          person,
          payDate,
          periodStart,
          periodEnd,
          frequency: Number(frequency),
          employer: String(data.get("employer") ?? ""),
          notes: String(data.get("notes") ?? ""),
          hourlyRate: amountFrom(data, "hourlyRate") ?? undefined,
          regularHours: amountFrom(data, "regularHours") ?? undefined,
          current: readAmounts("current"),
          ytd: readAmounts("ytd"),
          deductionDetails: details.map((detail, index) => ({
            ...detail,
            current: amountFrom(data, `detail-current-${index}`),
            ytd: amountFrom(data, `detail-ytd-${index}`),
          })),
          employerBenefitDetails: record.employerBenefitDetails ?? [],
        },
      });
      setOpen(false);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The pay statement could not be saved.",
      );
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next, details) => {
        if (saving) details.cancel();
        else setOpen(next);
      }}
      onOpenChangeComplete={(next) => {
        if (!next) close();
      }}
    >
      <DialogContent>
        <div className="tw:pr-8">
          <DialogTitle>
            {editing ? "Edit pay statement" : "Review extracted pay statement"}
          </DialogTitle>
          <DialogDescription>
            Check the amounts in CAD against your statement. Leave unknown
            amounts blank and enter zero when the statement reports zero.
          </DialogDescription>
        </div>
        <form
          id={id}
          className="pulse-financial-form tw:flex! tw:flex-col tw:gap-4 tw:pr-1 tw:[&>*]:shrink-0"
          onSubmit={submit}
        >
          {source && (
            <details>
              <summary className="tw:cursor-pointer tw:text-sm tw:font-medium">
                Original statement · {source.name}
              </summary>
              <a
                className="pulse-context-link"
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open original in a new tab
              </a>
              {source.mime === "application/pdf" ? (
                <iframe
                  title="Original pay stub"
                  src={source.url}
                  className="tw:my-2 tw:h-80 tw:w-full tw:rounded-md tw:border tw:border-line"
                />
              ) : (
                <img
                  alt="Original pay stub"
                  src={source.url}
                  className="tw:my-2 tw:max-h-96 tw:max-w-full tw:object-contain"
                />
              )}
            </details>
          )}
          {extractionError && (
            <p role="status" className="tw:text-sm tw:text-subtle">
              {extractionError} Fill in the amounts from the original.
            </p>
          )}
          {!editing && !!record.warnings?.length && (
            <ul className="tw:list-disc tw:ps-4 tw:text-sm tw:text-subtle">
              {record.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          )}
          {!editing && record.text && (
            <details>
              <summary className="tw:cursor-pointer tw:text-sm tw:font-medium">
                Locally extracted text
              </summary>
              <pre className="tw:max-h-60 tw:overflow-auto tw:wrap-anywhere tw:whitespace-pre-wrap tw:text-xs">
                {record.text}
              </pre>
            </details>
          )}
          <div className="pulse-financial-fields">
            <div className="pulse-financial-field">
              <label htmlFor={`${id}-employer`}>Employer</label>
              <input
                id={`${id}-employer`}
                name="employer"
                defaultValue={record.employer}
                maxLength={160}
                required
                disabled={saving}
              />
            </div>
            <div className="pulse-financial-field">
              <label htmlFor={`${id}-owner`}>Owner</label>
              <FieldSelect
                id={`${id}-owner`}
                label="Owner"
                value={person}
                options={owners}
                onChange={setPerson}
                required
                disabled={saving}
              />
            </div>
            <FinancialDate
              label="Pay date"
              value={payDate}
              onChange={setPayDate}
              required
              disabled={saving}
            />
            <div className="pulse-financial-field">
              <label htmlFor={`${id}-frequency`}>Pay frequency</label>
              <FieldSelect
                id={`${id}-frequency`}
                label="Pay frequency"
                value={frequency}
                options={frequencies}
                onChange={setFrequency}
                disabled={saving}
              />
            </div>
            <div className="pulse-financial-field">
              <label htmlFor={`${id}-hourly`}>Hourly rate</label>
              <input
                id={`${id}-hourly`}
                name="hourlyRate"
                type="number"
                min="0"
                step="0.001"
                defaultValue={record.hourlyRate}
                disabled={saving}
              />
            </div>
            <div className="pulse-financial-field">
              <label htmlFor={`${id}-hours`}>Regular hours this pay</label>
              <input
                id={`${id}-hours`}
                name="regularHours"
                type="number"
                min="0"
                step="0.001"
                defaultValue={record.regularHours}
                disabled={saving}
              />
            </div>
            <FinancialDate
              label="Period start"
              value={periodStart}
              onChange={setPeriodStart}
              disabled={saving}
            />
            <FinancialDate
              label="Period end"
              value={periodEnd}
              onChange={setPeriodEnd}
              disabled={saving}
            />
          </div>
          <PayTable name="Pay statement amounts">
            {Object.entries(fields).map(([key, label]) => (
              <tr key={key} className="tw:border-b tw:border-line">
                <th
                  scope="row"
                  className="tw:min-w-24 tw:p-1 tw:text-start tw:font-medium tw:wrap-anywhere"
                >
                  {label}
                  {["employerPension", "employerBenefits"].includes(key) && (
                    <small className="tw:block tw:text-subtle">
                      Paid by employer
                    </small>
                  )}
                </th>
                {periods.map((period) => (
                  <td key={period} className="tw:w-1/4 tw:p-1">
                    <input
                      name={`${period}-${key}`}
                      aria-label={`${label} ${period === "current" ? "this pay" : "year to date"}`}
                      title={record.evidence?.[`${period}.${key}`]}
                      type="number"
                      min="0"
                      step="0.01"
                      required={
                        period === "current" && ["gross", "net"].includes(key)
                      }
                      defaultValue={record[period]?.[key] ?? ""}
                      disabled={saving}
                      onChange={
                        period === "current" &&
                        ["gross", "net", "reimbursements"].includes(key)
                          ? (event) => {
                              const raw = event.currentTarget.value;
                              setCurrent((existing) => ({
                                ...existing,
                                [key]: raw === "" ? null : Number(raw),
                              }));
                            }
                          : undefined
                      }
                    />
                  </td>
                ))}
              </tr>
            ))}
          </PayTable>
          {!!details.length && (
            <details>
              <summary className="tw:cursor-pointer tw:text-sm tw:font-medium">
                Deduction breakdown
              </summary>
              <PayTable name="Deduction amounts">
                {details.map((detail, index) => (
                  <tr key={detail.label} className="tw:border-b tw:border-line">
                    <th scope="row" className="tw:p-1 tw:text-start">
                      {detail.label}
                    </th>
                    {periods.map((period) => (
                      <td key={period} className="tw:w-1/4 tw:p-1">
                        <input
                          name={`detail-${period}-${index}`}
                          aria-label={`${detail.label} ${period === "current" ? "this pay" : "year to date"}`}
                          type="number"
                          min="0"
                          step="0.01"
                          required
                          defaultValue={detail[period] ?? ""}
                          disabled={saving}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </PayTable>
            </details>
          )}
          <div className="pulse-financial-field">
            <label htmlFor={`${id}-notes`}>Notes</label>
            <textarea
              id={`${id}-notes`}
              name="notes"
              maxLength={3000}
              rows={2}
              defaultValue={record.notes}
              disabled={saving}
            />
          </div>
        </form>
        <div className="tw:grid tw:gap-2">
          {deductions !== null && (
            <p className="tw:text-sm tw:text-subtle">
              Gross pay plus reimbursements minus net pay gives{" "}
              {money(deductions)} in deductions.
            </p>
          )}
          <label
            htmlFor={`${id}-approved`}
            className="tw:flex tw:items-start tw:gap-2 tw:text-sm"
          >
            <Checkbox
              id={`${id}-approved`}
              checked={verified}
              disabled={saving}
              onCheckedChange={setVerified}
            />
            I checked these figures against the original pay stub.
          </label>
          {error && (
            <p role="alert" className="tw:text-negative">
              {error}
            </p>
          )}
          <div className="tw:flex tw:flex-wrap tw:justify-end tw:gap-2">
            <Button
              variant="outline"
              type="button"
              disabled={saving}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" form={id} disabled={!verified || saving}>
              {editing ? "Save corrections" : "Save pay statement"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PayTable({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="tw:min-w-0 tw:overflow-x-auto">
      <table
        aria-label={name}
        className="tw:w-full tw:border-collapse tw:text-sm"
      >
        <thead>
          <tr className="tw:border-b tw:border-line">
            <th scope="col" className="tw:p-1 tw:text-start">
              Field
            </th>
            <th scope="col" className="tw:p-1 tw:text-start">
              This pay
            </th>
            <th scope="col" className="tw:p-1 tw:text-start">
              Year to date
            </th>
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function openPayrollStatementEditor(props: Omit<Props, "close">) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  function close() {
    if (!host.isConnected) return;
    root.unmount();
    host.remove();
  }
  root.render(<StatementEditor {...props} close={close} />);
  return close;
}
