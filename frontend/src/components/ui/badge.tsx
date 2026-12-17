import { cva, type VariantProps } from "class-variance-authority";
import type { CSSProperties, ReactNode } from "react";

const badge = cva("tw:inline-flex tw:min-w-0 tw:max-w-full tw:items-center", {
  variants: {
    appearance: {
      status:
        "tw:gap-1.5 tw:rounded-full tw:px-2 tw:py-0.5 tw:text-xs tw:leading-4 tw:font-medium",
      category:
        "tw:min-h-8 tw:gap-2 tw:rounded-full tw:px-3 tw:py-1 tw:text-sm tw:leading-5 tw:font-medium",
    },
    tone: {
      success: "tw:bg-positive/15 tw:text-positive",
      warning:
        "tw:bg-[color-mix(in_srgb,var(--dash-warning)_17%,var(--dash-panel))] tw:text-(--dash-warning)",
      danger: "tw:bg-negative/16 tw:text-negative",
      active: "tw:bg-primary/15 tw:text-primary",
      review: "tw:bg-(--review-surface) tw:text-(--review-ink)",
      due: "tw:bg-(--due-surface) tw:text-(--due-ink)",
      upcoming: "tw:bg-(--upcoming-surface) tw:text-(--upcoming-ink)",
      neutral: "tw:bg-quiet tw:text-subtle",
    },
  },
  defaultVariants: { tone: "neutral", appearance: "status" },
});

export function Badge({
  tone,
  appearance,
  style,
  children,
}: {
  children: ReactNode;
  style?: CSSProperties;
} & VariantProps<typeof badge>) {
  return (
    <span
      className={badge({ tone, appearance })}
      data-slot="badge"
      data-tone={tone ?? "neutral"}
      style={style}
    >
      {children}
    </span>
  );
}
