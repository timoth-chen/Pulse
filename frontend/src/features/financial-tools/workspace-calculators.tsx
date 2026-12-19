import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ValuesTable } from "../../components/charts/presentation";
import { cadAmount } from "../../components/financial/currency-input";
import { FinancialDate } from "../../components/financial/financial-date";
import {
  AmountField,
  SelectField,
} from "../../components/financial/financial-fields";
import { dateText, money, today } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import { capTracker, rates, room, salary } from "./model.mjs";

type Tool = "salary" | "cpp" | "room";
type Inputs = Record<string, string>;
type PayRecord = {
  id: string;
  employer: string;
  payDate: string;
  current: { gross: number };
  ytd: Record<string, number | null>;
};
type PaySource = {
  records: PayRecord[];
  next: { recordId?: string; nextDate?: string; frequency?: string };
};
type InvestmentData = {
  accounts: { id: string; person?: string; owners?: string[]; name: string }[];
  activities: {
    id?: string;
    accountId: string;
    date: string;
    currency: string;
    netCashAmount?: number;
    flowClassification?: string;
    activityType: string;
    subType?: string;
  }[];
};
type Props = {
  scope: readonly [string, string];
  owner: string;
  tool: Tool;
  readPayroll: (signal: AbortSignal) => Promise<PaySource>;
  readPortfolio: (signal: AbortSignal) => Promise<InvestmentData>;
};
const client = new QueryClient({
  defaultOptions: {
    queries: { retry: false, staleTime: 30_000, gcTime: 120_000 },
  },
});
const drafts = new Map<string, Inputs>();
const number = (text: string) => (text.trim() ? cadAmount(text) : "");
const errors = (error: unknown) =>
  error instanceof Error ? error.message : "Check the entered amounts.";
const sourceKey = (scope: Props["scope"], tool: string) =>
  JSON.stringify([...scope, tool]);
const frequencies = [
  { value: "26", label: "Biweekly" },
  { value: "52", label: "Weekly" },
  { value: "12", label: "Monthly" },
];

function Result({ label }: { label: string }) {
  return <p className="tw:m-0 tw:text-sm tw:text-subtle">{label}</p>;
}
function Metrics({ values }: { values: [string, string][] }) {
  return (
    <dl className="tw:m-0 tw:grid tw:gap-1 tw:divide-y tw:divide-line">
      {values.map(([name, value]) => (
        <div
          className="tw:flex tw:flex-wrap tw:items-baseline tw:justify-between tw:gap-2 tw:py-2"
          key={name}
        >
          <dt className="tw:text-sm tw:text-subtle">{name}</dt>
          <dd className="tw:m-0 tw:font-semibold tw:tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
function EvidenceStatus({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return error ? (
    <div className="tw:flex tw:items-center tw:gap-2">
      <p className="tw:m-0 tw:text-sm tw:text-negative" role="alert">
        {errors(error)}
      </p>
      <Button variant="outline" onClick={retry}>
        Retry
      </Button>
    </div>
  ) : null;
}
function payrollDefaults(source?: PaySource) {
  const row = source?.records.find((item) => item.id === source.next.recordId);
  if (!source || !row) return { salary: {}, cpp: {}, note: "" };
  const next = source.next;
  const frequency = (
    { weekly: 52, biweekly: 26, monthly: 12 } as Record<string, number>
  )[next.frequency || ""];
  const pensionable = row.ytd.pensionableEarnings ?? row.ytd.gross;
  const inferredCpp2 =
    row.ytd.cpp2 == null &&
    pensionable != null &&
    pensionable < rates.ympe &&
    row.ytd.cpp != null &&
    row.ytd.cpp < rates.cppCap;
  const cpp2 = row.ytd.cpp2 ?? (inferredCpp2 ? 0 : null);
  const text = (value: number | null | undefined) =>
    value == null ? "" : String(value);
  const note = `Pay-stub evidence from ${row.employer} · ${dateText(row.payDate)}. Edit any figure to override.`;
  return {
    salary: frequency
      ? { gross: String(Math.round(row.current.gross * frequency * 100) / 100) }
      : {},
    cpp: {
      gross: text(row.current.gross),
      ...(frequency ? { frequency: String(frequency) } : {}),
      ...(next.nextDate?.startsWith("2026") ? { nextDate: next.nextDate } : {}),
      earnings: text(pensionable),
      cpp: text(row.ytd.cpp),
      cpp2: text(cpp2),
      ei: text(row.ytd.ei),
    },
    note,
    cppNote: [
      row.ytd.pensionableEarnings == null && pensionable != null
        ? "Year-to-date gross provides the pensionable earnings estimate."
        : "",
      inferredCpp2
        ? "CPP2 is estimated at $0 because earnings are below its threshold."
        : "",
    ]
      .filter(Boolean)
      .join(" "),
  };
}

function SalaryTool({
  values,
  change,
  note,
}: {
  values: Inputs;
  change: (key: string, value: string) => void;
  note: string;
}) {
  let data: ReturnType<typeof salary> | undefined;
  let error = "";
  try {
    data = salary(number(values.gross), number(values.deductions));
  } catch (failure) {
    error = errors(failure);
  }
  const period = Number(values.frequency);
  return (
    <section className="pulse-panel tw:grid tw:min-w-0 tw:gap-3">
      <h3 className="tw:m-0 tw:text-base">Income and tax</h3>
      <p className="tw:m-0 tw:text-sm tw:text-subtle">
        2026 Ontario employment income. One employer, full-year CPP/EI coverage,
        age 18–64, basic credits. The estimate excludes optional savings
        contributions.
      </p>
      {note && <p className="tw:m-0 tw:text-sm tw:text-subtle">{note}</p>}
      <div className="pulse-financial-form">
        <div className="pulse-financial-fields">
          <AmountField
            label="Annual gross salary · CAD"
            value={values.gross}
            change={(v) => change("gross", v)}
          />
          <AmountField
            label="Annual RRSP / FHSA deductions claimed · CAD"
            value={values.deductions}
            change={(v) => change("deductions", v)}
          />
          <SelectField
            label="Show take-home"
            value={values.frequency}
            options={[
              { value: "12", label: "Monthly average" },
              { value: "26", label: "Biweekly average" },
              { value: "52", label: "Weekly average" },
              { value: "1", label: "Annual" },
            ]}
            change={(v) => change("frequency", v)}
          />
        </div>
      </div>
      {data ? (
        <div className="tw:grid tw:min-w-0 tw:gap-3">
          <div>
            <p className="tw:m-0 tw:text-sm tw:text-subtle">
              Estimated take-home
            </p>
            <strong className="tw:text-xl tw:tabular-nums">
              {money(data.net / period)}
            </strong>
          </div>
          <div
            className="tw:flex tw:h-3 tw:overflow-hidden tw:rounded-full tw:bg-quiet"
            aria-hidden
          >
            {[
              [data.net, "--finance-income"],
              [data.tax, "--finance-expense-fill"],
              [data.cpp + data.cpp2 + data.ei, "--finance-realized"],
            ].map(([value, colour]) => (
              <span
                key={colour}
                style={{
                  width: `${data?.gross ? (Number(value) / data.gross) * 100 : 0}%`,
                  backgroundColor: `var(${colour})`,
                }}
              />
            ))}
          </div>
          <Metrics
            values={[
              ["Annual gross", money(data.gross)],
              ["Federal income tax", money(data.federal)],
              ["Ontario income tax + health premium", money(data.ontario)],
              ["CPP", money(data.cpp)],
              ["CPP2", money(data.cpp2)],
              ["EI", money(data.ei)],
              ["Annual take-home before optional savings", money(data.net)],
            ]}
          />
        </div>
      ) : (
        <Result
          label={
            values.gross
              ? error
              : "Enter your annual salary to see an estimate."
          }
        />
      )}
      <p className="tw:m-0 tw:text-xs tw:text-subtle">
        The estimate excludes spouse or dependant credits, refundable benefits,
        LIFT, bonuses, pensions, self-employment and Quebec calculations.
      </p>
      <a
        className="tw:text-sm tw:text-accent"
        href="https://www.canada.ca/en/revenue-agency/services/forms-publications/payroll/t4032-payroll-deductions-tables/t4032on-jan/t4032on-january-general-information.html"
        target="_blank"
        rel="noreferrer"
      >
        CRA Ontario payroll rates
      </a>
    </section>
  );
}
function CppTool({
  values,
  change,
  note,
}: {
  values: Inputs;
  change: (key: string, value: string) => void;
  note: string;
}) {
  let data: ReturnType<typeof capTracker> | undefined;
  let error = "";
  try {
    const keys = ["gross", "earnings", "cpp", "cpp2", "ei"];
    data = capTracker({
      ...values,
      ...Object.fromEntries(
        keys.map((key) => [key, String(number(values[key]))]),
      ),
    });
  } catch (failure) {
    error = errors(failure);
  }
  const caps = { cpp: rates.cppCap, cpp2: rates.cpp2Cap, ei: rates.eiCap };
  return (
    <section className="pulse-panel tw:grid tw:min-w-0 tw:gap-3">
      <h3 className="tw:m-0 tw:text-base">CPP and EI</h3>
      <p className="tw:m-0 tw:text-sm tw:text-subtle">
        2026 employee CPP/EI outside Quebec. Future estimates assume the same
        pensionable and insurable gross each pay.
      </p>
      {note && <p className="tw:m-0 tw:text-sm tw:text-subtle">{note}</p>}
      <div className="pulse-financial-form">
        <div className="pulse-financial-fields">
          <AmountField
            label="Gross per pay · CAD"
            value={values.gross}
            change={(v) => change("gross", v)}
          />
          <SelectField
            label="Pay frequency"
            value={values.frequency}
            options={frequencies}
            change={(v) => change("frequency", v)}
          />
          <FinancialDate
            label="Next pay date"
            value={values.nextDate}
            min="2026-01-01"
            max="2026-12-31"
            onChange={(v) => change("nextDate", v)}
          />
          {(
            [
              ["earnings", "Pensionable earnings year to date"],
              ["cpp", "CPP paid year to date"],
              ["cpp2", "CPP2 paid year to date"],
              ["ei", "EI paid year to date"],
            ] as const
          ).map(([key, label]) => (
            <AmountField
              key={key}
              label={`${label} · CAD`}
              value={values[key]}
              change={(v) => change(key, v)}
            />
          ))}
        </div>
      </div>
      {data ? (
        <div className="tw:grid tw:min-w-0 tw:gap-3">
          {(["cpp", "cpp2", "ei"] as const).map((key) => {
            const cap = caps[key],
              remaining = data?.remaining[key] ?? 0,
              paid = cap - remaining,
              reached = data?.reached[key];
            return (
              <div className="tw:grid tw:gap-2" key={key}>
                <div className="tw:flex tw:flex-wrap tw:justify-between tw:text-sm">
                  <strong>{key.toUpperCase()}</strong>
                  <span className="tw:tabular-nums">
                    {money(remaining)} remaining
                  </span>
                </div>
                <div className="tw:h-2 tw:rounded-full tw:bg-quiet" aria-hidden>
                  <div
                    className="tw:h-2 tw:rounded-full tw:bg-(--finance-realized)"
                    style={{
                      width: `${Math.max(0, Math.min(100, (paid / cap) * 100))}%`,
                    }}
                  />
                </div>
                <p className="tw:m-0 tw:text-sm tw:text-subtle">
                  {reached === "Already reached"
                    ? reached
                    : reached
                      ? `Estimated last deduction: ${dateText(reached)}`
                      : "Not projected to reach the annual cap in 2026"}{" "}
                  · Limit {money(cap)}
                </p>
              </div>
            );
          })}
          <details className="tw:border-t tw:border-line tw:pt-2">
            <summary className="tw:cursor-pointer tw:font-medium">
              Upcoming deductions
            </summary>
            <ValuesTable
              columns={["Pay date", "CPP", "CPP2", "EI"]}
              rows={data.points.map((point) => [
                dateText(point.date),
                money(point.cpp),
                money(point.cpp2),
                money(point.ei),
              ])}
            />
          </details>
        </div>
      ) : (
        <Result
          label={
            values.gross ? error : "Enter gross per pay and pay-stub figures."
          }
        />
      )}
      <a
        className="tw:text-sm tw:text-accent"
        href="https://www.canada.ca/en/revenue-agency/services/forms-publications/payroll/t4032-payroll-deductions-tables/t4032on-jan/t4032on-january-general-information.html"
        target="_blank"
        rel="noreferrer"
      >
        CRA CPP, CPP2 and EI limits
      </a>
    </section>
  );
}

function registeredEvidence(
  data: InvestmentData | undefined,
  owner: string,
  kind: "tfsa" | "fhsa",
) {
  if (!data) return { inputs: {}, note: "" };
  const name = kind.toUpperCase();
  const accountIds = new Set(
    data.accounts
      .filter(
        (account) =>
          (account.person === owner || account.owners?.includes(owner)) &&
          new RegExp(`\\b${name}\\b|_${name}(?:\\b|_)`, "i").test(account.name),
      )
      .map((account) => account.id),
  );
  const imported = data.activities.filter(
    (row) => accountIds.has(row.accountId) && row.date <= "2026-12-31",
  );
  const movements = imported
    .filter(
      (row) =>
        row.currency === "CAD" &&
        typeof row.netCashAmount === "number" &&
        Number.isFinite(row.netCashAmount) &&
        row.netCashAmount !== 0,
    )
    .filter((row) =>
      row.flowClassification
        ? row.flowClassification === "external"
        : /^(Deposit|Withdrawal|CashDeposit|CashWithdrawal|Contribution)$/i.test(
            row.activityType,
          ) ||
          (row.activityType === "MoneyMovement" && row.subType === "EFT"),
    );
  const ambiguous = new Set<(typeof movements)[number]>();
  for (const row of movements) {
    for (const other of movements) {
      if (
        row.accountId !== other.accountId &&
        Math.sign(row.netCashAmount ?? 0) !==
          Math.sign(other.netCashAmount ?? 0) &&
        Math.abs(Date.parse(row.date) - Date.parse(other.date)) <= 2 * 86400000
      ) {
        ambiguous.add(row);
        ambiguous.add(other);
      }
    }
  }
  const year = movements.filter((row) => row.date.startsWith("2026"));
  const amount = (rows: typeof movements, sign: number) =>
    rows
      .filter((row) => Math.sign(row.netCashAmount ?? 0) === sign)
      .reduce(
        (sum, row) =>
          sum + Math.abs(Math.round((row.netCashAmount ?? 0) * 100)),
        0,
      ) / 100;
  const included = year.filter((row) => !ambiguous.has(row));
  const deposits = amount(included, 1),
    withdrawals = amount(included, -1),
    prior = amount(
      movements.filter((row) => row.date < "2026-01-01" && !ambiguous.has(row)),
      1,
    );
  const review = year.filter((row) => ambiguous.has(row));
  const note = imported.length
    ? `Imported history suggests ${money(deposits)} in 2026 deposits${kind === "tfsa" ? ` and ${money(withdrawals)} in withdrawals` : ` and ${money(prior)} in deposits before 2026`}.`
    : "No imported activity found for this account type.";
  return {
    inputs: {
      contributed: String(deposits),
      withdrawn: String(withdrawals),
      lifetimeBefore: String(prior),
    },
    note:
      note +
      (review.length
        ? ` Review excluded possible transfers: ${money(amount(review, 1))} in and ${money(amount(review, -1))} out.`
        : ""),
  };
}
function RoomTool({
  kind,
  setKind,
  values,
  change,
  note,
}: {
  kind: "tfsa" | "fhsa";
  setKind: (kind: "tfsa" | "fhsa") => void;
  values: Inputs;
  change: (key: string, value: string) => void;
  note: string;
}) {
  let data: ReturnType<typeof room> | undefined;
  let error = "";
  try {
    data = room(
      kind,
      number(values.opening),
      number(values.contributed),
      kind === "tfsa" ? number(values.withdrawn) : 0,
      kind === "fhsa" ? number(values.lifetimeBefore) : 0,
      kind === "fhsa" ? number(values.rrspTransfers) : 0,
    );
  } catch (failure) {
    error = errors(failure);
  }
  return (
    <section className="pulse-panel tw:grid tw:min-w-0 tw:gap-3">
      <h3 className="tw:m-0 tw:text-base">TFSA and FHSA contribution room</h3>
      <p className="tw:m-0 tw:text-sm tw:text-subtle">
        2026 worksheet. Use your verified opening room and complete contribution
        history across every institution.
      </p>
      {note && <p className="tw:m-0 tw:text-sm tw:text-subtle">{note}</p>}
      <div className="pulse-financial-form">
        <div className="pulse-financial-fields">
          <SelectField
            label="Account type"
            value={kind}
            options={[
              { value: "tfsa", label: "TFSA" },
              { value: "fhsa", label: "FHSA" },
            ]}
            change={(v) => setKind(v === "fhsa" ? "fhsa" : "tfsa")}
          />
          <AmountField
            label="January 1 available room, including this year’s allocation · CAD"
            value={values.opening}
            change={(v) => change("opening", v)}
          />
          <AmountField
            label="Contributions made this year · CAD"
            value={values.contributed}
            change={(v) => change("contributed", v)}
          />
          {kind === "tfsa" ? (
            <AmountField
              label="Withdrawals this year · CAD"
              value={values.withdrawn}
              change={(v) => change("withdrawn", v)}
            />
          ) : (
            <>
              <AmountField
                label="Lifetime contributions and RRSP transfers before this year · CAD"
                value={values.lifetimeBefore}
                change={(v) => change("lifetimeBefore", v)}
              />
              <AmountField
                label="RRSP transfers into FHSA this year · CAD"
                value={values.rrspTransfers}
                change={(v) => change("rrspTransfers", v)}
              />
            </>
          )}
        </div>
      </div>
      {data ? (
        <div className="tw:grid tw:gap-3">
          <div>
            <p className="tw:m-0 tw:text-sm tw:text-subtle">
              {data.remaining < 0
                ? "Possible excess contribution"
                : "Estimated room remaining"}
            </p>
            <strong
              className={`tw:text-xl tw:tabular-nums ${data.remaining < 0 ? "tw:text-negative" : ""}`}
            >
              {money(Math.abs(data.remaining))}
            </strong>
          </div>
          <Metrics
            values={[
              ["Opening available room", money(data.starting)],
              ["Room used this year", money(data.used)],
              kind === "tfsa"
                ? [
                    "Withdrawals restored January 1, 2027",
                    money(
                      "restoredNextYear" in data
                        ? (data.restoredNextYear ?? 0)
                        : 0,
                    ),
                  ]
                : [
                    "Lifetime limit remaining",
                    money(
                      "lifetimeRemaining" in data
                        ? (data.lifetimeRemaining ?? 0)
                        : 0,
                    ),
                  ],
            ]}
          />
          <p className="tw:m-0 tw:text-sm tw:text-subtle">
            {kind === "tfsa"
              ? "This year’s withdrawals restore room next year."
              : "RRSP transfers use FHSA participation room."}{" "}
            Check all institutions and unreported contributions against your
            verified room.
          </p>
        </div>
      ) : (
        <Result
          label={
            values.opening
              ? error
              : "Enter your verified opening contribution room."
          }
        />
      )}
      <div className="tw:flex tw:flex-wrap tw:gap-2 tw:text-sm">
        <a
          className="tw:text-accent"
          href="https://www.canada.ca/en/revenue-agency/services/tax/individuals/topics/tax-free-savings-account/contributing/calculate-room.html"
          target="_blank"
          rel="noreferrer"
        >
          CRA TFSA room
        </a>
        <a
          className="tw:text-accent"
          href="https://www.canada.ca/en/revenue-agency/services/tax/individuals/topics/first-home-savings-account/contributing-your-fhsa.html"
          target="_blank"
          rel="noreferrer"
        >
          CRA FHSA room
        </a>
      </div>
    </section>
  );
}

const defaults = {
  salary: { gross: "", frequency: "12", deductions: "0" },
  cpp: {
    gross: "",
    frequency: "26",
    nextDate: `2026-${today().slice(5)}`,
    earnings: "0",
    cpp: "0",
    cpp2: "0",
    ei: "0",
  },
  room: {
    opening: "",
    contributed: "0",
    withdrawn: "0",
    rrspTransfers: "0",
    lifetimeBefore: "0",
  },
};
const selectedRoom = new Map<string, "tfsa" | "fhsa">();
const handoffNotes = new Map<string, string>();
export function supplyCppInputs(
  scope: Props["scope"],
  input: Inputs,
  note: string,
) {
  const key = sourceKey(scope, "cpp");
  drafts.set(key, { ...drafts.get(key), ...input });
  handoffNotes.set(key, note);
}
function Calculators(props: Props) {
  const [kind, setKind] = useState<"tfsa" | "fhsa">(
    () => selectedRoom.get(sourceKey(props.scope, "room")) || "tfsa",
  );
  const active = props.tool === "room" ? `room-${kind}` : props.tool;
  const key = sourceKey(props.scope, active);
  const [revision, refresh] = useState(0);
  const payroll = useQuery({
    queryKey: ["financial-payroll-source", ...props.scope],
    enabled: props.tool !== "room",
    queryFn: ({ signal }) => props.readPayroll(signal),
  });
  const portfolio = useQuery({
    queryKey: ["registered-room-source", ...props.scope],
    enabled: props.tool === "room",
    queryFn: ({ signal }) => props.readPortfolio(signal),
  });
  const pay = payrollDefaults(payroll.data);
  const evidence = registeredEvidence(portfolio.data, props.owner, kind);
  const automatic =
    props.tool === "salary"
      ? pay.salary
      : props.tool === "cpp"
        ? pay.cpp
        : evidence.inputs;
  const values = {
    ...defaults[props.tool],
    ...automatic,
    ...drafts.get(key),
  } as Inputs;
  function change(field: string, value: string) {
    drafts.set(key, { ...drafts.get(key), [field]: value });
    refresh(revision + 1);
  }
  return (
    <div className="tw:grid tw:min-w-0 tw:gap-3">
      {props.tool !== "room" && (
        <EvidenceStatus
          error={payroll.error}
          retry={() => void payroll.refetch()}
        />
      )}
      {props.tool === "room" && (
        <EvidenceStatus
          error={portfolio.error}
          retry={() => void portfolio.refetch()}
        />
      )}
      {props.tool === "salary" ? (
        <SalaryTool values={values} change={change} note={pay.note} />
      ) : props.tool === "cpp" ? (
        <CppTool
          values={values}
          change={change}
          note={
            handoffNotes.get(sourceKey(props.scope, "cpp")) ||
            pay.note + (pay.cppNote ? ` ${pay.cppNote}` : "")
          }
        />
      ) : (
        <RoomTool
          kind={kind}
          setKind={(value) => {
            selectedRoom.set(sourceKey(props.scope, "room"), value);
            setKind(value);
          }}
          values={values}
          change={change}
          note={evidence.note}
        />
      )}
    </div>
  );
}
export function mountFinancialCalculators(element: HTMLElement) {
  const root = createRoot(element);
  return (props: Props | null) =>
    root.render(
      props ? (
        <QueryClientProvider client={client}>
          <Calculators key={sourceKey(props.scope, props.tool)} {...props} />
        </QueryClientProvider>
      ) : null,
    );
}
