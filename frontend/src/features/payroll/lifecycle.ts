import { mountPayrollActions } from "./actions";
import type { mountPayrollDepositMatch } from "./deposit-match";
import type { mountPayrollInsights } from "./insights";
import type { mountPayrollOverview, PayRecord } from "./overview";
import type { openPayrollStatementEditor } from "./statement-editor";
import type { mountPayrollLists } from "./statement-lists";

type Editor = Parameters<typeof openPayrollStatementEditor>[0];
type Record = PayRecord & Editor["record"];
type Overview = NonNullable<
  Parameters<ReturnType<typeof mountPayrollOverview>>[0]
>;
type Insights = NonNullable<
  Parameters<ReturnType<typeof mountPayrollInsights>>[0]
>;
type Lists = NonNullable<Parameters<ReturnType<typeof mountPayrollLists>>[0]>;
type Schedule = Overview["schedules"][number] & Insights["schedules"][number];
type Payroll = Pick<Overview, "summary" | "contributions"> & {
  records: Record[];
  year: string;
  years: string[];
  employers: string[];
};
type Draft = {
  id: string;
  draft: Editor["record"];
  source?: NonNullable<Record["source"]>;
  extractionError?: string;
};
type Options = {
  scope: () =>
    | { version: number; person: string; profile: string; owner: string }
    | undefined;
  view: () => string;
  today: () => string;
  owners: () => Editor["owners"];
  importingOwner: () => string | undefined;
  upload: () => void;
  read: <Data>(url: string) => Promise<Data>;
  post: <Data>(url: string, value: object) => Promise<Data>;
  put: <Data>(url: string, value: object) => Promise<Data>;
  remove: (url: string) => Promise<unknown>;
  changeOwner: (owner: string) => Promise<unknown>;
  openCpp: (record: Record) => Promise<unknown>;
  saved: (id: string) => void;
  changed: () => void;
};

const fields = {
  gross: "Gross earnings",
  net: "Net pay",
  deductionsTotal: "Total deductions",
  reimbursements: "Non-taxable reimbursements",
  tax: "Income tax (combined)",
  federalTax: "Federal income tax",
  provincialTax: "Provincial income tax",
  cpp: "CPP",
  cpp2: "CPP2",
  ei: "Employment insurance",
  pension: "Employee pension",
  ressop: "RESSOP savings contribution",
  rrsp: "Employee RRSP",
  benefits: "Employee benefits deduction",
  union: "Union dues",
  lottery: "Payday lottery",
  other: "Other deductions",
  employerPension: "Employer pension / RRSP",
  employerBenefits: "Total employer-paid benefits",
  pensionableEarnings: "Pensionable earnings",
};

function element<Node extends HTMLElement = HTMLElement>(id: string) {
  const node = document.getElementById(id);
  if (!node) throw new Error(`The Payroll workspace is missing ${id}.`);
  return node as Node;
}

function sourceLink(source: NonNullable<Record["source"]>, url: string) {
  return {
    ...source,
    url: url + (source.page ? `#page=${encodeURIComponent(source.page)}` : ""),
  };
}

const recordUrl = (id: string) => `/api/payroll/${encodeURIComponent(id)}`;
const draftUrl = (id: string) =>
  `/api/payroll/imports/${encodeURIComponent(id)}`;
const scopeQuery = (owner: string) =>
  `?${new URLSearchParams({ scopeOwner: owner })}`;

export function createPayrollLifecycle(options: Options) {
  const yearControl = element<HTMLSelectElement>("payrollYear");
  const employerControl = element<HTMLSelectElement>("payrollEmployer");
  let selected = "";
  let loadedScope = "";
  let loadRequest = 0;
  let reviewRequest = 0;
  let matchRequest = 0;
  let manualRequest = 0;
  let updateOverview: ReturnType<typeof mountPayrollOverview> | undefined;
  let updateInsights: ReturnType<typeof mountPayrollInsights> | undefined;
  let updateLists: ReturnType<typeof mountPayrollLists> | undefined;
  let closeReview: (() => void) | undefined;
  let closeManual: (() => void) | undefined;
  let closeMatch: (() => void) | undefined;

  function selectRecord(record: Pick<Record, "id" | "payDate">) {
    selected = record.id;
    const year = record.payDate.slice(0, 4);
    if (
      !Array.from(yearControl.options).some((option) => option.value === year)
    )
      yearControl.add(new Option(year, year));
    yearControl.value = year;
    employerControl.value = "";
  }

  function viewSession() {
    const scope = options.scope();
    const view = options.view();
    return (
      scope && {
        ...scope,
        view,
        current: () => {
          const active = options.scope();
          return (
            scope.version === active?.version &&
            scope.profile === active.profile &&
            view === options.view()
          );
        },
      }
    );
  }

  function notice(error: unknown, view = "payroll") {
    element(
      view === "import" ? "uploadCenterMessage" : "payrollMessage",
    ).textContent = error instanceof Error ? error.message : String(error);
  }

  async function enter() {
    const session = viewSession();
    if (session?.view !== "payroll") return;
    const { owner, profile } = session;
    const request = ++loadRequest;
    const current = () => request === loadRequest && session.current();
    const key = JSON.stringify([profile, owner]);
    if (loadedScope !== key) {
      loadedScope = key;
      selected = "";
      employerControl.value = "";
      updateOverview?.();
      updateInsights?.();
      updateLists?.();
    }
    try {
      const employer = employerControl.value;
      const [
        { records, summary, contributions, years, year, employers },
        { schedules },
        { mountPayrollOverview },
        { mountPayrollInsights },
      ] = await Promise.all([
        options.read<Payroll>(
          `/api/payroll?${new URLSearchParams({ year: yearControl.value, employer })}`,
        ),
        options.read<{ schedules: Schedule[] }>(
          `/api/payroll/schedule?${new URLSearchParams({ date: options.today(), employer })}`,
        ),
        import("./overview"),
        import("./insights"),
      ]);
      if (!current()) return;
      yearControl.replaceChildren(
        ...[...new Set([year, ...years])]
          .sort()
          .reverse()
          .map((value) => new Option(value, value, false, value === year)),
      );
      employerControl.replaceChildren(
        new Option("All employers", ""),
        ...employers.map(
          (name) => new Option(name, name, false, name === employer),
        ),
      );
      if (!records.some(({ id }) => id === selected))
        selected = records[0]?.id ?? "";
      updateOverview ??= mountPayrollOverview(element("payrollOverview"));
      updateInsights ??= mountPayrollInsights(
        element("payrollInsights"),
        element("payrollChart"),
      );
      function select(id: string) {
        if (!current()) return;
        selected = id;
        render();
      }
      function render() {
        updateOverview?.({
          records,
          selected,
          summary,
          contributions: contributions ?? [],
          schedules,
          fields,
          select,
          edit(record) {
            const statement = records.find(({ id }) => id === record.id);
            if (current() && statement)
              void openReview({ editing: true, record: statement });
          },
          match(record) {
            if (current()) void openMatches(record);
          },
          source(record) {
            if (current() && record.source)
              return sourceLink(
                record.source,
                `${recordUrl(record.id)}/source${scopeQuery(owner)}`,
              );
          },
          cpp(record) {
            const statement = records.find(({ id }) => id === record.id);
            if (current() && statement)
              void options.openCpp(statement).catch((error: unknown) => {
                if (current()) notice(error);
              });
          },
          async remove(record) {
            if (!current())
              throw Error("The owner view changed. Reopen this statement.");
            await options.remove(recordUrl(record.id) + scopeQuery(owner));
            if (current()) void enter();
          },
        });
      }
      render();
      updateInsights({ schedules, statements: records });
      const [{ items }, { mountPayrollLists }] = await Promise.all([
        options.read<{ items: Lists["drafts"] }>("/api/payroll/imports"),
        import("./statement-lists"),
      ]);
      if (!current()) return;
      updateLists ??= mountPayrollLists(
        element("payrollHistory"),
        element("payrollDrafts"),
      );
      updateLists({
        scope: key,
        statements: records,
        drafts: items,
        select,
        async review(id) {
          if (!current()) return;
          const { stage } = await options.read<{ stage: Draft }>(draftUrl(id));
          if (current()) await openReview(stage);
        },
        async discard(id) {
          if (!current()) return;
          await options.remove(draftUrl(id));
          if (current()) await enter();
        },
      });
    } catch (error) {
      if (current()) notice(error);
    }
  }

  async function openReview(stage: Draft | { editing: true; record: Record }) {
    const session = viewSession();
    if (!session) return;
    const request = ++reviewRequest;
    const current = () => request === reviewRequest && session.current();
    try {
      const { openPayrollStatementEditor } = await import("./statement-editor");
      if (!current()) return;
      const editing = "editing" in stage;
      const record = editing ? stage.record : stage.draft;
      const source = editing ? stage.record.source : stage.source;
      const endpoint = editing
        ? recordUrl(stage.record.id)
        : draftUrl(stage.id);
      closeReview?.();
      closeReview = openPayrollStatementEditor({
        record,
        editing,
        fields,
        owner: record.person || session.person,
        extractionError: editing ? undefined : stage.extractionError,
        owners: options.owners(),
        source:
          source &&
          sourceLink(
            source,
            `${endpoint}/source${editing ? scopeQuery(session.owner) : ""}`,
          ),
        async save(body) {
          if (!current())
            throw Error("The owner view changed. Reopen the statement.");
          const save = editing ? options.put : options.post;
          const { record: saved } = await save<{ record: Record }>(
            editing ? endpoint : `${endpoint}/commit`,
            body,
          );
          options.saved(saved.id);
          if (!current()) return;
          selectRecord(saved);
          notice("Pay statement saved. No bank transaction was added.");
          if (session.owner && session.owner !== saved.person)
            void options.changeOwner(saved.person);
          else void enter();
        },
      });
    } catch (error) {
      if (current()) notice(error, session.view);
    }
  }

  async function openMatches(record: PayRecord) {
    const session = viewSession();
    if (!session) return;
    const request = ++matchRequest;
    const current = () => request === matchRequest && session.current();
    const url = recordUrl(record.id);
    const scope = scopeQuery(session.owner);
    type Candidates = Awaited<
      ReturnType<Parameters<typeof mountPayrollDepositMatch>[0]["load"]>
    >;
    try {
      const { mountPayrollDepositMatch } = await import("./deposit-match");
      if (!current()) return;
      closeMatch?.();
      closeMatch = mountPayrollDepositMatch({
        payDate: record.payDate,
        net: record.current.net,
        linked: record.transactionId,
        async load() {
          return (
            await options.read<{ matches: Candidates }>(
              `${url}/matches${scope}`,
            )
          ).matches;
        },
        async save(transactionId) {
          if (!current())
            throw Error("The owner view changed. Reopen the statement.");
          await options.put(`${url}/link${scope}`, { transactionId });
          options.changed();
          if (current()) await enter();
        },
      });
    } catch (error) {
      if (current()) notice(error);
    }
  }

  async function openManual() {
    const session = viewSession();
    if (!session) return;
    const request = ++manualRequest;
    const current = () => request === manualRequest && session.current();
    const owner =
      (session.view === "import" && options.importingOwner()) || session.person;
    try {
      const { openManualPayroll } = await import("./manual-intake");
      if (!current()) return;
      closeManual?.();
      closeManual = openManualPayroll({
        async prepare(text) {
          if (!current())
            throw Error("The owner view changed. Reopen the statement.");
          const { stage } = await options.post<{ stage: Draft }>(
            "/api/payroll/imports",
            { text, manual: true, owner },
          );
          return () => {
            if (current()) void openReview(stage);
          };
        },
      });
    } catch (error) {
      if (current()) notice(error, session.view);
    }
  }

  mountPayrollActions(element("payrollActions"), {
    manual: openManual,
    upload: options.upload,
  });
  yearControl.onchange = employerControl.onchange = enter;
  return {
    enter,
    openReview,
    openManual,
    async showRecord(record: Pick<Record, "id" | "payDate">) {
      selectRecord(record);
      await enter();
    },
    clear() {
      loadRequest++;
      reviewRequest++;
      matchRequest++;
      manualRequest++;
      closeMatch?.();
      closeReview?.();
      closeManual?.();
      closeMatch = closeReview = closeManual = undefined;
      updateOverview?.();
      updateInsights?.();
      updateLists?.();
    },
  };
}
