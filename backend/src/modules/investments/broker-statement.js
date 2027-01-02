"use strict";

const cents = value => Math.round(value * 100);
const close = (left, right) => Number.isFinite(left) && Number.isFinite(right) &&
  Math.abs(left - right) <= 0.011;
const number = value => value?.trim() ? Number(value) : NaN;
const approvedStatement = stage => stage.brokerVerified &&
  (stage.status === "saved" || stage.flex?.valuationApplied);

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
  // An annual statement may also establish a short interval after a separately
  // verified close. Retain only dated, account-level evidence for that interval.
  const events = [];
  let completeEvents=true;
  for (const [kind,index] of [['Trades',4],['Deposits & Withdrawals',1],['Dividends',1],['Withholding Tax',1]]) {
    for (const row of section(kind)) {
      if (row[0].startsWith('Total') || row[0]==='SubTotal') continue;
      const date = row[index]?.slice(0,10);
      if (!require('../payroll/payroll').validDate(date) || date<from || date>end) {
        completeEvents=false;
        continue;
      }
      events.push({kind,date,currency:row[0],amount:number(row[3])});
    }
  }
  const flows=movement("Deposits & Withdrawals") + movement("Position Transfers");
  const fees=movement("Commissions")+movement("Other Fees");
  const annual = change.every(row=>["Starting Value","Ending Value","Mark-to-Market","Dividends","Withholding Tax",
    "Change in Dividend Accruals","Other FX Translations","Commissions","Other Fees","Position Transfers","Deposits & Withdrawals"].includes(row[0])) &&
    close(closing-opening,movement("Mark-to-Market")+movement("Other FX Translations")+dividends+withholding+accrualChange+fees+flows);
  return { from, end, opening, closing, cashCAD, balances, accrued, stocks, fxRate,
    ...(annual && {annual:{stockMark:movement("Mark-to-Market"),fx:movement("Other FX Translations"),dividends,withholding,accrualChange,fees,flows}}),
    ...(completeEvents && !["Transfers","Corporate Actions","Other Fees","Interest"].some(name=>section(name).length) && {events}),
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

function extension(db, account, previous, closing) {
  const approved = db.investmentImports.filter(stage => approvedStatement(stage) &&
    stage.accountId === account.id && stage.owner === account.person);
  const earlier = approved.filter(s => s.brokerStatement?.end === previous.through && s.positions?.length);
  const later = approved.filter(s => s.brokerStatement?.end === closing.date && s.brokerStatement.events);
  if (!earlier.length || later.length !== 1) return;
  const start=earlier[0], finish=later[0], a=start.brokerStatement, b=finish.brokerStatement;
  const nextDay=new Date(Date.parse(previous.through)+86400000).toISOString().slice(0,10);
  if (earlier.some(s=>!close(s.brokerStatement.closing,a.closing)) || !close(b.closing,closing.amount) ||
      b.from>nextDay || !start.positions?.length || start.positions.length!==finish.positions.length ||
      !start.positions.every(p=>finish.positions.some(q=>q.symbol===p.symbol && p.currency===q.currency &&
        q.shares===p.shares && q.sourceAccount===account.brokerAccountId && p.sourceAccount===account.brokerAccountId))) return;
  const recent=b.events.filter(e=>e.date>previous.through);
  if (recent.some(e=>!['Dividends','Withholding Tax'].includes(e.kind)||!['USD','CAD'].includes(e.currency)||!Number.isFinite(e.amount))) return;
  const cash=(report,currency)=>report.balances.find(x=>x.currency===currency)?.amount || 0;
  const flows=currency=>recent.filter(e=>e.currency===currency).reduce((sum,e)=>sum+e.amount,0);
  if (['CAD','USD'].some(c=>!close(cash(b,c)-cash(a,c),flows(c))) ||
      db.transactions.some(tx=>tx.accountId===account.id && tx.date>previous.through && tx.date<=b.end && !tx.pending && !tx.hidden) ||
      db.investmentActivities.some(tx=>tx.accountId===account.id && tx.date>previous.through && tx.date<=b.end &&
        !['Dividend','WithholdingTax'].includes(tx.activityType))) return;
  const components={...previous.components};
  const currency=event=>event.amount*(event.currency==='USD'?(event.fxRate??b.fxRate):1);
  for (const e of recent) components[e.kind==='Dividends'?'dividends':'withholding']+=currency(e);
  const fx=(b.fxRate-a.fxRate)*(cash(a,'USD')+start.positions.filter(p=>p.currency==='USD')
    .reduce((sum,p)=>sum+p.shares*p.lastPrice,0));
  components.fx+=fx;
  components.stockMark+=b.stocks-a.stocks-fx+(b.fxRate-a.fxRate)*cash(a,'USD');
  components.accrualChange+=b.accrued-a.accrued;
  const rounding=previous.rounding+cents(b.closing)-cents(a.closing)-
    Object.keys(components).reduce((sum,k)=>sum+cents(components[k])-cents(previous.components[k]),0);
  if (Math.abs(rounding)>2) return;
  return {...previous,components,rounding,through:b.end,
    closingFx:previous.closingFx||recent.some(event=>event.currency==='USD'&&!Number.isFinite(event.fxRate)),
    source:finish.kind==='flex'?'IBKR Flex closing statement':previous.source};
}

// Use the broker's movement only for a fully covered interval. A daily report
// establishes the first day's close, which can differ from a range's opening NAV.
function interval(db, account, boundaries, opening, closing) {
  let [first, last] = boundaries || [];
  if (!first || !last || first.date > opening || last.date > closing || opening >= last.date ||
      Date.parse(opening)-Date.parse(first.date)>3*86400000) return;
  if (last.source === 'Recorded balance') {
    const yesterday=new Date(Date.parse(last.date)-86400000).toISOString().slice(0,10);
    const approved=(db.investmentImports || []).filter(stage=>approvedStatement(stage) &&
      stage.accountId===account.id && stage.owner===account.person && stage.valueDate===stage.brokerStatement?.end);
    const carried=approved.some(stage=>stage.valueDate===yesterday && yesterday>opening &&
      cents(stage.brokerStatement.closing)===cents(last.amount));
    if (carried) last={...last,date:yesterday};
    else if (last.date > account.balanceAsOf && account.balanceAsOf > opening &&
        cents(account.balance) === cents(last.amount)) last={...last,date:account.balanceAsOf};
  }
  const year = (db.investmentImports || []).filter(item => item.status==='saved' && item.brokerVerified &&
    item.accountId===account.id && item.owner===account.person && item.brokerStatement?.annual &&
    item.brokerStatement.from===new Date(Date.parse(opening)+86400000).toISOString().slice(0,10) &&
    item.brokerStatement.end===last.date && cents(item.brokerStatement.opening)===cents(first.amount) &&
    cents(item.brokerStatement.closing)===cents(last.amount));
  if (year.length===1 && first.date===opening && !db.transactions.some(t=>t.accountId===account.id && !t.pending && !t.hidden &&
      t.date>opening && t.date<=closing)) {
    const components=year[0].brokerStatement.annual;
    const rounding=cents(last.amount)-cents(first.amount)-Object.values(components).reduce((total,x)=>total+cents(x),0);
    if (Math.abs(rounding)<=3) return {components,rounding,through:last.date,from:opening,annual:true};
  }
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
  if (!full) {
    if (!(db.investmentImports || []).some(item=>item.accountId===account.id && approvedStatement(item) &&
      item.brokerStatement?.end===last.date && item.brokerStatement.events)) return;
    if ((db.investmentActivities || []).some(tx=>tx.accountId===account.id && tx.date>last.date && tx.date<=closing) ||
        (db.transactions || []).some(tx=>tx.accountId===account.id && tx.date>last.date && tx.date<=closing && !tx.pending && !tx.hidden)) return;
    const named=(db.investmentImports || []).filter(item=>approvedStatement(item) && item.accountId===account.id &&
      item.owner===account.person && item.brokerStatement?.end<last.date).map(item=>item.brokerStatement);
    const candidates=named.filter(r=>r.end>first.date&&(r.components||r.annual)).sort((a,b)=>b.end.localeCompare(a.end));
    const earlier=candidates[0];
    if (earlier) {
      const base=interval(db,account,[first,{date:earlier.end,amount:earlier.closing}],opening,earlier.end);
      const extended=base&&extension(db,account,base,last);
      if (extended) return extended;
    }
    if (first.date===opening&&named.some(r=>r.end===first.date&&close(r.closing,first.amount))) {
      return extension(db,account,{from:opening,through:opening,rounding:0,components:{
        stockMark:0,dividends:0,withholding:0,accrualChange:0,fx:0,
      }},last);
    }
    return;
  }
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
function flexNavInterval(db, account, boundaries, opening, closing) {
  const [first, last] = boundaries || [];
  if (!first || !last || !account.brokerAccountId || account.owners?.length > 1) return;
  const age = (date, earlier) => (Date.parse(date) - Date.parse(earlier)) / 86400000;
  if (age(opening, first.date) > 3 || age(closing, last.date) > 3) return;
  const candidates = (db.investmentImports || []).filter(stage =>
    stage.kind === 'flex' && stage.status === 'saved' && stage.brokerVerified &&
    stage.flex?.valuationApplied && stage.accountId === account.id &&
    stage.owner === account.person && stage.brokerAccountId === account.brokerAccountId &&
    stage.brokerStatement?.nav?.length && stage.brokerStatement.end <= last.date &&
    age(last.date, stage.brokerStatement.end) <= 3 &&
    cents(stage.brokerStatement.closing) === cents(last.amount));
  if (!candidates.length) return;
  const latest = candidates.sort((a, b) => b.brokerStatement.end.localeCompare(a.brokerStatement.end));
  const report = latest[0].brokerStatement;
  if (latest.filter(stage => stage.brokerStatement.end === report.end).length !== 1) return;
  const final = report.nav.find(point => point.date === report.end);
  const matches = report.nav.filter(point => point.date <= first.date &&
    age(first.date, point.date) <= 3 && cents(point.valueCAD) === cents(first.amount));
  // A capture can carry the prior broker close. Require a unique value and date
  // match in the approved statement before shifting its investment boundary.
  const initial = matches.find(point => point.date === first.date) ||
    (first.source === 'Recorded balance' && matches.length === 1 ? matches[0] : null);
  if (!initial || !final || initial.date >= final.date) return;
  const recent = report.events.filter(event => event.date > initial.date);
  if (recent.some(event => !['Dividends', 'Withholding Tax'].includes(event.kind) ||
    !['CAD', 'USD'].includes(event.currency) || !Number.isFinite(event.amount) ||
    (event.currency === 'USD' && !(event.fxRate > 0)))) return;
  const { belongsToAccount, postedDate } = require('../accounts/account-ledger');
  const investmentRows = (db.investmentActivities || []).filter(row => row.accountId === account.id &&
    row.date > initial.date && row.date <= closing);
  const signature = (date, kind, currency, amount) => JSON.stringify([date, kind, currency, amount]);
  const recorded = investmentRows.map(row => signature(row.date,
    {Dividend:'Dividends',WithholdingTax:'Withholding Tax'}[row.activityType], row.currency, row.netCashAmount)).sort();
  const verified = recent.map(row => signature(row.date, row.kind, row.currency, row.amount)).sort();
  if (JSON.stringify(recorded) !== JSON.stringify(verified) ||
      (db.transactions || []).some(row => !row.pending && !row.hidden && belongsToAccount(row, account) &&
        postedDate(row) > initial.date && postedDate(row) <= closing)) return;
  const positions = (db.investmentSnapshots || []).filter(row => row.accountId === account.id &&
    row.person === account.person && row.date === initial.date && row.holdingId &&
    row.source === 'IBKR Flex closing statement');
  const rates = new Set(positions.filter(row => row.currency === 'USD').map(row => row.fxRate));
  const [openingRate] = rates;
  if (!report.balances?.length || rates.size > 1 ||
      Math.abs(positions.reduce((sum, row) => sum + row.valueCAD, 0) - initial.stockCAD) > .05) return;
  const cash = currency => (report.balances.find(row => row.currency === currency)?.amount ?? 0) -
    recent.filter(row => row.currency === currency).reduce((sum, row) => sum + row.amount, 0);
  const usd = cash('USD');
  if ((usd && !(openingRate > 0)) || !close(initial.cashCAD, cash('CAD') + usd * (openingRate || 1))) return;
  const cashEvents = kind => recent.filter(row => row.kind === kind)
    .reduce((sum, row) => sum + row.amount * (row.currency === 'USD' ? row.fxRate : 1), 0);
  const dividends = cashEvents('Dividends');
  const withholding = cashEvents('Withholding Tax');
  const components = {
    stockMark: final.stockCAD - initial.stockCAD, dividends, withholding,
    accrualChange: final.accruedCAD - initial.accruedCAD,
    fx: final.cashCAD - initial.cashCAD - dividends - withholding,
    flows: 0, fees: 0,
  };
  const rounding = cents(last.amount) - cents(first.amount) -
    Object.values(components).reduce((sum,value) => sum + cents(value), 0);
  if (Math.abs(rounding) > 2) return;
  return { components, rounding, from: initial.date, through: final.date, source: 'IBKR Flex NAV and cash activity' };
}

module.exports = { statement, approveStatement, interval, flexNavInterval };
