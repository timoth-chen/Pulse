'use strict';
const { randomUUID } = require('node:crypto');
const { decimalCents } = require('../backend/src/modules/transactions/split-validation');
const { claimRemaining } = require('../backend/src/modules/transactions/settlements');

function reciprocal(claim, other) {
  return claim && other && claim.id !== other.id && claim.creditor !== claim.debtor &&
    claim.creditor === other.debtor && claim.debtor === other.creditor;
}

function validateAmount(db, claim, other, amount) {
  const limit = Math.min(claimRemaining(db, claim), claimRemaining(db, other));
  if (amount <= 0n || amount > decimalCents(limit))
    throw Error('The amount must fit within both outstanding balances.');
}

function proposeOffset(db, claim, other, input, actor) {
  if (!reciprocal(claim, other) || actor !== claim.creditor)
    throw Error('Choose an obligation owed to you and an opposite obligation with the same person.');
  const amount = decimalCents(input.amount);
  validateAmount(db, claim, other, amount);
  if ([claim, other].some((record) => record.offsets?.some(offset =>
    offset.status === 'pending' && [claim.id, other.id].includes(offset.otherClaimId))))
    throw Error('An offset between these obligations already awaits a decision.');
  const reason = String(input.reason || '').trim();
  if (!reason || reason.length > 500) throw Error('Enter a reason of up to 500 characters.');
  const offset = { id: randomUUID(), otherClaimId: other.id, amount: Number(amount) / 100, reason,
    status: 'pending', proposedBy: actor, proposedAt: new Date().toISOString() };
  (claim.offsets ||= []).push(offset);
  return offset;
}

function decideOffset(db, claim, other, offset, decision, actor) {
  if (!reciprocal(claim, other) || offset?.otherClaimId !== other.id || offset.status !== 'pending')
    throw Error('This offset is no longer available.');
  if (!(decision === 'withdraw' && actor === offset.proposedBy) &&
      !(['confirm', 'decline'].includes(decision) && actor === other.creditor && actor !== offset.proposedBy))
    throw Error('Only the other creditor can confirm or decline an offset. The proposer can withdraw it.');
  if (decision === 'confirm') {
    validateAmount(db, claim, other, decimalCents(offset.amount));
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date());
    const at = new Date().toISOString();
    for (const item of [claim, other]) {
      (item.adjustments ||= []).push({
        id: randomUUID(), offsetId: offset.id, kind: 'offset', amount: offset.amount,
        reason: offset.reason, actor, date, at, otherClaimId: (item === claim ? other : claim).id,
      });
    }
  }
  offset.status = { confirm: 'confirmed', decline: 'declined', withdraw: 'withdrawn' }[decision];
  offset.decidedBy = actor;
  offset.decidedAt = new Date().toISOString();
  return offset;
}

module.exports = { proposeOffset, decideOffset };
