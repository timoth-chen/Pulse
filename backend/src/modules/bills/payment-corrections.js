"use strict";

const { splitPayments, occurrence } = require("./settlements");
const { hasPendingOffset } = require("../movements/claim-offsets");

function reopenedDates(bill) {
  return [...new Set((bill.paymentCorrections || []).filter(row => row.reopen).map(row => row.dueDate))];
}

function matchRejected(bill, dueDate, transactionId) {
  return bill?.paymentCorrections?.some(row =>
    row.source === "transaction-match" && row.dueDate === dueDate && row.transactionId === transactionId);
}

function correct(db, bill, paymentId, { transactionId, today, actor, id }) {
  const records = db.billPayments.filter(row => row.billId === bill.id);
  const stored = records.find(row => row.id === paymentId || row.manualConfirmation?.id === paymentId);
  const explicit = splitPayments(db, today);
  const payment = stored?.id === paymentId ? stored : stored?.manualConfirmation ??
    explicit.find(row => row.billId === bill.id && row.id === paymentId);
  if (!payment || (payment.transactionId || "") !== transactionId)
    return { error: "This payment changed or was already corrected." };

  const { dueDate, source } = payment;
  if (payment.manualConfirmation && records.some(row => row !== payment && row.dueDate === dueDate && row.source === "transaction-match"))
    return { error: "Undo the separate manual confirmation before removing this payment link." };
  const key = `${bill.id}:${dueDate}`;
  if (hasPendingOffset(db, value => value === key))
    return { error: "Resolve the pending reimbursement offset for this occurrence before correcting its payment." };

  const manual = !source || source === "manual";
  let closure;
  if (manual && bill.status === "cancelled" && bill.frequency === "one-time") {
    closure = payment.closure;
    if (!closure && !bill.scheduleEditedAt) {
      if (records.length !== 1 || bill.nextDueDate && bill.nextDueDate !== dueDate)
        return { error: "Confirm the intended one-time schedule in Edit bill before correcting this payment." };
      // Older confirmations closed a one-time schedule without storing its previous status.
      closure = { status: "active" };
    }
  }

  if (source === "split-settlement") {
    const transaction = db.transactions.find(row => row.id === transactionId);
    const part = transaction.splits.find(row => row.allocationId === paymentId);
    delete part.settlement;
  } else if (stored.id !== paymentId) {
    delete stored.manualConfirmation;
  } else {
    db.billPayments = db.billPayments.filter(row => row !== stored);
    if (stored.manualConfirmation) db.billPayments.push(stored.manualConfirmation);
  }

  if (closure && (bill.paymentClosureId === paymentId || !payment.closure && !bill.paymentClosureId)) {
    bill.status = closure.status;
    delete bill.paymentClosureId;
  }
  if (manual && bill.lastPaidAt === payment.date && bill.lastAmount === payment.amount) {
    const latest = db.billPayments.filter(row => row.billId === bill.id)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    if (latest) {
      bill.lastPaidAt = latest.date;
      bill.lastAmount = latest.amount;
    } else {
      delete bill.lastPaidAt;
      delete bill.lastAmount;
    }
  }
  const correction = {
    id, paymentId, dueDate, transactionId: payment.transactionId, source: source || "manual",
    name: bill.name, paymentDate: payment.date, amount: payment.amount, date: today, at: new Date().toISOString(), actor,
    reopen: Boolean(dueDate && (bill.frequency !== "one-time" || bill.nextDueDate)),
  };
  (bill.paymentCorrections ||= []).push(correction);
  const state = occurrence(bill, dueDate, splitPayments(db, today), db.billPayments, today);
  return { correction, state };
}

module.exports = { correct, matchRejected, reopenedDates };
