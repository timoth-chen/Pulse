"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { emptyDb } = require("../backend/src/database/storage");
const { correct } = require("../backend/src/modules/bills/payment-corrections");
const { splitPayments, occurrence } = require("../backend/src/modules/bills/settlements");
const { sync } = require("../backend/src/modules/bills/matching");
const { agenda } = require("../backend/src/modules/bills/schedule");
const dueDate = "2026-12-13";
const today = "2026-12-14";
const correctionFor = (tx = "") => ({ transactionId: tx, today, actor: "Avery", id: "correction" });

function fixture() {
  const db = emptyDb();
  const bill = {
    id: "utilities", name: "Synthetic Utilities", category: "Utilities", amount: 125,
    payFromAccountId: "cash", person: "Avery", frequency: "monthly",
    scheduleAnchorDate: dueDate, nextDueDate: "2027-01-13",
  };
  db.accounts.push({ id: "cash", type: "checking", name: "Synthetic Cash", person: "Avery" });
  db.bills.push(bill);
  return { bill, db };
}

test("removing an automatic match suppresses rediscovery and keeps the original assertion independently reversible", () => {
  const { bill, db } = fixture();
  const tx = { id: "bank", accountId: "cash", person: "Avery", date: dueDate, amount: -125, merchant: bill.name };
  db.transactions.push(tx);
  db.billPayments.push({ id: "manual", billId: bill.id, dueDate, date: dueDate, amount: 125, person: "Avery" });
  sync(db, today);
  const match = db.billPayments[0];
  assert.equal(match.manualConfirmation.id, "manual");
  assert.equal(correct(db, bill, match.id, correctionFor("bank")).state.status, "asserted");
  sync(db, today);
  assert.equal(db.billPayments.length, 1);
  assert.equal(db.billPayments[0].source, undefined);
  const { state } = correct(db, bill, "manual", correctionFor());
  sync(db, today);
  assert.equal(state.remaining, 125);
  assert.equal(state.settled, 0);
  assert.equal(state.status, "unpaid");
  assert.equal(agenda(db, today).needsConfirmation.find(row => row.id === bill.id).amount, 125);
  assert.equal(db.billPayments.length, 0);
  assert.deepEqual(db.transactions, [tx]);
  assert.match(correct(db, bill, match.id, correctionFor("bank")).error, /already corrected/);
});

test("withdrawing a partial shared allocation preserves cash, a separate payment and the confirmed credit", () => {
  const { bill, db } = fixture();
  bill.settlementCounterparty = "Morgan";
  bill.settlementOccurrences = {
    [dueDate]: { expected: 125, adjustments: [{ amount: 20, date: dueDate, kind: "offset" }] },
  };
  db.transactions.push(
    { id: "one", date: dueDate, amount: -55, splits: [
      { allocationId: "a", amount: -40, settlement: { type: "bill", billId: bill.id, dueDate, expected: 125 } },
      { allocationId: "b", amount: -15, settlement: { type: "claim", claimId: "claim" } },
    ] },
    { id: "two", date: dueDate, amount: -65, splits: [
      { allocationId: "c", amount: -65, settlement: { type: "bill", billId: bill.id, dueDate, expected: 125 } },
    ] },
  );
  db.reimbursements.push({ id: "claim", offsets: [{ otherClaimId: bill.id + ":" + dueDate, status: "pending" }] });
  const before = structuredClone(db);
  assert.equal(occurrence(bill, dueDate, splitPayments(db, today)).remaining, 0);
  assert.match(correct(db, bill, "a", correctionFor("one")).error, /pending reimbursement offset/);
  assert.deepEqual(db, before);
  db.reimbursements[0].offsets[0].status = "declined";
  const { state } = correct(db, bill, "a", correctionFor("one"));
  assert.equal(state.status, "partial");
  assert.equal(state.settled, 65);
  assert.equal(state.offset, 20);
  assert.equal(state.remaining, 40);
  assert.equal(db.transactions.reduce((sum, row) => sum + row.amount, 0), -120);
  assert.deepEqual(db.transactions[0].splits[1], before.transactions[0].splits[1]);
  assert.deepEqual(db.transactions[1], before.transactions[1]);
});

test("a one-time correction reopens only its own closure and respects a later independent cancellation", () => {
  const { bill, db } = fixture();
  bill.frequency = "one-time";
  bill.nextDueDate = dueDate;
  bill.status = "cancelled";
  bill.paymentClosureId = "one";
  const payment = { id: "one", billId: bill.id, dueDate, date: dueDate, amount: 125, closure: { status: "active" } };
  db.billPayments.push({ ...payment });
  assert.equal(correct(db, bill, "one", correctionFor()).state.remaining, 125);
  assert.equal(bill.status, "active");
  assert.equal(bill.nextDueDate, dueDate);
  assert.equal(bill.paymentClosureId, undefined);
  bill.status = "cancelled";
  bill.scheduleEditedAt = "2026-12-14T00:00:00Z";
  db.billPayments.push({ ...payment, id: "later" });
  assert.equal(correct(db, bill, "later", correctionFor()).state.remaining, 125);
  assert.equal(bill.status, "cancelled");
});
