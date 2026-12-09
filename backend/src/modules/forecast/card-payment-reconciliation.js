'use strict';

const {
  belongsToAccount,
  postedDate,
} = require('../../../../lib/account-ledger');
const { bank } = require('../../../../lib/payment-names');
const { validDate } = require('../../../../lib/payroll');

const cents = (amount) => Math.round(amount * 100);
const issuer = (row) =>
  bank(
    [row.displayName, row.merchant, row.originalStatement]
      .filter(Boolean)
      .join(' '),
  );
const payment = (row) =>
  row.category === 'Credit Card Payment' &&
  !row.pending &&
  Number.isFinite(row.amount) &&
  validDate(postedDate(row));

function unmatchedCardPayments(db, account, cards, cutoff, date) {
  if (!cards.length) return [];
  const posted = db.transactions.filter(
    (row) => payment(row) && postedDate(row) <= date,
  );
  const linked = new Set(
    (db.transferLinks || [])
      .filter((row) => row.kind === 'card-payment')
      .map((row) => row.toTransactionId),
  );
  const debits = posted
    .filter(
      (row) =>
        row.amount < 0 && !row.transferLinkId && belongsToAccount(row, account),
    )
    .map((row) => ({ row, issuer: issuer(row) }));
  const credits = [];
  for (const card of cards) {
    const cardIssuer = bank([card.name, card.institution].join(' '));
    for (const row of posted) {
      if (row.amount <= 0 || linked.has(row.id) || !belongsToAccount(row, card))
        continue;
      const creditIssuer = cardIssuer || issuer(row);
      credits.push({
        row,
        card,
        candidates: debits.filter(
          (debit) =>
            cents(debit.row.amount) === -cents(row.amount) &&
            Math.abs(
              Date.parse(postedDate(row)) - Date.parse(postedDate(debit.row)),
            ) <=
              7 * 86400000 &&
            (!creditIssuer || !debit.issuer || creditIssuer === debit.issuer),
        ),
        issuer: creditIssuer,
      });
    }
  }
  const paired = new Set();
  const consumed = new Set();
  // Pair uniquely identified issuers before generic payment descriptions. No debit can settle two credits.
  for (const namedOnly of [true, false]) {
    const edges = credits
      .filter(({ row }) => !paired.has(row.id))
      .map((credit) => ({
        credit,
        candidates: credit.candidates.filter(
          (debit) =>
            !consumed.has(debit.row.id) &&
            (!namedOnly || (!!credit.issuer && credit.issuer === debit.issuer)),
        ),
      }));
    const uses = new Map();
    for (const edge of edges) {
      for (const { row } of edge.candidates)
        uses.set(row.id, (uses.get(row.id) || 0) + 1);
    }
    for (const { credit, candidates } of edges) {
      if (candidates.length !== 1 || uses.get(candidates[0].row.id) !== 1)
        continue;
      paired.add(credit.row.id);
      consumed.add(candidates[0].row.id);
    }
  }
  return credits
    .filter(({ row }) => !paired.has(row.id) && postedDate(row) > cutoff)
    .map(({ row, card, candidates }) => ({
      id: 'card-payment-awaiting-debit:' + row.id,
      date: postedDate(row),
      label: card.name + ' · payment awaiting chequing debit',
      amount: -row.amount,
      ambiguous: candidates.some(({ row }) => !consumed.has(row.id)),
    }));
}

module.exports = { unmatchedCardPayments };
