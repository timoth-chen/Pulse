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
  | "card-charge"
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

export function categoryPaint(colour: string) {
  return {
    color: `oklch(from ${colour} var(--category-ink-lightness) clamp(0, calc(c * var(--category-ink-chroma)), 0.19) h)`,
    backgroundColor: `oklch(from ${colour} calc(var(--category-surface-lightness) + clamp(-0.055, calc((l - 0.55) * 0.3), 0.055)) clamp(0, calc(c * var(--category-surface-chroma)), 0.19) h)`,
  };
}

export function categoryBar(colour: string) {
  return `oklch(from ${colour} var(--category-bar-lightness) clamp(0, calc(c * 1.1), 0.24) h)`;
}
