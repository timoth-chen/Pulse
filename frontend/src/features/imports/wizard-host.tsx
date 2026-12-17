import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";
import type { createImportWizard } from "./wizard-state.mjs";
import { SubmitImport } from "./workflow";

type Wizard = ReturnType<typeof createImportWizard>;
type WizardFooter = {
  state: Wizard["state"];
  kind: string;
  file?: File;
  destinationLabel: string;
  prepare: () => Promise<void>;
  back: () => void;
  manualPayroll: () => void;
  openDestination: () => void;
  submit: Parameters<typeof SubmitImport>[0] | null;
};

function ImportActions({
  state: { step, busy, valid },
  kind,
  file,
  destinationLabel,
  prepare,
  back,
  manualPayroll,
  openDestination,
  submit,
}: WizardFooter) {
  const transaction = kind === "transactions" || kind === "screenshot";
  const done = transaction ? 6 : 4;
  const reviewing = transaction && step === 5;
  const canContinue =
    step < done && !reviewing && (kind !== "screenshot" || step !== 2);
  const next = busy
    ? "Reading file…"
    : transaction && step === 3
      ? "Continue to editing"
      : transaction && step === 4
        ? "Review import"
        : "Continue";
  return (
    <>
      {step > 1 && step < done && (
        <Button
          id="uploadStepBack"
          type="button"
          variant="outline"
          className="tw:me-auto"
          disabled={busy}
          onClick={back}
        >
          {reviewing ? "Edit" : "Back"}
        </Button>
      )}
      {canContinue && (
        <Button
          id="unifiedUploadPreview"
          type="button"
          disabled={busy || (!file && !valid)}
          onClick={() => void prepare()}
        >
          {next}
        </Button>
      )}
      {kind === "payroll" && step < done && (
        <Button
          id="uploadManualPayroll"
          type="button"
          variant="link"
          onClick={manualPayroll}
        >
          Paste text / enter manually
        </Button>
      )}
      {step === done && (
        <Button
          id="uploadOpenDestination"
          type="button"
          variant="outline"
          onClick={openDestination}
        >
          {destinationLabel}
        </Button>
      )}
      {submit && <SubmitImport key={submit.draftId} {...submit} />}
    </>
  );
}

export function mountImportActions(host: HTMLElement, message: HTMLElement) {
  const root = createRoot(host);
  return (props: WizardFooter, destination: HTMLElement) => {
    if (host.parentElement !== destination) destination.append(host);
    if (
      message.parentElement !== destination ||
      message.nextElementSibling !== host
    )
      destination.insertBefore(message, host);
    root.render(<ImportActions {...props} />);
  };
}

function FileSelection({ file }: { file?: File }) {
  return (
    <div className="tw:flex tw:flex-col tw:items-center tw:gap-2 tw:text-center">
      <label
        htmlFor="unifiedUploadFile"
        className="tw:cursor-pointer tw:font-medium tw:text-ink"
      >
        Drop a file here or browse
      </label>
      <span
        className="tw:max-w-full tw:wrap-anywhere tw:text-sm tw:text-subtle"
        role="status"
      >
        {file
          ? `${file.name} · ${(file.size / 1024).toFixed(1)} KB`
          : "No file selected"}
      </span>
    </div>
  );
}

export function mountImportFileSelection(
  host: HTMLElement,
  input: HTMLInputElement,
  announce: (message: string) => void,
) {
  const root = createRoot(host);
  const zone = host.parentElement;
  zone?.addEventListener("dragover", (event) => {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    zone.toggleAttribute("data-dragging", !input.disabled);
  });
  zone?.addEventListener("dragleave", (event) => {
    if (!zone.contains(event.relatedTarget as Node | null))
      zone.removeAttribute("data-dragging");
  });
  zone?.addEventListener("drop", (event) => {
    zone.removeAttribute("data-dragging");
    event.preventDefault();
    const files = event.dataTransfer?.files;
    if (input.disabled || !files?.length) return;
    if (files.length !== 1) {
      announce("Choose one file at a time.");
      return;
    }
    input.files = files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  return () => root.render(<FileSelection file={input.files?.[0]} />);
}

export async function advanceImportWizard(
  wizard: Wizard,
  {
    transaction,
    hasFile,
    validate,
    current,
    inspect,
    prepare,
    navigate,
    render,
    announce,
  }: {
    transaction: boolean;
    hasFile: boolean;
    validate: (step: number) => boolean;
    current: () => boolean;
    inspect: (current: () => boolean) => Promise<string | undefined>;
    prepare: () => Promise<boolean>;
    navigate: (step: number) => void;
    render: () => void;
    announce: (message: string) => void;
  },
) {
  const { step, busy, valid } = wizard.state;
  if (busy || !validate(step)) return;
  if (transaction && (step === 3 || step === 4)) {
    navigate(step + 1);
    return;
  }
  if (step === 2 && valid) {
    navigate(3);
    return;
  }
  if (!hasFile) return;
  const operation = wizard.begin();
  if (!operation) return;
  const active = () => operation.current() && current();
  render();
  announce(
    step === 1
      ? "Checking the file…"
      : "Reading your file and preparing review…",
  );
  try {
    if (step === 1) {
      const notice = await inspect(active);
      if (active() && notice) {
        wizard.showMapping();
        announce(notice);
      }
    } else if ((await prepare()) && operation.current()) {
      wizard.showPrepared();
    }
  } catch (error) {
    if (active()) {
      wizard.fail();
      const detail = error instanceof Error ? error.message : String(error);
      announce(
        step === 1
          ? `Couldn't check this file. ${detail} Choose Continue to retry.`
          : detail,
      );
    }
  } finally {
    operation.finish();
    render();
  }
}
