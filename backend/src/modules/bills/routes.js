'use strict';

const businessDays = require('../../financial/canadian-business-days');
const calendar = require('./scheduled-transfers');
const { validDate } = require('../payroll/payroll');
const { providerDate } = require('./charge-dates');
const cost = require('./cost');
const { sync } = require('./matching');
const { active, agenda, dates } = require('./schedule');
const { isOccurrence, occurrence, splitPayments } = require('./settlements');
const { correct } = require('./payment-corrections');
const { candidates } = require('./candidates');

const fields = [
  'name', 'kind', 'category', 'amount', 'lastAmount', 'nextDueDate',
  'frequency', 'payFromAccountId', 'person', 'autopay', 'note', 'detectionKey',
  'processingFeePercent', 'status', 'startDate', 'endDate', 'billGroup',
  'matchMerchant', 'providerDueDate', 'paymentMethod',
  'providerScheduleAnchorDate', 'chargeLeadBusinessDays', 'providerEndOfMonth',
  'providerDueDayRule', 'linkedLoanId', 'statementDate',
  'amountReviewedStatementDate', 'budgetShares', 'budgetFeePerson', 'direction', 'settlementCounterparty', 'lease', 'reimbursementId', 'insurancePolicy', 'providerMethod', 'coveredFrom',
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
    const view = readDb(req);
    const history = Number(req.query.history);
    const result = agenda(view, date, [30, 60, 90].includes(days) ? days : 30,
      req.query.history === "all" ? null : [90, 365].includes(history) ? history : 30);
    const owner = String(req.query.scopeOwner || '');
    const sharedTransfers = calendar.transferEntries(getDb(), view, result.historyFrom,
      result.end, owner, req.user.name, date, { includeUndated: true });
    // Keep outstanding one-time transfers visible beyond the agenda and history windows.
    const outside = getDb().scheduledTransfers.filter(row => row.frequency === 'once' && row.date &&
      !row.cancelledOn && !row.paidDates?.includes(row.date) &&
      calendar.visible(row,owner,req.user.name) && (row.date < result.historyFrom || row.date > result.end));
    for (const row of outside) {
      const entries = calendar.transferEntries(getDb(), view, row.date, row.date, owner, req.user.name, date);
      const entry = entries.find(item => item.id === row.id);
      if (entry && !entry.paid && !entry.cancelled) sharedTransfers.push(entry);
    }
    res.json({ ...result, sharedTransfers });
  });

  app.put('/api/bills/:id/occurrence-amount', requireAuth, (req, res) => {
    const db = getDb();
    const bill = readDb(req).bills.find(record => record.id === req.params.id);
    if (!bill) return res.status(404).json({ error: 'Bill unavailable in this owner view.' });
    const { dueDate, amount, applyTo } = req.body;
    const today = todayStr();
    if (!validDate(dueDate) || dueDate < today || !isOccurrence(bill, dueDate) ||
        !active(bill, dueDate) || !['occurrence', 'future', 'estimate'].includes(applyTo)) {
      return res.status(400).json({ error: 'Choose an upcoming bill occurrence.' });
    }
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0 ||
        amount > 1e9 || round(amount) !== amount) {
      return res.status(400).json({ error: 'Enter a nonnegative amount with up to two decimal places.' });
    }
    const explicit = splitPayments(db, today);
    const protectedDates = new Set([
      ...db.billPayments.filter(payment => payment.billId === bill.id).map(payment => payment.dueDate),
      ...explicit.filter(payment => payment.billId === bill.id).map(payment => payment.dueDate),
      ...Object.keys(bill.settlementOccurrences || {}),
    ]);
    const state = occurrence(bill, dueDate, explicit, db.billPayments, today);
    const variablePartial = bill.kind === 'variable' && state.status === 'partial' && !state.offset &&
      !bill.settlementOccurrences?.[dueDate]?.ownerConfirmation;
    if (protectedDates.has(dueDate) && !variablePartial) {
      return res.status(409).json({ error: 'This occurrence has payment or settlement history. Its amount is locked.' });
    }
    const draft = structuredClone(bill);
    const amounts = { ...draft.occurrenceAmounts };
    if (applyTo === 'estimate') {
      if(bill.kind!=='variable')return res.status(400).json({error:'Choose a variable bill to edit its estimate.'});
      draft.estimateOverrides = {...draft.estimateOverrides, [dueDate]:amount};
    } else if (applyTo === 'occurrence') {
      amounts[dueDate] = amount;
    } else {
      for (const date of protectedDates) {
        if (date && date >= dueDate && !Object.hasOwn(amounts, date)) {
          amounts[date] = cost.amounts(bill, date).baseAmount;
        }
      }
      if(bill.kind==='variable'){
        if(draft.estimateOverrides)delete draft.estimateOverrides[dueDate];
      }else delete amounts[dueDate];
      draft.amountPeriods = [...(draft.amountPeriods || []).filter(period => period.from < dueDate),
        { from: dueDate, amount }];
    }
    draft.occurrenceAmounts = amounts;
    if (variablePartial) {
      const updated = cost.amounts(draft, dueDate);
      if (updated.amount < state.settled)
        return res.status(400).json({error:'The total must cover the amount already paid.'});
    }
    Object.assign(bill, draft);
    saveDb();
    res.json({ dueDate, ...cost.amounts(bill, dueDate) });
  });

  app.post('/api/bills/:id/pay', requireAuth, (req, res) => {
    const db = getDb();
    const bill = readDb(req).bills.find((record) => record.id === req.params.id);
    if (!bill) return res.status(404).json({ error: 'Not found' });
    const { amount, date } = req.body;
    if (amount !== undefined && (!Number.isFinite(Number(amount)) || Number(amount) < 0))
      return res.status(400).json({ error: 'Enter a nonnegative payment amount.' });
    if (date && (!validDate(date) || date > todayStr()))
      return res.status(400).json({ error: 'Enter a valid payment date.' });
    const paidDate = date || todayStr();
    const undated = bill.frequency === 'one-time' && !bill.nextDueDate && bill.paymentMethod !== 'chexy';
    const dueDate = undated ? paidDate : req.body.dueDate || bill.nextDueDate;
    if (!validDate(dueDate) || !active(bill, dueDate) ||
        (!undated && !isOccurrence(bill, dueDate)))
      return res.status(400).json({ error: 'Choose an active scheduled bill occurrence.' });
    const explicit = splitPayments(db, paidDate);
    if (explicit.some(payment => payment.billId === bill.id && payment.dueDate === dueDate))
      return res.status(400).json({ error: 'This occurrence already has a recorded allocation. Link another payment to cover the balance.' });
    if (occurrence(bill, dueDate, explicit, [], paidDate).offset > 0)
      return res.status(400).json({ error: 'This occurrence has an approved offset. Link a recorded payment for any balance that remains.' });
    if (db.billPayments.some((payment) => payment.billId === bill.id && payment.dueDate === dueDate))
      return res.status(400).json({ error: 'This bill occurrence is already paid.' });
    const { amount: expected, amountConfirmed } = cost.amounts(bill, dueDate);
    if (amount !== undefined && round(amount) < expected && (bill.kind !== 'variable' || amountConfirmed)) {
      return res.status(400).json({ error: 'Link the posted part payment from Transactions to keep the remaining balance open.' });
    }

    bill.lastAmount = amount === undefined ? expected : round(amount);
    bill.lastPaidAt = paidDate;
    const payment = {
      id: id(),
      billId: bill.id,
      name: bill.name,
      person: bill.person || '',
      date: paidDate,
      recordedAt: new Date().toISOString(),
      amount: bill.lastAmount,
      accountId: bill.payFromAccountId || '',
      direction: bill.direction || 'outgoing',
      timing: paidDate < dueDate ? 'early' : paidDate > dueDate ? 'late' : 'on-time',
      dueDate,
      ...(bill.frequency === 'one-time' && { closure: { status: bill.status || 'active' } }),
      ...(bill.paymentMethod === 'chexy' ? { providerDueDate: providerDate(bill, dueDate) } : {}),
    };
    db.billPayments.push(payment);

    const step = steps[bill.frequency || 'monthly'];
    if (step && dueDate === bill.nextDueDate) {
      bill.scheduleAnchorDate ||= bill.nextDueDate;
      const next = dates(bill, addDays(dueDate, 1), addDays(dueDate, 370))[0];
      bill.nextDueDate = next || step(dueDate);
    } else if (!step) {
      if (payment.closure) bill.paymentClosureId = payment.id;
      bill.status = 'cancelled';
    }
    if (bill.paymentMethod === 'chexy')
      bill.providerDueDate = providerDate(bill, bill.nextDueDate) || bill.providerDueDate;
    saveDb();
    res.json({ ok: true, bill, payment });
  });

  app.post('/api/bills/:id/payments/:paymentId/correct', requireAuth, (req, res) => {
    const db = getDb();
    const bill = readDb(req).bills.find(row => row.id === req.params.id);
    if (!bill) return res.status(404).json({ error: 'Bill unavailable in this owner view.' });
    const result = correct(db, bill, req.params.paymentId, {
      transactionId: String(req.body?.transactionId || ''),
      today: todayStr(), actor: req.user.name, id: id(),
    });
    if (result.error) return res.status(409).json(result);
    try {
      saveDb();
    } catch {
      return res.status(500).json({ error: 'Could not correct the payment. Reload and try again.' });
    }
    res.json(result);
  });

  app.get('/api/bills-overview', requireAuth, (req, res) => {
    const view=readDb(req);
    const date=todayStr();
    const schedule=require('./schedule');
    const bills = view.bills.filter(b=>schedule.active(b,date)).map(b => ({ ...b, overdue: b.nextDueDate && b.nextDueDate < date,
      dueInDays: b.nextDueDate ? Math.round((new Date(b.nextDueDate) - new Date(date)) / 864e5) : null }));
    const fixed = bills.filter(b => b.kind !== 'variable');
    const variable = bills.filter(b => b.kind === 'variable');
    const monthlyEstimate = list => round(list.reduce((s, b) => {
      const perMonth = { weekly: 52 / 12, biweekly: 26 / 12, monthly: 1, quarterly: 1 / 3, semiannual: 1 / 6, yearly: 1 / 12, 'one-time': 0 }[b.frequency || 'monthly'] ?? 1;
      return s + require('./cost')(b,b.nextDueDate || date) * perMonth;
    }, 0));
    res.json({ bills: bills.sort((a, b) => String(a.nextDueDate).localeCompare(String(b.nextDueDate))),
      fixedMonthly: monthlyEstimate(fixed), variableMonthly: monthlyEstimate(variable),
      totalMonthly: monthlyEstimate(bills), next30DaysTotal: round(schedule.agenda(view,date).upcoming
        .filter(row=>row.type==='bill'&&row.status==='upcoming').reduce((sum,row)=>sum+row.amount,0)) });
  });
};
