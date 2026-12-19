import { useState } from "react";
import { createRoot } from "react-dom/client";
import { dateText, money } from "../../components/financial/format";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import type { Statement } from "./insights";

type Draft = { id: string; name: string };
type Data = {
  statements: Statement[];
  drafts: Draft[];
  select: (id: string) => void;
  review: (id: string) => Promise<void>;
  discard: (id: string) => Promise<void>;
};

const labels = [
  "Pay date",
  "Employer",
  "Owner",
  "Gross",
  "Take-home",
  "Deposit",
];

function StatementList({
  statements,
  select,
}: Pick<Data, "statements" | "select">) {
  if (!statements.length)
    return (
      <p className="tw:text-sm tw:text-subtle">
        Reviewed pay statements will appear here.
      </p>
    );
  return (
    <div className="tw:min-w-0 tw:overflow-x-auto">
      <table
        aria-label="Pay statements"
        className="tw:w-full tw:border-collapse tw:text-sm"
      >
        <thead>
          <tr className="tw:border-b tw:border-line">
            {labels.map((label) => (
              <th
                key={label}
                scope="col"
                className={`tw:p-2 tw:font-medium ${["Gross", "Take-home"].includes(label) ? "tw:text-end" : "tw:text-start"}`}
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {statements.map(
            ({ id, payDate, employer, person, transactionId, current }) => (
              <tr key={id} className="tw:border-b tw:border-line">
                <th scope="row" className="tw:p-1 tw:text-start">
                  <Button
                    variant="link"
                    className="tw:whitespace-nowrap"
                    onClick={() => select(id)}
                  >
                    {dateText(payDate)}
                  </Button>
                </th>
                <td className="tw:p-2 tw:wrap-anywhere">{employer}</td>
                <td className="tw:p-2 tw:wrap-anywhere">{person}</td>
                <td className="tw:p-2 tw:text-end tw:whitespace-nowrap tw:tabular-nums">
                  {money(current.gross)}
                </td>
                <td className="tw:p-2 tw:text-end tw:whitespace-nowrap tw:tabular-nums">
                  {money(current.net)}
                </td>
                <td className="tw:p-2 tw:whitespace-nowrap">
                  <Badge tone={transactionId ? "success" : "neutral"}>
                    {transactionId ? "Linked" : "Unlinked"}
                  </Badge>
                </td>
              </tr>
            ),
          )}
        </tbody>
      </table>
    </div>
  );
}

function DraftList({
  drafts,
  review,
  discard,
}: Pick<Data, "drafts" | "review" | "discard">) {
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  async function run(id: string, action: Data["review"]) {
    setPending(id);
    setError("");
    try {
      await action(id);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Could not update the pay-statement draft.",
      );
    } finally {
      setPending("");
    }
  }
  if (!drafts.length) return null;
  return (
    <details className="pulse-panel tw:mb-3">
      <summary className="tw:cursor-pointer tw:text-sm tw:font-medium">
        {drafts.length} unfinished pay-statement{" "}
        {drafts.length === 1 ? "draft" : "drafts"}
      </summary>
      <ul className="tw:m-0 tw:list-none tw:divide-y tw:divide-line tw:p-0">
        {drafts.map(({ id, name }) => (
          <li
            key={id}
            className="tw:flex tw:flex-wrap tw:items-center tw:gap-2 tw:py-2"
          >
            <span className="tw:min-w-0 tw:flex-1 tw:wrap-anywhere">
              {name}
            </span>
            <Button
              variant="outline"
              disabled={!!pending}
              onClick={() => void run(id, review)}
            >
              Review
            </Button>
            <Button
              variant="ghost"
              disabled={!!pending}
              onClick={() => void run(id, discard)}
            >
              Discard
            </Button>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="tw:text-negative">
          {error}
        </p>
      )}
    </details>
  );
}

export function mountPayrollLists(history: HTMLElement, drafts: HTMLElement) {
  const statementRoot = createRoot(history);
  const draftRoot = createRoot(drafts);
  return (data?: Data & { scope: string }) => {
    statementRoot.render(data ? <StatementList {...data} /> : null);
    draftRoot.render(data ? <DraftList key={data.scope} {...data} /> : null);
  };
}
