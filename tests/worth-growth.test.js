'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { emptyDb } = require('../backend/src/database/storage');
const { overview } = require('../backend/src/modules/accounts/overview');
const { storeSeries } = require('../backend/src/modules/investments/investment-history');
const { previousGrowth } = require('../backend/src/modules/dashboard/report');
const { addDays } = require('../backend/src/modules/dashboard/period.cts');

const today = '2026-12-11';
const opening = '2026-11-10';
function scenario(income, expenses, investment, extra = 0) {
  const db = emptyDb();
  const cash = { id: 'cash', type: 'checking', person: 'Avery', balance: 10000 + income - expenses + extra };
  const fund = { id: 'fund', type: 'investment', person: 'Avery', balance: 5000 + investment,
    investmentActivityBaseline: { openingCash: 5000 },
    investmentHistorySettings: { mappings: [{ symbol: 'FUND', providerSymbol: 'FUND', currency: 'CAD' }] } };
  db.accounts = [cash, fund];
  db.transactions = [
    { id: 'pay', category: 'Paychecks', amount: income },
    { id: 'cost', category: 'Rent', amount: -expenses },
  ].map(row => ({ ...row, date: '2026-11-20', accountId: cash.id, person: 'Avery' }));
  db.investmentActivities = [
    { id: 'buy', accountId: fund.id, date: '2026-10-01', activityType: 'Buy', currency: 'CAD',
      netCashAmount: -5000, raw: { symbol: 'FUND', quantity: 10 } },
  ];
  storeSeries(db, { providerSymbol: 'FUND', currency: 'CAD', points: [
    { date: opening, close: 500 }, { date: today, close: 500 + investment / 10 },
  ] });
  for (const account of db.accounts) {
    const group = account === cash ? 'cash' : 'investments';
    for (const [date, amount] of [[opening, account === cash ? 10000 : 5000], [today, account.balance]]) {
      db.balanceHistory.push({ key: 'account:' + account.id, at: date + 'T00:00:00Z',
        person: 'Avery', group, balanceCents: Math.round(amount * 100) });
    }
  }
  return db;
}
const report = db => overview(db, { owner: 'Avery', period: '1m', today, includeAttribution: true }).attribution;

for (const [income, expenses, investment, savings, change, rate] of [
  [5200, 3400, 0, 1800, 1800, 34.6],
  [5200, 3400, 3000, 1800, 4800, 34.6],
  [5200, 3400, -3000, 1800, -1200, 34.6],
  [5200, 6000, 3000, -800, 2200, -15.4],
  [5200, 6000, -2000, -800, -2800, -15.4],
  [5200, 5200, 0, 0, 0, 0],
  [5200, 3200, -2000, 2000, 0, 38.5],
  [5200, 6000, 800, -800, 0, -15.4],
  [0, 800, 0, -800, -800, null],
]) {
  test(`growth with income ${income}, expenses ${expenses}, investment ${investment}`, () => {
    const result = JSON.parse(JSON.stringify(report(scenario(income, expenses, investment))));
    assert.equal(result.change, change);
    assert.equal(result.unexplained, 0);
    assert.deepEqual(result.growth, { income, expenses, savings, rate, realized: 0,
      unrealized: investment, yield: 0, fx: 0, investment, partial: false, other: 0 });
  });
}

test('current balance, acquisition evidence and a one-cent residual are independent', () => {
  const db = scenario(5200, 3400, 0, 0.01);
  delete db.accounts[1].investmentActivityBaseline;
  db.accounts.push({id:'closed',type:'investment',person:'Avery',archived:true,balance:0});
  db.accounts.push({id:'peer',type:'investment',person:'Morgan',balance:400});
  const result = report(db);
  assert.deepEqual(result.balances, { total: 2, available: 2, comparable: 2 });
  assert.equal(result.investmentCoverage.accounts, 1);
  assert.equal(result.growth.investment, null);
  assert.equal(result.growth.realized, null);
  assert.equal(result.growth.unrealized, null);
  assert.equal(result.growth.partial, true);
  assert.equal(result.unexplained, 0.01);
});

test('zero income does not turn missing purchase evidence into a zero return', () => {
  const db = scenario(0, 0, 10);
  db.investmentActivities[0].netCashAmount = null;
  const result = report(db);
  assert.equal(result.growth.yield, 0);
  assert.equal(result.growth.realized, null);
  assert.equal(result.growth.unrealized, null);
  assert.equal(result.growth.investment, null);
  assert.equal(result.growth.partial, true);
  assert.equal(result.unexplained, 10);
  assert.equal(result.accounts.find(row => row.key === 'account:fund').closing.amount, 5010);

  db.investmentActivities.push({
    id: 'income', accountId: 'fund', date: '2026-11-21', currency: 'CAD',
    activityType: 'Dividend', netCashAmount: 5,
  });
  const withIncome = report(db);
  assert.equal(withIncome.growth.investment, 5);
  assert.equal(withIncome.growth.partial, true);
  assert.equal(withIncome.unexplained, 5);
});

test('a full sale reverses opening gains, with income counted exactly once', () => {
  const db = scenario(5200, 3400, 250);
  db.investmentActivities[0].netCashAmount = -4000;
  db.investmentActivities.push(
    {id:'sale',accountId:'fund',date:'2026-11-20',currency:'CAD',activityType:'Sell',netCashAmount:5200,raw:{symbol:'FUND',quantity:-10}},
    {id:'yield',accountId:'fund',date:'2026-11-21',currency:'CAD',activityType:'Dividend',netCashAmount:50},
  );
  db.transactions.push({id:'ledger-yield',investmentActivityId:'yield',accountId:'fund',
    person:'Avery',date:'2026-11-21',category:'Dividends',amount:50});
  const result = report(db);
  assert.equal(result.growth.realized, 1200);
  assert.equal(result.growth.unrealized, -1000);
  assert.equal(result.growth.yield, 50);
  assert.equal(result.growth.investment, 250);
  assert.equal(result.growth.savings, 1800);
  assert.equal(result.change, 2050);
  assert.equal(result.unexplained, 0);
});

test('rolling comparisons share one closing boundary and month-to-date uses elapsed days', () => {
  const db = scenario(5200, 3400, -3000);
  db.accounts.pop();
  db.balanceHistory = db.balanceHistory.filter(row => row.group === 'cash');
  db.balanceHistory.unshift({ key:'account:cash',group:'cash',person:'Avery',at:'2026-09-30T00:00:00Z',balanceCents:880000 });
  db.transactions.push(
    {id:'prior-pay',person:'Avery',accountId:'cash',date:'2026-11-04',category:'Paychecks',amount:5000},
    {id:'prior-cost',person:'Avery',accountId:'cash',date:'2026-11-09',category:'Rent',amount:-3800},
  );
  const options = { owner:'Avery', period:'1m', today, includeAttribution:true };
  const current = overview(db, options);
  const previous = previousGrowth(db, current, options, addDays);
  assert.equal(previous.start,'2026-10-11');
  assert.equal(previous.end,'2026-11-10');
  assert.equal(previous.change,1200);
  assert.equal(current.attribution.growth.income - previous.growth.income,200);
  assert.equal(current.attribution.growth.expenses - previous.growth.expenses,-400);
  assert.equal(current.attribution.growth.savings - previous.growth.savings,600);
  const month = {...options,period:'reporting',range:{range:'month',start:'2026-12-01',end:'2026-12-31'}};
  const elapsed = previousGrowth(db,overview(db,month),month,addDays);
  assert.deepEqual([elapsed.start,elapsed.end],['2026-11-01','2026-11-11']);
  assert.equal(elapsed.growth.savings,1200);
  assert.equal(previousGrowth(db,current,{...options,period:'all'},addDays),null);
});

test('the selected period explains earlier expenses and excluded loans without deducting them twice',()=>{
  const db=scenario(1400,500,0,-400);
  db.loans=[{id:'loan',name:'Car',person:'Avery',includeInOverview:false,
    detectedPayments:[{transactionId:'repayment',date:today,principal:180,interest:10,fee:10}]}];
  db.transactions.push(
    {id:'repayment',amount:-200,date:today,accountId:'cash',person:'Avery',category:'Auto Payment'},
    {id:'settlement',amount:-200,date:today,accountId:'cash',person:'Avery',category:'Transfer',
      splits:[{amount:-200,category:'Travel & Vacation',person:'Avery',settlement:{type:'scheduled',recognizeExpense:true,expenseMonth:'2026-10'}}]});
  const result=report(db);
  assert.deepEqual(result.movementDetails,{excludedLoans:-200,earlierExpenses:-200});
  assert.equal(result.growth.savings,900);
  assert.equal(result.growth.other,-400);
  assert.equal(result.change,500);
  assert.equal(result.unexplained,0);
  const ledger=require('../backend/src/modules/reporting/movement-breakdown').movementBreakdown(db.transactions,[]);
  assert.equal(ledger.incoming,1400);
  assert.equal(ledger.outgoing,900);
});
