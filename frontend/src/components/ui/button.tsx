import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const twMerge = extendTailwindMerge({ prefix: "tw" });

export const buttonVariants = cva(
  "pulse-button tw:inline-flex tw:shrink-0 tw:items-center tw:justify-center tw:gap-2 tw:whitespace-nowrap tw:rounded-lg tw:border tw:border-transparent tw:px-3 tw:text-sm tw:font-medium tw:select-none tw:disabled:pointer-events-none tw:disabled:opacity-50 tw:[&_svg]:size-4 tw:[&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "tw:bg-primary tw:text-primary-foreground tw:hover:bg-primary/90",
        outline:
          "tw:border-control tw:bg-panel tw:text-ink tw:hover:bg-quiet tw:aria-expanded:bg-quiet",
        ghost:
          "tw:bg-transparent! tw:text-ink tw:hover:bg-quiet! tw:aria-expanded:bg-quiet!",
        link: "tw:text-link tw:hover:underline",
      },
      size: {
        default: "tw:h-control",
        compact:
          "tw:h-8 tw:px-2 tw:rounded-md tw:max-sm:h-touch tw:max-sm:px-1.5",
        icon: "tw:size-control tw:p-0 tw:max-sm:size-touch",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export function Button({
  className,
  variant,
  size,
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      data-variant={variant ?? "default"}
      className={twMerge(clsx(buttonVariants({ variant, size }), className))}
      {...props}
    />
  );
}
