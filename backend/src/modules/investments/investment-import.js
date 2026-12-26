"use strict";

const { parseCsv } = require("../imports/csv");

function positionReport(text) {
  const rows = parseCsv(text.replace(/^\uFEFF/, ""));
  if (!rows.length) throw Error("No positions found.");

  const normalize = (value) => String(value ?? "").trim().toLowerCase();
  const section = (row, name, type) =>
    normalize(row[0]) === name && normalize(row[1]) === type;
  const positionsHeader = rows.find((row) =>
    section(row, "open positions", "header"),
  );
  const headers = (positionsHeader ? positionsHeader.slice(2) : rows[0]).map(normalize);
  const data = positionsHeader
    ? rows.filter((row) => section(row, "open positions", "data")).map((row) => row.slice(2))
    : rows.slice(1);
  const sources = new Set(
    positionsHeader
      ? rows.filter((row) =>
        section(row, "account information", "data") &&
        ["account", "account id"].includes(normalize(row[2])),
      ).map((row) => row[3]?.trim()).filter(Boolean)
      : [],
  );
  const index = (names) => names.map((name) => headers.indexOf(name)).find((i) => i >= 0) ?? -1;
  const columns = {
    account: index(["account", "account id", "account name", "clientaccountid"]),
    symbol: index(["symbol", "ticker"]),
    shares: index(["shares", "quantity", "position", "qty"]),
    name: index(["name", "description", "security name"]),
    currency: index(["currency", "currency code"]),
    price: index(["price", "market price", "markprice", "close price", "current price"]),
    value: index(["market value", "positionvalue", "value"]),
    cost: index(["cost basis cad", "book value cad", "costbasis cad"]),
  };
  if (columns.symbol < 0 || columns.shares < 0 || headers.some((header) =>
    ["action", "transaction type", "buy/sell", "activity_type", "effective_date", "net_cash_amount"].includes(header),
  )) {
    throw Error("Use a holdings/positions CSV with Symbol and Quantity, not an activity or trade-history export.");
  }
  if (data.length > 500) throw Error("Import at most 500 positions at a time.");
  for (const row of data) {
    const source = row[columns.account]?.trim();
    if (source) sources.add(source);
  }
  if (sources.size > 1) {
    throw Error("This CSV contains multiple accounts. Export one account at a time for this holdings import.");
  }

  const amount = (value) => {
    const cleaned = String(value ?? "").replace(/[$,\s]/g, "");
    return cleaned ? Number(cleaned) : null;
  };
  const positions = [];
  for (const [index, row] of data.entries()) {
    if (!row.some((value) => String(value).trim())) continue;
    const symbol = row[columns.symbol]?.trim().toUpperCase();
    const shares = amount(row[columns.shares]);
    const currency = row[columns.currency]?.trim().toUpperCase() ?? "";
    if (!symbol || !Number.isFinite(shares) || shares < 0 || !["CAD", "USD", ""].includes(currency)) {
      throw Error(`Review position row ${index + 2}: symbol, nonnegative quantity and CAD/USD currency are required.`);
    }
    const marketValue = amount(row[columns.value]);
    const lastPrice = amount(row[columns.price]) ?? (marketValue !== null && shares > 0 ? marketValue / shares : null);
    if (lastPrice !== null && (!Number.isFinite(lastPrice) || lastPrice < 0)) {
      throw Error(`Invalid price in row ${index + 2}.`);
    }
    if (positions.some((position) => position.symbol === symbol && position.currency === currency)) {
      throw Error(`Multiple lots for ${symbol} need consolidation into one position before import.`);
    }
    positions.push({
      sourceAccount: sources.values().next().value ?? "",
      symbol,
      name: columns.name >= 0 ? row[columns.name] : symbol,
      shares,
      currency,
      lastPrice,
      costBasis: row[columns.cost] ?? "",
      mode: "shares",
      assetType: "Stock",
      exchange: currency === "CAD" ? "TSX" : "NASDAQ",
      autoQuote: false,
    });
  }
  if (!positions.length) throw Error("No positions found.");
  const evidenceSections = positionsHeader
    ? [...new Set(rows.filter((row) => normalize(row[1]) === "header")
        .map((row) => row[0].trim())
        .filter((name) => !["open positions", "statement", "account information"].includes(normalize(name))))]
    : [];
  const period = positionsHeader ? rows.find((row) =>
    section(row, "statement", "data") && normalize(row[2]) === "period",
  )?.[3]?.trim() : undefined;
  const closing = period?.split(/\s+[-–]\s+/).at(-1);
  const date = closing && /^(?:[A-Za-z]+ \d{1,2}, \d{4}|\d{4}-\d{2}-\d{2})$/.test(closing)
    ? Date.parse(`${closing} 12:00:00 UTC`)
    : NaN;
  const statementDate = Number.isFinite(date) ? new Date(date).toISOString().slice(0, 10) : undefined;
  const brokerStatement = positionsHeader && require("./broker-statement").statement(rows, positions, statementDate);
  return { positions, evidenceSections, statementDate, ...(brokerStatement && { brokerStatement }) };
}

function positionsCsv(text) {
  return positionReport(text).positions;
}

module.exports = { positionsCsv, positionReport };
