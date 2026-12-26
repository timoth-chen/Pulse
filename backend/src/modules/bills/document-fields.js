"use strict";

const { validDate } = require("../payroll/payroll");
const { decimalCents } = require("../transactions/split-validation");

function parseDate(value) {
  const match = /^(\d{4})[-/](\d{2})[-/](\d{2})$/.exec(value);
  const iso = match && match.slice(1).join("-");
  return validDate(iso) ? iso : "";
}

function parseAmount(value) {
  const amount = /^(?:CAD\s*)?(?:CA?\$|\$)?\s*((?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?)\s*(?:CAD)?$/i.exec(value);
  return amount ? Number(amount[1].replaceAll(",", "")) : null;
}

function extractFields(text) {
  const card = require("./card-document-fields").cardStatement(text);
  if (card) {
    const warnings = [];
    if (!card.periodStart || !card.periodEnd || !card.dueDate || card.statementBalance === undefined)
      warnings.push("Check the period, balance and due date against the original.");
    if (!card.currency) warnings.push("Confirm the billing currency on the original statement.");
    return { fields: card, warnings };
  }
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const warnings = [];
  const field = (pattern, name, parse = value => value) => {
    const values = [...new Set(lines.flatMap(line => {
      const match = pattern.exec(line);
      return match ? [parse(match[1].trim())] : [];
    }))];
    if (values.length > 1 || values.length && (values[0] === null || values[0] === "")) {
      warnings.push("Check " + name + " against the original.");
      return undefined;
    }
    return values[0];
  };
  const period = field(/^billing period\s*[:#-]?\s*(.+)$/i, "billing period");
  const dates = period?.split(/\s+(?:to|through|[-–])\s+/i).map(parseDate);
  if (period && (dates.length !== 2 || dates.some(value => !value))) warnings.push("Review the billing period.");
  const currency = /\b(?:USD|US dollars?)\b|US\$/i.test(text) ? "USD"
    : /\bCAD\b|CA\$|Canadian dollars?/i.test(text) ? "CAD" : "";
  const statementBalance = field(/^(?:new |closing )?statement balance\s*[:#-]?\s*(.+)$/i, "statement balance", parseAmount);
  const minimum = field(/^minimum (?:payment|amount due)(?: due)?\s*[:#-]?\s*(.+)$/i, "minimum payment", parseAmount);
  const kind = /credit card|card statement/i.test(text) || statementBalance !== undefined || minimum !== undefined ? "card" : "utility";
  const provider = field(/^(?:merchant|provider|issuer|biller|utility provider)\s*[:#-]?\s*(.+)$/i, "provider")
    || (lines[0]?.length <= 100 && !/^(?:statement|invoice|billing|due date|amount|account|credit card)/i.test(lines[0]) ? lines[0] : "");
  const amount = field(/^(?:total amount due|amount due|total due|payment due)\s*[:#-]?\s*(.+)$/i, "amount due", parseAmount);
  const fields = {
    kind, provider, currency,
    billingAccount: field(/^(?:billing |customer |service |card )?account(?: number| no\.?)?\s*[:#-]?\s*(.+)$/i, "billing account"),
    statementDate: field(/^(?:statement|bill|invoice|issue) date\s*[:#-]?\s*(.+)$/i, "statement date", parseDate),
    dueDate: field(/^(?:payment due date|due date|pay by|due by)\s*[:#-]?\s*(.+)$/i, "due date", parseDate),
    amount, statementBalance, minimum,
    ...(dates?.length === 2 && dates.every(Boolean) && { periodStart: dates[0], periodEnd: dates[1] }),
  };
  if (!fields.dueDate || (amount === undefined && statementBalance === undefined))
    warnings.push("Enter missing values from the original or keep it as an attachment.");
  return { fields, warnings };
}

function reviewedFields(input, today) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw Error("Review the extracted statement.");
  const { kind, currency, statementDate, dueDate, periodStart, periodEnd } = input;
  if (!["card", "utility"].includes(kind) || currency !== "CAD") throw Error("Confirm a utility bill or card statement in CAD.");
  const provider = typeof input.provider === "string" ? input.provider.trim() : "";
  const billingAccount = typeof input.billingAccount === "string" ? input.billingAccount.trim() : "";
  if (!provider || provider.length > 120 || billingAccount.length > 100) throw Error("Enter a provider and check the billing reference.");
  if (!validDate(statementDate) || !validDate(dueDate) || statementDate > today || dueDate < statementDate)
    throw Error("Choose an issued statement and a due date on or after the statement date.");
  if ((periodStart || periodEnd) && (!validDate(periodStart) || !validDate(periodEnd) ||
      periodStart > periodEnd || periodEnd > statementDate))
    throw Error("Enter a complete billing period ending by the statement date.");
  const amount = (value, optional = false) => {
    if (optional && (value === null || value === undefined || value === "")) return null;
    if (typeof value !== "number" || value < 0 || value > 1e9 || !Number.isFinite(value)) throw Error("Check the statement amounts.");
    decimalCents(value);
    return value;
  };
  const total = amount(input.amount, kind === "card");
  const result = { kind, provider, billingAccount, currency, statementDate, dueDate, periodStart, periodEnd, amount: total };
  if (kind === "card") {
    result.statementBalance = amount(input.statementBalance);
    result.minimum = amount(input.minimum, true);
    if (result.minimum > result.statementBalance || total > result.statementBalance)
      throw Error("The minimum and amount due cannot exceed the statement balance.");
  } else if (total <= 0) throw Error("Enter the positive amount due or keep the document as an attachment.");
  return result;
}

module.exports = { extractFields, reviewedFields };
