import { Checkbox as BaseCheckbox } from "@base-ui/react/checkbox";
import { Check, Minus } from "lucide-react";
import type { ComponentProps } from "react";

export function Checkbox(
  props: Omit<
    ComponentProps<typeof BaseCheckbox.Root>,
    "className" | "children"
  >,
) {
  return (
    <BaseCheckbox.Root
      {...props}
      className="tw:inline-grid tw:size-5 tw:shrink-0 tw:place-items-center tw:rounded-sm tw:border tw:border-control tw:bg-panel tw:align-middle tw:focus-visible:ring-2 tw:focus-visible:ring-focus tw:data-checked:border-primary tw:data-checked:bg-primary tw:data-checked:text-primary-foreground tw:data-indeterminate:border-primary tw:data-indeterminate:bg-primary tw:data-indeterminate:text-primary-foreground tw:data-disabled:opacity-50"
    >
      <BaseCheckbox.Indicator>
        {props.indeterminate ? (
          <Minus size={14} aria-hidden />
        ) : (
          <Check size={14} aria-hidden />
        )}
      </BaseCheckbox.Indicator>
    </BaseCheckbox.Root>
  );
}
