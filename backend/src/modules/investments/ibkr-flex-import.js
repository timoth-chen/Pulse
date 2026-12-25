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

function createFlexImports({ getDb, saveDb, directory, id = randomUUID }) {
  const folder = path.join(directory, "investment-documents");
  function stage({ bytes, account, user, name, connected = false }) {
    const db = getDb();
    mappedAccount(db, account, user);
    const report = parse(bytes, account, connected);
    const hash = digest(bytes);
    const reportKey = digest(JSON.stringify(report));
    const same = db.investmentImports.filter(row => row.accountId === account.id &&
      row.kind === "flex" && (row.hash === hash || row.reportKey === reportKey));
    const saved = same.find(row => row.status === "saved");
    if (saved) {
      if (!connected) throw Error("This file is already saved for that account.");
      return { status: "saved", date: report.end };
    }
    const pending = same.find(row => row.status === "review");
    if (pending) {
      if (pending.userId !== user.id)
        throw Error("This Flex report is awaiting review by the profile that retrieved it.");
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
      saveDb();
    } catch (error) {
      db.investmentImports = db.investmentImports.filter(row => row !== draft);
      fs.rmSync(source, { force: true });
      throw error;
    }
    return { status: "review", stage: draft, date: report.end };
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
    const reportKey = draft.reportKey || digest(JSON.stringify(report));
    for (const saved of db.investmentImports) {
      if (saved.accountId !== account.id || saved.kind !== "flex" || saved.status !== "saved") continue;
      if (saved.hash === draft.hash || saved.reportKey === reportKey)
        throw Error("This file is already saved for that account.");
      if (saved.valueDate === report.end && saved.createdAt >= draft.createdAt)
        throw Error("A newer draft for this closing date was already approved. Keep the newer observation.");
    }
    const result = flex.apply(db, account.id, report);
    const saved = db.investmentImports.find(row => row.id === draft.id);
    Object.assign(saved, { status: "saved", valueDate: result.date, savedCount: result.addedActivities, reportKey });
    saveDb();
    return saved;
  }

  return { stage, approve };
}

module.exports = { createFlexImports, mappedAccount, owns };
