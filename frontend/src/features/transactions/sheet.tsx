import { Dialog } from "@base-ui/react/dialog";
import { Ellipsis, Flag, X } from "lucide-react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";
import { Menu, MenuPopup, menuItemClass } from "../../components/ui/menu";

export function mountTransactionSheetActions(
  host: HTMLElement,
  {
    flagged,
    partial,
    onReview,
    onClose,
    actions,
  }: {
    flagged: boolean;
    partial: boolean;
    onReview: () => void;
    onClose: () => void;
    actions: { label: string; run: () => void; danger?: boolean }[];
  },
) {
  const root = createRoot(host);
  const reviewLabel = flagged ? "Resolve review flag" : "Flag for review";
  root.render(
    <div className="pulse-dashboard-ui tw:flex tw:justify-end tw:gap-1">
      <Button
        variant="ghost"
        size="icon"
        aria-label={reviewLabel}
        title={reviewLabel}
        aria-pressed={flagged}
        disabled={partial}
        onClick={onReview}
      >
        <Flag aria-hidden fill={flagged ? "currentColor" : "none"} />
      </Button>
      <Menu.Root>
        <Menu.Trigger
          render={<Button variant="ghost" size="icon" />}
          aria-label="More transaction actions"
          title="More transaction actions"
        >
          <Ellipsis aria-hidden />
        </Menu.Trigger>
        <MenuPopup container={host.closest<HTMLElement>('[role="dialog"]')}>
          {actions.map(({ label, run, danger }) => (
            <Menu.Item
              key={label}
              className={`${menuItemClass}${danger ? " tw:text-danger" : ""}`}
              onClick={run}
            >
              {label}
            </Menu.Item>
          ))}
        </MenuPopup>
      </Menu.Root>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Close transaction"
        title="Close transaction"
        onClick={onClose}
      >
        <X aria-hidden />
      </Button>
    </div>,
  );
  return () => root.unmount();
}

export function mountTransactionSheet(content: HTMLElement) {
  const mount = document.createElement("div");
  content.before(mount);
  const root = createRoot(mount);
  let open = false;
  let allowDismiss = () => true;

  function placeContent(slot: HTMLDivElement | null) {
    if (!slot) return;
    slot.append(content);
    return () => mount.after(content);
  }

  function render() {
    flushSync(() =>
      root.render(
        <Dialog.Root
          open={open}
          onOpenChange={(next) => {
            if (!next && allowDismiss()) close();
          }}
        >
          <Dialog.Portal>
            <Dialog.Backdrop className="pulse-dashboard-ui tw:fixed tw:inset-0 tw:z-100 tw:bg-black/45" />
            <Dialog.Popup className="pulse-dashboard-ui tw:fixed tw:inset-y-0 tw:end-0 tw:z-101 tw:flex tw:w-full tw:max-w-xl tw:flex-col tw:border-s tw:border-line tw:bg-panel tw:p-4 tw:text-ink tw:shadow-xl tw:outline-none tw:sm:p-6">
              <Dialog.Title className="tw:sr-only">
                Transaction details
              </Dialog.Title>
              <div
                ref={placeContent}
                className="tw:flex tw:min-h-0 tw:flex-1 tw:flex-col"
              />
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>,
      ),
    );
  }

  function close() {
    if (!open) return;
    open = false;
    content.hidden = true;
    content.removeAttribute("open");
    render();
    content.dispatchEvent(new Event("close"));
  }

  return {
    show(confirmDismiss: () => boolean) {
      allowDismiss = confirmDismiss;
      if (open) return;
      open = true;
      content.hidden = false;
      content.setAttribute("open", "");
      render();
    },
    close,
  };
}
