"use strict";

const { matchRejected } = require("./payment-corrections");
const { belongsToAccount, postedDate } = require("../accounts/account-ledger");
const { amounts } = require("./cost");
const { splitPayments, occurrence, cents } = require("./settlements");
const { flowKind } = require("../categories/categories");
const { addDays, recurring } = require("../forecast/dates");
const { matchesFeeSplit } = require("../transactions/chexy-fee-splits");

const norm = value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const signature = t => JSON.stringify([t.date, t.amount, t.accountId || t.account,
  t.originalName || t.originalStatement || t.merchant, t.category, !!t.pending, !!t.hidden]);

function evidence(db, bill, tx, due) {
  if (bill.direction === "incoming" || bill.settlementCounterparty || tx.splits?.length && !matchesFeeSplit(tx,bill,due) ||
      tx.transferLinkId || tx.repaymentOriginal || tx.sharedClaimId || tx.pending || tx.hidden ||
      !(tx.amount < 0) || flowKind(tx, db.categories) !== "expense" ||
      Math.abs(Date.parse(postedDate(tx)) - Date.parse(due)) > 5 * 86400000) return;
  const account = db.accounts.find(row => belongsToAccount(tx, row));
  if (tx.currency && tx.currency !== (account?.currency || "CAD")) return;
  const person = tx.person || account?.person || "";
  const named = bill.person && !["Household / Joint", "Joint"].includes(bill.person);
  if (named && (person ? person !== bill.person : !account || account.id !== bill.payFromAccountId)) return;
  if ((!named || !person) && bill.payFromAccountId && account?.id !== bill.payFromAccountId) return;
  const target = norm(bill.matchMerchant || bill.detectionKey?.split("|")[0] || bill.name);
  if (target.length < 3) return;
  const names = [tx.displayName, tx.merchant, tx.originalName, tx.originalStatement].map(norm);
  if (!names.some(name => name === target || target.length >= 6 && name.includes(target))) return;
  const charge = amounts(bill, due);
  const expected = cents(charge.amount);
  const actual = -cents(tx.amount);
  if (bill.kind === "variable" && !charge.amountConfirmed) {
    // A unique, owner-confirmed provider split carries the actual bill and its
    // fee. The estimate is an independent planning value.
    if (tx.splits?.length && account?.id === bill.payFromAccountId &&
        tx.importId && tx.date === due && bill.settlementOccurrences?.[due]?.ownerConfirmation?.actor === bill.person)
      return "confirmed-variable";
    if (bill.category && tx.category === bill.category && expected > 0 &&
      Math.abs(actual - expected) <= Math.max(200, Math.round(expected * 0.2))) return "variable";
    return;
  }
  if (Math.abs(actual - expected) <= 1) return "exact";
  if (actual < expected && account?.id === bill.payFromAccountId && person &&
      bill.category && tx.category === bill.category && (tx.importId || tx.bankPostedDate) &&
      !bill.processingFeePercent && bill.paymentMethod !== "chexy") return "partial";
}

function matches(db, bill, tx, due) {
  return Boolean(evidence(db, bill, tx, due));
}

function sync(db, today) {
  const schedule = require("./schedule");
  const previous = db.billPayments || [];
  const manual = previous.flatMap(row => row.source !== "transaction-match"
    ? [row] : row.manualConfirmation ? [row.manualConfirmation] : []);
  const explicit = splitPayments(db, today);
  const byId = new Map(db.transactions.map(tx => [tx.id, tx]));
  const bills = new Map((db.bills || []).map(bill => [bill.id, bill]));
  const retained = previous.filter(row => {
    if (row.source !== "transaction-match") return false;
    const tx = byId.get(row.transactionId);
    const bill = bills.get(row.billId);
    return tx && !tx.pending && !tx.hidden && (!tx.splits?.length || matchesFeeSplit(tx,bill,row.dueDate)) && !tx.transferLinkId &&
      !tx.repaymentOriginal && !tx.sharedClaimId && flowKind(tx, db.categories) === "expense" &&
      (!bill?.person || !tx.person || bill.person === tx.person || ["Joint", "Household / Joint"].includes(bill.person)) &&
      !matchRejected(bill, row.dueDate, tx.id) && signature(tx) === row.transactionSignature;
  });
  const occupied = new Set(retained.map(row => row.transactionId));
  const candidates = [];
  const usage = new Map();
  const ambiguous = new Set();
  for (const bill of bills.values()) {
    if (["paused", "cancelled"].includes(bill.status)) continue;
    const from = bill.startDate || bill.scheduleAnchorDate || bill.nextDueDate;
    const limit = addDays(today, 5);
    const through = bill.endDate && bill.endDate < limit ? bill.endDate : limit;
    if (!from || from > through) continue;
    const dates = bill.paymentMethod === "chexy"
      ? require("./charge-dates").occurrences(bill, from, through).map(row => row.date)
      : recurring(bill.scheduleAnchorDate || bill.nextDueDate, bill.frequency || "monthly", from, through);
    for (const due of dates) {
      if (!schedule.active(bill, due)) continue;
      const rows = [];
      for (const tx of db.transactions) {
        if (due > today && !tx.importId && !tx.bankPostedDate) continue;
        if (occupied.has(tx.id) || postedDate(tx) > today || matchRejected(bill, due, tx.id)) continue;
        const kind = evidence(db, bill, tx, due);
        if (!kind) continue;
        rows.push({ tx, kind });
        usage.set(tx.id, (usage.get(tx.id) || 0) + 1);
      }
      if (rows.length) candidates.push({ bill, due, rows });
    }
  }
  const confirmed = [...retained];
  for (const { bill, due, rows } of candidates) {
    const state = occurrence(bill, due, explicit, confirmed, today);
    const total = rows.reduce((sum, { tx }) => sum - cents(tx.amount), 0);
    const partial = rows.every(row => row.kind === "partial");
    if (!state.remaining || rows.some(({ tx }) => usage.get(tx.id) > 1) ||
      rows.length > 1 && !partial || partial && total > cents(state.remaining) ||
      !partial && (state.settled || state.offset)) {
      for (const { tx } of rows) ambiguous.add(tx.id);
      continue;
    }
    const assertion = manual.find(row => row.billId === bill.id && row.dueDate === due);
    for (const { tx, kind } of rows) {
      const previousMatch = confirmed.some(row => row.billId === bill.id && row.dueDate === due);
      const key = "bill-match:" + bill.id + ":" + due;
      confirmed.push({
        id: partial ? key + ":" + tx.id : key,
        billId: bill.id, name: bill.name, person: bill.person || "",
        accountId: tx.accountId || db.accounts.find(a => belongsToAccount(tx, a))?.id || "",
        date: postedDate(tx), dueDate: due, amount: -tx.amount,
        transactionId: tx.id, transactionSignature: signature(tx), source: "transaction-match",
        ...(kind === "partial" && { expected: state.expected, partialMatch: true }),
        ...(kind === "confirmed-variable" && { expected: -tx.amount, providerBase: -tx.splits[0].amount }),
        ...(bill.paymentMethod === "chexy" && { providerDueDate: require("./charge-dates").providerDate(bill, due) }),
        ...(assertion && !previousMatch && { manualConfirmation: assertion }),
      });
    }
  }
  db.billPayments = [...manual.filter(row => !confirmed.some(a => a.billId === row.billId && a.dueDate === row.dueDate)), ...confirmed];
  return { ambiguous };
}

function importFeedback(db, transactions, today, duplicateRows = []) {
  const { ambiguous } = sync(db, today);
  const ids = new Set(transactions.map(row => row.id));
  const matched = db.billPayments.filter(row => ids.has(row.transactionId));
  const verified = new Set(matched.map(row => row.transactionId));
  const states = new Map();
  for (const row of matched) {
    const bill = db.bills.find(item => item.id === row.billId);
    if (bill) states.set(row.billId + ":" + row.dueDate,
      occurrence(bill, row.dueDate, splitPayments(db, today), db.billPayments, today).status);
  }
  const review = transactions.filter(row => ambiguous.has(row.id)).length;
  const keys = new Set(duplicateRows.map(row => row.transaction?.dedupeKey).filter(Boolean));
  const sources = new Set(duplicateRows.map(row => row.providerSource?.key).filter(Boolean));
  const priorIds = new Set(db.transactions.filter(tx =>
    keys.has(tx.dedupeKey) || tx.importSources?.some(source => sources.has(source.key))
  ).map(tx => tx.id));
  return {
    paid: [...states.values()].filter(status => status === "paid").length,
    partial: [...states.values()].filter(status => status === "partial").length,
    review,
    previouslyReconciled: db.billPayments.filter(row =>
      row.source === "transaction-match" && priorIds.has(row.transactionId)).length,
    unmatched: transactions.filter(row => row.amount < 0 && !row.pending && !row.hidden &&
      !verified.has(row.id) && !ambiguous.has(row.id)).length,
  };
}

module.exports = { matches, sync, importFeedback };
