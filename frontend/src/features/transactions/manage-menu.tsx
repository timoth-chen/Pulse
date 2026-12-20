import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";
import { Menu, MenuPopup, menuItemClass } from "../../components/ui/menu";

export function mountManage(element: HTMLElement) {
  const root = createRoot(element);
  return (active: string, select: (tab: string) => void) =>
    root.render(
      <Menu.Root>
        <Menu.Trigger
          render={
            <Button
              variant="ghost"
              aria-label="Manage transactions"
              className="tw:h-full tw:rounded-none tw:p-0 tw:text-sm tw:font-semibold"
            />
          }
        >
          {active === "shared"
            ? "Money owed"
            : active === "transfers"
              ? "Transfers"
              : active === "receipt"
                ? "Receipts"
                : active === "retail"
                  ? "Retail orders"
                  : "Manage"}
        </Menu.Trigger>
        <MenuPopup>
          <Menu.Item
            className={menuItemClass}
            onClick={() => select("transfers")}
          >
            Account transfers
          </Menu.Item>
          <Menu.Item className={menuItemClass} onClick={() => select("shared")}>
            Money owed
          </Menu.Item>
          <Menu.Item
            className={menuItemClass}
            onClick={() => select("receipt")}
          >
            Receipts
          </Menu.Item>
          <Menu.Item className={menuItemClass} onClick={() => select("retail")}>
            Retail orders
          </Menu.Item>
        </MenuPopup>
      </Menu.Root>,
    );
}
