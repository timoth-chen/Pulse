import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";
import type { CleanupChoice } from "./stage-flow.mjs";

type CleanupActions = {
  draftId: string;
  step: number;
  counts: {
    unresolved: number;
    selected: number;
    duplicates: number;
    kept: number;
    ignored: number;
    missing: number;
    flagged: number;
    pending: number;
    edited: number;
    invalid: number;
  };
  progress: {
    total: number;
    completed: number;
    current: number;
    remaining: number;
  };
  method: CleanupChoice;
  investment: boolean;
  choose: (method: CleanupChoice) => void;
  decide: (decision: "accept" | "reject") => Promise<void>;
};

function Counts({ entries }: { entries: [number, string][] }) {
  return (
    <div className="import-step-counts">
      {entries.map(([count, label]) => (
        <span key={label}>
          <strong>{count}</strong> {label}
        </span>
      ))}
    </div>
  );
}

function CleanupGuide({
  step,
  counts,
  progress,
  method,
  investment,
  choose,
  decide,
}: CleanupActions) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function decideAll(decision: "accept" | "reject") {
    setPending(true);
    setError("");
    try {
      await decide(decision);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Suggestions could not be updated.",
      );
    } finally {
      setPending(false);
    }
  }
  if (step === 3)
    return (
      <>
        <h3>Resolve duplicates</h3>
        <Counts
          entries={[
            [counts.duplicates, "exact duplicates skipped"],
            [counts.kept, "saved transactions kept"],
            [counts.unresolved, "to resolve"],
          ]}
        />
      </>
    );
  if (step === 5)
    return (
      <>
        <h3>Review &amp; submit</h3>
        <Counts
          entries={[
            [
              counts.selected,
              investment ? "activities to import" : "rows selected",
            ],
            [counts.kept, "saved transactions kept"],
            [counts.duplicates, "exact duplicates skipped"],
            [counts.ignored, "rows left out"],
          ]}
        />
      </>
    );
  if (step !== 4) return null;
  const choices = [
    [
      "none",
      progress.completed || progress.current
        ? "Skip remaining AI review"
        : "Continue without AI",
    ],
    ["api", "Use connected AI"],
    ["chat", "Use my ChatGPT"],
  ] as const;
  return (
    <>
      <h3>Edit &amp; cleanup</h3>
      <Counts
        entries={[
          [counts.selected, "selected"],
          [counts.missing, "missing labels"],
          [counts.flagged, "flagged for review"],
          [counts.edited, "manually edited"],
          ...(counts.invalid
            ? ([[counts.invalid, "invalid rows excluded"]] as [
                number,
                string,
              ][])
            : []),
        ]}
      />
      <p
        id="importDraftFeedback"
        className="import-edit-feedback tw:empty:hidden"
        role="status"
      />
      <section
        className="cleanup-overview tw:my-3! tw:border-0! tw:p-0! tw:[&_button]:min-h-control"
        aria-labelledby="cleanupChoiceHeading"
      >
        <h4 id="cleanupChoiceHeading">Optional label cleanup</h4>
        <div className="cleanup-methods">
          {choices.map(([choice, label]) => (
            <Button
              key={choice}
              type="button"
              size="compact"
              variant="outline"
              aria-pressed={method === choice}
              onClick={() => choose(choice)}
            >
              {label}
            </Button>
          ))}
        </div>
        {method && method !== "none" && progress.total > 0 && (
          <div className="cleanup-progress" role="status">
            <div>
              <strong>
                {progress.completed} of {progress.total} reviewed
              </strong>
              <span>{progress.total - progress.completed} remaining</span>
            </div>
            <progress
              max={progress.total}
              value={progress.completed}
              aria-label="AI review progress"
            />
            {progress.current > 0 && (
              <p>Current batch contains {progress.current} transactions.</p>
            )}
          </div>
        )}
      </section>
      {counts.pending > 0 && (
        <div className="existing-update-actions toolbar-actions">
          <strong>{counts.pending} suggested changes</strong>
          <Button
            type="button"
            disabled={pending}
            onClick={() => void decideAll("accept")}
          >
            Accept all ({counts.pending})
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => void decideAll("reject")}
          >
            Reject all
          </Button>
          {error && <p role="alert">{error}</p>}
        </div>
      )}
    </>
  );
}

export function mountCleanupGuide(host: HTMLElement) {
  const root = createRoot(host);
  return (actions: CleanupActions | null) => {
    flushSync(() =>
      root.render(
        actions ? <CleanupGuide key={actions.draftId} {...actions} /> : null,
      ),
    );
  };
}

type SubmitActions = {
  draftId: string;
  disabled: boolean;
  submit: () => Promise<void>;
};

export function SubmitImport({ disabled, submit }: SubmitActions) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      {error && <p role="alert">{error}</p>}
      <Button
        id="uploadSaveImport"
        type="button"
        disabled={disabled || saving}
        onClick={async () => {
          setSaving(true);
          setError("");
          try {
            await submit();
          } catch (cause) {
            setError(
              cause instanceof Error
                ? cause.message
                : "The import could not be submitted. Try again.",
            );
          } finally {
            setSaving(false);
          }
        }}
      >
        {saving ? "Submitting…" : "Submit import"}
      </Button>
    </>
  );
}

export async function submitReview<T extends { status: string }>({
  current,
  blocked,
  busy,
  commit,
  recover,
  saved,
}: {
  current: () => boolean;
  blocked: () => boolean;
  busy: (value: boolean) => void;
  commit: () => Promise<T>;
  recover: () => Promise<T>;
  saved: (draft: T) => Promise<void>;
}) {
  if (!current() || blocked()) {
    throw new Error("The review changed. Reopen the draft to continue.");
  }
  busy(true);
  try {
    let draft: T;
    try {
      draft = await commit();
    } catch (error) {
      if (!current()) return;
      // A lost acknowledgement can follow an atomic server commit.
      const result = await recover().catch(() => null);
      if (result?.status !== "committed") throw error;
      draft = result;
    }
    if (current()) await saved(draft);
  } finally {
    busy(false);
  }
}

export async function openCommittedDestination(
  stage: {
    providerKind?: string;
    result?: {
      imported?: number;
      duplicates?: number;
      billReconciliation?: {
        paid: number;
        partial: number;
        review: number;
        unmatched: number;
        previouslyReconciled?: number;
      };
      updated?: number;
      investmentActivities?: number;
      investmentReconciliation?: { needsReview?: boolean; applied?: boolean }[];
    };
  },
  {
    accountId,
    current,
    open,
    openAccount,
  }: {
    accountId?: string;
    current: () => boolean;
    open: (name: "investments" | "transactions") => void;
    openAccount: (id: string) => Promise<void>;
  },
) {
  if (!current()) return;
  const { result = {} } = stage;
  let message: string;
  if (stage.providerKind === "investment") {
    const reconciliation = result.investmentReconciliation ?? [];
    const next = reconciliation.some(({ needsReview }) => needsReview)
      ? "Holdings updates need review in Investments"
      : reconciliation.some(({ applied }) => applied)
        ? "Holdings and cash updated"
        : "Open an account to review and apply its history";
    message = `Investment activity saved · ${result.investmentActivities ?? 0} new · ${next}`;
    open("investments");
  } else {
    message = `Import saved · ${result.imported ?? 0} new · ${result.updated ?? 0} updated`;
    const bills = result.billReconciliation;
    if (bills) {
      message += ` · Bills paid ${bills.paid} · Partial ${bills.partial} · Review ${bills.review} · Unmatched debits ${bills.unmatched} · Earlier payment links ${bills.previouslyReconciled ?? 0} · Duplicates skipped ${result.duplicates ?? 0}`;
    }
    if (accountId) await openAccount(accountId);
    else open("transactions");
  }
  if (!current()) return;
  document.getElementById("importSavedNotice")?.remove();
  const notice = document.createElement("div");
  notice.id = "importSavedNotice";
  notice.className = "import-saved-notice";
  notice.setAttribute("role", "status");
  const text = document.createElement("span");
  text.textContent = message;
  const close = document.createElement("button");
  close.type = "button";
  close.className = "ghost";
  close.textContent = "×";
  close.setAttribute("aria-label", "Dismiss import confirmation");
  close.onclick = () => notice.remove();
  notice.append(text, close);
  document.body.append(notice);
  setTimeout(() => notice.remove(), 10000);
}
