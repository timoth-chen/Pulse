const sections = new Set([
  "receipts",
  "retail-orders",
  "rules",
  "categories",
  "shared",
  "transfers",
]);

function isTransactionPath(path: string) {
  const [, id] = /^\/transactions\/([^/]+)$/.exec(path) ?? [];
  return !!id && !sections.has(id);
}

export function connectTransactionNavigation(
  content: HTMLElement,
  restoring: () => boolean,
) {
  let returnPath = "/transactions";
  content.addEventListener("close", () => {
    if (!restoring() && isTransactionPath(location.pathname))
      history.replaceState({}, "", returnPath);
  });
  return (id: string, alreadyOpen: boolean) => {
    if (!alreadyOpen)
      returnPath = isTransactionPath(location.pathname)
        ? "/transactions"
        : location.pathname + location.search;
    const path = `/transactions/${encodeURIComponent(id)}`;
    if (!restoring() && location.pathname !== path)
      history.pushState({}, "", path);
  };
}
