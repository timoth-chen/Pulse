import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import {
  dateText,
  money,
  signedMoney,
} from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import { matchRows } from "./stage-flow.mjs";

type Transaction = {
  displayName?: string;
  merchant?: string;
  date?: string;
  bankPostedDate?: string;
  account?: string;
  person?: string;
  owners?: string[];
  amount: number;
  category?: string;
  notes?: string;
  tags?: string;
  originalStatement?: string;
  splits?: { category: string; amount: number }[];
};
type Candidate = {
  ids: string[];
  label: string;
  amount: number;
  date?: string;
  replacement?: boolean;
  suggested?: boolean;
  blocked?: boolean;
};
export type ExistingRow = {
  id: string;
  transaction: Transaction;
  original: Transaction;
  existingReviewRequired: boolean;
  existingDecision?: "match" | "new" | "skip";
  existingCandidates: Candidate[];
  matchedExistingIds?: string[];
  sameSourceReplacement?: boolean;
};
export type CaptureRow = {
  id: string;
  transaction: Transaction;
  captureDecision?: "match" | "separate";
  reconcileId?: string;
  captureCandidates?: {
    id: string;
    merchant: string;
    date: string;
    category: string;
    amount: number;
    strong?: boolean;
  }[];
};
type Comparisons = {
  rowId: string;
  candidates: { transactions: (Transaction & { id: string })[] }[];
}[];
type Decision = {
  rowId: string;
  choice: "match" | "new" | "skip";
  candidateIndex?: number;
};
type CaptureChoice = { id: string; value: string };
type Props = {
  existing: ExistingRow[];
  captures: CaptureRow[];
  comparisons: () => Promise<Comparisons>;
  saveExisting: (decisions: Decision[]) => Promise<void>;
  saveCaptures: (choices: CaptureChoice[]) => Promise<void>;
};

function candidateLabel({ date, label }: Candidate) {
  return date && label.endsWith(` · ${date}`)
    ? `${label.slice(0, -date.length)}${dateText(date)}`
    : label;
}

function selected(row: ExistingRow) {
  if (row.existingDecision !== "match") return row.existingDecision || "";
  return `match:${row.existingCandidates.findIndex(
    ({ ids }) => JSON.stringify(ids) === JSON.stringify(row.matchedExistingIds),
  )}`;
}

function unavailableMatch(rows: ExistingRow[]) {
  const occupied = new Set(
    rows
      .filter(({ existingDecision }) => existingDecision === "match")
      .flatMap(({ matchedExistingIds }) => matchedExistingIds ?? []),
  );
  const counts = new Map<string, number>();
  for (const row of rows.filter(({ existingDecision }) => !existingDecision)) {
    for (const candidate of row.existingCandidates) {
      for (const id of candidate.ids) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return (candidate: Candidate) =>
    candidate.ids.some((id) => occupied.has(id) || counts.get(id) !== 1);
}

function MatchVersion({
  row,
  other,
  title,
}: {
  row: Transaction;
  other?: Transaction;
  title: string;
}) {
  const details = [
    [
      "Name",
      row.displayName || row.merchant,
      (row.displayName || row.merchant) !==
        (other?.displayName || other?.merchant),
    ],
    ["Date", row.date ? dateText(row.date) : "—", row.date !== other?.date],
    ["Posted date", row.bankPostedDate && dateText(row.bankPostedDate), false],
    ["Account", row.account, row.account !== other?.account],
    ["Owner", row.owners?.join(", ") || row.person || "Account owner", false],
    [
      "Category",
      row.category || "Uncategorized",
      row.category !== other?.category,
    ],
    ["Statement", row.originalStatement, false],
    ["Tags", row.tags, false],
    ["Notes", row.notes, false],
  ] as const;
  return (
    <div className="match-version">
      <h4>{title}</h4>
      <strong className="match-amount">{money(row.amount)}</strong>
      <dl>
        {details
          .filter(([, value]) => !!value)
          .map(([label, value, changed]) => (
            <div
              className={`match-detail${changed ? " match-difference" : ""}`}
              key={label}
            >
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
      {!!row.splits?.length && (
        <div className="match-splits">
          <small>Saved split</small>
          {row.splits.map((part, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: Stored allocations have no intrinsic row identifiers.
            <span key={index}>
              {part.category} <b>{money(part.amount)}</b>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function ExistingMatches({
  existing,
  comparisons,
  saveExisting,
}: Pick<Props, "existing" | "comparisons" | "saveExisting">) {
  const [all, setAll] = useState(false);
  const [chosen, setChosen] = useState(() =>
    Object.fromEntries(existing.map((row) => [row.id, selected(row)])),
  );
  const [saved, setSaved] = useState<Comparisons | null>(null);
  const [bulk, setBulk] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const unresolved = matchRows({ rows: existing });
  const visible = all ? matchRows({ rows: existing }, "all") : unresolved;
  const changes = existing.filter(
    (row) => chosen[row.id] && chosen[row.id] !== selected(row),
  );
  const ambiguous = unavailableMatch(existing);
  useEffect(() => {
    let active = true;
    void comparisons()
      .then((rows) => {
        if (active) setSaved(rows);
      })
      .catch((error: Error) => {
        if (active) setMessage(error.message);
      });
    return () => {
      active = false;
    };
  }, [comparisons]);

  function bulkChoose(action: string) {
    setBulk(action);
    if (!action) return;
    const picks = unresolved.filter((row) =>
      action === "match"
        ? row.existingCandidates.length === 1 &&
          !row.existingCandidates[0].replacement &&
          row.existingCandidates[0].suggested !== false &&
          !ambiguous(row.existingCandidates[0])
        : action === "skip" || !row.sameSourceReplacement,
    );
    setChosen({
      ...chosen,
      ...Object.fromEntries(
        picks.map(({ id }) => [id, action === "match" ? "match:0" : action]),
      ),
    });
    setMessage(
      `${picks.length} choices selected. ${unresolved.length - picks.length} still need an individual decision.`,
    );
  }

  return (
    <details
      className="provider-match-review"
      open={unresolved.length > 0 || undefined}
      data-dirty={changes.length > 0 || undefined}
    >
      <summary className="match-review-summary">
        <strong>Possible matches</strong>
        <span>
          {unresolved.length} to review · {existing.length - unresolved.length}{" "}
          confirmed
        </span>
      </summary>
      <div className="match-review-body">
        <div className="match-bulk">
          <label htmlFor="matchBulkAction">
            Choose for remaining rows ({unresolved.length})
          </label>
          <div className="match-bulk-controls">
            <select
              id="matchBulkAction"
              aria-describedby="matchBulkHelp"
              value={bulk}
              disabled={pending || !unresolved.length}
              onChange={(event) => bulkChoose(event.currentTarget.value)}
            >
              <option value="">Choose an action…</option>
              <option value="match">Use existing · clear matches only</option>
              <option value="new">
                Add all remaining as separate transactions
              </option>
              <option value="skip">Ignore all remaining imported rows</option>
            </select>
            <Button
              type="button"
              data-confirm-provider
              disabled={pending || !changes.length}
              onClick={async () => {
                setPending(true);
                try {
                  await saveExisting(
                    changes.map(({ id }) => {
                      const value = chosen[id];
                      if (value.startsWith("match:"))
                        return {
                          rowId: id,
                          choice: "match",
                          candidateIndex: Number(value.slice(6)),
                        };
                      return {
                        rowId: id,
                        choice: value === "new" ? "new" : "skip",
                      };
                    }),
                  );
                } catch (cause) {
                  setMessage(
                    cause instanceof Error
                      ? cause.message
                      : "The choices could not be saved.",
                  );
                  setPending(false);
                }
              }}
            >
              Confirm choices
            </Button>
          </div>
          <p id="matchBulkHelp" className="match-bulk-help">
            {bulk === "new"
              ? "Keep imported rows as separate transactions only if they are distinct purchases."
              : bulk === "skip"
                ? "Ignored rows stay out of the ledger. Saved transactions keep their details."
                : "Bulk matching only selects unique, unclaimed saved entries."}
          </p>
          <p data-match-status role="status">
            {message}
          </p>
        </div>
        <fieldset className="match-view-controls">
          <legend className="tw:sr-only">Show matching decisions</legend>
          <Button
            type="button"
            variant="ghost"
            aria-pressed={!all}
            onClick={() => setAll(false)}
          >
            Needs review ({unresolved.length})
          </Button>
          <Button
            type="button"
            variant="ghost"
            aria-pressed={all}
            onClick={() => setAll(true)}
          >
            All matches ({existing.length})
          </Button>
        </fieldset>
        {!saved && !message && <p role="status">Loading comparisons…</p>}
        {saved && !visible.length && <p>All matches are resolved.</p>}
        {saved &&
          visible.map((row) => {
            const value = chosen[row.id];
            const index = value.startsWith("match:")
              ? Number(value.slice(6))
              : 0;
            const existingRows =
              saved.find(({ rowId }) => rowId === row.id)?.candidates[index]
                ?.transactions ?? [];
            const replacement = row.existingCandidates[index]?.replacement;
            const blocked = row.existingCandidates[index]?.blocked;
            return (
              <article
                className="match-comparison"
                key={row.id}
                data-match-row={row.id}
              >
                <div className="match-row-heading">
                  <strong>{row.original.merchant}</strong>
                  <small>
                    {row.existingDecision
                      ? "Decision confirmed"
                      : "Needs review"}
                  </small>
                </div>
                <div className="match-versions">
                  <MatchVersion
                    row={{
                      ...row.original,
                      person: row.transaction.person || row.original.person,
                    }}
                    other={existingRows[0]}
                    title={
                      replacement ? "Final posted charge" : "From this file"
                    }
                  />
                  <div className="match-saved">
                    {existingRows.length ? (
                      existingRows.map((entry, savedIndex) => (
                        <MatchVersion
                          key={entry.id}
                          row={entry}
                          other={row.transaction}
                          title={
                            existingRows.length > 1
                              ? `Saved entry ${savedIndex + 1}`
                              : replacement
                                ? "Pending authorization"
                                : "Already in Pulse"
                          }
                        />
                      ))
                    ) : (
                      <p>The saved entry is unavailable in this view.</p>
                    )}
                  </div>
                </div>
                {replacement && existingRows[0] && (
                  <p className="tw:mx-4 tw:my-2 tw:text-sm">
                    Amount change{" "}
                    {signedMoney(row.original.amount - existingRows[0].amount)}.
                    The original authorization stays with the saved transaction.
                  </p>
                )}
                {blocked && (
                  <p className="tw:mx-4 tw:my-2 tw:text-sm">
                    Review the saved split or linked payment before changing
                    this amount.
                  </p>
                )}
                <label className="match-decision">
                  Decision for this transaction
                  <select
                    data-provider-choice={row.id}
                    value={value}
                    disabled={pending}
                    onChange={(event) =>
                      setChosen({
                        ...chosen,
                        [row.id]: event.currentTarget.value,
                      })
                    }
                  >
                    <option value="">Choose a decision</option>
                    {row.existingCandidates.map((candidate, index) => (
                      <option
                        key={candidate.ids.join("|")}
                        value={`match:${index}`}
                        disabled={candidate.blocked}
                      >
                        {candidate.replacement
                          ? "Replace pending"
                          : "Use existing"}
                        : {candidateLabel(candidate)} ·{" "}
                        {money(candidate.amount)}
                      </option>
                    ))}
                    {!row.sameSourceReplacement && (
                      <option value="new">Add as a separate transaction</option>
                    )}
                    <option value="skip">Ignore this imported row</option>
                  </select>
                </label>
              </article>
            );
          })}
      </div>
    </details>
  );
}

function CaptureMatches({
  captures,
  saveCaptures,
}: Pick<Props, "captures" | "saveCaptures">) {
  const [choices, setChoices] = useState(() =>
    Object.fromEntries(
      captures.map((row) => [
        row.id,
        row.captureDecision === "separate"
          ? "new"
          : row.reconcileId ||
            (row.captureCandidates?.length === 1 &&
            row.captureCandidates[0].strong
              ? row.captureCandidates[0].id
              : ""),
      ]),
    ),
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  return (
    <section className="capture-match-review">
      <h3>Confirm expenses you already logged</h3>
      <p>Matching keeps your receipt, category, notes and purchase date.</p>
      {captures.map(
        ({ id, transaction, captureCandidates, captureDecision }) => (
          <div className="capture-match-row" key={id}>
            <strong>
              {transaction.merchant} ·{" "}
              {transaction.date && dateText(transaction.date)} ·{" "}
              {money(transaction.amount)}
            </strong>
            <label>
              Existing expense
              <select
                data-capture-choice={id}
                value={choices[id]}
                disabled={pending}
                onChange={(event) =>
                  setChoices({ ...choices, [id]: event.currentTarget.value })
                }
              >
                <option value="">Choose a match or keep separate</option>
                {captureCandidates?.map((candidate) => (
                  <option value={candidate.id} key={candidate.id}>
                    {candidate.merchant} · {dateText(candidate.date)} ·{" "}
                    {candidate.category} · {money(candidate.amount)}
                  </option>
                ))}
                <option value="new">This is a separate new purchase</option>
              </select>
            </label>
            <small>
              {captureDecision ? "Choice confirmed" : "Needs confirmation"}
            </small>
          </div>
        ),
      )}
      {error && <p role="alert">{error}</p>}
      <Button
        type="button"
        id="confirmCaptureMatches"
        disabled={pending || captures.some(({ id }) => !choices[id])}
        onClick={async () => {
          setPending(true);
          try {
            await saveCaptures(
              captures.map(({ id }) => ({ id, value: choices[id] })),
            );
          } catch (cause) {
            setError(
              cause instanceof Error
                ? cause.message
                : "The choices could not be saved.",
            );
            setPending(false);
          }
        }}
      >
        Confirm selected matching choices
      </Button>
    </section>
  );
}

export function mountDuplicateReview(element: HTMLElement, props: Props) {
  const root = createRoot(element);
  flushSync(() =>
    root.render(
      <div className="pulse-dashboard-ui">
        {!!props.existing.length && <ExistingMatches {...props} />}
        {!!props.captures.length && <CaptureMatches {...props} />}
      </div>,
    ),
  );
  return () => root.unmount();
}
