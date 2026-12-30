"use strict";

const cents = value => Math.round(value * 100);
const close = (left, right) => Number.isFinite(left) && Number.isFinite(right) &&
  Math.abs(left - right) <= 0.011;
const number = value => value?.trim() ? Number(value) : NaN;

function statement(rows, positions, end) {
  const section = name => rows.filter(row => row[0] === name && row[1] === "Data").map(row => row.slice(2));
  const field = (name, key) => section(name).find(row => row[0].trim() === key);
  const nav = field("Net Asset Value", "Total");
  const change = section("Change in NAV");
  const cash = section("Cash Report").filter(row => row[0] === "Ending Cash");
  if (!nav || !change.length || !cash.length || !end ||
      field("Account Information", "Base Currency")?.[1] !== "CAD") return;
  const period = field("Statement", "Period")?.[1];
  const start = new Date(period.split(/\s+[-–]\s+/)[0] + " 12:00:00 UTC");
  if (!Number.isFinite(start.getTime())) return;
  const from = start.toISOString().slice(0, 10);
  const value = key => number(field("Net Asset Value", key)?.[4]);
  const movement = key => number(change.find(row => row[0] === key)?.[1] ?? "0");
  const opening = number(nav[1]);
  const closing = number(nav[4]);
  const stocks = value("Stock");
  const accrued = field("Net Asset Value", "Dividend Accruals") ? value("Dividend Accruals") : 0;
  const cashCAD = value("Cash");
  const balances = cash.filter(row => ["CAD", "USD"].includes(row[1]))
    .map(row => ({ currency: row[1], amount: number(row[2]) }));
  const holdings = section("Open Positions").filter(row => row[0] === "Summary" && row[1] === "Stocks");
  const usd = holdings.filter(row => row[2] === "USD").reduce((sum, row) => sum + number(row[9]), 0);
  const cad = holdings.filter(row => row[2] === "CAD").reduce((sum, row) => sum + number(row[9]), 0);
  const fxRate = usd ? (stocks - cad) / usd : 1;
  const convertedCash = balances.reduce((sum, row) => sum + row.amount * (row.currency === "USD" ? fxRate : 1), 0);
  const matches = positions.map(position => holdings.find(row => row[3] === position.symbol && row[2] === position.currency));
  if (from > end || !close(opening, movement("Starting Value")) || !close(closing, movement("Ending Value")) ||
      !close(closing, stocks + accrued + cashCAD) || !close(cashCAD, convertedCash) ||
      !close(cashCAD, number(cash.find(row => row[1] === "Base Currency Summary")?.[2])) ||
      !Number.isFinite(fxRate) || fxRate <= 0 || positions.length !== holdings.length ||
      matches.some((row, i) => !row || number(row[6]) < 0 || number(row[7]) < 0 ||
        !close(number(row[9]), positions[i].shares * positions[i].lastPrice) ||
        !close(number(row[7]), number(row[6]) * positions[i].shares))) return;
  const totals = section("Mark-to-Market Performance Summary").filter(row => row[0] === "Total");
  const realized = section("Realized & Unrealized Performance Summary").filter(row => row[0] === "Stocks");
  const stockMark = number(totals[0]?.[6]);
  const fxMark = number(totals[1]?.[6]);
  const dividends = movement("Dividends");
  const withholding = movement("Withholding Tax");
  const accrualChange = movement("Change in Dividend Accruals");
  const fx = fxMark + movement("Other FX Translations");
  const supported = totals.length === 2 && realized.length === holdings.length &&
    holdings.every(row => realized.some(item => item[1] === row[3])) &&
    realized.every(row => number(row[7]) === 0) &&
    !["Trades", "Transfers", "Corporate Actions", "Deposits & Withdrawals"].some(name => section(name).length) &&
    change.every(row => ["Starting Value","Ending Value","Mark-to-Market","Dividends","Withholding Tax","Change in Dividend Accruals","Other FX Translations"].includes(row[0])) &&
    close(movement("Mark-to-Market"), stockMark + fxMark) &&
    close(closing - opening, stockMark + fx + dividends + withholding + accrualChange);
  for (const [i, position] of positions.entries()) {
    position.averageCost = number(matches[i][6]);
    position.nativeCostBasis = number(matches[i][7]);
    position.fxRate = position.currency === "USD" ? fxRate : 1;
  }
  return { from, end, opening, closing, cashCAD, balances, accrued, stocks, fxRate,
    ...(supported && { components: { stockMark, dividends, withholding, accrualChange, fx } }) };
}

function approveStatement(db, account, stage, id) {
  const report = stage.brokerStatement;
  if (!account.brokerAccountId || stage.positions.some(row => row.sourceAccount !== account.brokerAccountId) ||
      account.person !== stage.owner || account.owners?.length > 1)
    throw Error("Confirm the linked broker account and sole owner.");
  const date = stage.statementDate;
  const history = (db.investmentSnapshots || []).filter(row =>
    row.accountId === account.id && row.kind === "account" && row.date === date);
  if (history.some(row => cents(row.valueCAD) !== cents(report.closing)))
    throw Error("A different account value already exists for this date. Resolve it before approving.");
  stage.valueDate = date;
  stage.brokerVerified = true;
  if (!history.length) db.investmentSnapshots.push({
    id: id(), accountId: account.id, person: account.person, kind: "account",
    date, valueCAD: cents(report.closing) / 100, source: "IBKR Activity Statement", importId: stage.id,
  });
  if (account.balanceAsOf && account.balanceAsOf > date) return;
  account.balance = cents(report.closing) / 100;
  account.balanceAsOf = date;
  account.investmentValuationMode = "reported";
  account.investmentCash = { date, valueCAD: cents(report.cashCAD) / 100, balances: report.balances, source: "IBKR Activity Statement" };
  account.investmentAccruedIncomeCAD = cents(report.accrued) / 100;
}

// Use the broker's movement only for a fully covered interval. A daily report
// establishes the first day's close, which can differ from a range's opening NAV.
function interval(db, account, boundaries, opening, closing) {
  let [first, last] = boundaries || [];
  if (!first || !last || first.date > opening || last.date > closing || opening >= last.date ||
      Date.parse(opening)-Date.parse(first.date)>3*86400000) return;
  const reports = (db.investmentImports || []).filter(item =>
    item.status === "saved" && item.brokerVerified && item.accountId === account.id &&
    item.owner === account.person && item.brokerStatement?.components).map(item => item.brokerStatement);
  const previousDate = new Date(Date.parse(first.date) - 86400000).toISOString().slice(0,10);
  // A repeated balance captured after midnight needs the prior verified close
  // and an identical observation on both days before using the daily reports.
  if (!reports.some(row=>row.from===first.date&&row.end===first.date)) {
    const history = require('../accounts/overview').historyDate;
    const observations = (db.balanceHistory||[]).filter(row=>row.key==='account:'+account.id&&
      [previousDate,first.date].includes(history(row)));
    if (observations.length===2 && observations.every(row=>!row.deleted && row.person===account.person &&
        row.balanceCents===cents(first.amount)) && new Set(observations.map(history)).size===2 &&
        reports.some(row=>row.from===previousDate&&row.end===previousDate&&cents(row.closing)===cents(first.amount)))
      first={...first,date:previousDate};
  }
  if(Date.parse(opening)-Date.parse(first.date)>3*86400000)return;
  const priorDate = new Date(Date.parse(first.date) - 86400000).toISOString().slice(0, 10);
  const closingReports = reports.filter(item =>
    (item.end === last.date || (item.end === account.balanceAsOf &&
      item.end < last.date && cents(account.balance) === cents(last.amount))) &&
    cents(item.closing) === cents(last.amount));
  const full = closingReports.find(item => item.from === first.date) ||
    closingReports.find(item => item.from === priorDate);
  if (!full) return;
  if (closingReports.filter(item => item.from === full.from).length !== 1) return;
  // A longer report can cross the opening boundary. Remove both daily
  // movements only when the NAV chain is continuous and each day is unique.
  const prefix = [];
  if (full.from !== first.date) {
    const previous = reports.filter(item => item.from === full.from && item.end === full.from);
    if (previous.length !== 1 || !close(previous[0].opening, full.opening)) return;
    prefix.push(previous[0]);
  }
  const daily = reports.filter(item => item.from === first.date && item.end === first.date);
  if (daily.length !== 1 || !close(daily[0].opening, prefix[0]?.closing ?? full.opening) ||
      cents(daily[0].closing) !== cents(first.amount)) return;
  prefix.push(daily[0]);
  const activities = (db.investmentActivities || []).filter(row => row.accountId === account.id &&
    row.date > first.date && row.date <= closing);
  if (activities.some(row => row.date <= opening || row.date > full.end ||
      !["Dividend","WithholdingTax"].includes(row.activityType))) return;
  if ((db.transactions || []).some(row => row.accountId === account.id && row.date > first.date &&
      row.date <= closing && !row.pending && !row.hidden)) return;
  const components = Object.fromEntries(Object.keys(full.components).map(key =>
    [key, prefix.reduce((value, daily) => value - daily.components[key], full.components[key])]));
  const sum = Object.values(components).reduce((a,b) => a + b, 0);
  if (!close(sum, last.amount - first.amount)) return;
  const rounding = cents(last.amount) - cents(first.amount) -
    Object.values(components).reduce((sum, value) => sum + cents(value), 0);
  if (Math.abs(rounding) > 2) return;
  return { components, rounding, from: first.date, through: full.end };
}
module.exports = { statement, approveStatement, interval };
