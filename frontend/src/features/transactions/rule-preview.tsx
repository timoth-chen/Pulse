import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { dateText } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";

type Preview = {
  matched: number;
  total: number;
  rows: {
    id: string;
    merchant: string;
    date: string;
    before: Record<string, unknown>;
    after: Record<string, unknown>;
  }[];
};

type PreviewActions = {
  saved: boolean;
  queryKey: string[];
  preview: () => Promise<Preview>;
  apply: (ids: string[]) => Promise<number>;
};

const labels: Record<string, string> = {
  merchant: "Display name",
  person: "Owner",
  category: "Category",
  goalId: "Goal",
  reviewed: "Reviewed",
  hidden: "Hidden from totals",
  notes: "Notes",
  tags: "Tags",
  splits: "Split",
};

function fieldValue(value: unknown) {
  if (value == null || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

function RulePreview({
  saved,
  queryKey,
  preview,
  apply,
  close,
}: PreviewActions & { close: () => void }) {
  const query = useQuery({
    queryKey,
    queryFn: preview,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const result = query.data;
  const [applying, setApplying] = useState(false);
  const [updated, setUpdated] = useState<number>();
  const [writeError, setWriteError] = useState("");
  const error = writeError || query.error?.message;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !applying) close();
      }}
    >
      <DialogContent>
        <div className="tw:pr-10">
          <DialogTitle className="tw:text-lg tw:font-semibold">
            {saved ? "Rule saved" : "Preview existing transactions"}
          </DialogTitle>
          <DialogDescription className="tw:text-subtle">
            {saved
              ? "This rule is saved for future imports. You can also apply it to the previewed records."
              : "Review the proposed updates in this owner view before applying the rule."}
          </DialogDescription>
        </div>
        <div className="tw:min-h-0 tw:overflow-y-auto tw:pr-1">
          {updated !== undefined ? (
            <p role="status">
              {updated} {updated === 1 ? "transaction" : "transactions"}{" "}
              updated.
            </p>
          ) : result ? (
            <>
              <p role="status">
                {result.matched
                  ? `${result.matched} matched · ${result.total} would change · ${result.matched - result.total} already up to date`
                  : "No transactions match these conditions."}
              </p>
              {result.rows.length > 0 && (
                <>
                  <ul className="tw:divide-y tw:divide-line">
                    {result.rows.slice(0, 50).map((row) => (
                      <li key={row.id} className="tw:py-2">
                        <h3 className="tw:font-semibold">
                          {row.merchant} · {dateText(row.date)}
                        </h3>
                        {Object.entries(row.after).map(([key, value]) => (
                          <p key={key} className="tw:break-words">
                            {labels[key] || key} {fieldValue(row.before[key])} →{" "}
                            <strong>{fieldValue(value)}</strong>
                          </p>
                        ))}
                      </li>
                    ))}
                  </ul>
                  <p className="tw:text-sm tw:text-subtle">
                    Showing up to 50 examples. Split purchases and linked money
                    movements are skipped.
                  </p>
                  {result.total > result.rows.length && (
                    <p className="tw:text-sm tw:text-subtle">
                      This confirmation applies to the first{" "}
                      {result.rows.length} matches. Preview again for remaining
                      records.
                    </p>
                  )}
                </>
              )}
            </>
          ) : (
            !error && <p role="status">Finding matching transactions…</p>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
        <div className="tw:flex tw:flex-wrap tw:justify-end tw:gap-2">
          <Button
            type="button"
            variant="ghost"
            disabled={applying}
            onClick={close}
          >
            {saved && result?.total && updated === undefined
              ? "Future imports only"
              : "Done"}
          </Button>
          {!result && error && (
            <Button
              type="button"
              onClick={() => {
                void query.refetch();
              }}
            >
              Retry preview
            </Button>
          )}
          {!!result?.rows.length && updated === undefined && (
            <Button
              type="button"
              disabled={applying}
              onClick={async () => {
                setApplying(true);
                setWriteError("");
                try {
                  setUpdated(await apply(result.rows.map(({ id }) => id)));
                } catch (failure) {
                  setWriteError(
                    failure instanceof Error
                      ? failure.message
                      : "The rule could not be applied.",
                  );
                } finally {
                  setApplying(false);
                }
              }}
            >
              {applying
                ? "Applying…"
                : `Apply to ${result.rows.length} existing ${result.rows.length === 1 ? "transaction" : "transactions"}`}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function openRulePreview(actions: PreviewActions) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const client = new QueryClient();
  const trigger = document.activeElement;
  function close(restoreFocus: boolean) {
    if (!host.isConnected) return;
    root.unmount();
    client.clear();
    host.remove();
    if (restoreFocus && trigger instanceof HTMLElement && trigger.isConnected)
      trigger.focus();
  }
  root.render(
    <QueryClientProvider client={client}>
      <RulePreview {...actions} close={() => close(true)} />
    </QueryClientProvider>,
  );
  return () => close(false);
}
