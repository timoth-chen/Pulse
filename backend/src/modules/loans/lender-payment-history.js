'use strict';

const { validDate } = require('../payroll/payroll');
const { historyDate } = require('../accounts/overview');
const { editableObservations, correctObservation } = require('../accounts/historical-observations');

const dayMilliseconds = 86400000;
const cents = amount => Math.round(amount * 100);

// The provider supplies payment amounts and dates. Daily simple interest is a
// scenario until the lender supplies the allocation and accrual conventions.
function estimatePrincipalHistory(loan, payments) {
  if (!validDate(loan.startDate) || !Number.isFinite(loan.apr) || loan.apr < 0 ||
      !Number.isFinite(loan.originalAmount) || loan.originalAmount <= 0) {
    throw Error('The lender start date, APR and original principal are required.');
  }
  let prior = loan.startDate;
  let principal = cents(loan.originalAmount);
  return [...payments].sort((left, right) => left.date.localeCompare(right.date)).map(payment => {
    if (!validDate(payment.date) || payment.date <= prior ||
        !Number.isFinite(payment.amount) || payment.amount <= 0) {
      throw Error('Expected distinct lender payment dates and positive payment amounts.');
    }
    const days = (Date.parse(payment.date) - Date.parse(prior)) / dayMilliseconds;
    const interest = Math.round(principal * (loan.apr / 100) * days / 365);
    const reduction = cents(payment.amount) - interest;
    if (reduction <= 0 || reduction > principal) throw Error('Payment history requires a separate lender allocation.');
    principal -= reduction;
    prior = payment.date;
    return {
      date: payment.date, amount: payment.amount, interest: interest / 100,
      principal: reduction / 100, balance: principal / 100, estimated: true,
    };
  });
}

function applyEstimatedPrincipalHistory(db, loan, { from, before, today, actor }) {
  const reviewed = loan.reviewedPaymentHistory;
  if (!reviewed?.source || !Array.isArray(reviewed.payments) ||
      !validDate(from) || !validDate(before) || from >= before || before > today) {
    throw Error('The reviewed lender history and historical dates are required.');
  }
  const payments = estimatePrincipalHistory(loan, reviewed.payments);
  const eligible = editableObservations(db, loan, 'loan', actor, today).filter(point =>
    point.source === 'balance-csv' && historyDate(point) >= from && historyDate(point) < before);
  const changes = eligible.map(point => {
    const date = historyDate(point);
    const payment = payments.findLast(row => row.date <= date);
    if (!payment) throw Error('The payment history does not cover the original observation.');
    return { point, date, payment, originalBalanceCents: point.balanceCents };
  });
  for (const { point, date, payment, originalBalanceCents } of changes) {
    correctObservation(db, loan, 'loan', actor, today, {
      id: point.id || null, at: point.at, expectedBalanceCents: point.balanceCents,
      revision: (point.corrections || []).length, balance: payment.balance,
      balanceAsOf: date, confirmBalance: true,
    }, actor);
    point.estimatedPrincipalEvidence = {
      source: reviewed.source, calculationDate: payment.date, method: reviewed.method,
      originalSource: point.source, originalBalanceCents,
    };
    point.source = 'Estimated loan amortization';
  }
  return changes.length;
}

module.exports = { estimatePrincipalHistory, applyEstimatedPrincipalHistory };
