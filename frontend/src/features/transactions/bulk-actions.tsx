import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";

import { TagPicker } from "./tag-picker";

type Changes = {
  category?: string;
  person?: string;
  addTags?: string[];
  hidden?: boolean;
};
type Actions = {
  loadTags: () => Promise<string[]>;
  clear: () => void;
  review: (ids: string[]) => Promise<void>;
  edit: (ids: string[], changes: Changes) => Promise<void>;
};

function BulkActions({ ids, actions }: { ids: string[]; actions: Actions }) {
  const [tags, setTags] = useState<string[]>([]);
  const [choices, setChoices] = useState<string[]>();
  const [tagError, setTagError] = useState("");
  function loadTags() {
    setTagError("");
    void actions
      .loadTags()
      .then(setChoices)
      .catch(() => setTagError("Could not load tags."));
  }
  const [pending, setPending] = useState(false);
  const [dialog, setDialog] = useState<"review" | "edit" | null>(null);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const count = ids.length;
  const countLabel = `${count} ${count === 1 ? "transaction" : "transactions"}`;
  if (!count) return null;
  return (
    <div className="pulse-dashboard-ui tw:flex tw:flex-wrap tw:items-center tw:gap-x-2.5 tw:gap-y-1.5">
      <span role="status">{count} selected</span>
      <DialogPrimitive.Root
        open={dialog !== null}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
      >
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setError("");
            setDialog("review");
          }}
        >
          Mark reviewed
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setError("");
            setConfirm(false);
            setTags([]);
            loadTags();
            setDialog("edit");
          }}
        >
          Edit selected
        </Button>
        <DialogContent>
          <div>
            <DialogTitle>
              {dialog === "review"
                ? "Mark reviewed"
                : "Edit selected transactions"}
            </DialogTitle>
            <DialogDescription>{countLabel} selected.</DialogDescription>
          </div>
          <form
            className="pulse-financial-form"
            onSubmit={async (event) => {
              event.preventDefault();
              if (pending) return;
              const data = new FormData(event.currentTarget);
              const changes: Changes = {};
              if (tags.length) changes.addTags = tags;
              for (const key of ["category", "person"] as const) {
                const value = String(data.get(key) ?? "").trim();
                if (value) changes[key] = value;
              }
              const visibility = data.get("visibility");
              if (visibility) changes.hidden = visibility === "exclude";
              if (dialog === "edit" && !Object.keys(changes).length) {
                setError("Choose at least one change.");
                return;
              }
              setError("");
              setPending(true);
              try {
                if (dialog === "review") await actions.review(ids);
                else await actions.edit(ids, changes);
                setDialog(null);
              } catch (cause) {
                setError(
                  cause instanceof Error
                    ? cause.message
                    : "The selected transactions could not be updated.",
                );
              } finally {
                setPending(false);
              }
            }}
          >
            {dialog === "edit" && (
              <>
                <label>
                  Category
                  <input
                    name="category"
                    placeholder="Keep current"
                    disabled={pending}
                  />
                </label>
                <label>
                  Owner
                  <input
                    name="person"
                    placeholder="Keep current"
                    disabled={pending}
                  />
                </label>
                <TagPicker
                  values={tags}
                  choices={choices}
                  error={tagError}
                  retry={loadTags}
                  disabled={pending}
                  onChange={setTags}
                />
                <label>
                  Reports
                  <select name="visibility" disabled={pending}>
                    <option value="">Keep visibility</option>
                    <option value="exclude">Exclude from reports</option>
                    <option value="include">Include in reports</option>
                  </select>
                </label>
                <label className="tw:flex tw:items-center tw:gap-2">
                  <input
                    type="checkbox"
                    checked={confirm}
                    onChange={(event) =>
                      setConfirm(event.currentTarget.checked)
                    }
                  />
                  Apply these changes to all {countLabel}
                </label>
              </>
            )}
            {error && <p role="alert">{error}</p>}
            <div className="tw:mt-3 tw:mb-1.5 tw:flex tw:flex-wrap tw:justify-end tw:gap-1.5">
              <DialogClose render={<Button type="button" variant="ghost" />}>
                Cancel
              </DialogClose>
              <Button
                type="submit"
                disabled={pending || (dialog === "edit" && !confirm)}
              >
                {dialog === "review" ? "Mark reviewed" : "Apply changes"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </DialogPrimitive.Root>
      <Button type="button" variant="ghost" onClick={actions.clear}>
        Clear selection
      </Button>
    </div>
  );
}

export function mountTransactionBulk(element: HTMLElement, actions: Actions) {
  const root = createRoot(element);
  return {
    render(ids: string[]) {
      // A selection change closes the confirmation and discards its draft.
      root.render(
        <BulkActions key={JSON.stringify(ids)} ids={ids} actions={actions} />,
      );
    },
    clear() {
      flushSync(() => root.render(null));
    },
  };
}
