'use strict';

const { ownerKey, ownerMatches, recordOwners } = require('../../app/owner-scope');
const schedule = require('../bills/schedule');
const { remainingScheduled, splitPayments } = require('../bills/settlements');

function possiblePayer(db, account, item) {
  const owners = recordOwners(item, db);
  if (owners.some(owner => ['__joint__', '__unassigned__'].includes(ownerKey(owner)))) return true;
  const payers = recordOwners(account, db);
  return payers.some(payer => ['__joint__', '__unassigned__'].includes(ownerKey(payer)) ||
    ownerMatches(owners, payer));
}

function unassignedBills(db, account, start, end, asOf) {
  const allocations = splitPayments(db, asOf);
  return db.bills.flatMap(bill => {
    if (bill.payFromAccountId || !possiblePayer(db, account, bill)) return [];
    const upcoming = schedule.dates(bill, start, end).flatMap(date => {
      if (!schedule.active(bill, date)) return [];
      const amount = remainingScheduled(db, bill, date, allocations, asOf);
      return amount > 0 ? [{ date, amount }] : [];
    });
    if (!upcoming.length) return [];
    return [{
      id: bill.id, name: bill.name, owner: bill.person || '',
      paymentMethod: bill.providerMethod || (bill.paymentMethod === 'chexy' ? 'Chexy' : 'Direct'),
      upcoming,
    }];
  });
}

module.exports = { possiblePayer, unassignedBills };
