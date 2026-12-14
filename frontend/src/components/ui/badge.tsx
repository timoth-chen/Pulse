import { cva, type VariantProps } from "class-variance-authority";
import type { ReactNode } from "react";

const badge = cva(
  "tw:inline-flex tw:max-w-full tw:items-center tw:gap-1 tw:rounded-full tw:px-2 tw:py-0.5 tw:text-xs tw:leading-4 tw:font-medium",
  {
    variants: {
      tone: {
        success: "tw:bg-positive/10 tw:text-positive",
        warning:
          "tw:bg-[color-mix(in_srgb,var(--dash-warning)_10%,var(--dash-panel))] tw:text-(--dash-warning)",
        danger: "tw:bg-negative/10 tw:text-negative",
        active: "tw:bg-primary/10 tw:text-primary",
        neutral: "tw:bg-quiet tw:text-subtle",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

export function Badge({
  tone,
  children,
}: {
  children: ReactNode;
} & VariantProps<typeof badge>) {
  return (
    <span className={badge({ tone })} data-tone={tone ?? "neutral"}>
      {children}
    </span>
  );
}
