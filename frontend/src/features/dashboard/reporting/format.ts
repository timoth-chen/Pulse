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
export const money = (value: number) => currency.format(value);
export const signedMoney = (value: number) => signedCurrency.format(value);
export const today = () => calendarDay.format(new Date());
export const day = (value: string) => new Date(`${value}T12:00:00Z`);
export const iso = (value: Date) => value.toISOString().slice(0, 10);
export const dateText = (value: string) => dateLabel.format(day(value));
export const monthText = (value: string) =>
  monthLabel.format(day(`${value.slice(0, 7)}-01`));
