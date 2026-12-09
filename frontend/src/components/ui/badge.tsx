import type { ReactNode } from "react";

export function Badge({
  tone,
  children,
}: {
  tone: "success" | "warning" | "danger";
  children: ReactNode;
}) {
  return (
    <span className="pulse-badge" data-tone={tone}>
      {children}
    </span>
  );
}
