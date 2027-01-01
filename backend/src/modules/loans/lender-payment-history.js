'use strict';

const { validDate } = require('../payroll/payroll');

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

module.exports = { estimatePrincipalHistory };
