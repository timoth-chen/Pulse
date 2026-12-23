'use strict';

const { addDays } = require('../dashboard/period.cts');

function registerCoverageRoutes(app, { requireAuth, getDb, readDb, todayStr, round, steps }) {
  function occurrences(billLike, fromStr, days) {
    // returns due dates in (from-1 ... from+days], counting overdue first occurrence
    const out = []; let d = billLike.nextDueDate; if (!d) return out;
    const end = addDays(fromStr, days);
    let guard = 0;
    while (d <= end && guard++ < 120) {
      out.push(d);
      const step = steps[billLike.frequency || 'monthly'];
      if (!step) break;
      d = step(d);
      if ((billLike.frequency === 'monthly' || !billLike.frequency) && out.length >= 2 && billLike._monthlyOnly) break;
    }
    return out;
  }

  function coverageFor(db, account, days = 30) {
    const from = todayStr();
    const billsDue = db.bills.filter(b => (b.payFromAccountId || '') === account.id)
      .flatMap(b => occurrences(b, from, days).filter(d=>require('../bills/schedule').active(b,d)).map(d => ({ kind: 'Bill', name: b.name, date: d, amount: require('../bills/cost')(b,d) })));
    const firstChecking = db.accounts.find(a => a.type === 'checking');
    const billsUnassigned = account.id === (firstChecking && firstChecking.id)
      ? db.bills.filter(b => !b.payFromAccountId).flatMap(b => occurrences(b, from, days).filter(d=>require('../bills/schedule').active(b,d)).map(d => ({ kind: 'Bill (unassigned — counted here)', name: b.name, date: d, amount: require('../bills/cost')(b,d) }))) : [];
    const loanDue = db.loans.filter(l => (l.payFromAccountId || '') === account.id && l.nextDueDate && l.nextDueDate <= addDays(from, days) && !require('../bills/schedule').loanIsScheduled(db,l.id,l.nextDueDate))
      .map(l => ({ kind: 'Loan payment', name: l.name, date: l.nextDueDate, amount: Number(l.monthlyPayment) || 0 }));
    const creditDue = db.accounts.filter(a => a.type === 'credit' && a.payFromAccountId === account.id && a.minimumPayment)
      .map(a => ({ kind: 'Credit card minimum', name: a.name, date: from, amount: Number(a.minimumPayment) || 0 }));
    const obligations = [...billsDue, ...billsUnassigned, ...loanDue, ...creditDue].sort((a, b) => a.date.localeCompare(b.date));
    const totalObligations = round(obligations.reduce((s, o) => s + o.amount, 0));
    const balance = Number(account.balance) || 0;
    return { account: { id: account.id, name: account.name, person: account.person || '', balance },
      days, obligations, totalObligations, safeToSpend: round(balance - totalObligations),
      enough: balance >= totalObligations, shortfall: round(Math.max(0, totalObligations - balance)) };
  }
  app.get('/api/coverage', requireAuth, (req, res) => {
    const view=readDb(req);
    const checking = view.accounts.filter(a => a.type === 'checking' && !a.archived);
    const whoIOwe = [
      ...view.loans.map(l => ({ who: l.lender || l.name, what: l.name, amount: round(Number(l.balance) || 0), kind: 'Loan' })),
      ...view.accounts.filter(a => a.type === 'credit').map(a => ({ who: a.institution || a.name, what: a.name, amount: round(Number(a.balance) || 0), kind: 'Credit card' })),
      ...view.bills.filter(b => b.nextDueDate && b.nextDueDate < todayStr()).map(b => ({ who: b.name, what: 'Overdue bill', amount: round(Number(b.amount) || 0), kind: 'Overdue bill' })),
    ].filter(x => x.amount > 0).sort((a, b) => b.amount - a.amount);
    res.json({ checkingCoverage: checking.map(a => coverageFor(getDb(), a, 30)),
      whoIOwe, totalOwed: round(whoIOwe.reduce((s, x) => s + x.amount, 0)) });
  });
  app.post('/api/funds-check',requireAuth,(req,res)=>{const account=readDb(req).accounts.find(a=>a.id===req.body.accountId&&a.type==='checking');if(!account)return res.status(400).json({error:'Choose a chequing account in this owner view.'});try{if(req.body.start)return res.json(require('./cash-plan').project(getDb(),account,req.body));const c=coverageFor(getDb(),account,30),amount=Number(req.body.amount);if(!Number.isFinite(amount)||amount<0)throw Error('Enter a nonnegative purchase amount.');res.json({...c,purchaseAmount:amount,canAfford:amount<=c.safeToSpend,safeAfterPurchase:round(c.safeToSpend-amount),message:'Recorded balance minus known payments: '+round(c.safeToSpend-amount)+' after this purchase. Open Funds Check for dated income, spending and purchase projections.'});}catch(error){res.status(400).json({error:error.message});}});
}

module.exports = { registerCoverageRoutes };
