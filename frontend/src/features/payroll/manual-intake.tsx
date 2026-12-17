import { type FormEvent, useId, useState } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";

type Props = {
  prepare: (text: string) => Promise<() => void>;
  close: () => void;
};

function Intake({ prepare, close }: Props) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(true);
  const [review, setReview] = useState<() => void>();
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = String(
      new FormData(event.currentTarget).get("statement") || "",
    );
    setBusy(true);
    setError("");
    try {
      const next = await prepare(text);
      setReview(() => next);
      setOpen(false);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "The statement could not be prepared.",
      );
      setBusy(false);
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(value, event) => {
        if (busy) event.cancel();
        else setOpen(value);
      }}
      onOpenChangeComplete={(value) => {
        if (!value) {
          close();
          review?.();
        }
      }}
    >
      <DialogContent>
        <div className="tw:pr-8">
          <DialogTitle>Add pay statement</DialogTitle>
          <DialogDescription>
            Paste text to identify fields locally, or leave it blank to enter
            the amounts yourself.
          </DialogDescription>
        </div>
        <form
          className="pulse-financial-form tw:min-h-0 tw:overflow-y-auto"
          onSubmit={(event) => void submit(event)}
        >
          <div className="pulse-financial-field">
            <label htmlFor={id}>Pay-stub text</label>
            <textarea
              name="statement"
              id={id}
              rows={8}
              maxLength={200000}
              disabled={busy}
            />
          </div>
          {error && (
            <p role="alert" className="tw:text-negative">
              {error}
            </p>
          )}
          <div className="tw:flex tw:flex-wrap tw:justify-end tw:gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Preparing…" : "Review fields"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
export function openManualPayroll(props: Omit<Props, "close">) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const close = () => {
    if (!host.isConnected) return;
    root.unmount();
    host.remove();
  };
  root.render(<Intake {...props} close={close} />);
  return close;
}
