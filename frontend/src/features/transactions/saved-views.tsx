import { useEffect, useState } from "react";
import { Button } from "../../components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "../../components/ui/dialog";

type View = { id: string; name: string; filters: Record<string, string> };
export type SavedViewActions = {
  list: () => Promise<View[]>;
  save: (name: string) => Promise<View[]>;
  remove: (id: string) => Promise<View[]>;
  apply: (filters: View["filters"]) => void;
};

export function SavedViews({
  actions,
  close,
}: {
  actions: SavedViewActions;
  close: () => void;
}) {
  const [views, setViews] = useState<View[]>();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    actions
      .list()
      .then((items) => {
        if (current) setViews(items);
      })
      .catch((cause: unknown) => {
        if (current)
          setError(
            cause instanceof Error
              ? cause.message
              : "Could not load saved views.",
          );
      });
    return () => {
      current = false;
    };
  }, [actions]);

  async function change(write: () => Promise<View[]>) {
    setError("");
    setBusy(true);
    try {
      setViews(await write());
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not update saved views.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent>
        <DialogTitle>Saved transaction views</DialogTitle>
        <div className="tw:grid tw:min-h-0 tw:gap-4 tw:overflow-auto">
          {!views && !error && <p role="status">Loading saved views…</p>}
          {views?.length === 0 && <p>You have no saved views.</p>}
          {!!views?.length && (
            <ul className="tw:grid tw:gap-1">
              {views.map((view) => (
                <li
                  key={view.id}
                  className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2"
                >
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => {
                      actions.apply(view.filters);
                      close();
                    }}
                  >
                    {view.name}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={busy}
                    aria-label={`Delete saved view ${view.name}`}
                    onClick={() => {
                      void change(() => actions.remove(view.id));
                    }}
                  >
                    Delete
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {error && <p role="alert">{error}</p>}
          {!views && error && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                void change(actions.list);
              }}
            >
              Retry
            </Button>
          )}
        </div>
        <form
          className="tw:flex tw:flex-wrap tw:items-end tw:gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!busy && name.trim())
              void change(async () => {
                const items = await actions.save(name.trim());
                setName("");
                return items;
              });
          }}
        >
          <label className="tw:min-w-0 tw:flex-1">
            View name
            <input
              className="pulse-field"
              maxLength={80}
              required
              value={name}
              onChange={(event) => setName(event.currentTarget.value)}
            />
          </label>
          <Button type="submit" disabled={busy || !name.trim()}>
            Save current view
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
