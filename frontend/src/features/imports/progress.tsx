import {
  Check,
  CircleDot,
  CircleX,
  LoaderCircle,
  TriangleAlert,
} from "lucide-react";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";

const transactionSteps = [
  "Choose file",
  "Check columns",
  "Resolve duplicates",
  "Edit & AI review",
  "Review",
  "Submitted",
];
const fileSteps = ["Choose file", "Check details", "Review", "Saved"];

type ImportSteps = {
  transaction: boolean;
  step: number;
  busy: boolean;
  hasFile: boolean;
  draftValid: boolean;
  issue?: "attention" | "failed";
  navigate: (step: number) => void;
};

export function mountImportProgress(host: HTMLOListElement) {
  const root = createRoot(host);
  return (state: ImportSteps) => {
    const steps = state.transaction ? transactionSteps : fileSteps;
    root.render(
      steps.map((label, index) => {
        const number = index + 1;
        const complete = number < state.step;
        const current = number === state.step;
        const issue = current && state.issue;
        const working = current && state.busy;
        const disabled =
          current ||
          state.busy ||
          state.step === steps.length ||
          number === steps.length ||
          (state.transaction && number > state.step + 1) ||
          (number > 2 && !state.draftValid) ||
          (number > 1 && !state.hasFile && !state.draftValid);
        return (
          <li
            className="tw:flex-none"
            aria-current={current ? "step" : undefined}
            data-state={
              complete
                ? "complete"
                : issue || (current ? "current" : "upcoming")
            }
            key={label}
          >
            <Button
              type="button"
              variant="ghost"
              size="compact"
              disabled={disabled}
              className={
                current
                  ? "tw:bg-quiet! tw:text-primary tw:disabled:opacity-100"
                  : "tw:disabled:opacity-80"
              }
              onClick={() => state.navigate(number)}
            >
              <span
                className={`tw:inline-grid tw:size-5 tw:place-items-center tw:rounded-full ${complete ? "tw:bg-positive/10 tw:text-positive" : issue === "failed" ? "tw:bg-negative/10 tw:text-negative" : issue === "attention" ? "tw:bg-quiet tw:text-(--dash-warning)" : current ? "tw:bg-primary/10 tw:text-primary" : "tw:bg-quiet tw:text-subtle"}`}
              >
                {complete ? (
                  <Check size={13} aria-hidden />
                ) : issue === "failed" ? (
                  <CircleX size={13} aria-hidden />
                ) : issue === "attention" ? (
                  <TriangleAlert size={13} aria-hidden />
                ) : working ? (
                  <LoaderCircle
                    size={13}
                    aria-hidden
                    className="tw:motion-safe:animate-spin"
                  />
                ) : current ? (
                  <CircleDot size={13} aria-hidden />
                ) : (
                  <span aria-hidden>{number}</span>
                )}
              </span>
              {complete && <span className="tw:sr-only">Completed </span>}
              {issue === "failed" && (
                <span className="tw:sr-only">Failed </span>
              )}
              {issue === "attention" && (
                <span className="tw:sr-only">Attention required </span>
              )}
              {working && <span className="tw:sr-only">Processing </span>}
              {label}
            </Button>
          </li>
        );
      }),
    );
  };
}
