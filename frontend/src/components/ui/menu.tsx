import { Menu as BaseMenu } from "@base-ui/react/menu";
import type { ComponentProps } from "react";

export const Menu = BaseMenu;

export function MenuPopup({
  children,
  container,
  ...props
}: ComponentProps<typeof BaseMenu.Popup> & {
  container?: ComponentProps<typeof BaseMenu.Portal>["container"];
}) {
  return (
    <BaseMenu.Portal container={container}>
      <BaseMenu.Positioner align="end" sideOffset={6} className="tw:z-[150]">
        <BaseMenu.Popup
          className="pulse-dashboard-ui tw:w-max tw:min-w-44 tw:max-w-[calc(100vw-24px)] tw:rounded-lg tw:border tw:border-line tw:bg-panel tw:p-1 tw:shadow-xl"
          {...props}
        >
          {children}
        </BaseMenu.Popup>
      </BaseMenu.Positioner>
    </BaseMenu.Portal>
  );
}

export const menuItemClass =
  "tw:flex tw:min-h-(--control-height) tw:cursor-default tw:items-center tw:gap-2 tw:rounded-md tw:px-3 tw:text-sm tw:wrap-anywhere tw:data-highlighted:bg-quiet tw:data-highlighted:text-ink tw:[&_svg]:size-4 tw:[&_svg]:shrink-0";
