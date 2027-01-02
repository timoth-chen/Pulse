'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { emptyDb } = require('../backend/src/database/storage');
const { overview } = require('../backend/src/modules/accounts/overview');
const { build, storeSeries } = require('../backend/src/modules/investments/investment-history');

const row = (id, date, shares, netCashAmount, extra = {}) => ({
  id, accountId: 'portfolio', date, activityType: 'Trade', currency: 'CAD', netCashAmount,
  raw: { symbol: 'SYN', quantity: shares }, ...extra,
});
function fixture() {
  const db = emptyDb();
  db.accounts = [{ id: 'portfolio', name: 'Synthetic brokerage', person: 'Avery', type: 'investment', balance: 167,
    investmentActivityBaseline: { openingCash: 100 } }];
  db.investmentActivities = [row('purchase', '2026-10-01', 1, -100), row('sale', '2026-11-19', -1, 160),
    row('dividend', '2026-11-21', 0, 7, { activityType: 'Dividend' })];
  storeSeries(db, { providerSymbol: 'SYN', currency: 'CAD', points: [{ date: '2026-10-01', close: 100 },
    { date: '2026-11-10', close: 150 }, { date: '2026-11-11', close: 150 }, { date: '2026-11-18', close: 159 }] });
  db.investmentHistoryRuns = [build(db, 'portfolio', { end: '2026-12-11', mappings: [{ symbol: 'SYN', providerSymbol: 'SYN', currency: 'CAD' }] }, { today: '2026-12-11' })];
  db.balanceHistory = [{ key: 'account:portfolio', at: '2026-11-10T00:00:00Z', balanceCents: 15000, person: 'Avery', group: 'investments' },
    { key: 'account:portfolio', at: '2026-12-11T00:00:00Z', balanceCents: 16700, person: 'Avery', group: 'investments' }];
  return db;
}
const totals = result => Object.fromEntries(result.rows.map(row => [row.kind, row.amount]));
const report = (db, extra = {}) => overview(db, { owner: 'Avery', today: '2026-12-11', period: '1m', includeAttribution: true, ...extra }).attribution;

test('rolling attribution uses the matching broker dates of after-midnight captures and requires complete cash evidence', () => {
  const db = emptyDb();
  const account = { id: 'demo', name: 'Demo TFSA', person: 'Avery', type: 'investment',
    brokerAccountId: 'demo-broker', balance: 117, balanceAsOf: '2027-01-01' };
  db.accounts = [account];
  db.balanceHistory = [
    { at: '2026-12-01T08:00:00Z', balanceCents: 10500 },
    { at: '2027-01-02T08:00:00Z', balanceCents: 11700 },
  ].map(row => ({ ...row, key: 'account:demo', person: 'Avery', group: 'investments' }));
  db.investmentSnapshots = [{
    date: '2026-11-30', holdingId: 'demo-stock', accountId: 'demo', person: 'Avery', valueCAD: 100,
    currency: 'CAD', source: 'IBKR Flex closing statement',
  }];
  db.investmentActivities = [{
    accountId: 'demo', date: '2026-12-10', activityType: 'Dividend', currency: 'CAD', netCashAmount: 4,
  }];
  db.investmentImports = [{ id: 'demo-statement', kind: 'flex', status: 'saved', brokerVerified: true,
    flex: { valuationApplied: true }, accountId: 'demo', owner: 'Avery', brokerAccountId: account.brokerAccountId,
    brokerStatement: {
      from: '2026-11-01', end: '2027-01-01', closing: 117, balances: [{ currency: 'CAD', amount: 9 }],
      events: [{ kind: 'Dividends', date: '2026-12-10', currency: 'CAD', amount: 4 }],
      nav: [
        { date: '2026-11-30', valueCAD: 105, stockCAD: 100, cashCAD: 5, accruedCAD: 0 },
        { date: '2026-12-01', valueCAD: 106, stockCAD: 101, cashCAD: 5, accruedCAD: 0 },
        { date: '2027-01-01', valueCAD: 117, stockCAD: 108, cashCAD: 9, accruedCAD: 0 },
      ],
    },
  }];
  const rolling = () => report(db, { today: '2027-01-02' });
  const result = rolling();
  assert.equal(result.openingDate, '2026-12-01');
  assert.equal(result.closingDate, '2027-01-02');
  assert.equal(result.investmentCoverage.details[0].brokerOpening, '2026-11-30');
  assert.equal(result.investmentCoverage.details[0].brokerThrough, '2027-01-01');
  assert.deepEqual(totals(result), { unrealized: 8, dividends: 4 });
  assert.equal(result.unexplained, 0);
  assert.equal(db.balanceHistory[0].at, '2026-12-01T08:00:00Z');
  db.investmentActivities.pop();
  assert.equal(rolling().unexplained, 12);
});

test('silver revaluation requires unique spot evidence matching both recorded observations', () => {
  const db = emptyDb();
  db.accounts = [{ id: 'metal', name: 'Demo metal', type: 'other', person: 'Avery', balance: 102.16 }];
  const valuations = [
    { date: '2026-11-10', valueCAD: 100 },
    { date: '2026-12-11', valueCAD: 102.16 },
  ].map(row => ({ ...row, source: 'Kitco · CAD silver spot bid' }));
  db.balanceHistory = valuations.map(row => ({
    key: 'account:metal', at: row.date + 'T00:00:00Z', balanceCents: Math.round(row.valueCAD * 100),
    person: 'Avery', group: 'investments',
  }));
  db.otherInvestments = [{ kind: 'silver', accountId: 'metal', valuations }];
  assert.deepEqual(totals(report(db)), { revaluation: 2.16 });
  assert.equal(report(db).unexplained, 0);
  assert.equal(report(db, { owner: 'Morgan' }).opening, null);
  valuations[1].valueCAD = 103;
  assert.equal(report(db).unexplained, 2.16);
  valuations[1].valueCAD = 102.16;
  valuations[0].date = '2026-11-09';
  assert.equal(report(db).unexplained, 2.16);
  valuations[0].date = '2026-11-10';
  valuations.push({ ...valuations[0] });
  assert.equal(report(db).unexplained, 2.16);
});

test('a silver capture just after midnight uses the verified local quote date', () => {
  const db = emptyDb();
  const source = 'Kitco · CAD silver spot bid';
  db.accounts = [{ id: 'metal', name: 'Demo metal', type: 'other', person: 'Avery',
    balance: 482.96, balanceAsOf: '2026-12-10', source: 'other-investment' }];
  db.balanceHistory = [
    { date: '2026-11-10', valueCAD: 500.72 },
    { date: '2026-12-11', valueCAD: 482.96 },
  ].map(row => ({ key: 'account:metal', at: row.date + 'T12:00:00Z', person: 'Avery',
    group: 'other', balanceCents: Math.round(row.valueCAD * 100) }));
  const silver = { kind: 'silver', accountId: 'metal', quantity: 8, weightTroyOzPerUnit: 1,
    marketValueCAD: 482.96, valuationDate: '2026-12-10', spotCheckedDate: '2026-12-11',
    spotQuote: { source, quotedAt: '2026-12-11T04:58:00Z', priceCADPerOz: 60.37 },
    valuations: [{ date: '2026-11-10', valueCAD: 500.72, source },
      { date: '2026-12-10', valueCAD: 482.96, source }] };
  db.otherInvestments = [silver];
  assert.equal(report(db).unexplained, 0);
  assert.equal(report(db).rows[0].sources[0].date, '2026-12-10');
  silver.spotQuote.priceCADPerOz = 60.38;
  assert.equal(report(db).unexplained, -17.76);
  silver.spotQuote.priceCADPerOz = 60.37;
  silver.spotQuote.quotedAt = '2026-12-11T05:01:00Z';
  assert.equal(report(db).unexplained, -17.76);
  silver.spotQuote.quotedAt = '2026-12-11T04:58:00Z';
  const capture={quote:{...silver.spotQuote,url:'https://www.kitco.com/price/silver-price-cad'},
    quantity:8,weightTroyOzPerUnit:1,valuationDate:'2026-12-10',checkedDate:'2026-12-11'};
  const {remember}=require('../backend/src/modules/investments/silver-market');
  silver.person='Avery';
  db.accounts[0].balanceAsOf='2026-12-12';
  silver.spotQuote={source,quotedAt:'2026-12-12T12:00:00Z',priceCADPerOz:62};
  assert.equal(report(db).unexplained,-17.76);
  assert.equal(remember(silver,db,capture),true);
  assert.equal(remember(silver,db,capture),true);
  assert.equal(silver.spotCaptures.length,1);
  assert.equal(report(db).unexplained,0);
  silver.valuations.push({date: '2026-12-11', valueCAD: 483, source});
  assert.equal(report(db).unexplained, -17.76);
});

test('realized gain reverses opening unrealized appreciation and dividends stay separate', () => {
  const result = report(fixture());
  assert.deepEqual(totals(result), { realized: 60, unrealized: -50, dividends: 7 });
  assert.equal(result.opening, 150);
  assert.equal(result.closing, 167);
  assert.equal(result.change, 17);
  assert.equal(result.changePercent, 11.3);
  assert.equal(result.unexplained, 0);
  assert.equal(result.complete, true);
  assert.equal(report(fixture(), { owner: 'Morgan' }).opening, null);
});

test('missing or changed pricing leaves the residual visible without making up gains', () => {
  const db = fixture();
  db.investmentHistoryRuns = [];
  const result = report(db);
  assert.deepEqual(totals(result), { realized: 60, dividends: 7 });
  assert.equal(result.unexplained, -50);
  assert.equal(result.complete, false);
  assert.match(result.warnings.join(' '), /missing.*boundary valuations/);
});

test('current cached quotes recover boundary values after a reconstruction becomes stale', () => {
  const db = fixture();
  db.investmentActivities[1].raw.quantity = -0.5;
  db.investmentActivities[1].netCashAmount = 80;
  storeSeries(db, { providerSymbol: 'SYN', currency: 'CAD', points: [{ date: '2026-12-10', close: 160 }] });
  const before = JSON.stringify(db.investmentHistoryRuns);
  const result = report(db);
  assert.deepEqual(totals(result), { realized: 30, unrealized: -20, dividends: 7 });
  assert.equal(result.investmentCoverage.details[0].unrealized, true);
  assert.equal(result.unexplained, 0);
  assert.equal(JSON.stringify(db.investmentHistoryRuns), before);
});

test('cached quotes do not substitute for a missing boundary or unsupported cost basis', () => {
  const db = fixture();
  db.investmentActivities[1].raw.quantity = -0.5;
  db.investmentActivities[1].netCashAmount = 80;
  let result = report(db);
  assert.equal(result.investmentCoverage.details[0].missingClosing, true);
  assert.equal(result.investmentCoverage.unrealized, 0);
  storeSeries(db, { providerSymbol: 'SYN', currency: 'CAD', points: [{ date: '2026-12-10', close: 160 }] });
  db.investmentActivities.push({ id: 'basis-only', accountId: 'portfolio', date: '2026-11-19',
    activityType: 'Trade', currency: 'CAD', netCashAmount: 0, raw: { description: 'Adjusted Cost Base Entry Only' } });
  result = report(db);
  assert.equal(result.investmentCoverage.realized, 0);
  assert.equal(result.investmentCoverage.unrealized, 0);
  assert.ok(result.investmentCoverage.details[0].historyIssues.includes('basis'));
});

test('verified internal transfers are neutral and become boundary movements in a filtered account', () => {
  const db = emptyDb();
  db.accounts = ['cash', 'savings'].map((id, index) => ({ id, name: id, type: 'savings', person: 'Avery', balance: index ? 40 : 60 }));
  db.balanceHistory = db.accounts.flatMap((account) => [
    { key: 'account:' + account.id, at: '2026-11-10T00:00:00Z', balanceCents: account.id === 'cash' ? 10000 : 0, person: 'Avery', group: 'cash' },
    { key: 'account:' + account.id, at: '2026-12-11T00:00:00Z', balanceCents: account.balance * 100, person: 'Avery', group: 'cash' },
  ]);
  db.transactions = db.accounts.map((account) => ({ id: account.id, date: '2026-11-20', amount: account.id === 'cash' ? -40 : 40,
    accountId: account.id, person: 'Avery', transferLinkId: 'link', category: 'Transfer' }));
  db.transferLinks = [{ id: 'link', fromAccountId: 'cash', toAccountId: 'savings', kind: 'account-transfer' }];
  assert.deepEqual(totals(report(db)), {});
  assert.equal(report(db).unexplained, 0);
  const filtered = report(db, { account: 'account:savings' });
  assert.equal(filtered.changePercent, null);
  assert.deepEqual(totals(filtered), { boundary: 40 });
  assert.equal(filtered.unexplained, 0);
});

test('a linked card payment uses each posted date at both reporting boundaries', () => {
  const db = emptyDb();
  db.accounts = [
    { id: 'bank', name: 'Bank', type: 'checking', person: 'Avery', balance: 60 },
    { id: 'card', name: 'Card', type: 'credit', person: 'Avery', balance: 0 },
  ];
  db.balanceHistory = [
    ['bank', '2026-11-10', 10000], ['card', '2026-11-10', 4000],
    ['card', '2026-11-11', 0], ['bank', '2026-11-12', 6000],
  ].map(([id, date, balanceCents]) => ({
    key: 'account:' + id, at: date + 'T00:00:00Z', balanceCents,
    group: id === 'card' ? 'credit' : 'cash', person: 'Avery',
  }));
  db.transactions = [
    { id: 'debit', accountId: 'bank', date: '2026-11-12', amount: -40 },
    { id: 'credit', accountId: 'card', date: '2026-11-10', bankPostedDate: '2026-11-11', amount: 40 },
  ].map(row => ({ ...row, person: 'Avery', category: 'Credit Card Payment', transferLinkId: 'payment' }));
  db.transferLinks = [{
    id: 'payment', kind: 'card-payment', fromAccountId: 'bank', toAccountId: 'card',
    fromTransactionId: 'debit', toTransactionId: 'credit',
  }];
  for (const owner of ['Avery', '']) {
    for (const [start, end, amount, id] of [
      ['2026-11-11', '2026-11-11', 40, 'credit'],
      ['2026-11-12', '2026-11-12', -40, 'debit'],
      ['2026-11-11', '2026-11-12', 0, null],
    ]) {
      const result = report(db, { owner, range: { start, end } });
      assert.equal(result.change, amount);
      assert.equal(result.unexplained, 0);
      assert.deepEqual(totals(result), id ? { boundary: amount } : {});
      if (id) assert.equal(result.rows[0].sources[0].transactionId, id);
      assert.equal(result.savings.grossSpending, 0);
    }
  }
});

test('a realized loss and its unrealized reversal reconcile independently', () => {
  const db = fixture();
  db.investmentActivities[1].netCashAmount = 80;
  db.accounts[0].balance = 87;
  db.balanceHistory[1].balanceCents = 8700;
  db.investmentHistoryRuns = [build(db, 'portfolio', { end: '2026-12-11', mappings: [{ symbol: 'SYN', providerSymbol: 'SYN', currency: 'CAD' }] }, { today: '2026-12-11' })];
  const result = report(db);
  assert.deepEqual(totals(result), { realized: -20, unrealized: -50, dividends: 7 });
  assert.equal(result.change, -63);
  assert.equal(result.unexplained, 0);
});

test('an explicitly selected reporting range uses its prior close and excludes later activity', () => {
  const result = report(fixture(), { range: { start: '2026-11-19', end: '2026-11-20' } });
  assert.equal(result.openingDate, '2026-11-18');
  assert.equal(result.closingDate, '2026-11-20');
  assert.equal(result.opening, 150);
  assert.equal(result.closing, 150);
  assert.deepEqual(totals(result), { realized: 60, unrealized: -59 });
  assert.equal(result.unexplained, -1);
});

test('cash currency translation is separate from a verified external contribution', () => {
  const db = fixture();
  const activity = (id, date, amount, currency) => ({ id, accountId: 'portfolio', date, activityType: 'Deposit', currency, netCashAmount: amount });
  db.accounts[0].investmentActivityBaseline.openingCash = 0;
  db.accounts[0].balance = 150;
  db.investmentActivities = [activity('opening-usd', '2026-11-10', 100, 'USD'), activity('extra-cad', '2026-12-05', 10, 'CAD')];
  storeSeries(db, { providerSymbol: 'FXUSDCAD', kind: 'fx', currency: 'CAD', points: [{ date: '2026-11-10', close: 1.3 }, { date: '2026-12-11', close: 1.4 }] });
  db.investmentHistoryRuns = [];
  db.balanceHistory[0].balanceCents = 13000;
  db.balanceHistory[1].balanceCents = 15000;
  const result = report(db);
  assert.deepEqual(totals(result), { unrealized: 0, fx: 10, boundary: 10 });
  assert.equal(result.unexplained, 0);
});

test('historical shared balances use effective dates and settle without net wealth growth', () => {
  const db = emptyDb();
  db.users = [{ name: 'Avery' }, { name: 'Morgan' }];
  db.accounts = [
    { id: 'a', name: 'Cash A', type: 'checking', person: 'Avery', balance: 125 },
    { id: 'b', name: 'Cash B', type: 'checking', person: 'Morgan', balance: 75 },
  ];
  db.balanceHistory = db.accounts.flatMap(account => [
    { key: 'account:' + account.id, at: '2026-11-10T00:00:00Z', group: 'cash', person: account.person, balanceCents: 10000 },
    { key: 'account:' + account.id, at: '2026-12-11T00:00:00Z', group: 'cash', person: account.person, balanceCents: account.balance * 100 },
  ]);
  db.reimbursements = [
    { id: 'claim', date: '2026-11-01', creditor: 'Avery', debtor: 'Morgan', amount: 40,
      adjustments: [{ date: '2026-11-25', kind: 'waiver', amount: 5 }] },
    { id: 'future', date: '2026-12-12', creditor: 'Morgan', debtor: 'Avery', amount: 45 },
  ];
  db.transactions = [
    { id: 'a-payment', person: 'Avery', date: '2026-11-17', accountId: 'a', category: 'Transfer', amount: 25,
      splits: [{ allocationId: 'part', person: 'Avery', category: 'Reimbursement', amount: 25, settlement: { type: 'claim', claimId: 'claim' } }] },
    { id: 'b-payment', person: 'Morgan', date: '2026-11-17', accountId: 'b', category: 'Transfer', amount: -25 },
  ];
  db.transferLinks = [{ id: 'link', fromAccountId: 'b', toAccountId: 'a', kind: 'household-settlement', settlementTransactionId: 'a-payment' }];
  for (const transaction of db.transactions) transaction.transferLinkId = 'link';
  db.bills = [{ id: 'bill', category: 'Rent', name: 'Shared rent', person: 'Avery', settlementCounterparty: 'Morgan',
    frequency: 'monthly', direction: 'incoming', nextDueDate: '2026-11-20', payFromAccountId: 'a', amount: 20 }];
  const creditor = report(db);
  assert.deepEqual(creditor.shared, {
    opening: { receivables: 40, payables: 0, net: 40 },
    closing: { receivables: 30, payables: 0, net: 30 },
    adjustedOpening: 140, adjustedClosing: 155, change: 15, movement: -10,
  });
  assert.equal(creditor.change, 25);
  assert.equal(creditor.unexplained, 0);
  const debtor = report(db, { owner: 'Morgan' });
  assert.equal(debtor.shared.adjustedOpening, 60);
  assert.equal(debtor.shared.adjustedClosing, 45);
  assert.equal(debtor.shared.change, -15);
  const household = report(db, { owner: '' });
  assert.equal(household.shared.closing.net, 0);
  assert.equal(household.shared.adjustedClosing, 200);
  assert.equal(household.unexplained, 0);
  assert.equal(report(db, { account: 'account:a' }).shared, null);
});

test('verified charges, credits and added account balances remain separate from comparable change', () => {
  const db = emptyDb();
  db.accounts = [
    { id: 'cash', name: 'Cash', person: 'Avery', type: 'checking', balance: 108 },
    { id: 'added', name: 'Newly observed account', person: 'Avery', type: 'savings', balance: 500 },
  ];
  db.balanceHistory = [
    { key: 'account:cash', person: 'Avery', group: 'cash', at: '2026-11-10T00:00:00Z', balanceCents: 10000 },
    { key: 'account:cash', person: 'Avery', group: 'cash', at: '2026-12-11T00:00:00Z', balanceCents: 10800 },
    { key: 'account:added', person: 'Avery', group: 'cash', at: '2026-12-11T00:00:00Z', balanceCents: 50000 },
  ];
  db.transactions = [
    { id: 'charge', person: 'Avery', date: '2026-11-15', accountId: 'cash', category: 'Groceries', amount: -10 },
    { id: 'credit', person: 'Avery', date: '2026-11-16', accountId: 'cash', category: 'Groceries', amount: 20 },
    { id: 'fee', person: 'Avery', date: '2026-11-17', accountId: 'cash', category: 'Financial Fees', amount: -2 },
  ];
  const result = report(db);
  assert.deepEqual(totals(result), { expenses: 10, fees: -2, coverage: 500 });
  assert.equal(result.change, 508);
  assert.equal(result.coverageChange, 500);
  assert.equal(result.comparableChange, 8);
  assert.equal(result.unexplained, 0);
});

test('source-backed revaluations and explicit manual balance adjustments reconcile separately', () => {
  const db = emptyDb();
  db.accounts = [
    { id: 'vehicle', name: 'Synthetic vehicle', person: 'Avery', type: 'other', balance: 125 },
    { id: 'cash', name: 'Synthetic cash', person: 'Avery', type: 'checking', balance: 110 },
  ];
  db.balanceHistory = [
    { key: 'account:vehicle', group: 'other', person: 'Avery', at: '2026-11-10T00:00:00Z', balanceCents: 10000 },
    { key: 'account:cash', group: 'cash', person: 'Avery', at: '2026-11-10T00:00:00Z', balanceCents: 10000 },
    { key: 'account:vehicle', group: 'other', person: 'Avery', at: '2026-11-21T23:59:59.999Z', balanceCents: 12500, source: 'verified-asset-valuation' },
    { key: 'account:cash', group: 'cash', person: 'Avery', at: '2026-11-25T00:00:00Z', balanceCents: 11000 },
  ];
  db.transactions = [{ id: 'adjustment', date: '2026-11-25', accountId: 'cash', person: 'Avery', amount: 10,
    source: 'manual', category: 'Balance Adjustments' }];
  const result = report(db);
  assert.equal(result.change, 35);
  assert.deepEqual(totals(result), { revaluation: 25, balanceAdjustment: 10 });
  assert.equal(result.unexplained, 0);
  assert.equal(report(db, { account: 'account:vehicle' }).change, 25);
});

test('A confirmed principal observation corrects only the preceding estimated installment',()=>{
  const db=emptyDb();
  db.loans=[{id:'finance',name:'Car loan',person:'Avery',balance:100}];
  const initial={key:'loan:finance',person:'Avery',group:'loans',balanceCents:10200,at:'2026-11-10T12:00:00Z',source:'loan-payment-history'};
  db.balanceHistory=[initial,{...initial,at:'2026-11-25T12:00:00Z',source:'loan-document-update',balanceCents:10000}];
  assert.deepEqual(totals(report(db)),{balanceAdjustment:2});
  assert.equal(report(db).unexplained,0);
  initial.source='balance-csv';
  assert.equal(report(db).unexplained,2);
});

test('Posted unmatched transfers explain the recorded cash leg without assuming its destination',()=>{
  const db=emptyDb();
  db.accounts=[{id:'cash',name:'Synthetic chequing',person:'Avery',type:'checking',balance:79}];
  const initial={key:'account:cash',person:'Avery',group:'cash',balanceCents:10000,at:'2026-11-10T12:00:00Z'};
  db.balanceHistory=[initial,{...initial,at:'2026-11-25T12:00:00Z',balanceCents:7900}];
  db.transactions=[{id:'posted',date:'2026-11-22',accountId:'cash',person:'Avery',category:'Transfer',amount:-20},
    {id:'pending',date:'2026-11-23',accountId:'cash',person:'Avery',category:'Transfer',amount:-1,pending:true}];
  const result=report(db);
  assert.deepEqual(totals(result),{boundary:-20});
  assert.equal(result.unexplained,-1);
  assert.equal(result.growth.expenses,0);
  assert.equal(result.accounts[0].outgoing,20);
});
