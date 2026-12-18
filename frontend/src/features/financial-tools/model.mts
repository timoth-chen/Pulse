export const rates = {
  year: 2026,
  cppCap: 4230.45,
  cpp2Cap: 416,
  eiCap: 1123.07,
  ympe: 74600,
  yampe: 85000,
};
const round = (n: number) => Math.round(n * 100) / 100;
function number(v: unknown) {
  if (v === "" || v === null || !Number.isFinite(Number(v)) || Number(v) < 0)
    throw Error("Fill in nonnegative amounts.");
  return Number(v);
}
function brackets(income: number, limits: number[], rates: number[]) {
  let tax = 0,
    previous = 0;
  for (let i = 0; i < rates.length; i++) {
    tax +=
      Math.max(0, Math.min(income, limits[i] ?? Infinity) - previous) *
      rates[i];
    previous = limits[i] ?? Infinity;
  }
  return tax;
}
export function salary(grossInput: unknown, deductionInput: unknown = 0) {
  const gross = number(grossInput),
    deduction = number(deductionInput);
  if (deduction > gross) throw Error("Deductions cannot exceed salary.");
  const pension = Math.max(0, Math.min(gross, 74600) - 3500),
    base = pension * 0.0495,
    additional = pension * 0.01,
    cpp2 = Math.max(0, Math.min(gross, 85000) - 74600) * 0.04,
    cpp = base + additional,
    ei = Math.min(gross, 68900) * 0.0163,
    taxable = Math.max(0, gross - additional - cpp2 - deduction),
    bpa =
      16452 -
      1623 * Math.min(1, Math.max(0, (taxable - 181440) / (258482 - 181440)));
  const federal = Math.max(
      0,
      brackets(
        taxable,
        [58523, 117045, 181440, 258482],
        [0.14, 0.205, 0.26, 0.29, 0.33],
      ) -
        0.14 * (bpa + base + ei + Math.min(gross, 1501)),
    ),
    ontarioBasic = Math.max(
      0,
      brackets(
        taxable,
        [53891, 107785, 150000, 220000],
        [0.0505, 0.0915, 0.1116, 0.1216, 0.1316],
      ) -
        0.0505 * (12989 + base + ei),
    ),
    surtax =
      Math.max(0, ontarioBasic - 5818) * 0.2 +
      Math.max(0, ontarioBasic - 7446) * 0.36,
    beforeReduction = ontarioBasic + surtax,
    reduction = Math.min(beforeReduction, Math.max(0, 600 - beforeReduction));
  const health =
    taxable <= 20000
      ? 0
      : taxable <= 36000
        ? Math.min(300, (taxable - 20000) * 0.06)
        : taxable <= 48000
          ? Math.min(450, 300 + (taxable - 36000) * 0.06)
          : taxable <= 72000
            ? Math.min(600, 450 + (taxable - 48000) * 0.25)
            : taxable <= 200000
              ? Math.min(750, 600 + (taxable - 72000) * 0.25)
              : Math.min(900, 750 + (taxable - 200000) * 0.25);
  const ontario = Math.max(0, beforeReduction - reduction) + health,
    tax = federal + ontario;
  return Object.fromEntries(
    Object.entries({
      gross,
      taxable,
      federal,
      ontario,
      health,
      cpp,
      cpp2,
      ei,
      tax,
      net: gross - tax - cpp - cpp2 - ei,
    }).map(([k, v]) => [k, round(v)]),
  );
}
export function room(
  type: string,
  opening: unknown,
  contributed: unknown,
  withdrawn: unknown = 0,
  lifetimeBefore: unknown = 0,
  rrspTransfers: unknown = 0,
) {
  const start = number(opening),
    contributions = number(contributed),
    withdrawals = number(withdrawn),
    lifetime = number(lifetimeBefore),
    transfers = number(rrspTransfers);
  if (type === "tfsa")
    return {
      remaining: round(start - contributions),
      restoredNextYear: withdrawals,
      used: contributions,
      starting: start,
    };
  if (type !== "fhsa") throw Error("Choose TFSA or FHSA.");
  if (start > 16000 || lifetime > 40000)
    throw Error(
      "Check the FHSA opening room and lifetime contributions. This worksheet covers standard participation room only.",
    );
  const used = contributions + transfers;
  return {
    remaining: round(Math.min(start - used, 40000 - lifetime - used)),
    lifetimeRemaining: round(40000 - lifetime - used),
    used,
    starting: start,
  };
}
type Cap = "cpp" | "cpp2" | "ei";
type PayPoint = {
  date: string;
  cpp: number;
  cpp2: number;
  ei: number;
  total: number;
};
export function capTracker(input: Record<string, string>) {
  const frequency = number(input.frequency);
  if (![12, 26, 52].includes(frequency)) throw Error("Choose a pay frequency.");
  const gross = number(input.gross),
    earnings = number(input.earnings),
    paid = {
      cpp: number(input.cpp),
      cpp2: number(input.cpp2),
      ei: number(input.ei),
    },
    date = new Date(`${input.nextDate}T12:00:00Z`);
  if (
    !/^2026-\d{2}-\d{2}$/.test(input.nextDate) ||
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== input.nextDate
  )
    throw Error("Choose a valid 2026 next pay date.");
  const caps = { cpp: rates.cppCap, cpp2: rates.cpp2Cap, ei: rates.eiCap };
  const keys = Object.keys(caps) as Cap[];
  const remaining = Object.fromEntries(
    keys.map((key) => [key, round(Math.max(0, caps[key] - paid[key]))]),
  ) as Record<Cap, number>;
  const reached = Object.fromEntries(
    keys.map((key) => [key, remaining[key] === 0 ? "Already reached" : null]),
  ) as Record<Cap, string | null>;
  let pensionable = earnings;
  const points: PayPoint[] = [];
  for (let i = 0; i < frequency; i++) {
    const next = new Date(date);
    if (frequency === 12) {
      next.setUTCDate(1);
      next.setUTCMonth(date.getUTCMonth() + i);
      next.setUTCDate(
        Math.min(
          date.getUTCDate(),
          new Date(
            Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0),
          ).getUTCDate(),
        ),
      );
    } else next.setUTCDate(date.getUTCDate() + i * (frequency === 52 ? 7 : 14));
    if (next.getUTCFullYear() !== 2026) break;
    const on = next.toISOString().slice(0, 10),
      dues = {
        cpp: Math.max(0, gross - 3500 / frequency) * 0.0595,
        cpp2:
          Math.max(
            0,
            Math.min(pensionable + gross, 85000) - Math.max(pensionable, 74600),
          ) * 0.04,
        ei: gross * 0.0163,
      };
    const point: PayPoint = { date: on, cpp: 0, cpp2: 0, ei: 0, total: 0 };
    for (const key of keys) {
      const amount = round(
        Math.min(Math.max(0, caps[key] - paid[key]), dues[key]),
      );
      paid[key] = round(paid[key] + amount);
      point[key] = amount;
      if (!reached[key] && paid[key] >= caps[key] - 0.005) reached[key] = on;
    }
    pensionable += gross;
    point.total = round(point.cpp + point.cpp2 + point.ei);
    points.push(point);
  }
  return { remaining, reached, points };
}
