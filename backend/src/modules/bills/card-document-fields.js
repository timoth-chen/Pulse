"use strict";
const { validDate } = require("../payroll/payroll");

function date(value) {
  if (!value) return;
  const time = Date.parse(value.replace(".", "") + " 12:00:00 UTC");
  if (!Number.isFinite(time)) return;
  const result = new Date(time).toISOString().slice(0, 10);
  return validDate(result) && Number(result.slice(-2)) === Number(value.match(/\d{1,2}/)?.[0]) ? result : undefined;
}

function cardStatement(text) {
  const provider = /TD®?\s+Aeroplan/i.test(text) ? "TD Aeroplan Visa Infinite"
    : /American Express Cobalt Card/i.test(text) ? "American Express Cobalt"
    : /rogersbank\.com/i.test(text) ? "Rogers Red World Elite Mastercard" : null;
  if (!provider) return;
  const amount = expression => {
    const matches = [...text.matchAll(expression)].map(row => Number(row[1].replaceAll(",", "")));
    return matches.length && matches.every(value => value === matches[0]) ? matches[0] : undefined;
  };
  const datePattern = "([A-Za-z]+\\.? \\d{1,2}, \\d{4})";
  const dates = new RegExp("^(?:Statement Period:?\\s*|X+ [X0-9 ]+)" + datePattern +
    " (?:to |- )?" + datePattern, "im").exec(text);
  const periodStart = date(dates?.[1]);
  const periodEnd = date(dates?.[2]);
  const dueDate = date(new RegExp("^Payment Due Date:?\\s*" + datePattern,"im").exec(text)?.[1]);
  const statementBalance = amount(/^(?:Equals )?New Balance\s*\$([0-9,]+\.\d{2})\s*$/gim);
  const minimum = amount(/^Minimum (?:Payment|Amount Due on [A-Za-z]+ \d{1,2}, \d{4})\s*\$([0-9,]+\.\d{2})/gim);
  const reference = text.match(/(?:X+\s+)?(?:\d{4}|X{4})[ X*\d-]{5,}([0-9]{4})\b/i)?.[1];
  return {
    provider, kind: "card", periodStart, periodEnd, statementDate: periodEnd, dueDate,
    statementBalance, minimum, ...(reference && { billingAccount: "•••• " + reference }),
    currency: /Canadian (?:dollars?|currency)/i.test(text) ? "CAD" : "",
  };
}

module.exports = { cardStatement };
