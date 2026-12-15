import { cva, type VariantProps } from "class-variance-authority";
import type { CSSProperties, ReactNode } from "react";

const badge = cva(
  "tw:inline-flex tw:min-w-0 tw:max-w-full tw:items-center tw:gap-1.5 tw:rounded-full tw:px-2 tw:py-0.5",
  {
    variants: {
      appearance: {
        status: "tw:text-xs tw:leading-4 tw:font-medium",
        category: "tw:text-sm tw:leading-5 tw:font-medium",
      },
      tone: {
        success: "tw:bg-positive/15 tw:text-positive",
        warning:
          "tw:bg-[color-mix(in_srgb,var(--dash-warning)_17%,var(--dash-panel))] tw:text-(--dash-warning)",
        danger: "tw:bg-negative/16 tw:text-negative",
        active: "tw:bg-primary/15 tw:text-primary",
        neutral: "tw:bg-quiet tw:text-subtle",
      },
    },
    defaultVariants: { tone: "neutral", appearance: "status" },
  },
);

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
