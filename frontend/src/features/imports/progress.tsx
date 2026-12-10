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
            aria-current={current ? "step" : undefined}
            className={complete ? "complete" : undefined}
            key={label}
          >
            <Button
              type="button"
              variant="ghost"
              size="compact"
              disabled={disabled}
              onClick={() => state.navigate(number)}
            >
              <span aria-hidden="true">{complete ? "✓" : number}</span>
              {label}
            </Button>
          </li>
        );
      }),
    );
  };
}
