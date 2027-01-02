"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createHash, randomUUID } = require("node:crypto");
const flex = require("./ibkr-flex");

const maxBytes = 8 * 1024 * 1024;
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const owns = (account, user) =>
  Boolean(user && account && (account.person === user.name || account.owners?.includes(user.name)));

function mappedAccount(db, account, user) {
  if (account?.type !== "investment" || !account.brokerAccountId || account.currency !== "CAD" || !owns(account, user))
    throw Error("Choose a linked CAD-based IBKR account from its owner’s profile.");
  if (db.accounts.some(row => row.id !== account.id && row.type === "investment" && row.brokerAccountId === account.brokerAccountId))
    throw Error("This broker account is mapped more than once. Correct the account mappings before importing.");
  return account;
}

function parse(bytes, account, singleAccount) {
  if (!bytes.length || bytes.length > maxBytes) throw Error("Choose a Flex report up to 8 MB.");
  return flex.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes), account.brokerAccountId, { singleAccount });
}

function changeKey(symbol, currency) {
  return JSON.stringify([symbol,currency]);
}

function safeValuation(db, account, report, matched) {
  if (account.balanceAsOf && report.end <= account.balanceAsOf || !statementEvidence(report)) return false;
  const current = db.holdings.filter(holding => holding.accountId === account.id);
  if (current.some(holding => holding.sourceProvider !== "IBKR")) return false;
  const balances = new Map();
  for (const holding of current) {
    const key = changeKey(holding.symbol, holding.currency);
    if (balances.has(key)) return false;
    balances.set(key,holding.shares);
  }
  // Closing quantities may change only when the difference is already supported
  // by verified recorded transactions after the previous closing observation.
  for (const { row } of matched) {
    if (!account.balanceAsOf || row.date <= account.balanceAsOf ||
        !["Trade","SecurityTransfer","LegacyCorporateAction"].includes(row.activityType)) continue;
    const key = changeKey(row.raw.symbol,row.currency);
    balances.set(key,(balances.get(key)||0)+row.raw.quantity);
  }
  for (const position of report.positions) {
    const key = changeKey(position.symbol, position.currency);
    if (Math.abs((balances.get(key)||0)-Number(position.position)) > 1e-8) return false;
    balances.delete(key);
  }
  return [...balances.values()].every(quantity=>Math.abs(quantity)<=1e-8);
}

function statementEvidence(report) {
  const end = report.nav.at(-1);
  const rates = new Set(report.positions.filter(position=>position.currency==="USD").map(position=>Number(position.fxRateToBase)));
  const balances = report.cash.filter(row=>row.currency!=="BASE_SUMMARY")
    .map(row=>({currency:row.currency,amount:Number(row.endingCash)}));
  if (rates.size>1 || report.closingUsdFx && rates.size && !rates.has(report.closingUsdFx)) return null;
  const usd = balances.find(row=>row.currency==="USD")?.amount || 0;
  if (usd && !rates.size && !report.closingUsdFx) return null;
  const fxRate = report.closingUsdFx ?? [...rates][0] ?? 1;
  if (Math.abs(balances.reduce((sum,row)=>sum+row.amount*(row.currency==="USD"?fxRate:1),0)-report.cashCAD)>.05) return null;
  return {
    from:report.from,end:report.end,closing:end.valueCAD,stocks:end.stockCAD,
    cashCAD:report.cashCAD,accrued:report.accruedCAD,balances,fxRate,
    nav:report.nav.flatMap(row => {
      const accruedCAD = report.dailyAccruals[row.date];
      return Number.isFinite(accruedCAD) &&
        Math.abs(row.valueCAD - row.stockCAD - row.cashCAD - accruedCAD) <= .05
        ? [{ ...row, accruedCAD }] : [];
    }),
    events:report.activities.map(row=>({
      kind:row.activityType==="Dividend"?"Dividends":row.activityType==="WithholdingTax"?"Withholding Tax":row.activityType,
      date:row.date,currency:row.currency,amount:row.netCashAmount,fxRate:row.raw?.fxRateToBase,
    })),
  };
}

function restoreNavEvidence(db, directory) {
  for (const stage of db.investmentImports || []) {
    if (stage.kind !== 'flex' || stage.status !== 'saved' ||
        !stage.brokerVerified || !stage.flex?.valuationApplied ||
        !stage.brokerStatement || stage.brokerStatement.nav ||
        typeof stage.id !== 'string' || !/^[\w-]+$/.test(stage.id)) continue;
    const account = db.accounts.find(row => row.id === stage.accountId &&
      row.brokerAccountId === stage.brokerAccountId && row.person === stage.owner);
    if (!account) continue;
    try {
      const source = path.join(directory, 'investment-documents', stage.id);
      const stat = fs.lstatSync(source);
      if (!stat.isFile() || stat.size > maxBytes) continue;
      const bytes = fs.readFileSync(source);
      if (digest(bytes) !== stage.hash) continue;
      const evidence = statementEvidence(parse(bytes, account, true));
      if (evidence?.from === stage.brokerStatement.from && evidence.end === stage.valueDate &&
          evidence.closing === stage.brokerStatement.closing) stage.brokerStatement.nav = evidence.nav;
    } catch {
      // Keep the account's existing coverage when its approved source is unavailable.
    }
  }
}

function applyValuation(db, draft, account, report, automatic) {
  const activityOnly = !!draft.flex.valuationApplied ||
    !!(account.balanceAsOf && report.end < account.balanceAsOf);
  const result = flex.apply(db, account.id, report, {automatic,activityOnly,importId:draft.id});
  const saved = db.investmentImports.find(row=>row.id===draft.id);
  if (!activityOnly) {
    saved.valueDate = report.end;
    saved.brokerVerified = true;
    saved.flex.valuationApplied = true;
    saved.brokerStatement = statementEvidence(report);
    saved.positions = report.positions.map(p=>({
      symbol:p.symbol,currency:p.currency,shares:Number(p.position),lastPrice:Number(p.markPrice),sourceAccount:report.accountId,
    }));
  }
  return {saved,result};
}

function createFlexImports({ getDb, saveDb, directory, id = randomUUID }) {
  const folder = path.join(directory, "investment-documents");
  function stage({ bytes, account, user, name, connected = false, scheduled = false }) {
    const db = getDb();
    mappedAccount(db, account, user);
    const report = parse(bytes, account, connected);
    if (report.end > flex.localTime().day) throw Error("IBKR returned a future closing date.");
    const hash = digest(bytes);
    const { dailyAccruals, ...identity } = report;
    const reportKey = digest(JSON.stringify(identity));
    const same = db.investmentImports.filter(row => row.accountId === account.id &&
      row.kind === "flex" && (row.hash === hash || row.reportKey === reportKey));
    const saved = same.find(row => row.status === "saved");
    if (saved) {
      if (!connected) throw Error("This file is already saved for that account.");
      return { status: "saved", stage:saved, date: report.end };
    }
    const pending = same.find(row => row.status === "review");
    if (pending) {
      if (pending.userId !== user.id)
        throw Error("This Flex report is awaiting review by the profile that retrieved it.");
      if (scheduled && !pending.flex.valuationApplied) return finishScheduled(db,pending,account,report);
      return { status: "review", stage: pending, date: report.end };
    }
    const discarded = same.find(row => row.status === "discarded" && row.userId === user.id);
    if (connected && discarded) return { status: "discarded", date: report.end };

    const closing = report.nav.at(-1);
    const activityCounts = {};
    for (const activity of report.activities)
      activityCounts[activity.activityType] = (activityCounts[activity.activityType] || 0) + 1;
    const draft = {
      id: id(), userId: user.id, accountId: account.id, owner: account.person,
      brokerAccountId: account.brokerAccountId,
      name, mime: "application/xml", hash, reportKey, createdAt: new Date().toISOString(),
      status: "review", kind: "flex", ...(connected && { connected: true }),
      flex: {
        account: account.name, date: report.end, start: report.from,
        positions: report.positions.length, activities: report.activities.length,
        valueCAD: closing.valueCAD, cashCAD: report.cashCAD, stockCAD: closing.stockCAD, accruedCAD: report.accruedCAD,
        closingPositions: report.positions.map(row => ({
          id: row.conid || row.symbol, symbol: row.symbol, shares: Number(row.position), price: Number(row.markPrice),
          currency: row.currency, fxRate: Number(row.fxRateToBase),
          bookCost: row.costBasisMoney === undefined || row.costBasisMoney === "" ? null : Number(row.costBasisMoney),
        })),
        closingCash: report.cash.filter(row => row.currency !== "BASE_SUMMARY").map(row => ({
          currency: row.currency, amount: Number(row.endingCash),
        })),
        activityCounts,
      },
    };
    fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
    const source = path.join(folder, draft.id);
    fs.writeFileSync(source, bytes, { flag: "wx", mode: 0o600, flush: true });
    try {
      db.investmentImports.push(draft);
      if (scheduled) return finishScheduled(db,draft,account,report,true);
      saveDb();
    } catch (error) {
      db.investmentImports = db.investmentImports.filter(row => row !== draft);
      fs.rmSync(source, { force: true });
      throw error;
    }
    return { status: "review", stage: draft, date: report.end };
  }

  function finishScheduled(db,draft,account,report,created=false) {
    const plan=flex.activityPlan(db,account.id,report);
    const canApply=safeValuation(db,account,report,plan.matched);
    const waiting=plan.unmatched.length+plan.conflicts.length;
    const current=db.holdings.filter(row=>row.accountId===account.id);
    const sameClosing=report.end===account.balanceAsOf&&account.ibkrFlexManaged&&
      Math.round(account.balance*100)===Math.round(report.nav.at(-1).valueCAD*100)&&current.length===report.positions.length&&
      current.every(row=>report.positions.some(position=>position.symbol===row.symbol&&position.currency===row.currency&&
        Number(position.position)===row.shares&&Number(position.markPrice)===row.lastPrice&&Number(position.fxRateToBase)===row.fxRate));
    const needsValuationReview=!canApply&&!sameClosing&&(!account.balanceAsOf||report.end>=account.balanceAsOf);
    const status=waiting||needsValuationReview?"review":"saved";
    const remainingFunding=[...plan.unmatched,...plan.conflicts]
      .some(row=>["Deposit","Withdrawal","SecurityTransfer"].includes(row.activityType));
    if (!created&&!canApply&&draft.flex.pendingActivity===waiting&&draft.status===status)
      return {status,stage:draft,date:report.end};
    draft.flex.pendingActivity=waiting;
    draft.flex.pendingFunding=remainingFunding;
    draft.flex.valuationNeedsReview=needsValuationReview;
    const saved=canApply?applyValuation(db,draft,account,report,true).saved:draft;
    Object.assign(saved,{status,savedCount:0});
    saveDb();
    return {status,stage:saved,date:report.end};
  }

  function approve(draft, account, user) {
    const db = getDb();
    mappedAccount(db, account, user);
    if (draft.userId !== user.id || draft.accountId !== account.id || draft.status !== "review")
      throw Error("This Flex report is no longer awaiting your approval.");
    if (account.person !== draft.owner || draft.brokerAccountId && account.brokerAccountId !== draft.brokerAccountId)
      throw Error("The account mapping changed. Retrieve or upload the report again.");
    const bytes = fs.readFileSync(path.join(folder, draft.id));
    if (digest(bytes) !== draft.hash) throw Error("The original Flex file changed. Upload it again for review.");
    const report = parse(bytes, account, draft.connected === true);
    const reportKey = digest(JSON.stringify(report));
    for (const saved of db.investmentImports) {
      if (saved.accountId !== account.id || saved.kind !== "flex" || saved.status !== "saved") continue;
      if (saved.hash === draft.hash || saved.reportKey === reportKey)
        throw Error("This file is already saved for that account.");
      if (saved.valueDate === report.end && saved.createdAt >= draft.createdAt)
        throw Error("A newer draft for this closing date was already approved. Keep the newer observation.");
    }
    const {saved,result} = applyValuation(db,draft,account,report,false);
    Object.assign(saved,{status:"saved",savedCount:result.addedActivities,reportKey});
    saveDb();
    return saved;
  }

  return { stage, approve };
}

module.exports = { createFlexImports, mappedAccount, owns, restoreNavEvidence };
