import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type { FinancialCategory } from "../../components/financial/category-select";
import { parseFinancialDate } from "../../components/financial/financial-date";
import {
  AccountLabel,
  CategoryLabel,
  FinancialAvatar,
} from "../../components/financial/financial-identity";
import { dateText, money } from "../../components/financial/format";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Checkbox } from "../../components/ui/checkbox";
import { ChoicePicker } from "../../components/ui/choice-picker";
import { fieldLabels, type ImportField, InlineEditor } from "./inline-editor";

export { mountCleanupIntegrations } from "./cleanup-integrations";
export { projectImportDraft } from "./draft-projection";
export { mountDuplicateReview } from "./duplicate-review";
export { mountImportMapping } from "./mapping";
export { mountImportProgress } from "./progress";
export {
  createImportSetup,
  importAccountRequired,
  mountImportSetup,
  suggestedDestination,
} from "./setup";
export { block, cleanupProgress, counts } from "./stage-flow.mjs";
export {
  advanceImportWizard,
  mountImportActions,
  mountImportFileSelection,
} from "./wizard-host";
export { createImportWizard } from "./wizard-state.mjs";
export const loadUploadRouting = () => import("./upload-routing");
export {
  mountCleanupGuide,
  openCommittedDestination,
  submitReview,
} from "./workflow";

type Row = {
  id: string;
  include: boolean;
  locked: boolean;
  merchant: string;
  date: string;
  amount: string;
  rawAmount: number | null;
  editable: ImportField[];
  category: string;
  account: string;
  owner: string;
  status: string;
  tone: "success" | "warning" | "danger" | "neutral";
  original?: string;
};
type Proposal = {
  id: string;
  rowId: string;
  merchant: string;
  date: string;
  account: string;
  amount: number;
  reason: string;
  changes: { field: string; before: string; after: string }[];
};

type ReviewActions = {
  choices: () => Promise<{
    categories: FinancialCategory[];
    merchants: string[];
  }>;
  update: (
    rowId: string,
    patch:
      | { fields: Partial<Record<ImportField, string | number>> }
      | { include: boolean }
      | { proposalId: string; decision: "accept" | "reject" },
  ) => Promise<void>;
};

const pageSize = 100;
const editChoices = new QueryClient({
  defaultOptions: {
    queries: { retry: false, staleTime: 30000, gcTime: 30000 },
  },
});
let previousPage = { key: "", number: 1 };

function Preview({
  readRows,
  count,
  draftKey,
  editing,
  actions,
}: {
  readRows: (start: number, count: number) => Row[];
  count: number;
  draftKey: string;
  editing: boolean;
  actions: ReviewActions;
}) {
  const [active, setActive] = useState<{
    row: string;
    field: ImportField;
  } | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState("");
  const choicesQuery = useQuery({
    queryKey: ["import-edit-choices", draftKey],
    queryFn: actions.choices,
  });
  const choices = choicesQuery.data;
  const [page, setPage] = useState(
    previousPage.key === draftKey ? previousPage.number : 1,
  );
  const pageCount = Math.max(1, Math.ceil(count / pageSize));
  const currentPage = Math.min(page, pageCount);
  const offset = (currentPage - 1) * pageSize;
  const rows = readRows(offset, pageSize);
  const table = useRef<HTMLTableElement>(null);

  function goToPage(next: number) {
    if (
      pending ||
      active ||
      !Number.isInteger(next) ||
      next < 1 ||
      next > pageCount
    )
      return;
    previousPage = { key: draftKey, number: next };
    setPage(next);
  }

  function cancel() {
    if (!active) return;
    flushSync(() => setActive(null));
    table.current
      ?.querySelector<HTMLButtonElement>(
        `[data-edit-row="${CSS.escape(active.row)}"][data-edit-field="${active.field}"]`,
      )
      ?.focus({ preventScroll: true });
  }

  function fieldCell(row: Row, field: ImportField) {
    const raw = field === "amount" ? row.rawAmount : row[field];
    const value =
      field === "date" && parseFinancialDate(row.date)
        ? dateText(row.date)
        : row[field] || "—";
    const shown =
      field === "category" ? (
        <CategoryLabel
          {...choices?.categories.find(({ name }) => name === value)}
          name={value}
        />
      ) : (
        value
      );
    if (!editing || !row.editable.includes(field)) return shown;
    if (field === "merchant" || field === "category") {
      const options =
        field === "merchant"
          ? [...new Set([row.merchant, ...(choices?.merchants ?? [])])]
              .filter(Boolean)
              .map((label) => ({ label, value: label }))
          : (choices?.categories ?? []).map((category) => ({
              label: category.name,
              value: category.name,
              group: category.group,
              content: <CategoryLabel {...category} />,
            }));
      const label = `Edit ${fieldLabels[field]}`;
      return (
        <ChoicePicker
          label={field === "merchant" ? "Merchants" : "Categories"}
          value={String(raw || "")}
          choices={options}
          loading={choicesQuery.isPending}
          error={choicesQuery.error?.message}
          retry={() => void choicesQuery.refetch()}
          newNameLimit={field === "merchant" ? 200 : undefined}
          trigger={
            <Button
              type="button"
              variant="ghost"
              size="compact"
              className="import-cell-button"
              aria-label={label}
              data-edit-row={row.id}
              data-edit-field={field}
              disabled={!!active || !!pending}
            >
              {shown}
            </Button>
          }
          choose={async (next) => {
            if (pending || next === raw) return;
            setPending(row.id);
            setError("");
            try {
              await actions.update(row.id, { fields: { [field]: next } });
            } catch (cause) {
              setError(
                cause instanceof Error
                  ? cause.message
                  : "Could not save the draft edit",
              );
            } finally {
              setPending("");
            }
          }}
        />
      );
    }
    if (active?.row === row.id && active.field === field) {
      return (
        <InlineEditor
          field={field}
          initial={String(raw ?? "")}
          cancel={cancel}
          save={(next) => actions.update(row.id, { fields: { [field]: next } })}
        />
      );
    }
    return (
      <Button
        type="button"
        className="import-cell-button"
        variant="ghost"
        aria-label={`Edit ${fieldLabels[field]}`}
        data-edit-row={row.id}
        data-edit-field={field}
        disabled={!!active || !!pending}
        onClick={() => {
          setActive({ row: row.id, field });
        }}
      >
        <span>{value}</span>
        <Pencil aria-hidden />
      </Button>
    );
  }

  return (
    <>
      {error && <p role="alert">{error}</p>}
      {pageCount > 1 && (
        <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2 tw:px-2 tw:py-2">
          <p role="status">
            Rows {offset + 1}–{Math.min(offset + pageSize, count)} of{" "}
            {count.toLocaleString()}
          </p>
          <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
            <Button
              type="button"
              variant="outline"
              size="compact"
              disabled={currentPage === 1 || !!pending || !!active}
              onClick={() => goToPage(currentPage - 1)}
            >
              Previous
            </Button>
            <select
              className="pulse-field"
              aria-label="Import review page"
              value={currentPage}
              disabled={!!pending || !!active}
              onChange={(event) => goToPage(Number(event.currentTarget.value))}
            >
              {Array.from({ length: pageCount }, (_, index) => index + 1).map(
                (number) => (
                  <option key={number} value={number}>
                    {number} of {pageCount}
                  </option>
                ),
              )}
            </select>
            <Button
              type="button"
              variant="outline"
              size="compact"
              disabled={currentPage === pageCount || !!pending || !!active}
              onClick={() => goToPage(currentPage + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
      <table ref={table} aria-label="Import preview">
        <thead>
          <tr>
            {[
              "Include",
              "Date",
              "Merchant",
              "Amount",
              "Category",
              "Account / owner",
              "Status",
            ].map((label) => (
              <th key={label} scope="col">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} data-import-line={row.id}>
              <td>
                <Checkbox
                  aria-label={`Include ${row.merchant}, ${parseFinancialDate(row.date) ? dateText(row.date) : row.date}`}
                  checked={row.include}
                  disabled={!editing || row.locked || !!active || !!pending}
                  onCheckedChange={async (include) => {
                    setPending(row.id);
                    setError("");
                    try {
                      await actions.update(row.id, { include });
                    } catch (cause) {
                      setError(
                        cause instanceof Error
                          ? cause.message
                          : "The selection could not be updated.",
                      );
                      setPending("");
                    }
                  }}
                />
              </td>
              <td>{fieldCell(row, "date")}</td>
              <td>
                <span className="tw:flex tw:items-center tw:gap-2">
                  <FinancialAvatar name={row.merchant} />
                  {fieldCell(row, "merchant")}
                </span>
                {row.original && row.original !== row.merchant && (
                  <small className="import-source-description">
                    Original: {row.original}
                  </small>
                )}
              </td>
              <td className="pulse-money">{fieldCell(row, "amount")}</td>
              <td>{fieldCell(row, "category")}</td>
              <td>
                <span className="tw:flex tw:items-center tw:gap-2">
                  <FinancialAvatar owner name={row.owner} />
                  <AccountLabel name={row.account} />
                </span>
              </td>
              <td>
                <Badge tone={row.tone}>{row.status}</Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function Proposals({
  rows,
  actions,
}: {
  rows: Proposal[];
  actions: ReviewActions;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function decide(proposal: Proposal, decision: "accept" | "reject") {
    setPending(true);
    setError("");
    try {
      await actions.update(proposal.rowId, {
        proposalId: proposal.id,
        decision,
      });
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The decision could not be saved.",
      );
      setPending(false);
    }
  }
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {rows.map((proposal) => (
        <article className="item import-proposal" key={proposal.id}>
          <strong>{proposal.merchant}</strong>
          <small className="import-proposal-context">
            {dateText(proposal.date)} · {proposal.account} ·{" "}
            {money(proposal.amount)}
          </small>
          <div className="import-comparison-head" aria-hidden>
            <span>Field</span>
            <span>Before</span>
            <span>After</span>
          </div>
          <dl className="import-update-diff">
            {proposal.changes.map(({ field, before, after }) => (
              <div key={field}>
                <dt>{field}</dt>
                <dd className="import-before">
                  <span className="comparison-mobile-label">Before</span>
                  {before}
                </dd>
                <dd className="import-after">
                  <span className="comparison-mobile-label">After</span>
                  {after}
                </dd>
              </div>
            ))}
          </dl>
          <p>{proposal.reason}</p>
          <div className="form-actions">
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={() => decide(proposal, "reject")}
            >
              Reject
            </Button>
            <Button
              type="button"
              disabled={pending}
              onClick={() => decide(proposal, "accept")}
            >
              Accept
            </Button>
          </div>
        </article>
      ))}
    </>
  );
}

export function mountImportReview(
  preview: HTMLElement,
  proposals: HTMLElement,
  draft: {
    key: string;
    count: number;
    readRows: (start: number, count: number) => Row[];
  },
  changes: Proposal[],
  actions: ReviewActions,
) {
  const previewRoot = createRoot(preview);
  const proposalsRoot = createRoot(proposals);
  const render = (editing: boolean) => {
    flushSync(() => {
      previewRoot.render(
        <QueryClientProvider client={editChoices}>
          <Preview
            {...draft}
            draftKey={draft.key}
            editing={editing}
            actions={actions}
          />
        </QueryClientProvider>,
      );
      proposalsRoot.render(<Proposals rows={changes} actions={actions} />);
    });
  };
  return {
    render,
    unmount() {
      previewRoot.unmount();
      proposalsRoot.unmount();
    },
  };
}

export const loadBalanceReview = () => import("./balance-review");

export { mountReceiptDestination } from "./receipt-destination";
export const loadReceiptReview = () => import("./receipt-review");

export { createImportDestination } from "./destination-lifecycle";
