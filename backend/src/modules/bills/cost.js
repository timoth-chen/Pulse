'use strict';

function amounts(bill, date) {
  const override = date && bill.occurrenceAmounts?.[date];
  const effective = date && bill.amountPeriods?.findLast(period => period.from <= date);
  const estimate = date && bill.estimateOverrides?.[date];
  const base = Math.round(Number(override ?? estimate ?? effective?.amount ?? bill.amount ?? bill.lastAmount ?? 0) * 100);
  const fee = Math.round(base * Number(bill.processingFeePercent || 0) / 100);
  return {
    baseAmount: base / 100,
    processingFee: fee / 100,
    amount: (base + fee) / 100,
    amountConfirmed: typeof override === 'number',
  };
}

function coveredBase(bill, date, transfers) {
  if (!bill.reimbursementId || !date || date < bill.coveredFrom) return 0;
  const row = transfers?.find(item => item.id === bill.reimbursementId);
  if (!row || row.cancelledOn || row.toPerson !== bill.person || row.endDate && date > row.endDate) return 0;
  return Math.min(amounts(bill,date).baseAmount, row.amount);
}

const cost = (bill, date) => amounts(bill, date).amount;
module.exports = cost;
module.exports.amounts = amounts;
module.exports.coveredBase = coveredBase;
