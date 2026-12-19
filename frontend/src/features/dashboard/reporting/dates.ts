import { day, iso, today } from "../../../components/financial/format";
import type { DashboardReport, Reporting } from "../types";
export const presets = [
  ["day", "Today"],
  ["week", "This week"],
  ["biweekly", "Biweekly"],
  ["month", "This month"],
  ["last-month", "Last month"],
  ["last-30", "Last 30 days"],
  ["quarter", "This quarter"],
  ["last-6", "Last 6 months"],
  ["year", "This year"],
  ["last-12", "Last 12 months"],
  ["custom", "Custom range"],
] as const;

export type Preset = (typeof presets)[number][0];

function shift(date: string, offset: number) {
  const shifted = day(date);
  shifted.setUTCDate(shifted.getUTCDate() + offset);
  return iso(shifted);
}

export function resetReporting(preset: Preset, anchor = today()): Reporting {
  const date = day(anchor);
  let from = shift(anchor, -29);
  let to = anchor;
  if (preset === "biweekly") from = shift(anchor, -13);
  if (preset === "last-6") {
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() - 5);
    from = iso(date);
  }
  if (preset === "last-12") {
    date.setUTCFullYear(date.getUTCFullYear() - 1);
    from = shift(iso(date), 1);
  }
  if (preset === "last-month") {
    date.setUTCDate(0);
    to = iso(date);
    date.setUTCDate(1);
    from = iso(date);
  }
  return { preset, anchor, from, to };
}

export function initialReporting(owner: string) {
  try {
    const stored =
      localStorage.getItem(`pulse-dashboard-period:${owner}`) ??
      localStorage.getItem("pulse-dashboard-period");
    const preset = presets.find(([key]) => key === stored)?.[0] ?? "month";
    return resetReporting(preset);
  } catch {
    return resetReporting("month");
  }
}

export function shiftReporting(
  reporting: Reporting,
  report: DashboardReport,
  direction: -1 | 1,
) {
  if (report.period.range !== "custom") {
    return {
      ...reporting,
      anchor: direction < 0 ? report.prevAnchor : report.nextAnchor,
    };
  }
  const { start, end } = report.period;
  const length =
    Math.round((day(end).getTime() - day(start).getTime()) / 86_400_000) + 1;
  return {
    ...reporting,
    from: shift(start, direction * length),
    to: shift(end, direction * length),
  };
}

export function reportParams({
  preset,
  anchor,
  from,
  to,
}: Reporting): Record<string, string> {
  if (
    preset === "day" ||
    preset === "week" ||
    preset === "month" ||
    preset === "quarter" ||
    preset === "year"
  ) {
    return { range: preset, date: anchor };
  }
  return { range: "custom", date: anchor, from, to };
}
