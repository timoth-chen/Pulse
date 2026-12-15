import { connectTransactionNavigation } from "./navigation";
import { mountTransactionSheet } from "./sheet";

export function connectTransactionDetail(
  content: HTMLElement,
  scopeVersion: () => number,
  restoring: () => boolean,
) {
  const recordPath = connectTransactionNavigation(content, restoring);
  const sheet = mountTransactionSheet(content);
  const cleanup = new Map<string, () => void>();
  let revision = 0;
  let open = false;

  function release() {
    revision++;
    for (const dispose of Array.from(cleanup.values()).reverse()) dispose();
    cleanup.clear();
  }

  content.addEventListener("close", () => {
    open = false;
    release();
  });

  return {
    isOpen: () => open,
    close() {
      if (open) sheet.close();
      else release();
    },
    begin(id: string) {
      release();
      const scope = scopeVersion();
      const request = revision;
      const selected = () => request === revision && scope === scopeVersion();
      const current = () => open && selected();
      return {
        current,
        show(confirmDismiss: () => boolean) {
          if (!selected()) return;
          recordPath(id, open);
          open = true;
          sheet.show(confirmDismiss);
        },
        own(key: string, mount: () => () => void) {
          if (!selected()) return;
          cleanup.get(key)?.();
          cleanup.set(key, mount());
        },
        async refresh<T>(
          write: () => Promise<unknown>,
          read: () => Promise<T>,
          update: (record: T) => Promise<void>,
          refreshWorkspace: () => Promise<unknown>,
        ) {
          if (!current())
            throw new Error("The transaction view changed. Open it again.");
          await write();
          if (!current()) return;
          const record = await read();
          if (!current()) return;
          await update(record);
          if (scope === scopeVersion()) await refreshWorkspace();
        },
      };
    },
  };
}
