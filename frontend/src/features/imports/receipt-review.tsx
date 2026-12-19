import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { dateText, money } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";

type Props = {
  file: File;
  transaction: {
    displayName?: string;
    merchant: string;
    date: string;
    amount: number;
    account?: string;
    person?: string;
  };
  save: () => Promise<void>;
  close: () => void;
};

function ReceiptReview({ file, transaction, save, close }: Props) {
  const [url, setUrl] = useState("");
  const [open, setOpen] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  async function attach() {
    setSaving(true);
    setError("");
    try {
      await save();
      setOpen(false);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The attachment could not be saved.",
      );
      setSaving(false);
    }
  }
  const pdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  return (
    <Dialog
      open={open}
      onOpenChange={(next, details) => {
        if (saving) details.cancel();
        else setOpen(next);
      }}
      onOpenChangeComplete={(next) => {
        if (!next) close();
      }}
    >
      <DialogContent>
        <div className="tw:min-w-0 tw:pr-8">
          <DialogTitle>Review attachment</DialogTitle>
          <DialogDescription className="tw:wrap-anywhere">
            {transaction.displayName || transaction.merchant} ·{" "}
            {dateText(transaction.date)} · {money(transaction.amount)}
          </DialogDescription>
          <p className="tw:text-sm tw:text-subtle tw:wrap-anywhere">
            {[transaction.account, transaction.person, file.name]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        {url &&
          (pdf ? (
            <iframe
              title="Receipt preview"
              src={url}
              className="tw:h-[52dvh] tw:w-full tw:rounded-md tw:border tw:border-line"
            />
          ) : (
            <img
              alt="Receipt preview"
              src={url}
              className="tw:max-h-[52dvh] tw:w-full tw:object-contain"
            />
          ))}
        <div className="tw:grid tw:gap-2">
          {error && (
            <p role="alert" className="tw:text-negative">
              {error}
            </p>
          )}
          <div className="tw:flex tw:flex-wrap tw:justify-end tw:gap-2">
            <Button
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button onClick={() => void attach()} disabled={saving}>
              Attach to this transaction
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function openReceiptReview(props: Omit<Props, "close">) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  function close() {
    if (!host.isConnected) return;
    root.unmount();
    host.remove();
  }
  root.render(<ReceiptReview {...props} close={close} />);
  return close;
}
