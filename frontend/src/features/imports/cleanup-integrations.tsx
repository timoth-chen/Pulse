import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { mountChatgptReview } from "./chatgpt-review";
import { mountSourceReview } from "./source-review";
import { type CleanupChoice, counts } from "./stage-flow.mjs";

type BaseStage = NonNullable<Parameters<typeof counts>[0]>;
type Stage = Omit<BaseStage, "rows" | "cleanupBatch"> & {
  id: string;
  cleanupBatch?: {
    rowIds?: string[];
    responseLoaded?: boolean;
    responseCount?: number;
  };
  aiReview?: { sources?: { url: string; title: string }[] };
  rows: (Omit<BaseStage["rows"][number], "proposals"> & {
    proposals: {
      source?: string;
      status: string;
      changes: Record<string, unknown>;
    }[];
  })[];
};
type Transport = {
  read: <T>(path: string) => Promise<T>;
  send: <T>(path: string, body: Record<string, unknown>) => Promise<T>;
  current: () => boolean;
  connectedStage: () => boolean;
  rememberBatch: (batch: Stage["cleanupBatch"]) => void;
  replace: (stage: Stage) => void;
  redirect: (stage: Stage) => boolean;
  message: (text: string) => void;
};
type ChatOptions = Parameters<typeof mountChatgptReview>[1];
type Destination = Awaited<ReturnType<ChatOptions["destination"]>>;
const jump = (selector: string) =>
  document
    .querySelector(selector)
    ?.scrollIntoView({ block: "start", behavior: "smooth" });

export function mountCleanupIntegrations(
  container: HTMLElement,
  draft: Stage,
  actions: Transport,
) {
  const endpoint = `/api/transaction-imports/${encodeURIComponent(draft.id)}`;
  const ensure = () => {
    if (!actions.current())
      throw Error("The import view changed. Reopen this draft to continue.");
  };
  async function read<T>(path: string) {
    ensure();
    const result = await actions.read<T>(path);
    ensure();
    return result;
  }
  async function send<T>(path: string, body: Record<string, unknown>) {
    ensure();
    const result = await actions.send<T>(path, body);
    ensure();
    return result;
  }
  const source = document.createElement("div");
  const chat = document.createElement("details");
  chat.className = "chatgpt-import-review";
  const merchant = document.createElement("details");
  merchant.className = "merchant-rules-review";
  container.append(source, merchant, chat);
  const rules = draft.rows.filter((row) =>
    row.proposals.some(
      (change) => change.status === "accepted" && change.changes.merchant,
    ),
  );
  const merchantRoot = createRoot(merchant);
  flushSync(() =>
    merchantRoot.render(
      <>
        <summary>Merchant rules</summary>
        <p>
          Accepted merchant-name changes become merchant-only rules when this
          import is submitted. The original statement is retained.
        </p>
        <ul className="tw:m-0 tw:list-none tw:divide-y tw:divide-line tw:p-0">
          {rules.map((row) => (
            <li key={row.id} className="tw:py-2 tw:wrap-anywhere">
              {row.transaction.merchant}
            </li>
          ))}
        </ul>
      </>,
    ),
  );
  const batchIds = new Set(draft.cleanupBatch?.rowIds || []);
  const completed = draft.rows.filter((row) => batchIds.has(row.id));
  const priorProposals = completed.flatMap((row) =>
    row.proposals.filter(
      (proposal) => proposal.source !== "merchant-normalization",
    ),
  );
  const eligible = counts(draft).eligible;
  const removeChat = mountChatgptReview(chat, {
    id: draft.id,
    ready: !!draft.cleanupBatch,
    loaded: !!draft.cleanupBatch?.responseLoaded || priorProposals.length > 0,
    batchSize: batchIds.size,
    eligible,
    remaining: counts({
      rows: draft.rows.filter((row) => !batchIds.has(row.id)),
    }).eligible,
    count: draft.cleanupBatch?.responseCount ?? priorProposals.length,
    pending: completed.reduce(
      (total, row) =>
        total +
        row.proposals.filter((proposal) => proposal.status === "pending")
          .length,
      0,
    ),
    previous: draft.rows.some((row) => row.cleanupReviewed),
    async prompt(format) {
      const result = await read<{
        prompt: string;
        batchCount: number;
        batch: Stage["cleanupBatch"];
      }>(`${endpoint}/chatgpt-prompt?format=${format}`);
      actions.rememberBatch(result.batch);
      return result;
    },
    preview: (text) => send(`${endpoint}/cleanup-response/preview`, { text }),
    async destination(text) {
      return (
        await send<{ destination: Destination }>(
          "/api/cleanup-response/destination",
          { text },
        )
      ).destination;
    },
    async openDestination(destination, text) {
      const { stage } = await read<{ stage: Stage }>(
        `/api/transaction-imports/${encodeURIComponent(destination.id)}`,
      );
      if (actions.redirect(stage)) {
        document
          .querySelector(".chatgpt-import-review [data-chat-response]")
          ?.dispatchEvent(
            new CustomEvent("pulse-response-paste", { detail: { text } }),
          );
      }
    },
    async apply(text, replace) {
      const { stage, count } = await send<{ stage: Stage; count: number }>(
        `${endpoint}/cleanup-response`,
        { text, replace },
      );
      actions.replace(stage);
      actions.message(
        `${count} ChatGPT suggestion${count === 1 ? "" : "s"} loaded. Review the before-and-after comparison.`,
      );
      jump(
        count
          ? ".existing-update-actions"
          : ".chatgpt-import-review [data-chat-loaded-step]",
      );
    },
    async finish() {
      const { stage } = await send<{ stage: Stage }>(
        `${endpoint}/cleanup-batch/complete`,
        {},
      );
      actions.replace(stage);
      jump(".cleanup-progress");
      const remaining = counts(stage).eligible;
      const status = document.querySelector(
        ".chatgpt-import-review [data-chat-status]",
      );
      if (status)
        status.textContent = remaining
          ? `Batch complete. ${remaining} transactions remain.`
          : "Cleanup complete. Continue to Review.";
    },
    viewChanges: () => jump("#pendingProposals"),
  });
  const sourceView = mountSourceReview(source, {
    eligible,
    sources: draft.aiReview?.sources || [],
    status: () => read("/api/import-ai/status"),
    async review(webLookup) {
      if (!actions.connectedStage())
        throw Error("Open Edit & cleanup to review this draft.");
      const { stage, sent } = await send<{ stage: Stage; sent: number }>(
        `${endpoint}/ai-cleanup`,
        { consent: true, webLookup },
      );
      actions.replace(stage);
      actions.message(
        `${sent} unrecognized rows reviewed. Accept or reject suggestions below.`,
      );
    },
    screenshot:
      draft.format === "screenshot"
        ? {
            url: `${endpoint}/source-image`,
            verified: !!draft.imageVerified,
            async verify() {
              const { stage } = await send<{ stage: Stage }>(
                `${endpoint}/verify`,
                { verified: true },
              );
              actions.replace(stage);
            },
          }
        : undefined,
  });
  return {
    render(editing: boolean, method: CleanupChoice) {
      container.classList.toggle("hidden", !editing);
      const showChat = editing && method === "chat";
      chat.classList.toggle("hidden", !showChat);
      chat.open = showChat;
      merchant.classList.toggle("hidden", !editing || !rules.length);
      sourceView.render(editing && method === "api");
    },
    unmount() {
      sourceView.unmount();
      removeChat();
      merchantRoot.unmount();
    },
  };
}
