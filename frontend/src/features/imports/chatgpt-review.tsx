import { type ChangeEvent, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";

type Destination = {
  id: string;
  filename: string;
  status: string;
  hasBatch: boolean;
};
type Options = {
  id: string;
  ready: boolean;
  loaded: boolean;
  eligible: number;
  remaining: number;
  batchSize: number;
  count: number;
  pending: number;
  previous: boolean;
  prompt: (
    format: "csv" | "json",
  ) => Promise<{ prompt: string; batchCount: number }>;
  preview: (text: string) => Promise<{ format: string; count: number }>;
  destination: (text: string) => Promise<Destination>;
  openDestination: (destination: Destination, text: string) => Promise<void>;
  apply: (text: string, replace: boolean) => Promise<void>;
  finish: () => Promise<void>;
  viewChanges: () => void;
};
const defaultValidation = "Paste a response or choose a CSV or JSON file.";
const suggestionCount = (count: number) =>
  `${count} suggestion${count === 1 ? "" : "s"}`;

function ChatgptReview({ options }: { options: Options }) {
  const [format, setFormat] = useState<"csv" | "json">("csv");
  const [prompt, setPrompt] = useState("");
  const [showPrompt, setShowPrompt] = useState(false);
  const [ready, setReady] = useState(options.ready);
  const [copyStatus, setCopyStatus] = useState("");
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [replacement, setReplacement] = useState(false);
  const [validation, setValidation] = useState(defaultValidation);
  const [status, setStatus] = useState("");
  const [checked, setChecked] = useState<{ text: string; count: number }>();
  const [target, setTarget] = useState<Destination>();
  const input = useRef<HTMLTextAreaElement>(null);
  const promptField = useRef<HTMLTextAreaElement>(null);
  const request = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pastePending = useRef(false);
  const currentText = useRef("");
  const applyPending = useRef(false);
  const showInput =
    (!options.loaded || replacement) && (options.eligible > 0 || ready);
  const showResult = options.loaded && !replacement;

  async function apply(contents: string, replace: boolean, revision: number) {
    if (applyPending.current || request.current !== revision) return;
    applyPending.current = true;
    setBusy(true);
    setValidation(
      "Response validated. Loading the before-and-after comparison…",
    );
    try {
      await options.apply(contents, replace);
    } catch (error) {
      if (request.current === revision) setValidation((error as Error).message);
    } finally {
      applyPending.current = false;
      if (request.current === revision) setBusy(false);
    }
  }

  async function validate(
    contents: string,
    autoLoad: boolean,
    replace: boolean,
    revision: number,
  ) {
    const value = contents.trim();
    if (request.current !== revision || !value) return;
    setValidation("Checking response…");
    try {
      const result = await options.preview(value);
      if (request.current !== revision) return;
      setChecked({ text: value, count: result.count });
      setValidation(
        `Valid ${result.format} response · ${suggestionCount(result.count)} found.`,
      );
      if (autoLoad) await apply(value, replace, revision);
    } catch (error) {
      if (request.current !== revision) return;
      setValidation((error as Error).message);
      try {
        const destination = await options.destination(value);
        if (request.current !== revision) return;
        if (destination.id !== options.id && destination.status === "staged") {
          setTarget(destination);
          setValidation(
            `This response belongs to ${destination.filename}. Your current draft will be kept.`,
          );
        } else if (destination.id !== options.id) {
          setValidation(
            "This response belongs to a submitted import. Open Upload History to see its result.",
          );
        } else if (!destination.hasBatch) {
          setValidation(
            "This draft has no active ChatGPT batch. Open the matching draft or get a new prompt.",
          );
        }
      } catch {
        // The original validation message applies when no matching draft exists.
      }
    }
  }

  function changeText(
    value: string,
    autoLoad: boolean,
    replace = replacement,
    delay = 200,
  ) {
    clearTimeout(timer.current);
    currentText.current = value;
    const revision = ++request.current;
    setText(value);
    setTarget(undefined);
    setChecked(undefined);
    setValidation(value.trim() ? "Checking response…" : defaultValidation);
    if (value.trim())
      timer.current = setTimeout(
        () => void validate(value, autoLoad, replace, revision),
        delay,
      );
  }

  const bridge = useRef(changeText);
  useEffect(() => {
    bridge.current = changeText;
  });
  useEffect(() => {
    const box = input.current;
    function forward(event: Event) {
      if (
        !(event instanceof CustomEvent) ||
        typeof event.detail?.text !== "string"
      )
        return;
      if (options.loaded) {
        currentText.current = event.detail.text;
        setText(event.detail.text);
        setStatus(
          "This draft already has a response. Choose Use a different response to review the forwarded reply.",
        );
      } else {
        bridge.current(event.detail.text, true, false, 0);
      }
    }
    box?.addEventListener("pulse-response-paste", forward);
    return () => {
      box?.removeEventListener("pulse-response-paste", forward);
    };
  }, [options.loaded]);
  useEffect(
    () => () => {
      ++request.current;
      clearTimeout(timer.current);
    },
    [],
  );

  async function getPrompt(download: boolean) {
    setCopyStatus("Preparing prompt…");
    try {
      const result = await options.prompt(format);
      setPrompt(result.prompt);
      setReady(true);
      if (download) {
        const url = URL.createObjectURL(
          new Blob([result.prompt], { type: "text/plain" }),
        );
        const link = document.createElement("a");
        link.href = url;
        link.download = "pulse-chatgpt-cleanup.txt";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setCopyStatus(`Prompt downloaded · ${result.batchCount} rows`);
      } else {
        try {
          await navigator.clipboard.writeText(result.prompt);
          setCopyStatus(`Prompt copied · ${result.batchCount} rows`);
        } catch {
          setShowPrompt(true);
          setCopyStatus("Select and copy the prompt shown here.");
        }
      }
      if (currentText.current.trim()) changeText(currentText.current, false);
    } catch (error) {
      setCopyStatus((error as Error).message);
    }
  }

  async function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    const revision = ++request.current;
    clearTimeout(timer.current);
    setChecked(undefined);
    setFileName(file.name);
    if (file.size > 2_000_000) {
      setValidation("Choose a file up to 2 MB.");
      return;
    }
    try {
      const value = await file.text();
      if (request.current === revision) changeText(value, true, replacement, 0);
    } catch (error) {
      if (request.current === revision) setValidation((error as Error).message);
    }
  }

  async function finish() {
    setBusy(true);
    try {
      await options.finish();
    } catch (error) {
      setStatus((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <summary>Review with my ChatGPT</summary>
      <p className="tw:text-sm tw:text-subtle">
        Copy or download the prompt, then bring the response back to Pulse.
      </p>
      <section className="chat-review-step">
        <h4>Get the prompt</h4>
        <div hidden={showResult || !showInput} className="chat-prompt-actions">
          <label>
            Return format
            <select
              value={format}
              onChange={(event) =>
                setFormat(event.currentTarget.value === "json" ? "json" : "csv")
              }
            >
              <option value="csv">CSV file</option>
              <option value="json">JSON</option>
            </select>
          </label>
          <div className="toolbar-actions">
            <Button
              data-chat-copy
              type="button"
              variant="outline"
              onClick={() => void getPrompt(false)}
            >
              {options.previous ? "Copy next prompt" : "Copy prompt"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => void getPrompt(true)}
            >
              Download prompt
            </Button>
          </div>
        </div>
        <p role="status">
          {copyStatus ||
            (options.loaded
              ? `Prompt ready · ${options.batchSize} ${options.batchSize === 1 ? "row" : "rows"}`
              : showInput
                ? "Up to 50 eligible rows per prompt."
                : "No eligible rows remain.")}
        </p>
        <textarea
          ref={promptField}
          hidden={!showPrompt}
          value={prompt}
          readOnly
          rows={6}
          aria-label="ChatGPT cleanup prompt"
          onFocus={() => promptField.current?.select()}
        />
        <details>
          <summary>What is included?</summary>
          <p>
            Row IDs, dates, amounts, merchant names, original statements,
            categories and tags. The prompt limits changes to editable fields.
          </p>
        </details>
      </section>
      <section
        className="chat-review-step"
        hidden={!showInput}
        data-chat-input-step
      >
        <h4>Add ChatGPT’s response</h4>
        <p role="status">{validation}</p>
        {target && (
          <Button
            type="button"
            variant="outline"
            onClick={async () => {
              try {
                await options.openDestination(
                  target,
                  currentText.current.trim(),
                );
              } catch (error) {
                setValidation((error as Error).message);
              }
            }}
          >
            Open matching draft
          </Button>
        )}
        <label className="chat-response-label">
          Paste the complete CSV or JSON response
          <textarea
            ref={input}
            data-chat-response
            value={text}
            rows={6}
            disabled={busy}
            onPaste={() => {
              pastePending.current = true;
            }}
            onChange={(event) => {
              const pasted = pastePending.current;
              pastePending.current = false;
              changeText(event.currentTarget.value, pasted);
            }}
          />
        </label>
        <div className="chat-response-actions">
          <label>
            Choose response file
            <input
              type="file"
              accept=".csv,.json,text/csv,application/json"
              disabled={busy}
              onChange={chooseFile}
            />
          </label>
          <Button
            type="button"
            disabled={busy || !checked}
            onClick={() => {
              if (checked)
                void apply(checked.text, replacement, request.current);
            }}
          >
            {checked
              ? checked.count
                ? `Review ${suggestionCount(checked.count)}`
                : "Confirm no changes"
              : "Review suggestions"}
          </Button>
        </div>
        {fileName && <p>{fileName}</p>}
      </section>
      {showResult && (
        <section className="chat-review-step" data-chat-loaded-step>
          <h4>Review the result</h4>
          <p>
            {options.count
              ? `${suggestionCount(options.count)} loaded · ${options.pending} awaiting review`
              : "Response checked. No changes were suggested."}
          </p>
          <div className="chat-response-actions">
            {options.pending ? (
              <Button type="button" onClick={options.viewChanges}>
                View changes
              </Button>
            ) : (
              <Button
                type="button"
                disabled={busy}
                onClick={() => void finish()}
              >
                {options.remaining
                  ? `Complete batch · ${options.remaining} more to review`
                  : "Complete final batch"}
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setReplacement(true);
                setValidation(
                  "Paste a revised reply. Accepted values stay in the draft until you approve another change.",
                );
                if (currentText.current.trim())
                  changeText(currentText.current, true, true);
                else input.current?.focus();
              }}
            >
              Use a different response
            </Button>
          </div>
        </section>
      )}
      <p data-chat-status role="status">
        {status}
      </p>
      <details>
        <summary>Review saved transactions instead?</summary>
        <p>
          <a href="/pulse-chatgpt-transaction-review.txt" download>
            Download full-history review instructions
          </a>{" "}
          and use a fresh Pulse export.
        </p>
      </details>
    </>
  );
}

export function mountChatgptReview(host: HTMLDetailsElement, options: Options) {
  const root = createRoot(host);
  flushSync(() => {
    root.render(<ChatgptReview options={options} />);
  });
  return () => root.unmount();
}
