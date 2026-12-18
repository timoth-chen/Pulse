'use strict';

const { history } = require('../../../../lib/account-ledger');
const { historyDate } = require('../../../../lib/account-overview');
const { ownerMatches } = require('../../../../lib/owner-scope');

function editableObservations(db, record, kind, owner, today) {
  const key = kind + ':' + record.id;
  const stored = (db.balanceHistory || []).filter(point =>
    point.key === key && !point.deleted &&
    !['transaction-ledger', 'loan-payment-ledger', 'statement-ledger', 'snapshot-ledger', 'closed-balance-import'].includes(point.source));
  const latest = stored.map(historyDate).sort().at(-1);
  const currentDates = [record.balanceAsOf, record.transactionBalanceAnchor?.asOf,
    record.paymentBalanceAnchor?.asOf].filter(Boolean);
  const cutoff = [...(currentDates.length ? currentDates : [latest]), today].filter(Boolean).sort()[0];
  const visible = new Set(history(db, today));
  return stored.filter(point => visible.has(point) && historyDate(point) < cutoff &&
    ownerMatches(point.owners?.length ? point.owners : point.person, owner))
    .sort((a, b) => b.at.localeCompare(a.at));
}

function observationView(point) {
  return {
    id: point.id || null, at: point.at, date: historyDate(point),
    balanceCents: point.balanceCents, source: point.source || 'recorded',
    revision: (point.corrections || []).length,
  };
}

function correctObservation(db, record, kind, owner, today, input, actor) {
  const matches = editableObservations(db, record, kind, owner, today).filter(point =>
    (point.id || null) === input.id && point.at === input.at);
  const point = matches.length === 1 ? matches[0] : null;
  if (!point || point.balanceCents !== input.expectedBalanceCents ||
      (point.corrections || []).length !== input.revision) {
    throw Error('This historical observation changed or is unavailable. Reload the account.');
  }
  const balanceCents = Math.round(input.balance * 100);
  if (input.confirmBalance !== true || typeof input.balance !== 'number' || !Number.isSafeInteger(balanceCents) ||
      Math.abs(input.balance * 100 - balanceCents) > 0.00001 ||
      input.balanceAsOf !== historyDate(point)) {
    throw Error('Enter a valid observed CAD balance for the original date.');
  }
  if (point.balanceCents !== balanceCents) {
    point.corrections ||= [];
    point.corrections.push({
      previousBalanceCents: point.balanceCents, balanceCents,
      correctedAt: new Date().toISOString(), correctedBy: actor,
    });
    point.balanceCents = balanceCents;
  }
  return observationView(point);
}

module.exports = { editableObservations, observationView, correctObservation };
