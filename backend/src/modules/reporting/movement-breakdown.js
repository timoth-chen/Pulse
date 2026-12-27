"use strict";

const { expand, flowKind } = require("../categories/categories");

function movementBreakdown(transactions, categories) {
  const totals = {
    incoming: 0, outgoing: 0, grossSpending: 0, refunds: 0, insurance: 0,
    otherCredits: 0, sharedReceived: 0, sharedSent: 0, advances: 0,
    internalIn: 0, internalOut: 0, cardPayments: 0, investmentIn: 0, investmentOut: 0,
  };
  for (const transaction of transactions) {
    if (transaction.pending || transaction.hidden) continue;
    const cash = Math.round(transaction.amount * 100);
    if (cash > 0) totals.incoming += cash;
    else totals.outgoing -= cash;
    for (const part of expand([transaction])) {
      const amount = Math.round(part.amount * 100);
      const kind = flowKind(part, categories);
      if (kind === "expense") {
        if (amount < 0) totals.grossSpending -= amount;
        else if (part.creditKind === "insurance") totals.insurance += amount;
        else if (part.creditKind === "merchant-refund") totals.refunds += amount;
        else totals.otherCredits += amount;
      } else if (kind === "transfer") {
        if (part.sharedContribution || part.settlement?.type === "scheduled" || part.settlement?.type === "rounding" || part.settlement?.type === "claim" || part.settlement?.type === "bill") {
          if (amount > 0) totals.sharedReceived += amount;
          else totals.sharedSent -= amount;
        } else if (part.category === "Credit Card Payment") {
          if (amount > 0) totals.cardPayments += amount;
        } else if (part.investmentActivityId || part.category === "Investment Transfer") {
          if (amount > 0) totals.investmentIn += amount;
          else totals.investmentOut -= amount;
        } else if (amount > 0) totals.internalIn += amount;
        else totals.internalOut -= amount;
      }
    }
  }
  return Object.fromEntries(Object.entries(totals).map(([key, cents]) => [key, cents / 100]));
}

module.exports = { movementBreakdown };
