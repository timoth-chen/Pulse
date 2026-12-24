import { CloudOff, ServerOff } from "lucide-react";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";

export type ConnectionProblem = "offline" | "network" | "server";

const descriptions = {
  offline: {
    title: "You’re offline",
    detail:
      "Reconnect to load your finances. Pulse will check the connection when you’re back online.",
  },
  network: {
    title: "Can’t reach Pulse",
    detail: "Check your connection and try again to resume where you left off.",
  },
  server: {
    title: "Pulse couldn’t load",
    detail:
      "The server responded but couldn’t complete the request. Try again.",
  },
};

export function mountConnectionStatus(host: HTMLElement, retry: () => void) {
  const root = createRoot(host);
  return (problem?: ConnectionProblem, busy = false) => {
    const restoreFocus = !problem && host.contains(document.activeElement);
    const description = problem && descriptions[problem];
    const Icon = problem === "offline" ? CloudOff : ServerOff;
    root.render(
      description ? (
        <div className="tw:my-3 tw:flex tw:flex-wrap tw:items-center tw:gap-3 tw:rounded-xl tw:border tw:border-control tw:bg-panel tw:p-4 tw:text-ink">
          <Icon
            aria-hidden="true"
            className="tw:size-5 tw:shrink-0 tw:text-subtle"
          />
          <div role="status" className="tw:min-w-0 tw:flex-1 tw:basis-52">
            <p className="tw:m-0 tw:font-semibold">{description.title}</p>
            <p className="tw:m-0 tw:text-sm tw:text-subtle">
              {busy ? "Checking the connection…" : description.detail}
            </p>
          </div>
          <Button variant="outline" aria-disabled={busy} onClick={retry}>
            Retry
          </Button>
        </div>
      ) : null,
    );
    if (restoreFocus) {
      const selector = document.body.classList.contains("signed-in")
        ? "#shellTitle h1"
        : "#authView h2";
      const heading = document.querySelector<HTMLElement>(selector);
      if (heading) {
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      }
    }
  };
}
