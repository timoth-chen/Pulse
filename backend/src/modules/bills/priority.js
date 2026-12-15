'use strict';

const { addDays } = require('../forecast/dates');

function status(rank, deadline, state, label = '') {
  return { rank, deadline, state, label };
}

function priority(row, today) {
  const due = row.dueDate || row.date || '';
  if (row.status === 'unconfirmed' || row.settlementStatus === 'asserted') {
    return status(3, due, 'confirmation', 'Awaiting confirmation');
  }
  if (row.type === 'paid' || row.settlementStatus === 'paid' || row.status === 'cancelled' || row.status === 'skipped') {
    return status(6, due, 'resolved');
  }
  if (row.amount > 0 && row.direction !== 'incoming' && due) {
    if (due < today) return status(0, due, 'overdue', 'Overdue');
    if (due === today) return status(1, due, 'due-today', 'Due today');
  }
  if (row.statement?.needsReview) {
    return status(2, due, 'statement', 'Check statement amount');
  }
  if (due && due <= addDays(today, 7)) return status(4, due, 'soon');
  return status(5, due, 'scheduled');
}

function comparePriority(a, b) {
  return a.priority.rank - b.priority.rank ||
    a.priority.deadline.localeCompare(b.priority.deadline) ||
    a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
}

module.exports = { priority, comparePriority };
