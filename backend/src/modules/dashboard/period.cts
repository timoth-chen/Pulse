type ReportingPeriod = {
  range: string;
  start: string;
  end: string;
  label: string;
};

const dayLabel = new Intl.DateTimeFormat("en-CA", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  year: "numeric",
});
const monthLabel = new Intl.DateTimeFormat("en-CA", {
  timeZone: "UTC",
  month: "long",
  year: "numeric",
});
const today = () => new Date().toISOString().slice(0, 10);
const label = (date: string) => dayLabel.format(new Date(`${date}T12:00:00Z`));

function addDays(date: string, steps: number) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + steps);
  return value.toISOString().slice(0, 10);
}

function addMonths(date: string, steps: number) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCMonth(value.getUTCMonth() + steps);
  return value.toISOString().slice(0, 10);
}

function periodFor(
  range: string,
  anchor?: string,
  from = "",
  to = "",
): ReportingPeriod {
  const date = anchor || today();
  if (range === "custom") {
    const iso = /^\d{4}-\d{2}-\d{2}$/;
    const start = Date.parse(`${from}T12:00:00Z`);
    const end = Date.parse(`${to}T12:00:00Z`);
    if (
      !iso.test(from) ||
      !iso.test(to) ||
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      from > to
    )
      throw Error("Choose a valid custom date range.");
    if ((end - start) / 86400000 > 3660)
      throw Error("Custom dashboard ranges can cover at most ten years.");
    return {
      range,
      start: from,
      end: to,
      label: `${label(from)}–${label(to)}`,
    };
  }
  if (range === "day")
    return { range, start: date, end: date, label: label(date) };
  if (range === "week") {
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    const start = addDays(date, -((weekday + 6) % 7));
    const end = addDays(start, 6);
    return { range, start, end, label: `${label(start)}–${label(end)}` };
  }
  const year = date.slice(0, 4);
  if (range === "quarter") {
    const quarter = Math.ceil(Number(date.slice(5, 7)) / 3);
    const month = String((quarter - 1) * 3 + 1).padStart(2, "0");
    const start = `${year}-${month}-01`;
    return {
      range,
      start,
      end: addDays(addMonths(start, 3), -1),
      label: `Q${quarter} ${year}`,
    };
  }
  if (range === "year")
    return { range, start: `${year}-01-01`, end: `${year}-12-31`, label: year };
  const start = `${date.slice(0, 7)}-01`;
  return {
    range: "month",
    start,
    end: addDays(addMonths(start, 1), -1),
    label: monthLabel.format(new Date(`${start}T12:00:00Z`)),
  };
}

function shiftAnchor(range: string, anchor: string | undefined, steps: number) {
  const date = anchor || today();
  if (range === "day") return addDays(date, steps);
  if (range === "week") return addDays(date, steps * 7);
  if (range === "quarter") return addMonths(date, steps * 3);
  if (range === "year") return addMonths(date, steps * 12);
  return addMonths(date, steps);
}

module.exports = { addDays, addMonths, periodFor, shiftAnchor };
