import type { Bill } from "../bills/types";
import { mountTransactionAttachments } from "./attachments";
import { mountTransactionContribution } from "./contribution";
import { mountTransactionDetailLayout } from "./detail-layout";
import { transactionDetailRequests } from "./detail-requests";
import { connectTransactionDetail } from "./detail-session";
import { mountTransactionEditor } from "./editor-fields";
import {
  needsTransactionReview,
  parseTransactionAmount,
} from "./presentation.mjs";
import { mountTransactionRelationship } from "./relationships";
import { mountTransactionSheetActions } from "./sheet";
import { mountSplitEditor, type SplitPart } from "./split-editor";

type EditorProps = Parameters<typeof mountTransactionEditor>[1];
type Catalog = EditorProps["categories"];
type SheetAction = Parameters<
  typeof mountTransactionSheetActions
>[1]["actions"][number];
type SettlementOptions = Awaited<
  ReturnType<
    NonNullable<Parameters<typeof mountSplitEditor>[1]["loadSettlements"]>
  >
>;
type SplitDraft = {
  removed: boolean;
  read: () => SplitPart[];
  revision: ReturnType<typeof mountSplitEditor>["revision"];
  unmount?: () => void;
  updateCategories?: (categories: Catalog) => void;
};
type RecordDetails = Omit<EditorProps["transaction"], "splits"> & {
  id: string;
  displayName?: string;
  flow?: string;
  merchant?: string;
  bankOriginalStatement?: string;
  originalStatement?: string;
  originalName?: string;
  accountId?: string;
  scopePartial?: boolean;
  scopeReimbursement?: boolean;
  transferLinkId?: string;
  repaymentOriginal?: string;
  sharedClaimId?: string;
  hidden?: boolean;
  pending?: boolean;
  alreadySeparated?: boolean;
  sharedContribution?: boolean;
  isTransfer?: boolean;
  chexyFeePercent?: number;
  splitRevision?: string;
  splits?: (Omit<SplitPart, "person"> & { person?: string })[];
};
type Context = Parameters<typeof transactionDetailRequests>[3] & {
  scopeVersion: () => number;
  view: () => string;
  owner: () => string;
  restoring: () => boolean;
  owners: () => EditorProps["owners"];
  catalog: () => Catalog;
  setCatalog: (catalog: Catalog) => void;
  suggestRule: (
    record: RecordDetails,
    changes: Record<string, unknown>,
  ) => void;
  refreshTransactionAfterEdit: () => Promise<void>;
  openEntity: (
    kind: "category" | "account",
    value: string,
    id?: string,
  ) => void;
  editBill: (bill: Bill) => void;
  editRule: (rule: Record<string, unknown>) => void;
  viewMerchant: (name: string) => void;
  openRepayments: () => void;
};

function $<T extends HTMLElement = HTMLInputElement>(id: string) {
  return document.getElementById(id) as T;
}

const messageFor = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export function connectTransactionSheetHost(context: Context) {
  const transactionDetail = connectTransactionDetail(
    $("transactionDialog"),
    context.scopeVersion,
    context.restoring,
  );
  let detailOpenRequest = 0;
  let transactionSplitDraft: SplitDraft | null = null;
  const closeTransactionDetail = () => {
    detailOpenRequest++;
    transactionDetail.close();
  };
  async function openTransactionDetail(t: RecordDetails) {
    if (!t) return;
    const request = ++detailOpenRequest,
      version = context.scopeVersion(),
      view = context.view();
    const canOpen = () =>
      request === detailOpenRequest &&
      version === context.scopeVersion() &&
      view === context.view();
    const catalogRequest = context.read<{ categories: Catalog }>(
      "/api/categories",
    );
    let detailCategories = context.catalog();
    if (!detailCategories.length) {
      try {
        detailCategories = (await catalogRequest).categories;
      } catch (error) {
        if (canOpen()) $("transactionMsg").textContent = messageFor(error);
        return;
      }
      if (!canOpen()) return;
    }
    const detail = transactionDetail.begin(t.id),
      detailCurrent = detail.current;
    const requests = transactionDetailRequests(
      t,
      context.owner(),
      detailCurrent,
      context,
    );
    const partial = !!t.scopePartial,
      split = !!t.splits?.length,
      locked =
        partial ||
        !!t.transferLinkId ||
        !!t.repaymentOriginal ||
        !!t.sharedClaimId;
    const name = t.displayName || t.merchant || "Unknown",
      original = t.bankOriginalStatement || t.originalStatement || "",
      flagged = needsTransactionReview(t);
    detail.own("layout", () =>
      mountTransactionDetailLayout(
        $("transactionDetail"),
        $("transactionSaveFooter"),
        {
          name,
          original,
          partial,
          amount: t.amount,
          account: t.account,
          date: t.date,
          flow: t.flow,
          category: t.category,
          activeSplit: split,
          hidden: t.hidden,
          pending: t.pending,
          scopeReimbursement: t.scopeReimbursement,
          attachable: !partial,
          contribution:
            !locked &&
            !split &&
            t.amount > 0 &&
            !t.pending &&
            !t.hidden &&
            !t.sharedContribution,
          splits: locked ? t.splits : undefined,
          categories: detailCategories,
        },
      ),
    );

    let dirty = false;
    const markChanged = () => {
      dirty = true;
    };
    const confirmDiscard = () =>
      !dirty || window.confirm("Discard unsaved transaction changes?");
    detail.show(confirmDiscard);
    let editorProps: EditorProps = {
      transaction: t,
      partial,
      locked,
      owners: context.owners(),
      categories: context.catalog(),
      markChanged,
      readMerchant: () => $("editTxMerchant").value.trim(),
      loadTags,
      openSplit: () => splitOpen(),
      readSplit: () =>
        transactionSplitDraft && {
          splits: transactionSplitDraft.read(),
          splitRevision: transactionSplitDraft.revision(),
        },
      setSaving: (saving) => {
        const button = $("saveTransaction");
        if (button) button.disabled = partial || saving;
      },
      async save(values) {
        await requests.change(values);
        if (!detailCurrent()) return;
        dirty = false;
        closeTransactionDetail();
        await context.refreshTransactionAfterEdit();
        void context.suggestRule(t, values);
      },
    };
    const editor = mountTransactionEditor(
      $("transactionEditorFields"),
      editorProps,
    );
    detail.own("editor", () => editor.unmount);
    detail.own("split", () => () => {
      transactionSplitDraft?.unmount?.();
      transactionSplitDraft = null;
    });
    const updateEditor = (patch: Partial<EditorProps>) => {
      editorProps = { ...editorProps, ...patch };
      editor.render(editorProps);
    };
    function loadTags() {
      updateEditor({ tagError: undefined, tagChoices: undefined });
      void context
        .read<{ tags: string[] }>("/api/transaction-tags")
        .then(({ tags }) => {
          if (detailCurrent()) updateEditor({ tagChoices: tags });
        })
        .catch(() => {
          if (detailCurrent())
            updateEditor({ tagError: "Could not load tags." });
        });
    }
    if (!partial) loadTags();
    const leave = (action: () => void) => () => {
      if (confirmDiscard()) {
        closeTransactionDetail();
        action();
      }
    };
    $("transactionDetail").oninput = (event) => {
      if (
        ["editTxMerchant", "editTxMcc", "editTxNotes"].includes(
          (event.target as HTMLElement | null)?.id ?? "",
        )
      )
        markChanged();
    };
    const showMsg = (message: string) => {
      $("editTxMsg").textContent = message;
    };
    if (locked && !partial) {
      const hint = document.createElement("p");
      hint.className = "chart-caption";
      hint.textContent =
        "Manage the transfer or shared purchase link to change this allocation.";
      $("editTxCategory").after(hint);
    }

    const feePreset =
      !t.alreadySeparated &&
      !t.pending &&
      !locked &&
      /chexy/i.test(
        [t.merchant, t.displayName, t.originalName, t.originalStatement].join(
          " ",
        ),
      );
    const splitOptions = {
      t,
      feePreset,
      detailCurrent,
      markChanged,
      onRemove: () => {
        markChanged();
        updateEditor({ splitRemoved: true });
      },
    };
    const splitOpen = () => {
      if (transactionSplitDraft?.removed) updateEditor({ splitRemoved: false });
      openTransactionSplit(splitOptions);
    };
    if (feePreset && !split) {
      const feeRate = t.chexyFeePercent ?? 1.75;
      const preset = document.createElement("button");
      preset.type = "button";
      preset.className = "text-action";
      preset.dataset.chexyQuick = "";
      preset.textContent = `Apply Chexy preset (${feeRate}%)`;
      $("inlineSplitShortcut").after(preset);
      preset.onclick = async () => {
        if (transactionSplitDraft) {
          splitOpen();
          return;
        }
        preset.disabled = true;
        try {
          const initial = await previewTransactionChexy(
            t,
            detailCurrent,
            parseTransactionAmount($("editTxAmount").value),
            feeRate,
            $("editTxCategory").value || t.category,
          );
          if (detailCurrent() && !transactionSplitDraft) {
            markChanged();
            openTransactionSplit({ ...splitOptions, initial });
          }
        } catch (error) {
          if (detailCurrent()) showMsg(messageFor(error));
        } finally {
          preset.disabled = false;
        }
      };
    }
    $("viewMerchantTransactions").onclick = leave(() =>
      context.viewMerchant(name),
    );
    const linkAndRefresh = (action: () => Promise<unknown>) =>
      detail.refresh(
        action,
        requests.read,
        openTransactionDetail,
        context.refreshTransactionAfterEdit,
      );
    const reloadDetail = async (action: () => Promise<unknown>) => {
      try {
        await linkAndRefresh(action);
      } catch (error) {
        if (detailCurrent()) showMsg(messageFor(error));
      }
    };
    const relationship = (
      props: Parameters<typeof mountTransactionRelationship>[1],
    ) => {
      if (!detailCurrent()) return;
      const panel = $("moneyMovementPanel");
      panel.classList.remove("hidden");
      detail.own("relationship", () =>
        mountTransactionRelationship(panel, props),
      );
      panel.scrollIntoView({ block: "nearest" });
    };
    const transfer = () => relationship(requests.transfer(linkAndRefresh));
    const transferAction = $("linkTransactionTransfer");
    if (transferAction) {
      transferAction.hidden = locked || split || !!t.pending || !!t.hidden;
      transferAction.onclick = transfer;
    }
    const share = async () => {
      try {
        relationship(await requests.purchase(linkAndRefresh));
      } catch (error) {
        if (detailCurrent()) showMsg(messageFor(error));
      }
    };
    const more: SheetAction[] = [
      t.accountId && {
        label: "Account details",
        run: leave(() =>
          context.openEntity("account", t.account || "", t.accountId),
        ),
      },
      !split &&
        t.category && {
          label: "Category details",
          run: leave(() => context.openEntity("category", t.category)),
        },
      !partial && {
        label: "Create recurring payment",
        run: leave(() => {
          context.editBill({
            name,
            category: t.category,
            amount: Math.abs(t.amount),
            frequency: "monthly",
            person: t.person,
            nextDueDate: "",
            payFromAccountId: t.accountId || "",
          });
        }),
      },
      !locked &&
        (!split ||
          t.splits?.some(
            (part) => part.settlement && part.settlement.type !== "unallocated",
          )) && {
          label: split
            ? "Verify other household transfer record"
            : "Transfer between my accounts",
          run: transfer,
        },
      t.transferLinkId && {
        label: "Remove transfer link",
        run: () => reloadDetail(requests.unlink),
      },
      !locked &&
        t.amount < 0 &&
        !t.isTransfer && { label: "Track a shared purchase", run: share },
      (t.amount > 0 || t.sharedClaimId || t.repaymentOriginal) && {
        label: "Manage repayments",
        run: leave(context.openRepayments),
      },
      {
        label: "Copy transaction ID",
        run: async () => {
          try {
            await navigator.clipboard.writeText(t.id);
            showMsg("Transaction ID copied.");
          } catch {
            showMsg(`Transaction ID: ${t.id}`);
          }
        },
      },
      t.hidden &&
        !partial && {
          label: "Include in totals",
          run: () => reloadDetail(() => requests.change({ hidden: false })),
        },
      !locked && {
        label: "Delete transaction",
        danger: true,
        run: () => {
          $("txDeleteConfirm").classList.remove("hidden");
          $("keepTransaction").focus();
        },
      },
    ].filter((entry): entry is SheetAction => Boolean(entry));
    detail.own("actions", () =>
      mountTransactionSheetActions($("transactionSheetActions"), {
        flagged,
        partial,
        actions: more,
        onClose: leave(() => {}),
        onReview: () => {
          if (confirmDiscard())
            reloadDetail(() =>
              requests.change({ reviewRequired: !flagged, reviewed: flagged }),
            );
        },
      }),
    );

    $("createTransactionRule").onclick = leave(() =>
      context.editRule({
        name,
        merchantHint: name,
        match: t.alreadySeparated
          ? { merchantName: t.merchant || name }
          : { merchant: t.originalStatement || t.merchant || name },
        set: { category: t.category },
      }),
    );
    $("keepTransaction").onclick = () =>
      $("txDeleteConfirm").classList.add("hidden");
    $("confirmDeleteTransaction").onclick = async () => {
      const button = $("confirmDeleteTransaction");
      button.disabled = true;
      try {
        await requests.remove();
        if (detailCurrent()) {
          closeTransactionDetail();
          await context.refreshTransactionAfterEdit();
        }
      } catch (error) {
        if (detailCurrent()) {
          showMsg(messageFor(error));
          button.disabled = false;
        }
      }
    };
    if ($("drawerContributionHost"))
      detail.own("contribution", () =>
        mountTransactionContribution(
          $("drawerContributionHost"),
          requests.contribution(context.refreshTransactionAfterEdit),
        ),
      );
    if (!partial)
      detail.own("attachments", () =>
        mountTransactionAttachments(
          $("drawerAttachmentHost"),
          requests.attachments,
        ),
      );
    if (split && !locked)
      openTransactionSplit({ ...splitOptions, scroll: false });
    void Promise.all([
      catalogRequest,
      context.read<{ items: { id: string; name: string }[] }>("/api/buckets"),
      context.read<{ total: number }>(
        `/api/transactions?merchant=${encodeURIComponent(name)}&limit=1`,
      ),
      context.read<{
        items: {
          name: string;
          type: string;
          archived?: boolean;
          owners?: string[];
          person?: string;
        }[];
      }>("/api/accounts"),
    ])
      .then(([categories, goals, merchant, accounts]) => {
        if (!detailCurrent()) return;
        context.setCatalog(categories.categories);
        updateEditor({
          categories: categories.categories,
          goals: goals.items.map((g) => ({ value: g.id, label: g.name })),
          accounts: accounts.items
            .filter((a) => !a.archived)
            .map((a) => ({
              value: a.name,
              label: a.name,
              detail: [a.type, a.owners?.join(" & ") || a.person]
                .filter(Boolean)
                .join(" · "),
            })),
        });
        transactionSplitDraft?.updateCategories?.(categories.categories);
        $("viewMerchantTransactions").textContent =
          "View " +
          merchant.total +
          " transaction" +
          (merchant.total === 1 ? "" : "s");
      })
      .catch((e) => {
        if (detailCurrent()) showMsg(messageFor(e));
      });
  }

  async function previewTransactionChexy(
    t: RecordDetails,
    detailCurrent: () => boolean,
    total: number,
    rate: number,
    category: string,
  ) {
    if (!detailCurrent())
      throw Error("Open the current transaction to edit its split.");
    const { splits } = await context.read<{ splits: SplitPart[] }>(
      `/api/transactions/${encodeURIComponent(t.id)}/chexy-split-preview?` +
        new URLSearchParams({
          amount: String(total),
          rate: String(rate),
          category,
        }),
    );
    if (!detailCurrent()) throw Error("The transaction changed.");
    return splits;
  }

  function openTransactionSplit({
    t,
    feePreset,
    detailCurrent,
    markChanged,
    onRemove,
    scroll = true,
    initial,
  }: {
    t: RecordDetails;
    feePreset: boolean;
    detailCurrent: () => boolean;
    markChanged: () => void;
    onRemove: () => void;
    scroll?: boolean;
    initial?: SplitPart[];
  }) {
    const host = $("inlineSplitPanel");
    if (
      transactionSplitDraft &&
      !transactionSplitDraft.removed &&
      !host.classList.contains("hidden")
    ) {
      if (scroll) host.scrollIntoView({ block: "nearest" });
      return;
    }
    host.classList.remove("hidden");
    const quickPreset =
      document.querySelector<HTMLElement>("[data-chexy-quick]");
    if (quickPreset) quickPreset.hidden = true;
    const amount = () => parseTransactionAmount($("editTxAmount").value);
    const editor = mountSplitEditor(
      host,
      {
        original: (t.splits ?? []).map((part) => ({
          ...part,
          person: part.person ?? "",
        })),
        initial,
        category: $("editTxCategory").value || t.category,
        person: t.person || "",
        categories: context.catalog(),
        owners: context.owners(),
        feePreset,
        date: t.date,
        revision: t.splitRevision,
        loadTags: async () =>
          (await context.read<{ tags: string[] }>("/api/transaction-tags"))
            .tags,
        loadSettlements: () =>
          context.read<SettlementOptions>(
            "/api/transactions/" +
              encodeURIComponent(t.id) +
              "/settlement-options",
          ),
        markChanged,
        suggestedRate: t.chexyFeePercent ?? (feePreset ? 1.75 : undefined),
        preview: (total, rate, category) =>
          previewTransactionChexy(t, detailCurrent, total, rate, category),
        discard: () => {
          state.unmount();
          transactionSplitDraft = null;
          host.classList.add("hidden");
          if (quickPreset) quickPreset.hidden = false;
          $("inlineSplitShortcut").focus();
        },
        remove: () => {
          state.unmount();
          transactionSplitDraft = {
            removed: true,
            read: () => [],
            revision: editor.revision,
          };
          onRemove();
          host.textContent = "Split will be removed when you save.";
        },
      },
      amount(),
    );
    const input = $("editTxAmount");
    const recalculate = () => editor.render(amount());
    input.addEventListener("input", recalculate);
    const state = {
      removed: false,
      read: () => editor.read(amount()),
      revision: editor.revision,
      updateCategories: (next: Catalog) =>
        editor.updateCategories(next, amount()),
      unmount: () => {
        input.removeEventListener("input", recalculate);
        editor.unmount();
      },
    };
    transactionSplitDraft = state;
    if (scroll) host.scrollIntoView({ block: "nearest" });
  }
  return {
    open: openTransactionDetail,
    close: closeTransactionDetail,
    isOpen: transactionDetail.isOpen,
  };
}
