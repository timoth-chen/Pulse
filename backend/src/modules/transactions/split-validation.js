'use strict';

const { createHash } = require('node:crypto');
const validDate = value => require('../payroll/payroll').validDate(value);

function decimalCents(value) {
  const amount = Number(value);
  const minor = Math.round(amount * 100);
  if (typeof value === 'boolean' || !Number.isSafeInteger(minor) || Math.abs(amount * 100 - minor) > .000001)
    throw Error('Enter an amount with at most two decimals.');
  return BigInt(minor);
}

function revision(transaction) {
  return createHash('sha256').update(JSON.stringify(transaction.splits || [])).digest('hex');
}

function text(value, limit) {
  if (typeof value !== 'string' || value.length > limit) throw Error('Check split descriptions, owners, tags and notes.');
  return value.trim();
}

function target(value) {
  if (value == null) return undefined;
  if (value.type === 'bill' && typeof value.billId === 'string' && value.billId &&
      value.billId.length <= 160 && validDate(value.dueDate))
    return { type: 'bill', billId: value.billId, dueDate: value.dueDate };
  if (value.type === 'unallocated') return { type: 'unallocated' };
  if (value.type === 'rounding') return { type: 'rounding' };
  if (value.type === 'scheduled' && typeof value.transferId === 'string' && value.transferId &&
      value.transferId.length <= 160 && (validDate(value.dueDate) || value.dueDate === 'undated' ||
        /^\d{4}-(0[1-9]|1[0-2])$/.test(value.dueDate)))
    return { type: 'scheduled', transferId: value.transferId, dueDate: value.dueDate };
  if (value.type === 'claim' && typeof value.claimId === 'string' && value.claimId && value.claimId.length <= 160)
    return { type: 'claim', claimId: value.claimId };
  throw Error('Choose a valid bill occurrence or shared obligation.');
}

function validate(transaction, parts, canonical = value => value, { id, owners } = {}) {
  if (!Array.isArray(parts)) throw Error('Splits must be a list.');
  if (!parts.length) return [];
  if (parts.length > 100 || parts.length === 1 && !parts[0]?.settlement)
    throw Error('Use 2–100 split parts, or one linked allocation.');
  const previous = new Set((transaction.splits || []).map(part => part.allocationId).filter(Boolean));
  const seen = new Set();
  const cleaned = parts.map(part => {
    if (!part || typeof part !== 'object') throw Error('Enter each split part.');
    const category = text(canonical(text(part.category || transaction.category, 1000)), 1000);
    const person = text(part.person ?? '', 200);
    const minor = decimalCents(part.amount);
    if (!category || !minor)
      throw Error('Each part needs a category and a nonzero amount with at most two decimals.');
    if (person && owners && !owners.has(person)) throw Error('Choose a recognized owner for each allocation.');
    const allocationId = part.allocationId || id?.();
    if (part.allocationId && (!previous.has(part.allocationId) || seen.has(part.allocationId)))
      throw Error('A split allocation was duplicated or belongs to a different transaction.');
    if (allocationId) seen.add(allocationId);
    const merchant = text(part.merchant ?? '', 200);
    const tags = text(part.tags ?? '', 1000);
    const settlement = target(part.settlement);
    const original = transaction.splits?.find(row => row.allocationId === allocationId);
    if (part.settlement?.recognizeExpense) {
      const month = part.settlement.expenseMonth;
      if (settlement?.type !== 'scheduled' || minor >= 0 || transaction.pending || transaction.hidden ||
          (original && (original.amount !== part.amount || original.person !== person ||
          original.settlement?.transferId !== settlement.transferId || original.settlement.dueDate !== settlement.dueDate)) ||
          typeof month !== 'string' || !/^\d{4}-\d{2}$/.test(month) || !validDate(month + '-01') ||
          month > transaction.date.slice(0,7))
        throw Error('Choose a posted outgoing settlement and a valid expense month.');
      settlement.recognizeExpense = true;
      settlement.expenseMonth = month;
    } else if (original?.settlement?.recognizeExpense && settlement?.type === 'scheduled') {
      throw Error('Preserve the confirmed expense period when editing this settlement.');
    }
    return { category, person, amount: Number(minor) / 100, note: text(part.note ?? '', 3000),
      ...(allocationId ? { allocationId } : {}), ...(merchant ? { merchant } : {}),
      ...(tags ? { tags } : {}), ...(settlement ? { settlement } : {}) };
  });
  const total = cleaned.reduce((sum, part) => sum + BigInt(Math.round(part.amount * 100)), 0n);
  const parent = Math.round(Number(transaction.amount) * 100);
  if (!Number.isSafeInteger(parent) || total !== BigInt(parent))
    throw Error('Split parts must equal the signed transaction total exactly. Unallocated CAD ' +
      ((parent-Number(total))/100).toFixed(2) + '.');
  return cleaned;
}

module.exports = { validate, revision, decimalCents };
