import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";
import { dateText, money } from "../dashboard/reporting/format";

type Row = {
  id: string;
  include: boolean;
  locked: boolean;
  merchant: string;
  date: string;
  amount: string;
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

function Preview({ rows }: { rows: Row[] }) {
  return (
    <table aria-label="Import preview">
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
                aria-label={`Include ${row.merchant}, ${row.date}`}
                data-import-row={row.id}
                defaultChecked={row.include}
                disabled={row.locked}
              />
            </td>
            <td data-import-field="date">{row.date}</td>
            <td>
              <span data-import-field="merchant">{row.merchant}</span>
              {row.original && row.original !== row.merchant && (
                <small className="import-source-description">
                  Original: {row.original}
                </small>
              )}
            </td>
            <td data-import-field="amount" className="pulse-money">
              {row.amount}
            </td>
            <td data-import-field="category">{row.category}</td>
            <td>
              {row.account} / {row.owner}
            </td>
            <td>{row.status}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Proposals({ rows }: { rows: Proposal[] }) {
  return rows.map((proposal) => (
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
          data-proposal={proposal.id}
          data-row={proposal.rowId}
          data-decision="reject"
        >
          Reject
        </Button>
        <Button
          type="button"
          data-proposal={proposal.id}
          data-row={proposal.rowId}
          data-decision="accept"
        >
          Accept
        </Button>
      </div>
    </article>
  ));
}

export function mountImportReview(
  preview: HTMLElement,
  proposals: HTMLElement,
  rows: Row[],
  changes: Proposal[],
) {
  const previewRoot = createRoot(preview);
  const proposalsRoot = createRoot(proposals);
  flushSync(() => {
    previewRoot.render(<Preview rows={rows} />);
    proposalsRoot.render(<Proposals rows={changes} />);
  });
  return () => {
    previewRoot.unmount();
    proposalsRoot.unmount();
  };
}
