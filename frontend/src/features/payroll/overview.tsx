import { type ReactNode, useId, useState } from "react";
import { createRoot } from "react-dom/client";
import { ValuesTable } from "../../components/charts/presentation";
import { SelectField } from "../../components/financial/financial-fields";
import { dateText, money } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";
import type { Statement } from "./insights";

type Amount = number | null | undefined;
type Detail = { label: string; current: Amount; ytd: Amount };
type Document = { url: string; name: string; mime: string };
export type PayRecord = Statement & {
  current: Statement["current"] & Record<string, Amount>;
  ytd: Record<string, Amount>;
  reconciliation: { deductions: number; unclassified: number };
  hourlyRate?: Amount;
  deductionDetails?: Detail[];
  employerBenefitDetails?: Detail[];
  source?: { mime: string; name: string; page?: number };
};
type Contribution = {
  amountCents: number;
  source: string;
  through?: string;
  statements?: number;
};
type History = {
  person: string;
  employer: string;
  totals: Record<string, Amount>;
  years: {
    year: number | string;
    contributions: Record<string, Contribution | undefined>;
  }[];
};
type Plan = {
  owner: string;
  employer: string;
  amount: Amount;
  hourlyRate: Amount;
  frequency: string;
  dates: string[];
  warning?: string;
  nonBusinessDates?: string[];
};
type Props = {
  records: PayRecord[];
  selected: string;
  summary: {
    gross: number;
    net: number;
    deductions: number;
    ytd: { gross: { value: Amount; partial: boolean } };
  };
  contributions: History[];
  schedules: Plan[];
  fields: Record<string, string>;
  select: (id: string) => void;
  edit: (record: PayRecord) => void;
  match: (record: PayRecord) => void;
  source: (record: PayRecord) => Document | undefined;
  cpp: (record: PayRecord) => void;
  remove: (record: PayRecord) => Promise<void>;
};
const known = (value: Amount): value is number =>
  typeof value === "number" && Number.isFinite(value);
const amount = (value: Amount) => (known(value) ? money(value) : "—");
const fromCents = (value: Amount) => (known(value) ? money(value / 100) : "—");
const percent = new Intl.NumberFormat("en-CA", {
  style: "percent",
  maximumFractionDigits: 2,
});
const sum = (values: Amount[]) =>
  values.reduce<number>(
    (total, value) => total + Math.round((value ?? 0) * 100),
    0,
  ) / 100;

function Metrics({ items }: { items: [string, string][] }) {
  return (
    <dl className="tw:m-0 tw:grid tw:grid-cols-2 tw:gap-3 tw:sm:grid-cols-4">
      {items.map(([name, value]) => (
        <div className="tw:min-w-0" key={name}>
          <dt className="tw:text-sm tw:text-subtle">{name}</dt>
          <dd className="tw:m-0 tw:font-semibold tw:tabular-nums tw:wrap-anywhere">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
function Contributions({
  record,
  history,
}: {
  record: PayRecord;
  history?: History;
}) {
  const { current, ytd } = record;
  const rows = [
    [
      "pension",
      record.employer === "Royal Bank of Canada"
        ? "RBDC employee pension"
        : "Employee pension",
    ],
    ["ressop", "RESSOP savings contribution"],
    ["rrsp", "Employee RRSP"],
  ].filter(
    ([key]) =>
      known(current[key]) || known(ytd[key]) || known(history?.totals[key]),
  );
  if (!rows.length) return null;
  const ratio = (value: Amount) =>
    known(value) && current.gross > 0
      ? percent.format(value / current.gross)
      : "—";
  const table = rows.map(([key, label]) => [
    label,
    amount(current[key]),
    ratio(current[key]),
    amount(ytd[key]),
    fromCents(history?.totals[key]),
  ]);
  if (rows.length > 1) {
    const values = rows.map(([key]) => history?.totals[key]).filter(known);
    const thisPay = rows.every(([key]) => known(current[key]))
      ? sum(rows.map(([key]) => current[key]))
      : null;
    table.push([
      "Total shown",
      amount(thisPay),
      ratio(thisPay),
      "—",
      fromCents(values.length ? values.reduce((a, b) => a + b, 0) : null),
    ]);
  }
  return (
    <section className="pulse-panel tw:min-w-0">
      <h3 className="tw:text-base">Employee pension and savings</h3>
      <ValuesTable
        columns={[
          "Contribution",
          "This pay",
          "Of gross",
          "Year to date",
          "All available years",
        ]}
        rows={table}
      />
      <p className="tw:text-sm tw:text-subtle">
        Each year uses the latest available year-to-date amount or the sum of
        uploaded statements for that employee and employer.
      </p>
      {!!history?.years.length && (
        <details>
          <summary className="tw:cursor-pointer tw:text-sm tw:font-medium">
            Breakdown by year
          </summary>
          <ValuesTable
            columns={["Year", ...rows.map(([, label]) => label)]}
            rows={history.years.map(({ year, contributions }) => [
              String(year),
              ...rows.map(([key]) => {
                const item = contributions[key];
                const evidence =
                  item?.source === "ytd" && item.through
                    ? ` · YTD through ${dateText(item.through)}`
                    : item?.source === "statements"
                      ? ` · Statements: ${item.statements}`
                      : "";
                return fromCents(item?.amountCents) + evidence;
              }),
            ])}
          />
        </details>
      )}
    </section>
  );
}
function Schedule({
  record,
  schedules,
}: {
  record: PayRecord;
  schedules: Plan[];
}) {
  const plan = schedules.find(
    (row) => row.owner === record.person && row.employer === record.employer,
  );
  const hourly = plan?.hourlyRate ?? record.hourlyRate;
  const rate = known(hourly)
    ? `${new Intl.NumberFormat("en-CA", {
        style: "currency",
        currency: "CAD",
        maximumFractionDigits: 3,
      }).format(hourly)} / hour`
    : "Hourly rate unavailable";
  return (
    <section className="pulse-panel tw:min-w-0">
      <h3 className="tw:text-base">
        {plan?.amount ? "Pay schedule" : "Hourly rate"}
      </h3>
      <p className="tw:text-sm tw:font-medium">{rate}</p>
      {plan?.amount && (
        <>
          <p className="tw:text-sm">
            {money(plan.amount)}{" "}
            {plan.frequency === "biweekly"
              ? "every two weeks"
              : plan.frequency === "weekly"
                ? "weekly"
                : "monthly"}{" "}
            · latest verified take-home pay
          </p>
          <ValuesTable
            columns={["Scheduled payday", "Take-home", "Timing"]}
            rows={plan.dates
              .slice(0, 6)
              .map((date) => [
                dateText(date),
                amount(plan.amount),
                plan.nonBusinessDates?.includes(date)
                  ? "Estimated · non-business day"
                  : "Estimated",
              ])}
          />
          <p className="tw:text-sm tw:text-subtle">
            Estimated timing follows scheduled paydays. Deposits may arrive
            earlier.
          </p>
        </>
      )}
      {plan?.warning && (
        <p className="tw:text-sm tw:text-subtle">{plan.warning}</p>
      )}
    </section>
  );
}
function ActionDialog({
  title,
  description,
  close,
  children,
  busy,
}: {
  title: string;
  description: string;
  close: () => void;
  children: ReactNode;
  busy?: boolean;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open, event) => {
        if (busy) event.cancel();
        else if (!open) close();
      }}
    >
      <DialogContent>
        <div className="tw:pr-8">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </div>
        {children}
      </DialogContent>
    </Dialog>
  );
}
function Overview(props: Props) {
  const { records, selected, summary, fields, contributions, schedules } =
    props;
  const id = useId();
  const [original, setOriginal] = useState<Document>();
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const record = records.find((row) => row.id === selected) || records[0];
  if (!record)
    return (
      <p className="pulse-panel tw:text-sm tw:text-subtle">
        Upload a statement or add one manually to see earnings, deductions and
        take-home pay.
      </p>
    );
  const { current, ytd } = record;
  const base = sum([current.gross, current.reimbursements]);
  const items: [string, Amount, string][] = [
    ["Take-home pay", current.net, "--finance-income"],
    [
      "Income tax",
      current.tax ??
        (known(current.federalTax) || known(current.provincialTax)
          ? sum([current.federalTax, current.provincialTax])
          : null),
      "--finance-expense-fill",
    ],
    [
      "CPP / CPP2 / EI",
      sum([current.cpp, current.cpp2, current.ei]),
      "--finance-realized",
    ],
    [
      "Pension / RRSP",
      sum([current.pension, current.rrsp]),
      "--finance-investment",
    ],
    ["RESSOP savings", current.ressop, "--finance-savings"],
    [
      "Insurance, benefits & lottery",
      sum([current.benefits, current.union, current.other, current.lottery]),
      "--finance-yield",
    ],
    [
      "Unclassified deductions",
      record.reconciliation.unclassified,
      "--finance-missing",
    ],
  ];
  const parts = items.filter(([, value]) => known(value) && value > 0);
  const label = [record.person, record.employer, dateText(record.payDate)].join(
    " · ",
  );
  return (
    <div className="tw:grid tw:min-w-0 tw:gap-4" key={record.id}>
      <section className="pulse-panel">
        <Metrics
          items={[
            ["Gross · uploaded statements", amount(summary.gross)],
            ["Take-home · uploaded statements", amount(summary.net)],
            ["Deductions · uploaded statements", amount(summary.deductions)],
            [
              summary.ytd.gross.partial
                ? "Gross YTD · incomplete"
                : "Gross YTD · latest per employer",
              amount(summary.ytd.gross.value),
            ],
          ]}
        />
      </section>
      <section className="pulse-panel tw:grid tw:min-w-0 tw:gap-3">
        <div>
          <h3 className="tw:m-0 tw:text-base">Gross to take-home pay</h3>
          <p className="tw:m-0 tw:text-sm tw:text-subtle">{label}</p>
        </div>
        <div className="pulse-financial-form">
          <div className="pulse-financial-fields">
            <SelectField
              label="Pay statement"
              value={record.id}
              change={props.select}
              options={records.map((item) => ({
                value: item.id,
                label: [
                  dateText(item.payDate),
                  item.employer,
                  item.person,
                ].join(" · "),
              }))}
            />
          </div>
        </div>
        <Metrics
          items={[
            ["Gross earnings", amount(current.gross)],
            ["Deductions", amount(record.reconciliation.deductions)],
            ["Take-home", amount(current.net)],
            ...(current.reimbursements
              ? [
                  ["Reimbursements", amount(current.reimbursements)] as [
                    string,
                    string,
                  ],
                ]
              : []),
          ]}
        />
        {!!parts.length && base > 0 && (
          <div
            className="tw:flex tw:h-3 tw:overflow-hidden tw:rounded-full tw:bg-quiet"
            aria-hidden
          >
            {parts.map(([name, value, colour]) => (
              <span
                key={name}
                style={{
                  width: percent
                    .format((value ?? 0) / base)
                    .replace(/[^0-9.%]/g, ""),
                  backgroundColor: `var(${colour})`,
                }}
              />
            ))}
          </div>
        )}
        <ul
          className="tw:m-0 tw:list-none tw:divide-y tw:divide-line tw:p-0"
          aria-label="Pay allocation"
        >
          {parts.map(([name, value, colour]) => (
            <li
              key={name}
              className="tw:grid tw:grid-cols-[auto_minmax(0,1fr)_auto] tw:items-center tw:gap-2 tw:py-2 tw:text-sm"
            >
              <span
                aria-hidden
                className="tw:size-2 tw:rounded-full"
                style={{ backgroundColor: `var(${colour})` }}
              />
              <span>{name}</span>
              <strong className="tw:text-end tw:tabular-nums">
                {amount(value)}{" "}
                <small className="tw:text-subtle">
                  {known(value) && base > 0
                    ? percent.format(value / base)
                    : "—"}
                </small>
              </strong>
            </li>
          ))}
        </ul>
        {record.reconciliation.unclassified > 0.02 && (
          <p className="tw:text-sm tw:text-(--finance-warning)">
            Some deductions are unclassified. Review the statement to provide
            any missing amounts.
          </p>
        )}
        {known(current.employerPension) && (
          <p className="tw:m-0 tw:text-sm">
            <strong>Employer pension / RRSP</strong> ·{" "}
            {money(current.employerPension)}
          </p>
        )}
        <div className="tw:flex tw:flex-wrap tw:gap-2">
          <Button variant="outline" onClick={() => props.edit(record)}>
            Edit statement
          </Button>
          {record.source && (
            <Button
              variant="outline"
              onClick={() => setOriginal(props.source(record))}
            >
              View original
            </Button>
          )}
          <Button variant="outline" onClick={() => props.match(record)}>
            {record.transactionId ? "View deposit link" : "Match bank deposit"}
          </Button>
        </div>
        <details className="tw:border-t tw:border-line tw:pt-2">
          <summary className="tw:cursor-pointer tw:text-sm tw:font-medium">
            More statement actions
          </summary>
          <div className="tw:flex tw:flex-wrap tw:gap-2 tw:py-2">
            <Button variant="outline" onClick={() => props.cpp(record)}>
              Use in CPP tracker
            </Button>
            <Button
              variant="outline"
              className="tw:text-negative"
              onClick={() => {
                setDeleting(true);
                setError("");
              }}
            >
              Delete pay statement
            </Button>
          </div>
        </details>
        <details className="tw:border-t tw:border-line tw:pt-2">
          <summary className="tw:cursor-pointer tw:text-sm tw:font-medium">
            Year-to-date on this statement · {dateText(record.payDate)}
          </summary>
          <p className="tw:text-sm tw:text-subtle">
            These cumulative amounts come from this employer.
          </p>
          <ValuesTable
            columns={["Pay statement field", "Year to date"]}
            rows={Object.entries(fields)
              .filter(([key]) => known(ytd[key]))
              .map(([key, name]) => [name, amount(ytd[key])])}
          />
        </details>
        <details className="tw:border-t tw:border-line tw:pt-2">
          <summary className="tw:cursor-pointer tw:text-sm tw:font-medium">
            What do these deductions mean?
          </summary>
          <dl className="tw:grid tw:gap-2 tw:text-sm">
            <div>
              <dt className="tw:font-medium">Income tax</dt>
              <dd className="tw:m-0 tw:text-subtle">
                Tax withheld from pay. Your tax return determines the final
                amount.
              </dd>
            </div>
            <div>
              <dt className="tw:font-medium">CPP and CPP2</dt>
              <dd className="tw:m-0 tw:text-subtle">
                Separate pension contribution components with separate annual
                limits.
              </dd>
            </div>
            <div>
              <dt className="tw:font-medium">EI</dt>
              <dd className="tw:m-0 tw:text-subtle">
                Employment Insurance premiums withheld from your pay.
              </dd>
            </div>
            <div>
              <dt className="tw:font-medium">Employee pension / RRSP</dt>
              <dd className="tw:m-0 tw:text-subtle">
                Contributions withheld from your pay. Employer contributions
                appear separately.
              </dd>
            </div>
          </dl>
        </details>
      </section>
      <Contributions
        record={record}
        history={contributions.find(
          (item) =>
            item.person === record.person &&
            item.employer.toLowerCase() === record.employer.toLowerCase(),
        )}
      />
      <Schedule record={record} schedules={schedules} />
      {(
        [
          ["Deductions on this statement", record.deductionDetails],
          ["Employer contributions", record.employerBenefitDetails],
        ] as const
      ).map(([heading, items]) =>
        items?.length ? (
          <details key={heading} className="pulse-panel tw:min-w-0">
            <summary className="tw:cursor-pointer tw:font-medium">
              {heading}
            </summary>
            <ValuesTable
              columns={["Item", "This pay", "Year to date"]}
              rows={items.map((item) => [
                item.label,
                amount(item.current),
                amount(item.ytd),
              ])}
            />
          </details>
        ) : null,
      )}
      {original && (
        <ActionDialog
          title="Original pay statement"
          description={label}
          close={() => setOriginal(undefined)}
        >
          <div className="tw:min-h-0 tw:overflow-auto" aria-describedby={id}>
            <a
              id={id}
              href={original.url}
              target="_blank"
              rel="noreferrer"
              className="tw:mb-2 tw:inline-flex tw:text-sm tw:text-accent"
            >
              Open original in a new tab
            </a>
            {original.mime === "application/pdf" ? (
              <iframe
                className="tw:block tw:h-[55dvh] tw:w-full tw:border-0"
                title="Original pay statement PDF"
                src={original.url}
              />
            ) : (
              <img
                className="tw:block tw:h-auto tw:max-w-full"
                src={original.url}
                alt={original.name || "Original pay statement"}
              />
            )}
          </div>
        </ActionDialog>
      )}
      {deleting && (
        <ActionDialog
          title="Delete pay statement?"
          description={label}
          close={() => setDeleting(false)}
          busy={busy}
        >
          <p className="tw:text-sm">
            Remove the statement and any stored document. The bank deposit
            remains recorded.
          </p>
          {error && (
            <p role="alert" className="tw:text-negative">
              {error}
            </p>
          )}
          <div className="tw:flex tw:flex-wrap tw:justify-end tw:gap-2">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setDeleting(false)}
            >
              Keep statement
            </Button>
            <Button
              variant="outline"
              className="tw:text-negative"
              disabled={busy}
              onClick={() =>
                void (async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await props.remove(record);
                    setDeleting(false);
                  } catch (error) {
                    setError(
                      error instanceof Error
                        ? error.message
                        : "Could not remove the statement.",
                    );
                  } finally {
                    setBusy(false);
                  }
                })()
              }
            >
              Delete statement
            </Button>
          </div>
        </ActionDialog>
      )}
    </div>
  );
}
export function mountPayrollOverview(host: HTMLElement) {
  const root = createRoot(host);
  return (props?: Props) =>
    root.render(props ? <Overview key={props.selected} {...props} /> : null);
}
