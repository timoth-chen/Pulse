import { Toast } from "@base-ui/react/toast";
import { Check, X } from "lucide-react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";

function Notices() {
  const { toasts } = Toast.useToastManager();
  return (
    <Toast.Portal>
      <Toast.Viewport className="pulse-dashboard-ui tw:fixed tw:bottom-[max(1rem,env(safe-area-inset-bottom))] tw:right-4 tw:z-200 tw:max-w-[calc(100vw-2rem)]">
        {toasts.map((toast) => (
          <Toast.Root
            key={toast.id}
            toast={toast}
            className="tw:w-96 tw:max-w-full tw:rounded-lg tw:border tw:border-line tw:bg-panel tw:p-3 tw:shadow-lg"
          >
            <Toast.Content className="tw:flex tw:items-start tw:gap-2">
              <Check
                aria-hidden
                className="tw:mt-1 tw:size-4 tw:shrink-0 tw:text-positive"
              />
              <div className="tw:min-w-0 tw:flex-1">
                <Toast.Title className="tw:text-sm tw:font-semibold" />
                <Toast.Description className="tw:text-xs tw:wrap-anywhere tw:text-subtle" />
                <Toast.Action
                  render={<Button variant="ghost" size="compact" />}
                />
              </div>
              <Toast.Close
                aria-hidden={false}
                render={
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Dismiss rule suggestion"
                  />
                }
              >
                <X aria-hidden />
              </Toast.Close>
            </Toast.Content>
          </Toast.Root>
        ))}
      </Toast.Viewport>
    </Toast.Portal>
  );
}

export function mountRuleNotice(element: HTMLElement) {
  const manager = Toast.createToastManager();
  const root = createRoot(element);
  flushSync(() =>
    root.render(
      <Toast.Provider toastManager={manager} limit={1}>
        <Notices />
      </Toast.Provider>,
    ),
  );
  return {
    show(title: string, description: string, create: () => void) {
      manager.add({
        id: "transaction-rule",
        title,
        description,
        timeout: 10000,
        actionProps: {
          children: "Create rule",
          onClick: () => {
            manager.close("transaction-rule");
            create();
          },
        },
      });
    },
    close: () => manager.close("transaction-rule"),
  };
}
