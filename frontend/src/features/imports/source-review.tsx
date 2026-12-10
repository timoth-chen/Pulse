import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";

type Props = {
  eligible: number;
  sources: { url: string; title: string }[];
  screenshot?: { url: string; verified: boolean; verify: () => Promise<void> };
  status: (refresh: boolean) => Promise<{ configured: boolean }>;
  review: (merchantLookup: boolean) => Promise<void>;
};

function SourceReview({
  eligible,
  sources,
  screenshot,
  status,
  review,
  mode,
}: Props & { mode: boolean }) {
  const [configured, setConfigured] = useState<boolean>();
  const [consent, setConsent] = useState(false);
  const [merchantLookup, setMerchantLookup] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(false);
  useEffect(() => {
    if (!mode) return;
    let current = true;
    status(retry)
      .then((result) => {
        if (current) setConfigured(result.configured);
      })
      .catch((cause: unknown) => {
        if (current) {
          setConfigured(false);
          setError(
            cause instanceof Error
              ? cause.message
              : "Could not check connected AI availability.",
          );
        }
      });
    return () => {
      current = false;
    };
  }, [mode, retry, status]);

  async function run(action: () => Promise<void>) {
    setError("");
    setBusy(true);
    try {
      await action();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not update the draft.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="tw:grid tw:gap-3 tw:py-3">
      {screenshot && (
        <section
          aria-label="Verify screenshot extraction"
          className="tw:grid tw:gap-2"
        >
          <img
            className="tw:max-w-full tw:rounded-lg"
            src={screenshot.url}
            alt="Original transaction screenshot"
          />
          <label className="tw:flex tw:items-start tw:gap-2">
            <input
              type="checkbox"
              checked={screenshot.verified}
              disabled={screenshot.verified || busy}
              onChange={() => {
                void run(screenshot.verify);
              }}
            />
            I checked the included dates, signs and amounts against the source
            image
          </label>
        </section>
      )}
      <section
        aria-label="Connected AI cleanup"
        hidden={!mode}
        className="tw:grid tw:gap-2"
      >
        <h4 className="tw:text-sm tw:font-semibold">Connected AI cleanup</h4>
        <p className="tw:text-sm tw:text-subtle">
          Review eligible unrecognized rows. Suggestions require approval and
          cannot change dates, amounts or accounts.
        </p>
        {configured === false && (
          <p role="status">
            Connected AI is unavailable. Export and import a JSON review to use
            the manual workflow.
          </p>
        )}
        {configured === undefined && (
          <p role="status">Checking connected AI availability…</p>
        )}
        {!eligible && (
          <p role="status">There are no eligible rows in this draft.</p>
        )}
        <label className="tw:flex tw:items-start tw:gap-2">
          <input
            type="checkbox"
            checked={consent}
            disabled={!configured || busy}
            onChange={(event) => setConsent(event.currentTarget.checked)}
          />
          Send eligible names, statement text, dates, amounts and labels to
          OpenAI
        </label>
        <label className="tw:flex tw:items-start tw:gap-2">
          <input
            type="checkbox"
            checked={merchantLookup}
            disabled={!configured || busy}
            onChange={(event) => setMerchantLookup(event.currentTarget.checked)}
          />
          Look up unfamiliar merchant names online
        </label>
        <p className="tw:text-sm tw:text-subtle">
          Review up to 10 rows with merchant lookup or up to 50 without. Lookup
          receives merchant names.
        </p>
        <Button
          type="button"
          className="tw:justify-self-start"
          disabled={!consent || !configured || !eligible || busy}
          onClick={() => {
            void run(() => review(merchantLookup));
          }}
        >
          {busy ? "Reviewing…" : "Review unrecognized rows"}
        </Button>
      </section>
      {!!sources.length && (
        <ul
          aria-label="Merchant lookup sources"
          className="tw:flex tw:flex-wrap tw:gap-x-4 tw:gap-y-1"
        >
          {sources
            .filter(({ url }) => /^https?:\/\//.test(url))
            .map(({ url, title }) => (
              <li key={url}>
                <a href={url} target="_blank" rel="noopener noreferrer">
                  {title}
                </a>
              </li>
            ))}
        </ul>
      )}
      {error && (
        <p role="alert">
          {error}{" "}
          {mode && !configured && (
            <Button
              type="button"
              variant="link"
              onClick={() => {
                setError("");
                setRetry((previous) => !previous);
              }}
            >
              Retry
            </Button>
          )}
        </p>
      )}
    </div>
  );
}

export function mountSourceReview(host: HTMLElement, props: Props) {
  const root = createRoot(host);
  return {
    render(active: boolean) {
      root.render(<SourceReview {...props} mode={active} />);
    },
    unmount() {
      root.unmount();
    },
  };
}
