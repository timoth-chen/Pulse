'use strict';

const businessDays = require('../../../../lib/canadian-business-days');
const calendar = require('../../../../lib/cash-calendar');
const { validDate } = require('../../../../lib/payroll');
const { providerDate } = require('./charge-dates');
const cost = require('./cost');
const { sync } = require('./matching');
const { active, agenda, dates } = require('./schedule');
const { isOccurrence } = require('./settlements');
const { candidates } = require('./candidates');

const fields = [
  'name', 'kind', 'category', 'amount', 'lastAmount', 'nextDueDate',
  'frequency', 'payFromAccountId', 'person', 'autopay', 'note', 'detectionKey',
  'processingFeePercent', 'status', 'startDate', 'endDate', 'billGroup',
  'matchMerchant', 'providerDueDate', 'paymentMethod',
  'providerScheduleAnchorDate', 'chargeLeadBusinessDays', 'providerEndOfMonth',
  'providerDueDayRule', 'linkedLoanId', 'statementDate',
  'amountReviewedStatementDate', 'budgetShares', 'budgetFeePerson', 'direction', 'settlementCounterparty',
];

module.exports = (app, {
  crud, requireAuth, getDb, readDb, saveDb, id, todayStr, addDays, round, steps,
}) => {
  crud(app, '/api/bills', 'bills', fields);

  app.get('/api/recurring-candidates', requireAuth, (req, res) => {
    res.json({ candidates: candidates(readDb(req), todayStr()) });
  });

  app.get('/api/bill-charge-date', requireAuth, (req, res) => {
    const date = String(req.query.provider || '');
    if (!validDate(date)) return res.status(400).json({ error: 'Choose a valid provider date.' });
    res.json({ providerDate: date, chargeDate: businessDays.shift(date, -3) });
  });

  app.get('/api/bills-agenda', requireAuth, (req, res) => {
    const date = String(req.query.date || '');
    if (!validDate(date)) return res.status(400).json({ error: 'Choose a valid date.' });
    const days = Number(req.query.days);
    sync(getDb(), date);
    const result = agenda(readDb(req), date, [30, 60, 90].includes(days) ? days : 30);
    const owner = String(req.query.scopeOwner || '');
    const sharedTransfers = calendar.occurrences(getDb(), date, result.end, owner, req.user.name)
      .filter((item) => !item.paid)
      .map(({ row, date: due }) => ({
        date: due,
        label: row.label,
        amount: row.amount,
        fromPerson: row.fromPerson || row.contact,
        toPerson: row.toPerson || row.contact,
      }));
    res.json({ ...result, sharedTransfers });
  });

  app.post('/api/bills/:id/pay', requireAuth, (req, res) => {
    const db = getDb();
    const bill = readDb(req).bills.find((record) => record.id === req.params.id);
    if (!bill) return res.status(404).json({ error: 'Not found' });
    const { amount, date } = req.body;
    if (amount !== undefined && (!Number.isFinite(Number(amount)) || Number(amount) < 0))
      return res.status(400).json({ error: 'Enter a nonnegative payment amount.' });
    if (date && !validDate(date))
      return res.status(400).json({ error: 'Enter a valid payment date.' });
    const paidDate = date || todayStr();
    const undated = bill.frequency === 'one-time' && !bill.nextDueDate && bill.paymentMethod !== 'chexy';
    const dueDate = undated ? paidDate : req.body.dueDate || bill.nextDueDate;
    if (!validDate(dueDate) || !active(bill, dueDate) ||
        (!undated && !isOccurrence(bill, dueDate)))
      return res.status(400).json({ error: 'Choose an active scheduled bill occurrence.' });
    const splitPayments = require('./settlements').splitPayments(db, paidDate);
    if (splitPayments.some(payment => payment.billId === bill.id && payment.dueDate === dueDate))
      return res.status(400).json({ error: 'This occurrence already has a recorded allocation. Link another payment to cover the balance.' });
    if (require('./settlements').occurrence(bill, dueDate, splitPayments, [], paidDate).offset > 0)
      return res.status(400).json({ error: 'This occurrence has an approved offset. Link a recorded payment for any balance that remains.' });
    if (db.billPayments.some((payment) => payment.billId === bill.id && payment.dueDate === dueDate))
      return res.status(400).json({ error: 'This bill occurrence is already paid.' });

    bill.lastAmount = amount === undefined ? cost(bill) : round(amount);
    bill.lastPaidAt = paidDate;
    db.billPayments.push({
      id: id(),
      billId: bill.id,
      name: bill.name,
      person: bill.person || '',
      date: paidDate,
      amount: bill.lastAmount,
      accountId: bill.payFromAccountId || '',
      dueDate,
      ...(bill.paymentMethod === 'chexy' ? { providerDueDate: providerDate(bill, dueDate) } : {}),
    });

    const step = steps[bill.frequency || 'monthly'];
    if (step && dueDate === bill.nextDueDate) {
      bill.scheduleAnchorDate ||= bill.nextDueDate;
      const next = dates(bill, addDays(dueDate, 1), addDays(dueDate, 370))[0];
      bill.nextDueDate = next || step(dueDate);
    } else if (!step) {
      bill.status = 'cancelled';
    }
    if (bill.paymentMethod === 'chexy')
      bill.providerDueDate = providerDate(bill, bill.nextDueDate) || bill.providerDueDate;
    saveDb();
    res.json({ ok: true, bill });
  });
};
