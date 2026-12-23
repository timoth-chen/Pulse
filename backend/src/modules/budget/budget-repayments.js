"use strict";

const { expand, flowKind } = require("../categories/categories");
const { ownerMatches, recordOwner } = require("../../app/owner-scope");

function linkedContributions(db) {
  const links = new Map();
  const names = new Set((db.users || []).map(({ name }) => name));
  for (const bill of db.bills || []) {
    for (const link of bill.budgetRepayments || []) {
      if (!names.has(link.person)) continue;
      const candidates = links.get(link.transactionId) || [];
      candidates.push({ ...link, bill });
      links.set(link.transactionId, candidates);
    }
  }
  const matches = new Map();
  for (const transaction of db.transactions || []) {
    const candidates = links.get(transaction.id);
    if (!candidates || transaction.pending || transaction.hidden || transaction.repaymentOriginal) continue;
    const split = Boolean(transaction.splits?.length);
    const entries = split ? transaction.splits : [transaction];
    entries.forEach((part, index) => {
      const entry = split ? { ...transaction, ...part, splits: undefined } : transaction;
      if (!(entry.amount > 0)) return;
      const receiver = recordOwner(entry, db);
      const qualified = candidates.filter(({ bill, splitIndex, amount, person }) =>
        (split ? splitIndex === index && amount === entry.amount : splitIndex == null) &&
        bill.category === entry.category && receiver &&
        !ownerMatches(receiver, person)
      );
      if (qualified.length !== 1) return;
      const link = qualified[0];
      const matched = matches.get(transaction.id) || new Map();
      matched.set(index, { ...link, entry, receiver });
      matches.set(transaction.id, matched);
    });
  }
  return matches;
}

function markContributions(db) {
  const matches = linkedContributions(db);
  if (!matches.size) return db;
  return {
    ...db,
    transactions: db.transactions.map(transaction => {
      const parts = matches.get(transaction.id);
      if (!parts) return transaction;
      if (!transaction.splits?.length) return { ...transaction, sharedContribution: true };
      return {
        ...transaction,
        splits: transaction.splits.map((part, index) =>
          parts.has(index) ? { ...part, sharedContribution: true } : part),
      };
    }),
  };
}

function apply(db, owner = "", asOf = "9999-12-31") {
  const matches = linkedContributions(db);
  const { allocate } = require("./budget-shares");
  const budgetContributions = [];
  const appliedRows = [];
  const charges = new Map();
  const billById = new Map((db.bills || []).map(bill => [bill.id, bill]));
  const keyFor = (bill, month, payer) => JSON.stringify([bill.id, month, payer]);
  const cents = amount => Math.round(amount * 100);

  for (const entry of expand(db.transactions || [])) {
    const bill = billById.get(entry.budgetBillId);
    if (!bill?.budgetShares?.[entry.person] || entry.category !== bill.category ||
        entry.pending || entry.hidden || entry.date > asOf ||
        entry.amount >= 0 || flowKind(entry, db.categories) !== "expense") continue;
    const key = keyFor(bill, entry.date.slice(0, 7), entry.person);
    const charge = charges.get(key) || { cents: 0, date: entry.date };
    charge.cents += cents(-entry.amount);
    if (entry.date < charge.date) charge.date = entry.date;
    charges.set(key, charge);
  }

  const allocations = new Map();
  // Allocate earlier contributions first so a later one cannot consume the same bill share.
  const ordered = [...matches.values()].flatMap(parts => [...parts.values()])
    .sort((a, b) => a.entry.date.localeCompare(b.entry.date));
  for (const { entry, receiver, person, bill, month } of ordered) {
    if (entry.date > asOf) continue;
    const budgetMonth = month || entry.date.slice(0, 7);
    const key = keyFor(bill, budgetMonth, receiver);
    const charge = charges.get(key);
    const payerKey = JSON.stringify([key, person]);
    const spent = allocations.get(payerKey) || 0;
    const share = charge
      ? allocate(charge.cents / 100, bill.budgetShares, receiver).find(part => part.person === person)?.amount || 0
      : 0;
    const applied = Math.max(0, Math.min(cents(entry.amount), cents(share) - spent));
    allocations.set(payerKey, spent + applied);
    const unapplied = cents(entry.amount) - applied;
    if (unapplied && (!owner || ownerMatches(receiver, owner) || ownerMatches(person, owner))) {
      budgetContributions.push({ date: entry.date, amount: unapplied / 100, receiver, sender: person });
    }
    if (!owner || !applied) continue;
    const appliedDate = entry.date.slice(0, 7) === budgetMonth ? entry.date : charge.date;
    const common = { ...entry, date: appliedDate, budgetSourceDate: entry.date, budgetBillId: bill.id, budgetRepayment: true };
    appliedRows.push(
      { ...common, person: receiver, owners: [receiver], amount: applied / 100 },
      { ...common, person, owners: [person], amount: -applied / 100,
        budgetPlanGroup: bill.kind === "variable" ? "Flexible" : !["monthly", "weekly", "biweekly"].includes(bill.frequency || "monthly") ? "Non-monthly" : "Fixed" },
    );
  }

  const transactions = (db.transactions || []).flatMap(transaction => {
    const matched = matches.get(transaction.id);
    if (!matched) return [transaction];
    if (!transaction.splits?.length) return [];
    return transaction.splits.flatMap((part, index) => matched.has(index) ? [] : [{ ...transaction, ...part, splits: undefined }]);
  });
  return {
    ...db,
    transactions: [...transactions, ...appliedRows],
    budgetContributions,
  };
}

module.exports = { apply, markContributions };
