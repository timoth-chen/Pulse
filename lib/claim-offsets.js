'use strict';
const { randomUUID } = require('node:crypto');
const { decimalCents } = require('../backend/src/modules/transactions/split-validation');
const { claimRemaining } = require('../backend/src/modules/transactions/settlements');
const { isOccurrence, sharedOccurrence, splitPayments } = require('../backend/src/modules/bills/settlements');
const { ownerMatches } = require('./owner-scope');

const torontoDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' });

function offsetObligation(db, view, id, owner, date = torontoDay.format(new Date())) {
  const claim = view.reimbursements.find(row => row.id === id);
  if (claim) return claim;
  if (typeof id !== 'string') return undefined;
  const due = id.slice(-10);
  const bill = db.bills.find(row => row.id === id.slice(0, -11));
  if (!bill || !bill.settlementCounterparty || id !== bill.id + ':' + due || due > date ||
      !ownerMatches([bill.person, bill.settlementCounterparty], owner) ||
      !bill.settlementOccurrences?.[due] && !isOccurrence(bill, due)) return undefined;
  return sharedOccurrence(bill, due, splitPayments(db, date),
    (db.billPayments || []).filter(row => row.date <= date), new Set(), date);
}

function reciprocal(claim, other) {
  return claim && other && claim.id !== other.id && claim.creditor !== claim.debtor &&
    claim.creditor === other.debtor && claim.debtor === other.creditor;
}

function hasPendingOffset(db, target) {
  const states = db.bills.flatMap(bill => Object.entries(bill.settlementOccurrences || {}).map(([date, record]) => ({
    ...record, id: bill.id + ':' + date,
  })));
  return [...db.reimbursements, ...states].some(row => row.offsets?.some(offset =>
    ['pending', 'reversal-pending'].includes(offset.status) && (target(row.id) || target(offset.otherClaimId))));
}

function storedRecord(db, claim) {
  if (!claim.billId) return claim;
  const bill = db.bills.find(row => row.id === claim.billId);
  return (bill.settlementOccurrences ||= {})[claim.date] ||= {
    expected: claim.amount, creditor: claim.creditor, debtor: claim.debtor,
  };
}

function validateAmount(db, claim, other, amount) {
  const remaining = item => item.billId ? item.outstanding : claimRemaining(db, item);
  const limit = Math.min(remaining(claim), remaining(other));
  if (claim.asserted || other.asserted || amount <= 0n || amount > decimalCents(limit))
    throw Error('The amount must fit within both outstanding balances.');
}

function proposeOffset(db, claim, other, input, actor) {
  if (!reciprocal(claim, other) || actor !== claim.creditor)
    throw Error('Choose an obligation owed to you and an opposite obligation with the same person.');
  const amount = decimalCents(input.amount);
  validateAmount(db, claim, other, amount);
  if ([claim, other].some(record => record.offsets?.some(offset =>
    offset.status === 'pending' && [claim.id, other.id].includes(offset.otherClaimId))))
    throw Error('An offset between these obligations already awaits a decision.');
  const reason = String(input.reason || '').trim();
  if (!reason || reason.length > 500) throw Error('Enter a reason of up to 500 characters.');
  const offset = { id: randomUUID(), otherClaimId: other.id, amount: Number(amount) / 100, reason,
    status: 'pending', proposedBy: actor, proposedAt: new Date().toISOString() };
  const record = storedRecord(db, claim);
  (record.offsets ||= []).push(offset);
  return offset;
}

function recordAdjustments(db, claim, other, offset, actor, reversing = false) {
  const now = new Date(), date = torontoDay.format(now), at = now.toISOString();
  const amount = offset.amount * (reversing ? -1 : 1);
  for (const item of [claim, other]) {
    const record = storedRecord(db, item);
    (record.adjustments ||= []).push({
      id: randomUUID(), offsetId: offset.id, kind: reversing ? 'offset-reversal' : 'offset', amount,
      reason: offset.reason, actor, date, at, otherClaimId: (item === claim ? other : claim).id,
    });
  }
}

function decideOffset(db, claim, other, offset, decision, actor) {
  if (!reciprocal(claim, other) || offset?.otherClaimId !== other.id)
    throw Error('This offset is no longer available.');
  if (offset.status === 'confirmed' && decision === 'request-reversal') {
    if (![claim.creditor, other.creditor].includes(actor)) throw Error('Only a creditor on this offset can request a reversal.');
    offset.status = 'reversal-pending';
    offset.reversalRequestedBy = actor;
    offset.reversalRequestedAt = new Date().toISOString();
    return offset;
  }
  if (offset.status === 'reversal-pending') {
    const authorized = decision === 'withdraw-reversal'
      ? actor === offset.reversalRequestedBy
      : ['reverse', 'decline-reversal'].includes(decision) && actor !== offset.reversalRequestedBy &&
        [claim.creditor, other.creditor].includes(actor);
    if (!authorized) throw Error('The other creditor must approve or decline the reversal.');
    if (decision === 'reverse') recordAdjustments(db, claim, other, offset, actor, true);
    offset.status = decision === 'reverse' ? 'reversed' : 'confirmed';
    offset.reversalDecidedBy = actor;
    offset.reversalDecidedAt = new Date().toISOString();
    return offset;
  }
  if (offset.status !== 'pending') throw Error('This offset is no longer available.');
  if (!(decision === 'withdraw' && actor === offset.proposedBy) &&
      !(['confirm', 'decline'].includes(decision) && actor === other.creditor && actor !== offset.proposedBy))
    throw Error('Only the other creditor can confirm or decline an offset. The proposer can withdraw it.');
  if (decision === 'confirm') {
    validateAmount(db, claim, other, decimalCents(offset.amount));
    recordAdjustments(db, claim, other, offset, actor);
  }
  offset.status = { confirm: 'confirmed', decline: 'declined', withdraw: 'withdrawn' }[decision];
  offset.decidedBy = actor;
  offset.decidedAt = new Date().toISOString();
  return offset;
}

module.exports = { offsetObligation, proposeOffset, decideOffset, hasPendingOffset };
