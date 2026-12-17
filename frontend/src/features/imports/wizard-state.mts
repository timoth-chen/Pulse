import { block, type CleanupChoice } from "./stage-flow.mjs";

type Draft = NonNullable<Parameters<typeof block>[0]> & {
  id: string;
  status: string;
};
type WizardState = {
  step: number;
  target: string;
  busy: boolean;
  valid: boolean;
  issue?: "attention" | "failed";
  method: CleanupChoice;
  draftId: string;
};

const fresh = (target = ""): WizardState => ({
  step: 1,
  target,
  busy: false,
  valid: false,
  method: "",
  draftId: "",
});

export function createImportWizard() {
  let state = fresh();
  let revision = 0;
  const selectStep = (step: number) => {
    state = { ...state, step, issue: undefined };
  };
  return {
    get state(): Readonly<WizardState> {
      return state;
    },
    reset(target = "") {
      revision++;
      state = fresh(target);
    },
    releaseTarget() {
      state = { ...state, target: "" };
    },
    begin() {
      if (state.busy) return undefined;
      const request = ++revision;
      state = { ...state, busy: true, issue: undefined };
      return {
        current: () => request === revision,
        finish() {
          if (request === revision) state = { ...state, busy: false };
        },
      };
    },
    fail() {
      state = { ...state, issue: "failed" };
    },
    showMapping() {
      state = { ...state, step: 2, valid: false, issue: undefined };
    },
    invalidateMapping() {
      const hadReview = state.step >= 3;
      state = { ...state, step: hadReview ? 2 : state.step, valid: false };
      return hadReview;
    },
    showPrepared() {
      if (state.step === 2) selectStep(3);
    },
    showDestinationReview() {
      selectStep(3);
    },
    showCompletedDestination() {
      selectStep(4);
    },
    adoptDraft(draft: Draft, storedChoice: string | null) {
      const same = draft.id === state.draftId;
      const suggested =
        draft.cleanupBatch ||
        draft.rows.some(({ cleanupReviewed }) => cleanupReviewed)
          ? "chat"
          : "";
      const stored =
        storedChoice === "chat" ||
        storedChoice === "api" ||
        storedChoice === "none"
          ? storedChoice
          : suggested;
      state = {
        ...state,
        method: same ? state.method : stored,
        draftId: draft.id,
        step:
          draft.status === "staged" ? (same ? Math.max(3, state.step) : 3) : 6,
        valid: true,
      };
    },
    choose(method: CleanupChoice) {
      state = { ...state, method };
    },
    navigate(
      step: number,
      draft: Draft | null,
      transaction: boolean,
      flags: {
        matchesDirty: boolean;
        editOpen: boolean;
      },
    ) {
      if (state.busy || (step >= 3 && !state.valid)) return { moved: false };
      const reason = transaction
        ? block(draft, step, { ...flags, cleanupMethod: state.method })
        : "";
      if (reason) {
        state = { ...state, issue: "attention" };
        return { moved: false, reason };
      }
      selectStep(step);
      return { moved: true };
    },
  };
}
