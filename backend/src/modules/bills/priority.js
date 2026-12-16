'use strict';

const { addDays } = require('../forecast/dates');

function status(rank, deadline, state, label = '') {
  return { rank, deadline, state, label };
}

function priority(row, today) {
  const due = row.dueDate || row.date || '';
  if (row.status === 'cancelled' || row.status === 'skipped' || row.settlementStatus === 'paid') {
    return status(6, due, 'resolved');
  }
  if (row.manualConfirmation === true || row.settlementStatus === 'asserted') {
    return status(6, due, 'awaiting-bank-match', 'Awaiting bank match');
  }
  if (row.type === 'paid') {
    return status(6, due, 'resolved');
  }
  if (due && due < today) {
    if (row.amount > 0 && row.outstandingVerified && row.direction !== 'incoming') {
      return status(0, due, 'overdue', 'Overdue');
    }
    return status(1, due, 'confirmation', 'Needs confirmation');
  }
  if (row.statement?.needsReview || row.type === 'bill' && row.estimate && !row.statement?.reviewed &&
      due && due <= addDays(today, 7)) {
    return status(2, due, 'statement', 'Check amount');
  }
  if (due === today) return status(3, due, 'due-today', 'Due today');
  if (due && due <= addDays(today, 7)) {
    return status(4, due, 'soon', 'Due soon');
  }
  return status(5, due, 'scheduled');
}

function comparePriority(a, b) {
  return a.priority.rank - b.priority.rank ||
    a.priority.deadline.localeCompare(b.priority.deadline) ||
    a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
}

module.exports = { priority, comparePriority };
