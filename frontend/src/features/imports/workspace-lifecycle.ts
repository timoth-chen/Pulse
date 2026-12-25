import { activeOwnerName, ownerScope } from "../../app/shell/browser-session";

import type { createOwnerLifecycle } from "../../app/shell/owner-lifecycle";
import type { mountBalanceReview } from "./balance-review";
import { createImportDestination } from "./destination-lifecycle";
import type { ExistingRow } from "./duplicate-review";
import type { Inspection, MappingSample } from "./mapping";
import { mountReceiptDestination } from "./receipt-destination";
import {
  createImportReviewLifecycle,
  type ImportStage as Stage,
} from "./review-lifecycle";
import { mountScreenshotControls } from "./screenshot-controls";
import { createImportSetup, type UploadKind } from "./setup";
import { readUploadBase64, readUploadDataURL } from "./upload-routing";
import { createImportWizard } from "./wizard-state.mjs";

type ReviewModule = typeof import("./review");
type Fields = ReturnType<ReturnType<typeof createImportSetup>["read"]>;
type Current = () => boolean;
type Context = {
  account?: string;
  accountOnly?: boolean;
  owner?: string;
  transactionId?: string;
};
type CsvInspection = { text: string; info: Inspection; hasHeader: boolean };
type StageResponse = { stage: Stage };
type DraftRow = Stage["rows"][number];
type BalanceItems = NonNullable<
  Parameters<ReturnType<typeof mountBalanceReview>>[0]
>["items"];
type BalanceSubmission = { status: string; mapping?: { name: string }[] };
type DuplicateProps = Parameters<ReviewModule["mountDuplicateReview"]>[1];
type ReceiptTransaction = Awaited<
  ReturnType<
    NonNullable<
      Parameters<ReturnType<typeof mountReceiptDestination>>[0]
    >["read"]
  >
>[number];

function $<T extends HTMLElement = HTMLElement>(id: string) {
  const element = document.getElementById(id);
  if (!element) throw Error(`Pulse is missing ${id}.`);
  return element as T;
}

export function createImportsWorkspace<
  Transaction,
  PayrollStage extends { draft: { person?: string } },
  InvestmentStage,
>({
  view,
  goView,
  refreshAccounts,
  loadDashboard,
  setOwnerScope,
  read: api,
  write: post,
  update,
  ...ports
}: {
  view: () => string;
  goView: (name: string) => void;
  refreshAccounts: () => Promise<void>;
  loadDashboard: () => Promise<void>;
  setOwnerScope: ReturnType<typeof createOwnerLifecycle>["change"];
  read: <T>(path: string, init?: RequestInit) => Promise<T>;
  write: <T>(path: string, data?: unknown) => Promise<T>;
  update: <T>(path: string, data: unknown) => Promise<T>;
  history: () => Promise<void>;
  accountTypes: Record<string, string>;
  accounts: () => { id: string; name: string }[];
  openAccount: (id: string) => Promise<void>;
  transactionOpen: () => boolean;
  closeTransaction: () => void;
  openTransaction: (record: Transaction) => Promise<void>;
  openPayroll: (stage: PayrollStage) => void;
  manualPayroll: () => void;
  openInvestment: (
    stage: InvestmentStage,
    scope: (path: string) => string,
  ) => Promise<void>;
}) {
  const root = $("uploadCenter");
  const fileInput = $<HTMLInputElement>("unifiedUploadFile");
  const errorMessage = (error: unknown) =>
    error instanceof Error
      ? error.message
      : "The import could not be completed.";
  let screenshotConsent = false;
  let screenshotAvailable = false;
  let screenshotBusy = false;
  const showScreenshotControls = mountScreenshotControls(
    $("screenshotControls"),
    extractScreenshot,
    (checked) => {
      screenshotConsent = checked;
      renderScreenshot();
    },
  );
  function renderScreenshot() {
    showScreenshotControls({
      checked: screenshotConsent,
      busy: screenshotBusy,
      available: screenshotAvailable,
    });
  }
  function resetScreenshot() {
    screenshotConsent = false;
    screenshotBusy = false;
    $("screenshotImportMsg").textContent = "";
    renderScreenshot();
  }
  let activeImport: Stage | null = null;
  const importWizard = createImportWizard();
  const importSetup = createImportSetup();
  const importDestination = createImportDestination({
    setup: importSetup,
    read: api,
    scope: () =>
      view() === "import" && ownerScope.profile
        ? { profile: ownerScope.profile.id, version: ownerScope.version }
        : undefined,
    preferredOwner: () => activeOwnerName() || ownerScope.profile?.name || "",
    publish: renderUploadWizard,
  });
  let renderImportSetup: ReturnType<ReviewModule["mountImportSetup"]>;
  let renderImportProgress:
    | ReturnType<ReviewModule["mountImportProgress"]>
    | undefined;
  let renderImportCleanup:
    | ReturnType<ReviewModule["mountCleanupGuide"]>
    | undefined;
  let renderImportActions: ReturnType<ReviewModule["mountImportActions"]>;
  let renderImportFileSelection: ReturnType<
    ReviewModule["mountImportFileSelection"]
  >;
  let importReviewLoading: Promise<ReviewModule> | undefined;
  let importStageFlow: ReviewModule;

  function loadImportWorkspace() {
    importReviewLoading ??= import("./review")
      .then((module) => {
        importStageFlow = module;
        renderImportSetup ||= module.mountImportSetup(
          $("importDestinationSetup"),
          $("importFileSettings"),
        );
        renderReceiptDestination ||= mountReceiptDestination(
          $("uploadReceiptContext"),
        );
        renderImportActions ||= module.mountImportActions(
          $("uploadActions"),
          $("uploadCenterMessage"),
        );
        renderImportFileSelection ||= module.mountImportFileSelection(
          $("uploadFileSelection"),
          fileInput,
          (message) => {
            $("uploadCenterMessage").textContent = message;
          },
        );
        return module;
      })
      .catch((error) => {
        importReviewLoading = undefined;
        throw error;
      });
    return importReviewLoading;
  }

  function renderUploadWizard() {
    if (!importStageFlow) return;
    $("view-import").dataset.uploadStep = String(importWizard.state.step);
    const kind = uploadSelection().kind,
      csv = kind === "transactions",
      file = fileInput.files?.[0];
    const transaction = ["transactions", "screenshot"].includes(kind);
    if (renderImportProgress) {
      const counts =
        transaction && activeImport
          ? importStageFlow.counts(activeImport)
          : null;
      const issue =
        importWizard.state.issue ||
        ((importWizard.state.step === 3 && !!counts?.unresolved) ||
        (importWizard.state.step === 4 && !!counts?.pending)
          ? "attention"
          : undefined);
      renderImportProgress({
        transaction,
        step: importWizard.state.step,
        busy: importWizard.state.busy,
        hasFile: !!file,
        draftValid: importWizard.state.valid,
        issue,
        navigate: (step) => {
          if (step === 2 && importWizard.state.step === 1)
            return advanceUpload();
          navigateImportStage(step);
        },
      });
    }
    $("uploadDestination").textContent = importWizard.state.target
      ? `Importing into: ${importWizard.state.target}`
      : "Import to your accounts";
    renderImportFileSelection();
    fileInput.disabled = importWizard.state.busy;
    $("transactionImportReview").classList.toggle(
      "hidden",
      importWizard.state.step < 3,
    );
    $("uploadTransactionsPanel").classList.toggle(
      "hidden",
      !transaction ||
        (importWizard.state.step < 3 &&
          !(csv && importWizard.state.step === 2)),
    );
    $("uploadBalancesPanel").classList.toggle(
      "hidden",
      kind !== "balances" || importWizard.state.step < 3,
    );
    $("view-import").setAttribute("aria-busy", String(importWizard.state.busy));
    const choosing = importWizard.state.step <= 2;
    $("uploadFileZone").classList.toggle(
      "hidden",
      importWizard.state.step !== 1,
    );
    $("uploadKindHelp").classList.toggle("hidden", !choosing);
    renderReceiptOptions();
    $("uploadScreenshotPanel").classList.toggle(
      "hidden",
      kind !== "screenshot" || importWizard.state.step !== 2,
    );
    renderImportContext();
    renderCleanupStage();
    syncImportFooter();
  }
  function renderImportContext() {
    if (!importStageFlow) return;
    const fields = importSetup.read(),
      step = importWizard.state.step;
    const mapping = step === 2 && fields.kind === "transactions";
    $("providerCsvMapping").hidden = !mapping || !inspectedBankFile;
    $("bankColumnMapping").hidden =
      !mapping || !inspectedBankFile || !!inspectedBankFile.kind;
    $("importFileSettings").hidden = !mapping;
    renderImportSetup({
      fields,
      stage: step,
      busy: importWizard.state.busy,
      target: importWizard.state.target,
      info: inspectedBankFile,
      accountColumn: !!importMappingView?.read().columns.account,
      change: changeImportSetup,
    });
    renderMappingSample(mapping);
  }
  async function changeImportSetup(patch: Partial<Fields>) {
    if (uploadSelection().kind === "screenshot" && patch.account !== undefined)
      resetScreenshot();
    if (patch.account !== undefined && uploadSelection().kind === "receipt") {
      receiptPreset = undefined;
      patch = { ...patch, receiptId: "" };
    }
    importSetup.write(patch);
    if (patch.kind !== undefined) {
      clearImportReview();
      uploadCenterContext = null;
      importSetup.write({ account: "", owner: "", explicitOwner: false });
      changeUploadKind(patch.kind);
      return;
    }
    if (patch.person !== undefined) {
      const current = importDestination.supersede();
      uploadCenterContext = null;
      clearImportReview();
      importSetup.write({
        accounts: [],
        account: "",
        owner: "",
        explicitOwner: false,
        pending: true,
      });
      updateUploadKind();
      try {
        await importDestination.refreshAccounts(current);
        if (current() && view() === "import") updateUploadKind();
      } catch (error) {
        if (current() && view() === "import")
          $("uploadCenterMessage").textContent = errorMessage(error);
      }
      return;
    }
    if (importWizard.invalidateMapping())
      $("uploadCenterMessage").textContent =
        "Import details changed. Prepare a new review before saving.";
    renderUploadWizard();
    if (patch.hasHeader !== undefined && csvImportText) {
      try {
        await inspectProviderCsv();
      } catch (error) {
        $("importMsg").textContent = errorMessage(error);
      }
    }
  }
  async function openUploadCenter(
    kind: UploadKind = "transactions",
    context: Context = {},
  ) {
    const scope = ownerScope.version;
    try {
      await loadImportWorkspace();
    } catch (error) {
      $("uploadCenterMessage").textContent = errorMessage(error);
      return;
    }
    if (scope !== ownerScope.version) return;
    clearImportReview();
    importWizard.reset(context.accountOnly ? context.account || "" : "");
    inspectedBankFile = null;
    uploadCenterContext = { kind, ...context };
    importSetup.write({
      kind,
      account: context.account || "",
      owner: context.owner || "",
      explicitOwner: !!context.owner,
    });
    if (ports.transactionOpen()) ports.closeTransaction();
    goView("import");
    history.replaceState({}, "", `/import?type=${encodeURIComponent(kind)}`);
    fileInput.value = "";
    $("uploadCenterMessage").textContent = "";
    updateUploadKind();
  }
  fileInput.onchange = () => {
    resetScreenshot();
    ++inspectionRevision;
    csvImportFile = null;
    csvImportText = "";
    importMappingView?.render(null);
    importWizard.reset(importWizard.state.target);
    inspectedBankFile = null;
    const file = fileInput.files?.[0];
    $("uploadCenterMessage").textContent = file ? "Ready to continue." : "";
    renderUploadWizard();
  };
  function advanceUpload() {
    const input = fileInput,
      file = input.files?.[0],
      kind = uploadSelection().kind;
    const scope = ownerScope.version,
      profile = ownerScope.profile?.id,
      owner = uploadPersonValue();
    const announce = (message: string) => {
      $("uploadCenterMessage").textContent = message;
    };
    return importStageFlow.advanceImportWizard(importWizard, {
      transaction: ["transactions", "screenshot"].includes(kind),
      hasFile: !!file,
      current: () =>
        scope === ownerScope.version &&
        profile === ownerScope.profile?.id &&
        owner === uploadPersonValue() &&
        view() === "import" &&
        file === input.files?.[0],
      announce,
      render: renderUploadWizard,
      navigate: navigateImportStage,
      prepare: prepareSelectedUpload,
      validate(step) {
        if (step <= 2 && uploadSelection().pending) {
          announce("Wait for accounts to load.");
          return false;
        }
        if (step <= 2 && !owner) {
          announce("Choose who this upload is for.");
          $("uploadPerson")?.focus();
          return false;
        }
        if (step !== 2 || importWizard.state.valid) return true;
        if (inspectedBankFile?.kind === "investment") {
          const mappings = [
              ...document.querySelectorAll<HTMLSelectElement>(
                "[data-provider-account]",
              ),
            ],
            missing = mappings.find((el) => !el.value);
          if (missing) {
            announce(
              "Choose a destination for each of the " +
                mappings.length +
                " investment accounts.",
            );
            missing.focus();
            return false;
          }
          if (
            new Set(mappings.map((el) => el.value)).size !== mappings.length
          ) {
            announce(
              "Choose a different Pulse account for each source account.",
            );
            return false;
          }
        }
        const selection = uploadSelection();
        if (
          importStageFlow.importAccountRequired(
            selection,
            inspectedBankFile,
            !!importMappingView?.read().columns.account,
          ) &&
          !selection.account
        ) {
          announce(
            "Choose the account this file belongs to before continuing.",
          );
          $("bankImportAccount")?.focus();
          return false;
        }
        if (kind === "payroll" && !selection.owner) {
          announce("Choose the employee who owns this pay stub.");
          $("bankImportOwner")?.focus();
          return false;
        }
        return true;
      },
      async inspect(current) {
        if (!file) return;
        const { inspectSelectedUpload } = await import("./upload-routing");
        if (!current()) return;
        const result = await inspectSelectedUpload(file, kind, {
          current,
          readHeader: () => uploadSelection().hasHeader,
          inspect: (csvText, hasHeader) =>
            post<Inspection>(uploadScopeUrl("/api/import-inspect"), {
              csvText,
              hasHeader,
            }),
        });
        if (!current() || !result) return;
        const { investmentSources, inspection } = result;
        if (inspection?.info.kind === "investment") {
          importSetup.write({ kind: "transactions" });
          uploadCenterContext = null;
          if (investmentSources > 1) {
            importWizard.releaseTarget();
            importSetup.write({ account: "", owner: "", explicitOwner: false });
          }
          history.replaceState({}, "", "/import?type=transactions");
          updateUploadKind();
        }
        if (uploadSelection().kind === "transactions")
          await readTransactionCsv(file, inspection);
        return investmentSources && kind === "investments"
          ? `${investmentSources} investment accounts detected. Match each account next.`
          : "Check the details below.";
      },
    });
  }
  function clearImportReview() {
    resetScreenshot();
    uploadCenterVersion++;
    balanceReviewVersion++;
    clearReceiptReview();
    receiptPreset = undefined;
    importSetup.write({ receiptId: "" });
    renderReceiptDestination?.();
    review?.clear();
    activeImport = null;
    importWizard.reset();
    ++inspectionRevision;
    inspectedBankFile = null;
    csvImportFile = null;
    csvImportText = "";
    importMappingView?.render(null);
    $("transactionImportReview").replaceChildren();
    renderUploadWizard();
  }
  function completeUploadDestination(kind: UploadKind, message: string) {
    if (!importWizard || view() !== "import" || uploadSelection().kind !== kind)
      return;
    importWizard.showCompletedDestination();
    $("uploadCenterMessage").textContent = message;
    renderUploadWizard();
  }
  async function loadImportOptions() {
    const version = ++uploadCenterVersion,
      scope = ownerScope.version,
      profile = ownerScope.profile?.id;
    const scopeChanged =
      uploadCenterScope !== ownerScope.owner || uploadCenterProfile !== profile;
    uploadCenterScope = ownerScope.owner;
    uploadCenterProfile = profile;
    const current = () =>
      version === uploadCenterVersion &&
      scope === ownerScope.version &&
      profile === ownerScope.profile?.id &&
      view() === "import";
    try {
      const module = await loadImportWorkspace();
      if (!current()) return;
      if (scopeChanged)
        importSetup.write({ account: "", owner: "", explicitOwner: false });
      await Promise.all([
        importDestination.loadPeople(
          scopeChanged,
          uploadCenterContext?.owner,
          current,
        ),
        loadImportAiStatus(),
      ]);
      if (!current()) return;
      await applyUploadDestination(current);
      if (!current()) return;
      updateUploadKind();
      renderImportProgress ||= module.mountImportProgress($("uploadSteps"));
      renderImportCleanup ||= module.mountCleanupGuide($("importCleanupGuide"));
      renderUploadWizard();
      await ports.history();
    } catch (error) {
      if (current()) $("uploadCenterMessage").textContent = errorMessage(error);
    }
  }

  function resetMainImportWizard() {
    clearImportReview();
    fileInput.value = "";
    importSetup.write({ account: "", owner: "", explicitOwner: false });
    $("uploadCenterMessage").textContent = "";
    renderUploadWizard();
  }
  function navigateImportStage(step: number) {
    const transaction = ["transactions", "screenshot"].includes(
      uploadSelection().kind,
    );
    const result = importWizard.navigate(step, activeImport, transaction, {
      matchesDirty: !!document.querySelector(
        ".provider-match-review[data-dirty=true]",
      ),
      editOpen: !!document.querySelector(".pulse-import-inline"),
    });
    if (!result?.moved) {
      if (result?.reason) {
        $("uploadCenterMessage").textContent = result.reason;
        renderUploadWizard();
      }
      return;
    }
    $("uploadCenterMessage").textContent = "";
    renderUploadWizard();
    $("uploadSteps").scrollIntoView({ block: "start", behavior: "smooth" });
  }
  function renderCleanupStage() {
    const stage = activeImport,
      guide = $("importCleanupGuide");
    const inReview =
      ["transactions", "screenshot"].includes(uploadSelection().kind) &&
      stage?.status === "staged" &&
      importWizard.state.step >= 3;
    guide.hidden = !inReview;
    if (!inReview) {
      renderImportCleanup?.(null);
      return;
    }
    const root = $("transactionImportReview"),
      extras = root.querySelector(".import-ai-tools");
    if (!extras) return;
    if (!stage) return;
    const { rows } = stage,
      scope = ownerScope.version,
      profile = ownerScope.profile?.id;
    const current = () =>
      scope === ownerScope.version &&
      profile === ownerScope.profile?.id &&
      stage.id === activeImport?.id &&
      importWizard.state.step === 4;
    renderImportCleanup?.({
      draftId: stage.id,
      step: importWizard.state.step,
      counts: importStageFlow.counts(stage),
      progress: importStageFlow.cleanupProgress(stage),
      method: importWizard.state.method,
      investment: stage.providerKind === "investment",
      choose(method) {
        if (!current()) return;
        importWizard.choose(method);
        try {
          sessionStorage.setItem(`pulse-cleanup-choice:${stage.id}`, method);
        } catch {}
        $("uploadCenterMessage").textContent = "";
        renderCleanupStage();
      },
      async decide(decision) {
        if (!current())
          throw Error("The import view changed. Reopen the draft to continue.");
        const result = await post<StageResponse & { count: number }>(
          `/api/transaction-imports/${stage.id}/proposal-decisions`,
          { decision },
        );
        if (!current()) return;
        const changed = rows
          .filter((row) =>
            row.proposals.some((proposal) => proposal.status === "pending"),
          )
          .map((row) => row.id);
        activeImport = result.stage;
        review.render();
        review.markRows(
          changed,
          decision === "accept"
            ? `${result.count} suggestions accepted. Draft rows updated.`
            : `${result.count} suggestions rejected. Draft values kept.`,
        );
      },
    });
    const editing = importWizard.state.step === 4;
    cleanupIntegrations?.render(editing, importWizard.state.method);
    $("importDuplicateReview")?.classList.toggle(
      "hidden",
      importWizard.state.step !== 3,
    );
    const table = root.querySelector(".import-preview-scroll");
    if (table)
      table.classList.toggle(
        "hidden",
        ![4, 5].includes(importWizard.state.step),
      );
    $("pendingProposals")?.classList.toggle("hidden", !editing);
    review?.setEditing(editing);
    const sourceHeading = [...root.children].find((e) => e.tagName === "H3");
    if (sourceHeading) {
      sourceHeading.classList.toggle("hidden", importWizard.state.step !== 5);
      sourceHeading.textContent = stage.filename;
      sourceHeading.nextElementSibling?.classList.add("hidden");
    }
  }

  function syncImportFooter() {
    const kind = uploadSelection().kind,
      step = importWizard.state.step;
    const transaction = ["transactions", "screenshot"].includes(kind);
    const target =
      transaction && step >= 3
        ? $("uploadTransactionsPanel")
        : kind === "balances" && step >= 3
          ? $("uploadBalancesPanel")
          : root;
    const stage = activeImport,
      scope = ownerScope.version,
      profile = ownerScope.profile?.id;
    const final = transaction && step === 5 && stage?.status === "staged";
    const submit = final
      ? {
          draftId: stage.id,
          disabled:
            importWizard.state.busy ||
            !!importStageFlow.block(stage, 5, {
              cleanupMethod: importWizard.state.method,
            }),
          submit() {
            let operation: ReturnType<typeof importWizard.begin>;
            const target = importWizard.state.target;
            const current = () =>
              stage.id === activeImport?.id &&
              scope === ownerScope.version &&
              profile === ownerScope.profile?.id;
            const endpoint = `/api/transaction-imports/${encodeURIComponent(stage.id)}`;
            return importStageFlow.submitReview({
              current,
              blocked: () =>
                importWizard.state.step !== 5 ||
                importWizard.state.busy ||
                !!importStageFlow.block(activeImport, 5, {
                  cleanupMethod: importWizard.state.method,
                }),
              busy: (value) => {
                if (value) operation = importWizard.begin();
                else operation?.finish();
                renderUploadWizard();
              },
              commit: async () =>
                (await post<StageResponse>(`${endpoint}/commit`)).stage,
              recover: async () => (await api<StageResponse>(endpoint)).stage,
              async saved(submitted) {
                activeImport = submitted;
                review.render();
                await refreshAccounts();
                if (!current()) return;
                loadDashboard();
                void ports.history();
                await importStageFlow.openCommittedDestination(submitted, {
                  accountId: ports
                    .accounts()
                    .find((account) => account.name === target)?.id,
                  current: () =>
                    scope === ownerScope.version &&
                    profile === ownerScope.profile?.id,
                  open: goView,
                  openAccount: (id) => ports.openAccount(id),
                });
              },
            });
          },
        }
      : null;
    renderImportActions(
      {
        state: importWizard.state,
        kind,
        file: fileInput.files?.[0],
        destinationLabel: uploadKinds[kind].destination,
        prepare: advanceUpload,
        back: () => navigateImportStage(Math.max(1, step - 1)),
        manualPayroll: ports.manualPayroll,
        openDestination: openUploadDestination,
        submit,
      },
      target,
    );
  }

  const uploadPersonValue = () => uploadSelection().person;
  const uploadSelection = importSetup.read;
  const uploadScopeUrl = importDestination.scopedUrl;
  let uploadCenterContext: (Context & { kind: UploadKind }) | null = null;
  let uploadCenterVersion = 0;
  let uploadCenterScope: string | undefined;
  let uploadCenterProfile: string | undefined;
  const uploadKinds: Record<
    UploadKind,
    { accept: string; hint: string; help: string; destination: string }
  > = {
    investments: {
      accept: ".csv,.xml,application/pdf,image/png,image/jpeg",
      hint: "Holdings CSV, IBKR Flex XML, PDF, PNG or JPEG · up to 8 MB",
      help: "Choose one investment account and review the source before saving. PDF and photos are saved as dated account snapshots. A Flex report updates the linked account’s holdings, cash and investment activity.",
      destination: "View investments →",
    },
    transactions: {
      accept: ".csv,text/csv",
      hint: "CSV · bank export · up to 8 MB",
      help: "Bank exports and Pulse CSVs welcome. We’ll help match the columns and check for existing transactions.",
      destination: "View transactions →",
    },
    balances: {
      accept: ".csv,text/csv",
      hint: "CSV · Date, Balance, and optionally Account · up to 8 MB",
      help: "Choose an account only if the CSV has no account names. Multi-account files are mapped one account at a time during review. Balances do not create transactions.",
      destination: "View accounts →",
    },
    payroll: {
      accept: "application/pdf,image/png,image/jpeg",
      hint: "PDF, PNG or JPEG · up to 8 MB · up to 20 PDF pages",
      help: "Choose the employee who owns this pay stub. Employer and figures are checked during review. A bank account is not required; match the net-pay deposit afterward.",
      destination: "View payroll →",
    },
    screenshot: {
      accept: "image/png,image/jpeg,image/webp",
      hint: "PNG, JPEG or WebP · up to 5 MB",
      help: "Assign the account for these transaction rows. This optional reader requires separate consent to use external AI. CSV is preferable when available.",
      destination: "View transactions →",
    },
    receipt: {
      accept: "application/pdf,image/png,image/jpeg,image/webp",
      hint: "PDF or photo · up to 5 MB",
      help: "Choose the existing purchase this document belongs to. Its account and owner are retained. This adds an attachment, not a second expense.",
      destination: "View transaction →",
    },
  };
  function updateUploadKind() {
    const { kind, person, owner } = uploadSelection(),
      config = uploadKinds[kind];
    fileInput.accept = config.accept;
    $("uploadFileHint").textContent = config.hint;
    $("uploadKindHelp").textContent = config.help;
    $("uploadScreenshotPanel").classList.toggle(
      "hidden",
      kind !== "screenshot",
    );
    if (kind === "payroll" && !owner && person && person !== "__everyone__")
      importSetup.write({ owner: person });
    renderUploadWizard();
  }
  async function applyUploadDestination(current: Current) {
    const context = uploadCenterContext;
    if (!context) {
      const kind = new URLSearchParams(location.search).get("type");
      if (isUploadKind(kind)) importSetup.write({ kind });
      return;
    }
    importSetup.write({
      kind: context.kind,
      account: context.account || "",
      owner: context.owner || "",
      explicitOwner: !!context.owner,
    });
    if (!context.transactionId) {
      uploadCenterContext = null;
      return;
    }
    const transaction = await importDestination.receipt<ReceiptTransaction>(
      context.transactionId,
      () => current() && uploadCenterContext === context,
    );
    if (!transaction) return;
    uploadCenterContext = null;
    if (transaction.scopePartial)
      throw Error(
        "Choose Everyone to attach a document to the complete transaction.",
      );
    receiptPreset = transaction;
    importSetup.write({ receiptId: transaction.id });
  }

  function changeUploadKind(kind: UploadKind) {
    fileInput.value = "";
    resetScreenshot();
    $("uploadCenterMessage").textContent = "";
    if (view() === "import")
      history.replaceState({}, "", `/import?type=${encodeURIComponent(kind)}`);
    updateUploadKind();
  }
  async function prepareSelectedUpload() {
    const input = fileInput,
      kind = uploadSelection().kind;
    const file = input.files?.[0],
      account = uploadSelection().account,
      owner = uploadSelection().owner;
    const importOwner = uploadPersonValue(),
      scope = ownerScope.version,
      profile = ownerScope.profile?.id,
      workspace = view();
    const current = () =>
      input.files?.[0] === file &&
      uploadSelection().kind === kind &&
      uploadPersonValue() === importOwner &&
      scope === ownerScope.version &&
      profile === ownerScope.profile?.id &&
      workspace === view() &&
      (kind === "transactions" ||
        (uploadSelection().account === account &&
          uploadSelection().owner === owner));
    const checkCurrent = () => {
      if (!current()) throw Error("The upload changed. Select the file again.");
    };
    const status = (message: string) => {
      if (current()) $("uploadCenterMessage").textContent = message;
    };
    try {
      const { routeSelectedUpload, requireUploadAccount } = await import(
        "./upload-routing"
      );
      const prepared = await routeSelectedUpload(
        {
          file,
          kind,
          account,
          owner,
          receiptTransactionId: uploadSelection().receiptId,
        },
        {
          checkCurrent,
          async bank(file) {
            if (csvImportFile !== file) await readTransactionCsv(file);
            checkCurrent();
            const review = await previewCsv();
            if (!current() || !review) return false;
            status($("importMsg").textContent);
            return true;
          },
          async balances(payload) {
            const d = await post<{ item: BalanceSubmission }>(
              uploadScopeUrl("/api/balance-imports"),
              payload,
            );
            if (!current()) return false;
            requireUploadAccount(
              importWizard.state.target,
              (d.item.mapping ?? []).map((mapping) => mapping.name),
            );
            $("balanceImportMsg").textContent =
              "Review the account mapping and confirm the currency below.";
            await loadBalanceImports();
            status(
              d.item.status === "imported"
                ? "This balance file has already been imported."
                : `Upload received · ${d.item.mapping?.length ?? 0} accounts found. Review below to save them to Accounts.`,
            );
            await ports.history();
            if (current())
              $("uploadBalancesPanel").scrollIntoView({
                block: "start",
                behavior: "smooth",
              });
            return current();
          },
          async payroll(payload) {
            status(
              "Reading on the host… first use on a Mac can take 1–2 minutes to prepare the local reader.",
            );
            const d = await post<{
              stage: PayrollStage;
              stages?: PayrollStage[];
            }>("/api/payroll/imports", payload);
            if (!current()) return false;
            d.stage.draft.person = payload.owner;
            ports.openPayroll(d.stage);
            status(
              d.stages && d.stages.length > 1
                ? d.stages.length +
                    " separate pay statements found. Review each draft in upload history."
                : "Pay-stub draft ready. Check the figures against the original before saving.",
            );
            await ports.history();
            return current();
          },
          async accountId(name) {
            const { items } = await api<{ items: Fields["accounts"] }>(
              uploadScopeUrl("/api/accounts"),
            );
            return items.find(
              (item) => item.name === name && item.type === "investment",
            )?.id;
          },
          async investments(payload) {
            const d = await post<{ stage: InvestmentStage }>(
              uploadScopeUrl("/api/investments/imports"),
              payload,
            );
            if (!current()) return false;
            await ports.openInvestment(d.stage, uploadScopeUrl);
            await ports.history();
            return current();
          },
          async attachment(file, id) {
            await reviewReceiptUpload(
              file,
              id,
              () => current() && uploadSelection().receiptId === id,
            );
            return false;
          },
        },
      );
      return current() && prepared;
    } catch (error) {
      status(errorMessage(error));
      return false;
    }
  }
  let receiptPreset: ReceiptTransaction | undefined;
  let renderReceiptDestination:
    | ReturnType<typeof mountReceiptDestination>
    | undefined;
  function renderReceiptOptions() {
    const fields = uploadSelection(),
      scope = ownerScope.version,
      profile = ownerScope.profile?.id,
      person = uploadPersonValue();
    if (fields.kind !== "receipt" || importWizard.state.step !== 2) {
      renderReceiptDestination?.();
      return;
    }
    const current = () =>
      scope === ownerScope.version &&
      profile === ownerScope.profile?.id &&
      person === uploadPersonValue() &&
      view() === "import";
    renderReceiptDestination?.({
      scope: JSON.stringify([profile, ownerScope.owner, scope, person]),
      account: fields.account,
      preset: receiptPreset,
      selected: fields.receiptId,
      disabled: importWizard.state.busy,
      select(id) {
        if (current()) {
          importSetup.write({ receiptId: id });
          renderReceiptOptions();
        }
      },
      async read({ account, query }, signal) {
        const filters = new URLSearchParams({
          account,
          q: query,
          limit: "80",
          sort: "date-desc",
        });
        const d = await api<{ transactions: ReceiptTransaction[] }>(
          uploadScopeUrl(`/api/transactions?${filters}`),
          { signal },
        );
        if (!current())
          throw Error("The owner view changed. Open the receipt again.");
        if (!Array.isArray(d.transactions))
          throw Error("Could not load transactions.");
        return d.transactions;
      },
    });
  }
  let closeReceiptReview: (() => void) | undefined;
  function clearReceiptReview() {
    closeReceiptReview?.();
    closeReceiptReview = undefined;
  }
  async function reviewReceiptUpload(file: File, id: string, current: Current) {
    const endpoint = `/api/transactions/${encodeURIComponent(id)}`;
    const [{ transaction }, { openReceiptReview }] = await Promise.all([
      api<{ transaction: ReceiptTransaction }>(uploadScopeUrl(endpoint)),
      import("./receipt-review"),
    ]);
    if (!current()) return;
    if (transaction.scopePartial)
      throw Error(
        "Choose Everyone to attach a document to the complete transaction.",
      );
    if (!current()) return;
    clearReceiptReview();
    closeReceiptReview = openReceiptReview({
      file,
      transaction,
      async save() {
        const data = await readUploadBase64(file);
        if (!current())
          throw Error("The upload changed. Choose the receipt again.");
        await post(uploadScopeUrl(`${endpoint}/attachments`), {
          name: file.name,
          data,
        });
        if (!current()) return;
        completeUploadDestination(
          "receipt",
          "Document attached. Open Transactions to see the receipt.",
        );
        void ports.history();
      },
    });
  }
  async function openUploadDestination() {
    const kind = uploadSelection().kind;
    if (kind === "investments") goView("investments");
    else if (kind === "payroll") goView("payroll");
    else if (kind === "balances") goView("accounts");
    else {
      const id = kind === "receipt" ? uploadSelection().receiptId : "";
      goView("transactions");
      if (id) {
        const d = await api<{ transaction: Transaction }>(
          `/api/transactions/${encodeURIComponent(id)}`,
        );
        ports.openTransaction(d.transaction);
      }
    }
  }

  async function openBalanceUploadHistory(current: Current) {
    importSetup.write({ kind: "balances" });
    updateUploadKind();
    importWizard.showDestinationReview();
    renderUploadWizard();
    await loadBalanceImports();
    if (current()) $("balanceImportList").scrollIntoView({ block: "start" });
  }

  function openTransactionUploadHistory(
    kind: "transactions" | "screenshot",
    stage: Stage,
  ) {
    importSetup.write({ kind });
    updateUploadKind();
    activeImport = stage;
    review.render();
    $("transactionImportReview").scrollIntoView({ block: "start" });
  }

  let importBalanceView: ReturnType<typeof mountBalanceReview> | undefined;
  let balanceReviewVersion = 0;
  let balanceReviewScope: string | undefined;
  async function loadBalanceImports() {
    const revision = ++balanceReviewVersion,
      scope = ownerScope.version,
      profile = ownerScope.profile?.id;
    const key = JSON.stringify([profile, ownerScope.owner]);
    const current = () =>
      revision === balanceReviewVersion &&
      scope === ownerScope.version &&
      profile === ownerScope.profile?.id &&
      view() === "import";
    if (key !== balanceReviewScope) {
      balanceReviewScope = key;
      importBalanceView?.();
    }
    try {
      const [{ items }, { mountBalanceReview }] = await Promise.all([
        api<{ items: BalanceItems }>("/api/balance-imports"),
        import("./balance-review"),
      ]);
      if (!current()) return;
      importBalanceView ||= mountBalanceReview($("balanceImportList"));
      importBalanceView({
        items,
        scope: key,
        accountTypes: Object.entries({
          ...ports.accountTypes,
          loan: "Loan / credit line",
        }).map(([value, label]) => ({ value, label })),
        owners: ownerScope.owners.filter(
          (owner) => owner.value && !owner.value.startsWith("__"),
        ),
        async commit(id, approval) {
          if (!current())
            throw Error("The balance review changed. Reopen the draft.");
          await post(
            `/api/balance-imports/${encodeURIComponent(id)}/commit`,
            approval,
          );
          if (!current()) return;
          $("balanceImportMsg").textContent =
            "Balance history imported. Open Accounts to explore your charts.";
          completeUploadDestination(
            "balances",
            "Balances saved. Open Accounts to see the imported balances and history.",
          );
          await refreshAccounts();
          await loadBalanceImports();
          void ports.history();
        },
        async showEveryone() {
          if (!current()) return;
          await setOwnerScope("");
          if (view() !== "import") return;
          importSetup.write({ kind: "balances" });
          importWizard.showDestinationReview();
          updateUploadKind();
          await loadBalanceImports();
          $("balanceImportList").scrollIntoView({
            block: "start",
            behavior: "smooth",
          });
        },
      });
    } catch (error) {
      if (current()) $("balanceImportMsg").textContent = errorMessage(error);
    }
  }

  let inspectedBankFile: Inspection | null = null;
  let csvImportFile: File | null = null;
  let csvImportText = "";
  async function loadImportAiStatus() {
    try {
      const status = await api<{ configured: boolean; model?: string }>(
        "/api/import-ai/status",
      );
      $("openAiStatus").textContent = status.configured
        ? `OpenAI configured · ${status.model}`
        : "OpenAI is not configured on this server.";
      screenshotAvailable = status.configured;
      renderScreenshot();
    } catch (error) {
      $("openAiStatus").textContent = errorMessage(error);
    }
  }
  let importMappingView:
    | ReturnType<ReviewModule["mountImportMapping"]>
    | undefined;
  let inspectionRevision = 0;
  async function readTransactionCsv(file: File, known?: CsvInspection) {
    if (!file) return;
    const scope = ownerScope.version,
      profile = ownerScope.profile?.id;
    csvImportFile = file;
    const text = known?.text ?? (await file.text());
    const current = () =>
      csvImportFile === file &&
      scope === ownerScope.version &&
      profile === ownerScope.profile?.id;
    if (!current()) return;
    csvImportText = text;
    if (!uploadSelection().explicitOwner) importSetup.write({ owner: "" });
    await inspectProviderCsv(known);
    if (current())
      $("importMsg").textContent =
        "Check the mapping, then continue to review.";
  }

  function bankOptions() {
    const fields = uploadSelection();
    return {
      hasHeader: fields.hasHeader,
      dateFormat: fields.dateFormat,
      amountSign: fields.amountSign,
      account: fields.account,
      owner:
        fields.owner ||
        (uploadPersonValue() === "__everyone__" ? "" : uploadPersonValue()),
      columns: importMappingView?.read().columns ?? {},
    };
  }

  let sampleKey = "";
  let sampleRequest: AbortController | undefined;

  function renderMappingSample(mapping: boolean) {
    const options = bankOptions();
    const url = uploadScopeUrl("/api/import-mapping-preview");
    const visible =
      mapping &&
      inspectedBankFile &&
      !inspectedBankFile.kind &&
      inspectedBankFile.bank.hasHeader === options.hasHeader &&
      csvImportFile &&
      view() === "import";
    const key = visible
      ? JSON.stringify([ownerScope.version, inspectionRevision, url, options])
      : "";
    if (!importMappingView || key === sampleKey) return;
    sampleKey = key;
    sampleRequest?.abort();
    if (!visible) {
      importMappingView.sample(null);
      return;
    }

    const portal = importMappingView;
    const request = new AbortController();
    sampleRequest = request;
    const file = csvImportFile;
    const text = csvImportText;
    const scope = ownerScope.version;
    const current = () =>
      !request.signal.aborted &&
      scope === ownerScope.version &&
      file === csvImportFile &&
      view() === "import";
    portal.sample({ message: "Checking your mappings…", pending: true });
    const timer = window.setTimeout(async () => {
      if (!current()) return;
      try {
        const result = await api<MappingSample>(url, {
          method: "POST",
          body: JSON.stringify({ csvText: text, bankOptions: options }),
          signal: request.signal,
        });
        if (current()) portal.sample(result);
      } catch (error) {
        if (current()) portal.sample({ message: errorMessage(error) });
      }
    }, 150);
    request.signal.addEventListener("abort", () => window.clearTimeout(timer), {
      once: true,
    });
  }

  async function previewCsv() {
    const file = csvImportFile,
      version = inspectionRevision,
      scope = ownerScope.version,
      profile = ownerScope.profile?.id;
    if (!file) {
      $("importMsg").textContent = "Choose a CSV first.";
      return;
    }
    const configuration = () =>
      JSON.stringify([
        uploadSelection().account,
        uploadSelection().owner,
        uploadPersonValue(),
        uploadSelection().hasHeader,
        uploadSelection().dateFormat,
        uploadSelection().amountSign,
        importMappingView?.read(),
      ]);
    const snapshot = configuration();
    const current = () =>
      view() === "import" &&
      file === csvImportFile &&
      version === inspectionRevision &&
      scope === ownerScope.version &&
      profile === ownerScope.profile?.id &&
      snapshot === configuration();
    try {
      $("importMsg").textContent = "Preparing preview…";
      const { accountMap = {}, rememberFormat = false } =
        importMappingView?.read() || {};
      const { stage } = await post<StageResponse>(
        uploadScopeUrl("/api/transaction-imports"),
        {
          csvText: csvImportText,
          filename: file.name,
          format: "bank",
          bankOptions: {
            ...bankOptions(),
            rememberFormat,
            accountMap,
          },
        },
      );
      if (!current()) return;
      const { requireUploadAccount } = await import("./upload-routing");
      if (!current()) return;
      requireUploadAccount(
        importWizard.state.target,
        stage.rows.map((row) => row.transaction.account),
      );
      activeImport = stage;
      review.render();
      $("importMsg").textContent =
        "Preview ready. Rules and history identified recognized rows.";
      void ports.history();
      return { stage };
    } catch (error) {
      if (current()) $("importMsg").textContent = errorMessage(error);
      throw error;
    }
  }
  async function extractScreenshot() {
    const input = fileInput;
    const file = input.files?.[0],
      scope = ownerScope.version,
      profile = ownerScope.profile?.id,
      owner = uploadPersonValue(),
      account = uploadSelection().account;
    const current = () =>
      view() === "import" &&
      scope === ownerScope.version &&
      profile === ownerScope.profile?.id &&
      file === input.files?.[0] &&
      owner === uploadPersonValue() &&
      account === uploadSelection().account &&
      uploadSelection().kind === "screenshot";
    const status = (message: string) => {
      if (current()) $("screenshotImportMsg").textContent = message;
    };
    try {
      if (!account)
        throw Error("Choose the account these transaction rows belong to.");
      if (!screenshotConsent)
        throw Error("Confirm sending this image to OpenAI.");
      if (!file) throw Error("Choose a screenshot in the upload area above.");
      if (file.size > 5 * 1024 * 1024)
        throw Error("Choose an image up to 5 MB.");
      screenshotBusy = true;
      renderScreenshot();
      status("Extracting visible rows…");
      const image = await readUploadDataURL(file);
      if (!current() || !screenshotConsent) return;
      const { stage } = await post<StageResponse>(
        uploadScopeUrl("/api/screenshot-imports"),
        {
          filename: file.name,
          image,
          account,
          owner:
            uploadSelection().owner || (owner === "__everyone__" ? "" : owner),
          consent: true,
        },
      );
      if (!current()) return;
      activeImport = stage;
      review.render();
      $("transactionImportReview").scrollIntoView({ block: "start" });
      status("Draft ready. Check the source image before importing.");
      void ports.history();
    } catch (error) {
      status(errorMessage(error));
    } finally {
      if (current()) {
        screenshotBusy = false;
        renderScreenshot();
      }
    }
  }

  let cleanupIntegrations:
    | ReturnType<ReviewModule["mountCleanupIntegrations"]>
    | undefined;
  let unmountImportDuplicates: (() => void) | undefined;
  function clearImportReviewFeatures() {
    cleanupIntegrations?.unmount();
    cleanupIntegrations = undefined;
    unmountImportDuplicates?.();
    unmountImportDuplicates = undefined;
  }
  function renderImportSourceReview(draft: Stage) {
    const scope = ownerScope.version,
      profile = ownerScope.profile?.id,
      person = uploadPersonValue();
    const root = $("transactionImportReview"),
      extras = document.createElement("section");
    const current = () =>
      extras.isConnected &&
      scope === ownerScope.version &&
      profile === ownerScope.profile?.id &&
      person === uploadPersonValue() &&
      view() === "import" &&
      activeImport?.id === draft.id;
    extras.className = "import-ai-tools pulse-dashboard-ui";
    root.prepend(extras);
    cleanupIntegrations = importStageFlow.mountCleanupIntegrations(
      extras,
      draft,
      {
        read: api,
        send: post,
        current,
        connectedStage: () => importWizard.state.step === 4,
        rememberBatch: (batch) => {
          if (activeImport) activeImport.cleanupBatch = batch;
        },
        replace(stage) {
          activeImport = stage;
          review.render();
        },
        redirect(stage) {
          activeImport = stage;
          review.render();
          importWizard.choose("chat");
          navigateImportStage(4);
          renderUploadWizard();
          if (importWizard.state.step === 4) return true;
          $("uploadCenterMessage").textContent =
            "Opened the matching draft. Resolve its duplicates, then continue to Edit & cleanup.";
          return false;
        },
        message: (text) => review.markRows([], text),
      },
    );
  }

  async function inspectProviderCsv(known?: CsvInspection) {
    const revision = ++inspectionRevision,
      scope = ownerScope.version,
      owner = uploadPersonValue(),
      file = csvImportFile;
    const hasHeader = uploadSelection().hasHeader;
    const [info, { mountImportMapping }] = await Promise.all([
      known?.info && known.hasHeader === hasHeader
        ? known.info
        : post<Inspection>(uploadScopeUrl("/api/import-inspect"), {
            csvText: csvImportText,
            hasHeader,
          }),
      loadImportWorkspace(),
    ]);
    if (
      revision !== inspectionRevision ||
      scope !== ownerScope.version ||
      file !== csvImportFile ||
      owner !== uploadPersonValue() ||
      hasHeader !== uploadSelection().hasHeader
    )
      return;
    importMappingView ||= mountImportMapping(
      $("bankColumnMapping"),
      $("providerCsvMapping"),
      $("bankMappingPreview"),
      () => {
        if (importWizard.invalidateMapping()) {
          $("uploadCenterMessage").textContent =
            "Column mapping changed. Prepare a new review before saving.";
        }
        renderImportContext();
      },
    );
    inspectedBankFile = info;
    importMappingView.render(info);
    importSetup.write({
      hasHeader: info.bank.hasHeader,
      dateFormat: info.preset?.dateFormat || info.bank.dateFormat || "auto",
      amountSign: info.preset?.amountSign || info.bank.amountSign || "signed",
      account: importStageFlow.suggestedDestination(uploadSelection(), info),
    });
    renderImportContext();
  }
  function renderImportDuplicateReview(
    stage: Stage,
    mountDuplicate: ReviewModule["mountDuplicateReview"],
  ) {
    const existing = stage.rows.filter(
      (row): row is DraftRow & ExistingRow =>
        !!(
          row.existingReviewRequired &&
          row.original &&
          Array.isArray(row.existingCandidates)
        ),
    );
    const captures = stage.rows.filter((row) => row.captureReviewRequired);
    if (!existing.length && !captures.length) return;
    const host = $("importDuplicateReview"),
      scope = ownerScope.version,
      profile = ownerScope.profile?.id,
      person = uploadPersonValue();
    const stillCurrent = () =>
      host.isConnected &&
      scope === ownerScope.version &&
      profile === ownerScope.profile?.id &&
      person === uploadPersonValue() &&
      view() === "import" &&
      activeImport?.id === stage.id;
    const assertCurrent = () => {
      if (!stillCurrent())
        throw Error(
          "The owner or draft changed. Open the matching review again.",
        );
    };
    unmountImportDuplicates = mountDuplicate(host, {
      existing,
      captures,
      comparisons: async () => {
        assertCurrent();
        const result = await api<{
          rows: Awaited<ReturnType<DuplicateProps["comparisons"]>>;
        }>(`/api/transaction-imports/${stage.id}/matches`);
        assertCurrent();
        return result.rows;
      },
      async saveExisting(decisions) {
        assertCurrent();
        const result = await post<StageResponse & { decided: number }>(
          `/api/transaction-imports/${stage.id}/match-existing`,
          { decisions },
        );
        if (!stillCurrent()) return;
        activeImport = result.stage;
        review.render();
        const pending = result.stage.rows.filter(
          (row) => row.existingReviewRequired && !row.existingDecision,
        ).length;
        const status = document.querySelector("[data-match-status]");
        if (status)
          status.textContent = pending
            ? `${result.decided} confirmed. ${pending} still need review.`
            : "All matching decisions confirmed.";
      },
      async saveCaptures(choices) {
        for (const { id, value } of choices) {
          assertCurrent();
          const result = await post<StageResponse>(
            `/api/transaction-imports/${stage.id}/rows/${id}/match-capture`,
            {
              transactionId: value === "new" ? "" : value,
              keepSeparate: value === "new",
            },
          );
          if (!stillCurrent()) return;
          activeImport = result.stage;
        }
        review.render();
      },
    });
  }

  function isUploadKind(kind: string | null): kind is UploadKind {
    return kind !== null && Object.hasOwn(uploadKinds, kind);
  }
  async function refresh() {
    await Promise.all([loadBalanceImports(), loadImportOptions()]);
  }
  const review = createImportReviewLifecycle({
    target: $("transactionImportReview"),
    status: $("uploadCenterMessage"),
    scope: () =>
      ownerScope.profile
        ? {
            profile: ownerScope.profile.id,
            version: ownerScope.version,
            person: uploadPersonValue(),
          }
        : undefined,
    active: () => view() === "import",
    currentStage: () => activeImport,
    setStage: (stage) => {
      activeImport = stage;
    },
    step: () => importWizard.state.step,
    loadWorkspace: loadImportWorkspace,
    optionsUrl: () => uploadScopeUrl("/api/transaction-options"),
    read: api,
    put: update,
    clearFeatures: clearImportReviewFeatures,
    renderFeatures(stage, mountDuplicate) {
      renderImportSourceReview(stage);
      renderImportDuplicateReview(stage, mountDuplicate);
    },
    afterRender(stage) {
      if (view() !== "import") return;
      let choice: string | null = null;
      try {
        choice = sessionStorage.getItem(`pulse-cleanup-choice:${stage.id}`);
      } catch {}
      importWizard.adoptDraft(stage, choice);
      if (importWizard.state.step === 6)
        $("uploadCenterMessage").textContent =
          stage.providerKind === "investment"
            ? "✓ Investment activity saved separately. Open Investments to review it."
            : "✓ Import complete. Your transactions have been saved.";
      renderUploadWizard();
    },
  });
  document.addEventListener("pulse-payroll-saved", () => {
    if (view() === "import") {
      completeUploadDestination(
        "payroll",
        "Pay statement saved. Open Payroll to see your gross-to-net breakdown.",
      );
      void ports.history();
    }
  });
  return {
    async enter() {
      if (!uploadCenterContext) resetMainImportWizard();
      else {
        renderMappingSample(false);
        renderImportContext();
      }
      await refresh();
    },
    clear() {
      importDestination.supersede();
      clearImportReview();
    },
    refresh,
    openUpload: openUploadCenter,
    showBalance: openBalanceUploadHistory,
    showTransaction: openTransactionUploadHistory,
    importingPerson: uploadPersonValue,
    importingOwner() {
      const { kind, owner } = uploadSelection();
      return kind === "payroll" ? owner : undefined;
    },
    investmentSaved(message: string) {
      completeUploadDestination("investments", message);
    },
  };
}
