export type FinancialColour =
  | "income"
  | "expense"
  | "refund"
  | "savings"
  | "investment"
  | "yield"
  | "realized"
  | "unrealized"
  | "transfer"
  | "household"
  | "external"
  | "card"
  | "contribution"
  | "warning"
  | "missing"
  | "recorded";

export function financialColour(concept: FinancialColour) {
  return `var(--finance-${concept})`;
}

export function identityTint(colour: string, readableText = false) {
  return {
    color: `oklch(from ${colour} var(--identity-ink-lightness) clamp(0, calc(c * 1.25), 0.16) h)`,
    backgroundColor: `oklch(from ${colour} var(--identity-tint-lightness) clamp(0, calc(c * ${readableText ? 0.48 : 0.6}), 0.085) h)`,
  };
}
