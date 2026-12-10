import { Paperclip } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";

type Attachment = { id: string; name: string };
type Props = {
  list: () => Promise<Attachment[]>;
  add: (file: File, data: string) => Promise<Attachment>;
  download: (id: string) => string;
};

function Attachments({ list, add, download }: Props) {
  const [selected, setSelected] = useState<File>();
  const [items, setItems] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let current = true;
    void list()
      .then((files) => {
        if (current)
          setItems((existing) => [
            ...files,
            ...existing.filter(
              (item) => !files.some(({ id }) => id === item.id),
            ),
          ]);
      })
      .catch((cause) => {
        if (current)
          setError(
            cause instanceof Error
              ? cause.message
              : "Could not load attachments",
          );
      });
    return () => {
      current = false;
    };
  }, [list]);

  return (
    <section aria-label="Attachments" className="tw:grid tw:gap-2 tw:py-3">
      <h3 className="tw:text-sm tw:font-medium">Attachments</h3>
      {!!items.length && (
        <ul className="tw:grid tw:gap-1">
          {items.map(({ id, name }) => (
            <li key={id}>
              <a className="tw:text-link tw:wrap-anywhere" href={download(id)}>
                {name}
              </a>
            </li>
          ))}
        </ul>
      )}
      <input
        type="file"
        ref={input}
        accept="image/jpeg,image/png,image/webp,application/pdf"
        aria-label="Choose receipt file"
        hidden
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (!file) return;
          setNotice("");
          setSelected(undefined);
          if (!file.size || file.size > 5 * 1024 * 1024) {
            setError("Choose a nonempty image or PDF up to 5 MB");
            return;
          }
          setError("");
          setSelected(file);
        }}
      />
      {selected ? (
        <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
          <span className="tw:min-w-0 tw:wrap-anywhere tw:text-sm">
            {selected.name}
          </span>
          <Button
            variant="outline"
            size="compact"
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                const encoded = await new Promise<string>((resolve, reject) => {
                  const reader = new FileReader();
                  reader.onload = () =>
                    resolve(String(reader.result).split(",", 2)[1] ?? "");
                  reader.onerror = () =>
                    reject(new Error("Could not read the selected file"));
                  reader.readAsDataURL(selected);
                });
                const saved = await add(selected, encoded);
                setItems((current) => [...current, saved]);
                setSelected(undefined);
                setNotice("Document attached");
              } catch (cause) {
                setError(
                  cause instanceof Error
                    ? cause.message
                    : "Could not attach the file",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Attaching…" : "Attach file"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="compact"
            disabled={busy}
            onClick={() => {
              setSelected(undefined);
              setError("");
            }}
          >
            Cancel
          </Button>
        </div>
      ) : (
        <Button
          variant="outline"
          size="compact"
          type="button"
          className="tw:justify-self-start"
          onClick={() => input.current?.click()}
        >
          <Paperclip aria-hidden />
          Add receipt or file
        </Button>
      )}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}

export function mountTransactionAttachments(host: HTMLElement, props: Props) {
  const root = createRoot(host);
  root.render(<Attachments {...props} />);
  return () => root.unmount();
}
