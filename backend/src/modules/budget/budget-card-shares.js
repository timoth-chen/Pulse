'use strict';

const { allocate } = require('./budget-shares');
const { classify } = require('./budget-bill-classification');
const { expand } = require('../categories/categories');

function cardShares(db, month, owner) {
  if (!owner || !db.users.some(user => user.name === owner)) return {};
  const bills = db.bills.filter(bill => bill.budgetShares?.[owner] > 0);
  if (!bills.length) return {};
  const classified = classify(db);
  const applied = require('./budget-repayments').apply(classified, owner).transactions;
  const transactions = classified.transactions.filter(t =>
    t.date.startsWith(month) && !t.pending && !t.hidden);
  const cardCharges = expand(transactions.filter(t => t.amount < 0 && t.budgetBillId &&
    db.accounts.some(account => account.type === 'credit' &&
      ((t.accountId && account.id === t.accountId) || require('../accounts/account-names').matches(account,t.account)))));
  const result = {};
  for (const bill of bills) {
    const charges = cardCharges.filter(t => t.budgetBillId === bill.id &&
      t.category === bill.category && t.person === owner);
    if (!charges.length) continue;
    const portions = charges.flatMap(t => allocate(-t.amount, bill.budgetShares, owner));
    const own = portions.filter(part => part.person === owner).reduce((sum, part) => sum + Math.round(part.amount * 100), 0);
    const others = portions.filter(part => part.person !== owner).reduce((sum, part) => sum + Math.round(part.amount * 100), 0);
    const repaid = applied.filter(row =>
      row.budgetRepayment && row.budgetBillId === bill.id && row.person === owner &&
      row.date.startsWith(month) && row.amount > 0).reduce((sum, row) => sum + Math.round(row.amount * 100), 0);
    result[bill.id] = { own: own / 100, unreimbursed: Math.max(0, others - repaid) / 100 };
  }
  return result;
}
module.exports = { cardShares };
