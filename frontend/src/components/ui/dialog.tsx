import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { Button } from "./button";

export const Dialog = DialogPrimitive.Root;
export const DialogClose = DialogPrimitive.Close;
export const DialogTitle = DialogPrimitive.Title;
export const DialogDescription = DialogPrimitive.Description;

export function DialogContent({
  children,
  ...props
}: DialogPrimitive.Popup.Props) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Backdrop className="tw:fixed tw:inset-0 tw:z-100 tw:bg-black/45" />
      <DialogPrimitive.Popup
        {...props}
        data-slot="dialog-content"
        className="pulse-dashboard-ui tw:fixed tw:inset-x-0 tw:top-1/2 tw:z-101 tw:mx-auto tw:grid tw:max-h-[86dvh] tw:w-[calc(100%-2rem)] tw:max-w-2xl tw:-translate-y-1/2 tw:grid-rows-[auto_minmax(0,1fr)_auto] tw:gap-4 tw:rounded-xl tw:border tw:border-line tw:bg-panel tw:p-4 tw:text-ink tw:shadow-xl tw:outline-none tw:sm:p-6"
      >
        {children}
        <DialogPrimitive.Close
          render={
            <Button
              variant="ghost"
              size="icon"
              className="tw:absolute tw:top-3 tw:right-3"
            />
          }
          aria-label="Close"
        >
          <X />
        </DialogPrimitive.Close>
      </DialogPrimitive.Popup>
    </DialogPrimitive.Portal>
  );
}
