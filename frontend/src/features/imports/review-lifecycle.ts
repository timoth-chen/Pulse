import type { projectImportDraft } from "./draft-projection";
import type { mountDuplicateReview, mountImportReview } from "./review";

type ResultField =
  | "merchantRulesSaved"
  | "matchedExisting"
  | "investmentActivities"
  | "updated"
  | "unchanged"
  | "imported"
  | "validated";
export type ImportStage = Parameters<typeof projectImportDraft>[0] & {
  id: string;
  filename: string;
  providerKind?: string;
  format?: string;
  imageVerified?: boolean;
  cleanupBatch?: {
    rowIds?: string[];
    responseLoaded?: boolean;
    responseCount?: number;
  };
  aiReview?: { sources?: { url: string; title: string }[] };
  result?: Partial<Record<ResultField, number>>;
};
type Scope = { profile: string; version: number; person: string };
type Review = ReturnType<typeof mountImportReview>;
type ReviewModule = typeof import("./review");
type Choices = Awaited<
  ReturnType<Parameters<typeof mountImportReview>[4]["choices"]>
>;
type Read = <T>(url: string) => Promise<T>;
type Write = <T>(url: string, patch: unknown) => Promise<T>;

function host(id: string, className?: string) {
  const element = document.createElement("div");
  element.id = id;
  if (className) element.className = className;
  return element;
}

export function createImportReviewLifecycle({
  target,
  status,
  scope,
  currentStage,
  setStage,
  step,
  active,
  loadWorkspace,
  optionsUrl,
  read,
  put,
  clearFeatures,
  renderFeatures,
  afterRender,
}: {
  target: HTMLElement;
  status: HTMLElement;
  scope: () => Scope | undefined;
  currentStage: () => ImportStage | null;
  setStage: (stage: ImportStage) => void;
  step: () => number;
  active: () => boolean;
  loadWorkspace: () => Promise<ReviewModule>;
  optionsUrl: () => string;
  read: Read;
  put: Write;
  clearFeatures: () => void;
  renderFeatures: (
    stage: ImportStage,
    duplicate: typeof mountDuplicateReview,
  ) => void;
  afterRender: (stage: ImportStage) => void;
}) {
  let workspace: ReviewModule | undefined;
  let pending: Promise<ReviewModule> | undefined;
  let review: Review | undefined;
  let revision = 0;
  let writeQueue = Promise.resolve();
  let writeKey = "";

  function clearPresentation() {
    review?.unmount();
    review = undefined;
    clearFeatures();
    target.replaceChildren();
  }
  function clear() {
    revision++;
    clearPresentation();
    writeQueue = Promise.resolve();
    writeKey = "";
  }
  function markRows(ids: string | string[], message: string) {
    const updated = new Set(Array.isArray(ids) ? ids : [ids]);
    for (const row of target.querySelectorAll<HTMLElement>(
      "[data-import-line]",
    )) {
      if (!updated.has(row.dataset.importLine || "")) continue;
      row.classList.add("import-row-updated");
      setTimeout(() => row.classList.remove("import-row-updated"), 1400);
    }
    const feedback =
      document.getElementById("importDraftFeedback") ||
      document.getElementById("stageMsg");
    if (feedback) feedback.textContent = message;
  }
  function sameStage(before: Scope, id: string) {
    const current = scope();
    return (
      active() &&
      current?.profile === before.profile &&
      current.version === before.version &&
      current.person === before.person &&
      currentStage()?.id === id
    );
  }
  function present(module: ReviewModule, stage: ImportStage, before: Scope) {
    clearPresentation();
    const key = JSON.stringify([
      before.profile,
      before.version,
      before.person,
      stage.id,
    ]);
    if (writeKey !== key) {
      writeKey = key;
      writeQueue = Promise.resolve();
    }
    const heading = document.createElement("h3");
    heading.textContent = `${stage.filename} · ${stage.status}`;
    const summary = document.createElement("p");
    const changed = stage.rows.filter(
      (row) =>
        row.isExistingUpdate &&
        row.update &&
        Object.keys(row.update.changes || {}).length,
    );
    const unchanged = stage.rows.filter(
      (row) =>
        row.isExistingUpdate &&
        row.update &&
        !Object.keys(row.update.changes || {}).length,
    );
    summary.textContent = [
      `${changed.length} existing updates`,
      `${unchanged.length} unchanged`,
      `${stage.rows.length} rows`,
      `${stage.rows.filter((row) => row.include && !row.error).length} selected`,
      `${stage.rows.filter((row) => row.duplicate).length} duplicate rows`,
      `${stage.rows.filter((row) => row.error).length} invalid rows`,
      `${stage.rows.filter((row) => row.excluded).length} excluded rows`,
    ].join(" · ");
    target.append(heading, summary);
    if (stage.status !== "staged") {
      const result = document.createElement("p");
      result.textContent = [
        `Saved ${stage.result?.merchantRulesSaved || 0} merchant rules`,
        `Matched ${stage.result?.matchedExisting || 0} saved transactions`,
        `Saved ${stage.result?.investmentActivities || 0} investment activities`,
        `Updated ${stage.result?.updated || 0} existing transactions`,
        `${stage.result?.unchanged || 0} unchanged`,
        `Imported ${stage.result?.imported || 0} new transactions`,
        `${stage.result?.validated || 0} captured expenses bank-confirmed.`,
      ].join(" · ");
      target.append(result);
    }
    const duplicate = host("importDuplicateReview");
    const proposals = host("pendingProposals");
    const viewport = host(
      "importReviewPreview",
      "import-preview-scroll pulse-dashboard-ui",
    );
    const feedback = document.createElement("p");
    feedback.id = "stageMsg";
    feedback.setAttribute("role", "status");
    target.append(duplicate, proposals, viewport, feedback);
    const { count, readRows, changes } = module.projectImportDraft(stage);
    const current = () => sameStage(before, stage.id);
    const check = () => {
      if (!current())
        throw Error("The import view changed. Reopen the draft to continue.");
    };
    review = module.mountImportReview(
      viewport,
      proposals,
      { key, count, readRows },
      changes,
      {
        async choices() {
          check();
          const options = await read<Choices>(optionsUrl());
          check();
          if (
            !Array.isArray(options.categories) ||
            !Array.isArray(options.merchants)
          )
            throw Error(
              "Could not load categories and merchants. Retry to load the choices.",
            );
          return options;
        },
        async update(rowId, patch) {
          check();
          if (!viewport.isConnected || step() !== 4)
            throw Error(
              "The import view changed. Reopen the draft to continue.",
            );
          // The API returns a complete staged snapshot. Serialize row patches
          // for this draft so out-of-order responses cannot replace newer edits.
          const result = writeQueue.then(async () => {
            check();
            if (step() !== 4)
              throw Error(
                "The import view changed. Reopen the draft to continue.",
              );
            const existing = document.getElementById("importReviewPreview");
            const scrollTop = existing?.scrollTop || 0,
              scrollLeft = existing?.scrollLeft || 0;
            const { stage: saved } = await put<{ stage: ImportStage }>(
              `/api/transaction-imports/${encodeURIComponent(stage.id)}/rows/${encodeURIComponent(rowId)}`,
              patch,
            );
            if (!current()) return;
            setStage(saved);
            render();
            const updated = document.getElementById("importReviewPreview");
            if (updated) {
              updated.scrollTop = scrollTop;
              updated.scrollLeft = scrollLeft;
            }
            if ("fields" in patch) {
              const field = Object.keys(patch.fields)[0];
              updated
                ?.querySelector<HTMLElement>(
                  `[data-edit-row="${CSS.escape(rowId)}"][data-edit-field="${field}"]`,
                )
                ?.focus({ preventScroll: true });
              markRows(rowId, "Draft row updated. Nothing has been submitted.");
            } else if ("proposalId" in patch) {
              markRows(
                rowId,
                patch.decision === "accept"
                  ? "Suggestion accepted. Draft row updated."
                  : "Suggestion rejected. Draft value kept.",
              );
            }
          });
          writeQueue = result.catch(() => {});
          return result;
        },
      },
    );
    review.render(false);
    if (stage.status === "staged")
      renderFeatures(stage, module.mountDuplicateReview);
    afterRender(stage);
  }
  function render() {
    const stage = currentStage(),
      before = scope();
    if (!stage || !before || !sameStage(before, stage.id)) return;
    const request = ++revision;
    if (workspace) {
      present(workspace, stage, before);
      return;
    }
    clearPresentation();
    target.textContent = "Loading import review…";
    pending ??= loadWorkspace().catch((reason) => {
      pending = undefined;
      throw reason;
    });
    void pending
      .then((module) => {
        workspace = module;
        if (revision === request && sameStage(before, stage.id))
          present(module, stage, before);
      })
      .catch((reason) => {
        if (revision === request && sameStage(before, stage.id))
          status.textContent =
            reason instanceof Error
              ? reason.message
              : "Could not load import review.";
      });
  }
  return {
    render,
    clear,
    markRows,
    setEditing(editing: boolean) {
      review?.render(editing);
    },
  };
}
