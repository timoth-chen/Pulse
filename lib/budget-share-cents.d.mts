export function allocate(
  amount: number,
  shares?: Record<string, number>,
  fallback?: string,
): { person: string; amount: number }[];
