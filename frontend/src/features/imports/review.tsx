import { Pencil } from "lucide-react";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";
import type { FinancialCategory } from "../../components/ui/category-select";
import { parseFinancialDate } from "../../components/ui/financial-date";
import { dateText, money } from "../dashboard/reporting/format";
import { fieldLabels, type ImportField, InlineEditor } from "./inline-editor";

export { mountDuplicateReview } from "./duplicate-review";
export { mountImportMapping } from "./mapping";
export { mountImportProgress } from "./progress";
export { block, cleanupProgress, counts } from "./stage-flow.mjs";
export { mountCleanupGuide, mountImportSubmit } from "./workflow";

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
  categories: () => Promise<FinancialCategory[]>;
  update: (
    rowId: string,
    patch:
      | { fields: Partial<Record<ImportField, string | number>> }
      | { include: boolean }
      | { proposalId: string; decision: "accept" | "reject" },
  ) => Promise<void>;
};

function Preview({
  rows,
  editing,
  actions,
}: {
  rows: Row[];
  editing: boolean;
  actions: ReviewActions;
}) {
  const [active, setActive] = useState<{
    row: string;
    field: ImportField;
  } | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState("");
  const table = useRef<HTMLTableElement>(null);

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
    if (!editing || !row.editable.includes(field)) return value;
    if (active?.row === row.id && active.field === field) {
      return (
        <InlineEditor
          field={field}
          initial={String(raw ?? "")}
          categories={actions.categories}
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
                <input
                  type="checkbox"
                  aria-label={`Include ${row.merchant}, ${parseFinancialDate(row.date) ? dateText(row.date) : row.date}`}
                  checked={row.include}
                  disabled={!editing || row.locked || !!active || !!pending}
                  onChange={async (event) => {
                    const include = event.currentTarget.checked;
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
                {fieldCell(row, "merchant")}
                {row.original && row.original !== row.merchant && (
                  <small className="import-source-description">
                    Original: {row.original}
                  </small>
                )}
              </td>
              <td className="pulse-money">{fieldCell(row, "amount")}</td>
              <td>{fieldCell(row, "category")}</td>
              <td>
                {row.account} / {row.owner}
              </td>
              <td>{row.status}</td>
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
  rows: Row[],
  changes: Proposal[],
  actions: ReviewActions,
) {
  const previewRoot = createRoot(preview);
  const proposalsRoot = createRoot(proposals);
  const render = (editing: boolean) => {
    flushSync(() => {
      previewRoot.render(
        <Preview rows={rows} editing={editing} actions={actions} />,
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
