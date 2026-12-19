import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { dateText, money } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";

type Candidate = {
  id: string;
  merchant: string;
  account: string;
  date: string;
  amount: number;
};
type Props = {
  payDate: string;
  net: number;
  linked?: string;
  load: () => Promise<Candidate[]>;
  save: (id: string) => Promise<void>;
  close: () => void;
};

function DepositMatch({ payDate, net, linked, load, save, close }: Props) {
  const [matches, setMatches] = useState<Candidate[]>();
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [pending, setPending] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const writing = useRef(false);
  useEffect(() => {
    let current = true;
    if (attempt) setMatches(undefined);
    setLoadError("");
    void load()
      .then((options) => {
        if (current) setMatches(options);
      })
      .catch((error: unknown) => {
        if (current)
          setLoadError(
            error instanceof Error
              ? error.message
              : "Could not load matching deposits.",
          );
      });
    return () => {
      current = false;
    };
  }, [attempt, load]);
  async function select(id: string) {
    if (writing.current) return;
    writing.current = true;
    setPending(true);
    setSaveError("");
    try {
      await save(id);
      close();
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : "The deposit could not be linked.",
      );
    } finally {
      writing.current = false;
      setPending(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !writing.current) close();
      }}
    >
      <DialogContent>
        <div>
          <DialogTitle>Match the bank deposit</DialogTitle>
          <DialogDescription>
            Link an existing income deposit of {money(net)} within five days of{" "}
            {dateText(payDate)}.
          </DialogDescription>
        </div>
        <div className="tw:min-h-0 tw:overflow-y-auto">
          {loadError ? (
            <p role="alert">
              {loadError}{" "}
              <Button
                variant="link"
                size="compact"
                onClick={() => setAttempt(attempt + 1)}
              >
                Retry
              </Button>
            </p>
          ) : !matches ? (
            <p role="status">Finding matching deposits…</p>
          ) : matches.length ? (
            <ul className="tw:m-0 tw:list-none tw:divide-y tw:divide-line tw:p-0">
              {matches.map((item) => (
                <li key={item.id}>
                  <Button
                    type="button"
                    variant="ghost"
                    className="tw:h-auto! tw:w-full tw:justify-between tw:whitespace-normal tw:py-2! tw:text-start"
                    disabled={pending || item.id === linked}
                    onClick={() => void select(item.id)}
                  >
                    <span className="tw:min-w-0 tw:wrap-anywhere">
                      {item.merchant} · {dateText(item.date)}
                      <small className="tw:block tw:text-subtle">
                        {item.account}
                        {item.id === linked && " · Linked"}
                      </small>
                    </span>
                    <strong className="tw:shrink-0 tw:tabular-nums">
                      {money(item.amount)}
                    </strong>
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="tw:text-sm tw:text-subtle">
              No matching imported deposits.
            </p>
          )}
          {saveError && (
            <p role="alert" className="tw:text-negative">
              {saveError}
            </p>
          )}
        </div>
        {linked && (
          <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2">
            <a
              className="pulse-context-link"
              href={`/transactions/${encodeURIComponent(linked)}`}
            >
              View linked transaction
            </a>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => void select("")}
            >
              Remove deposit link
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function mountPayrollDepositMatch(props: Omit<Props, "close">) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const close = () => {
    if (!host.isConnected) return;
    root.unmount();
    host.remove();
  };
  root.render(<DepositMatch {...props} close={close} />);
  return close;
}
