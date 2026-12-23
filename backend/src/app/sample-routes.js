'use strict';

const crypto = require('node:crypto');
const { find: findAccount } = require('../modules/accounts/account-names');
const { addDays, addMonths } = require('../modules/dashboard/period.cts');

function registerSampleRoutes(app, { requireAuth, getDb, saveDb, id, todayStr, nowIso, isTransferTx }) {
  app.post('/api/sample-data', requireAuth, (req, res) => {
    const db = getDb();
    const add = (key, item, keyFields) => {
      const dk = keyFields.map(f => item[f]).join('|');
      if (db[key].some(x => x._sampleKey === dk)) return 0;
      db[key].push({ id: id(), source: 'sample', _sampleKey: dk, createdAt: nowIso(), ...item }); return 1;
    };
    let n = 0;
    const chq = { name: 'Joint Chequing', type: 'checking', person: 'Household / Joint', institution: 'Demo Bank', balance: 3250 };
    n += add('accounts', chq, ['name']);
    const visa = { name: 'Visa', type: 'credit', person: 'Timothy', institution: 'Demo Bank', balance: 640, minimumPayment: 35, payFromAccountId: '' };
    n += add('accounts', visa, ['name']);
    const tfsa = { name: 'TFSA', type: 'investment', person: 'Timothy', institution: 'Demo Broker', balance: 12400 };
    n += add('accounts', tfsa, ['name']);
    const chqId = (findAccount(db, 'Joint Chequing') || {}).id || '';
    const visaAcct = findAccount(db, 'Visa'); if (visaAcct && !visaAcct.payFromAccountId) visaAcct.payFromAccountId = chqId;
    const txData = [
      ['2026-10-01','Payroll — Employer','Income','Joint Chequing','Timothy',3200],['2026-10-02','Payroll — Partner','Income','Joint Chequing','Partner',2600],
      ['2026-10-03','Landlord','Rent','Joint Chequing','Household / Joint',-1850],['2026-10-05','Loblaws','Groceries','Visa','Timothy',-142.18],
      ['2026-10-07','Toronto Hydro','Utilities','Joint Chequing','Household / Joint',-118.40],['2026-10-09','Shell','Gas & Transport','Visa','Partner',-64.20],
      ['2026-10-11','Restaurant — Dinner','Dining Out','Visa','Partner',-86.50],['2026-10-14','Metro','Groceries','Visa','Partner',-97.33],
      ['2026-10-16','Netflix','Subscriptions','Visa','Timothy',-16.99],['2026-10-18','TTC','Gas & Transport','Visa','Timothy',-35],
      ['2026-10-21','Amazon','Shopping','Visa','Timothy',-54.99],
    ];
    for (const [date, merchant, category, account, person, amount] of txData) {
      const tx = { date, merchant, category, account, person, amount, notes: 'Sample data', tags: 'sample' };
      tx.isTransfer = isTransferTx(tx);
      tx.dedupeKey = crypto.createHash('sha256').update(['sample', date, merchant, amount].join('|')).digest('hex');
      if (!db.transactions.some(t => t.dedupeKey === tx.dedupeKey)) { db.transactions.push({ id: id(), ...tx, source: 'sample', addedBy: req.user.name, createdAt: nowIso() }); n++; }
    }
    // Demo split: one Costco run, split across two categories and two people.
    const costcoKey = crypto.createHash('sha256').update(['sample','2026-10-22','Costco',-200].join('|')).digest('hex');
    if (!db.transactions.some(t => t.dedupeKey === costcoKey)) {
      db.transactions.push({ id: id(), date: '2026-10-22', merchant: 'Costco', category: 'Groceries', account: 'Visa',
        person: 'Household / Joint', amount: -200, notes: 'Sample data (split)', tags: 'sample', isTransfer: false,
        splits: [ { category: 'Groceries', person: 'Timothy', amount: -120, note: 'Food' },
                  { category: 'Household Supplies', person: 'Partner', amount: -80, note: 'Household' } ],
        dedupeKey: costcoKey, source: 'sample', addedBy: req.user.name, createdAt: nowIso() }); n++;
    }
    // Demo lend between partners: Timothy covered Partner by $50 (record only, no account balances touched).
    if (!db.transfers.some(t => t._sampleKey === 'lend-demo')) {
      db.transfers.push({ id: id(), date: '2026-10-22', amount: 50, kind: 'lend', fromPerson: 'Timothy', toPerson: 'Partner',
        fromAccountId: '', toAccountId: '', fromAccountName: '', toAccountName: '', note: 'Sample: covered a purchase',
        updateBalances: false, source: 'sample', _sampleKey: 'lend-demo', addedBy: req.user.name, createdAt: nowIso() }); n++;
    }
    n += add('budgets', { category: 'Groceries', monthlyLimit: 600 }, ['category']);
    n += add('budgets', { category: 'Dining Out', monthlyLimit: 150 }, ['category']);
    n += add('budgets', { category: 'Shopping', monthlyLimit: 100 }, ['category']);
    n += add('buckets', { name: 'Emergency fund', targetAmount: 10000, currentAmount: 4200, accountId: chqId }, ['name']);
    n += add('buckets', { name: 'Trip', targetAmount: 3000, currentAmount: 850, accountId: chqId }, ['name']);
    n += add('bills', { name: 'Rent', kind: 'fixed', category: 'Rent', amount: 1850, nextDueDate: addMonths(todayStr().slice(0,7)+'-01', 1), frequency: 'monthly', payFromAccountId: chqId, autopay: false }, ['name']);
    n += add('bills', { name: 'Toronto Hydro', kind: 'variable', category: 'Utilities', amount: 120, lastAmount: 118.40, nextDueDate: addDays(todayStr(), 10), frequency: 'monthly', payFromAccountId: chqId, autopay: true }, ['name']);
    n += add('bills', { name: 'Internet', kind: 'fixed', category: 'Utilities', amount: 85, nextDueDate: addDays(todayStr(), 6), frequency: 'monthly', payFromAccountId: chqId, autopay: true }, ['name']);
    n += add('holdings', { name: 'Broad Market ETF', symbol: 'XEQT', assetType: 'ETF', account: 'TFSA', currentValue: 8200, costBasis: 7100, person: 'Timothy' }, ['symbol']);
    n += add('holdings', { name: 'US Index ETF', symbol: 'VFV', assetType: 'ETF', account: 'TFSA', currentValue: 4200, costBasis: 3900, person: 'Timothy' }, ['symbol']);
    n += add('loans', { name: 'Car loan', lender: 'Demo Auto Finance', type: 'Auto', originalAmount: 24000, balance: 13800, apr: 5.9, monthlyPayment: 385, nextDueDate: addDays(todayStr(), 12), payFromAccountId: chqId, person: 'Household / Joint' }, ['name']);
    n += add('loans', { name: 'Student loan', lender: 'NSLSC', type: 'Student', originalAmount: 15000, balance: 6200, apr: 0, monthlyPayment: 180, nextDueDate: addDays(todayStr(), 20), payFromAccountId: chqId, person: 'Timothy' }, ['name']);
    saveDb(); res.json({ added: n });
  });
  app.delete('/api/sample-data', requireAuth, (_req, res) => {
    const db = getDb();
    for (const k of ['transactions','accounts','budgets','buckets','bills','holdings','loans','transfers']) db[k] = db[k].filter(x => x.source !== 'sample');
    saveDb(); res.json({ ok: true });
  });
}

module.exports = { registerSampleRoutes };
