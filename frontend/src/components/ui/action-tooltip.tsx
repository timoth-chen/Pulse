import { Tooltip } from "@base-ui/react/tooltip";
import type { ReactElement } from "react";

export function ActionTooltip({
  label,
  children,
}: {
  label: string;
  children: ReactElement;
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={6} className="tw:z-[160]">
          <Tooltip.Popup className="pulse-dashboard-ui tw:rounded-md tw:border tw:border-line tw:bg-panel tw:px-2 tw:py-1 tw:text-xs tw:text-ink tw:shadow-md">
            {label}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
