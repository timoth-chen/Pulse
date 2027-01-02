const currency = new Intl.NumberFormat("en-CA", {
  style: "currency",
  currency: "CAD",
  signDisplay: "negative",
});
const signedCurrency = new Intl.NumberFormat("en-CA", {
  style: "currency",
  currency: "CAD",
  signDisplay: "exceptZero",
});
const calendarDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
});
const dateLabel = new Intl.DateTimeFormat("en-CA", {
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
export const money = (value: number) =>
  Number.isFinite(value) ? currency.format(value) : "Amount unavailable";
export const signedMoney = (value: number) =>
  Number.isFinite(value) ? signedCurrency.format(value) : "Amount unavailable";
export const today = () => calendarDay.format(new Date());
export const day = (value: string) => new Date(`${value}T12:00:00Z`);
export const iso = (value: Date) => value.toISOString().slice(0, 10);
export function dateText(value: string) {
  const date = day(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(date.getTime()) &&
    iso(date) === value
    ? dateLabel.format(date)
    : "Date unavailable";
}
export function timestampDateText(value: string) {
  const timestamp = new Date(value);
  return Number.isFinite(timestamp.getTime())
    ? dateText(calendarDay.format(timestamp))
    : "Date unavailable";
}
export function monthText(value: string) {
  const date = day(`${value.slice(0, 7)}-01`);
  return Number.isFinite(date.getTime())
    ? monthLabel.format(date)
    : "Month unavailable";
}
