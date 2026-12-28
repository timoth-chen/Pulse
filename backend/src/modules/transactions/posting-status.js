"use strict";

const sourcePending = transaction => transaction.bankPostingEvidence?.pending ?? Boolean(transaction.pending);

function override(transaction, pending, actor, at) {
  transaction.bankPostingEvidence ??= {
    pending: Boolean(transaction.pending),
    postedDate: transaction.bankPostedDate || null,
  };
  transaction.pending = pending;
  if (pending === sourcePending(transaction)) delete transaction.postingStatusOverride;
  else transaction.postingStatusOverride = { pending, actor, at };
}

function confirm(transaction, original) {
  transaction.originalPostingEvidence ??= transaction.bankPostingEvidence ?? {
    pending: Boolean(transaction.pending),
    postedDate: transaction.bankPostedDate || null,
  };
  transaction.bankPostingEvidence = { pending: false, postedDate: original.bankPostedDate || original.date };
  transaction.pending = false;
  transaction.bankPostedDate = transaction.bankPostingEvidence.postedDate;
  transaction.bankOriginalStatement = original.originalStatement || original.merchant;
  delete transaction.postingStatusOverride;
}

module.exports = { sourcePending, override, confirm };
