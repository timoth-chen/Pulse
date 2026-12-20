import type { openRuleEditor } from "./rule-editor";
import type { mountRuleNotice } from "./rule-notice";
import type { openRulePreview } from "./rule-preview";

type Rule = Parameters<typeof openRuleEditor>[0];
type EditorCommands = Parameters<typeof openRuleEditor>[1];
type PreviewCommands = Parameters<typeof openRulePreview>[0];
type RuleOptions = Awaited<ReturnType<EditorCommands["options"]>>;
type PreviewResult = Awaited<ReturnType<PreviewCommands["preview"]>>;
type Notice = ReturnType<typeof mountRuleNotice>;
type Scope = { profile: string; owner: string; version: number };
type Read = <T>(url: string) => Promise<T>;
type Write = <T>(url: string, payload?: unknown) => Promise<T>;
const fields = [
  "displayName",
  "merchant",
  "category",
  "person",
  "tags",
  "notes",
];

export function createRuleLifecycle({
  scope,
  ledgerActive,
  rulesActive,
  status,
  read,
  post,
  put,
  refreshRules,
  refreshLedger,
  refreshDashboard,
}: {
  scope: () => Scope | undefined;
  ledgerActive: () => boolean;
  rulesActive: () => boolean;
  status: HTMLElement;
  read: Read;
  post: Write;
  put: Write;
  refreshRules: () => Promise<unknown>;
  refreshLedger: () => Promise<unknown>;
  refreshDashboard: () => Promise<unknown>;
}) {
  let notice: Notice | undefined;
  let editorClose: (() => void) | undefined;
  let previewClose: (() => void) | undefined;
  let noticeRevision = 0;
  let editorRevision = 0;
  let previewRevision = 0;

  function matches(context: Scope) {
    const latest = scope();
    return (
      latest?.profile === context.profile && latest.version === context.version
    );
  }
  function report(reason: unknown) {
    status.textContent =
      reason instanceof Error
        ? reason.message
        : "The transaction rule could not open.";
  }
  function closePreview() {
    previewRevision++;
    previewClose?.();
    previewClose = undefined;
  }
  function clear() {
    noticeRevision++;
    editorRevision++;
    notice?.close();
    editorClose?.();
    editorClose = undefined;
    closePreview();
  }
  async function suggest(
    before: Record<string, unknown>,
    changes: Record<string, unknown>,
  ) {
    const context = scope();
    if (!context) return;
    const changed = Object.fromEntries(
      Object.entries(changes)
        .filter(
          ([key, value]) =>
            fields.includes(key) &&
            value !==
              (key === "displayName"
                ? before.displayName || before.merchant
                : before[key]) &&
            (typeof value === "string" || value == null),
        )
        .map(([key, value]) => [key, value == null ? "" : String(value)]),
    );
    if (!Object.keys(changed).length) return;
    const revision = ++noticeRevision;
    const current = () =>
      revision === noticeRevision && matches(context) && ledgerActive();
    try {
      const { mountRuleNotice } = await import("./rule-notice");
      if (!current()) return;
      if (!notice) {
        const host = document.createElement("div");
        document.body.append(host);
        notice = mountRuleNotice(host);
      }
      const name = String(before.displayName || before.merchant || "");
      notice.show(
        changed.category ? "Category updated" : "Transaction updated",
        changed.category ? `${name} → ${changed.category}` : name,
        () => {
          if (!current()) return;
          const set = Object.fromEntries(
            Object.entries(changed).map(([key, value]) => [
              key === "displayName" ? "merchant" : key,
              value,
            ]),
          );
          const match: NonNullable<Rule["match"]> = before.originalStatement
            ? { merchant: String(before.originalStatement) }
            : { merchantName: String(before.merchant || "") };
          if (before.account) match.account = String(before.account);
          if (before.person) match.person = String(before.person);
          void edit({ name: `Update ${name}`, match, set });
        },
      );
    } catch (reason) {
      if (current()) report(reason);
    }
  }
  async function edit(rule: Rule = {}) {
    const context = scope();
    if (!context) return;
    const revision = ++editorRevision;
    const current = () => revision === editorRevision && matches(context);
    const query = `?scopeOwner=${encodeURIComponent(context.owner)}`;
    function check() {
      if (!current())
        throw Error("The owner view changed. Open the rule again.");
    }
    try {
      const { openRuleEditor } = await import("./rule-editor");
      if (!current()) return;
      editorClose?.();
      editorClose = openRuleEditor(rule, {
        async options() {
          check();
          const options = await read<RuleOptions>("/api/transaction-options");
          check();
          return options;
        },
        async preview(draft) {
          check();
          const result = await post<PreviewResult>(
            `/api/transaction-rules/preview-draft${query}`,
            draft,
          );
          check();
          return result;
        },
        async save(draft) {
          check();
          const { rule: saved } = await (rule.id
            ? put<{ rule: { id: string } }>(
                `/api/transaction-rules/${encodeURIComponent(rule.id)}`,
                draft,
              )
            : post<{ rule: { id: string } }>("/api/transaction-rules", draft));
          if (!current()) return;
          if (rulesActive()) await refreshRules();
          if (current()) void preview(saved.id, true);
        },
      });
    } catch (reason) {
      if (current()) report(reason);
    }
  }
  async function preview(id: string, saved = false) {
    closePreview();
    const context = scope();
    if (!context) return;
    const revision = previewRevision;
    const current = () => previewRevision === revision && matches(context);
    const path = `/api/transaction-rules/${encodeURIComponent(id)}`;
    const query = `?scopeOwner=${encodeURIComponent(context.owner)}`;
    function check() {
      if (!current())
        throw Error("The owner view changed. Preview the rule again.");
    }
    try {
      const { openRulePreview } = await import("./rule-preview");
      if (!current()) return;
      previewClose = openRulePreview({
        saved,
        queryKey: [
          "transaction-rule-preview",
          context.profile,
          context.owner,
          id,
        ],
        async preview() {
          check();
          const result = await post<
            Awaited<
              ReturnType<Parameters<typeof openRulePreview>[0]["preview"]>
            >
          >(`${path}/preview${query}`);
          check();
          return result;
        },
        async apply(ids) {
          check();
          const { updated } = await post<{ updated: number }>(
            `${path}/apply${query}`,
            { ids },
          );
          if (current()) {
            await refreshLedger();
            void refreshDashboard();
          }
          return updated;
        },
      });
    } catch (reason) {
      if (current()) report(reason);
    }
  }
  return { suggest, edit, preview, clear, closePreview };
}
