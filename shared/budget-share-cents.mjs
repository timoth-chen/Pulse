export function allocate(amount, shares, fallback) {
  const entries = Object.entries(shares || {}).filter(([, share]) => share > 0);
  if (!entries.length) return [{ person: fallback || "", amount }];
  const cents = Math.round(amount * 100);
  const parts = entries.map(([person, share], index) => {
    const precise = (cents * share) / 100;
    const whole = Math.floor(precise);
    return { person, index, cents: whole, remainder: precise - whole };
  });
  let extra = cents - parts.reduce((sum, part) => sum + part.cents, 0);
  for (const part of [...parts].sort(
    (a, b) => b.remainder - a.remainder || a.index - b.index,
  )) {
    if (extra <= 0) break;
    part.cents++;
    extra--;
  }
  return parts.map(({ person, cents }) => ({ person, amount: cents / 100 }));
}
