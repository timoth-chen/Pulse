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
    color: `color-mix(in srgb, ${colour} ${readableText ? 33 : 65}%, var(--dash-ink))`,
    backgroundColor: `color-mix(in srgb, ${colour} 23%, var(--dash-panel))`,
  };
}
