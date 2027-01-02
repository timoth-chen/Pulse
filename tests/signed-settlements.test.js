'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { emptyDb } = require('../backend/src/database/storage');
const { validate, revision } = require('../backend/src/modules/transactions/split-validation');
const { claimRemaining, validateLinks } = require('../backend/src/modules/transactions/settlements');
const { occurrence, splitPayments } = require('../backend/src/modules/bills/settlements');
const { financialSummary } = require('../backend/src/modules/categories/categories');
const { project } = require('../backend/src/modules/forecast/cash-plan');
const { prepare } = require('../backend/src/modules/forecast/funds-setup');
const { scopedDb } = require('../backend/src/app/owner-scope');

const rent = { id: 'rent', name: 'Rent reimbursement', category: 'Rent', amount: 1000, direction: 'incoming', frequency: 'monthly', nextDueDate: '2026-12-15', person: 'Avery', payFromAccountId: 'bank' };
const internet = { ...rent, id: 'internet', name: 'Internet repayment', category: 'Internet & Streaming', amount: 50 };
const travel = { id: 'travel', creditor: 'Morgan', debtor: 'Avery', amount: 300, date: '2026-12-01', merchant: 'Travel' };
const dining = { ...travel, id: 'dining', merchant: 'Dining', amount: 50 };
const payment = { id: 'incoming', amount: 700, category: 'Transfer', date: '2026-12-11', person: 'Avery', account: 'Chequing', accountId: 'bank' };
const parts = [
  { amount: 1000, category: 'Rent', merchant: 'December rent', tags: 'December', settlement: { type: 'bill', billId: 'rent', dueDate: '2026-12-15' } },
  { amount: 50, category: 'Internet & Streaming', settlement: { type: 'bill', billId: 'internet', dueDate: '2026-12-15' } },
  { amount: -300, category: 'Travel & Vacation', settlement: { type: 'claim', claimId: 'travel' } },
  { amount: -50, category: 'Restaurants & Eating out', settlement: { type: 'claim', claimId: 'dining' } },
];
function fixture() {
  const db = emptyDb();
  db.users = [{ name: 'Avery' }, { name: 'Morgan' }];
  const account = { id: 'bank', name: 'Chequing', person: 'Avery', type: 'checking', balance: 500, balanceAsOf: '2026-12-10' };
  db.accounts = [account];
  db.transactions = [{ ...payment }];
  db.bills = [rent, internet];
  db.reimbursements = [travel, dining];
  return { db, account, tx: db.transactions[0] };
}
function apply(db, tx, input) {
  let next = 0;
  const parts = validate(tx, input, key => key, { id: () => tx.id + '-' + ++next });
  validateLinks(db, db, tx, parts);
  tx.splits = parts;
  return parts;
}

test('a signed net settlement closes four obligations while only $700 reaches cash', () => {
  const { db, account, tx } = fixture();
  const before = project(db, account, { opening: 500, asOf: '2026-12-10', start: '2026-12-10', end: '2026-12-31' });
  assert.equal(before.endBalance, 2250);
  const initialRevision = revision(tx);
  const saved = apply(db, tx, parts);
  assert.notEqual(revision(tx), initialRevision);
  assert.equal(saved[0].merchant, 'December rent');
  assert.equal(saved[0].tags, 'December');
  assert.equal(saved[0].amount, 1000);
  const recorded = splitPayments(db, '2026-12-11');
  assert.equal(recorded[0].timing, 'early');
  assert.equal(occurrence(rent, '2026-12-15', recorded).status, 'paid');
  assert.equal(occurrence(rent, '2027-01-15', recorded).remaining, 1000);
  assert.equal(claimRemaining(db, travel), 0);
  assert.equal(claimRemaining(db, dining), 0);
  const totals = financialSummary(db.transactions, db.categories);
  assert.equal(totals.income, 0);
  assert.equal(totals.spending, 0);
  const { input } = prepare(db, { accountId: account.id, days: 18, incomeSource: 'none' }, '2026-12-11', 'Avery');
  const after = project(db, account, input);
  assert.equal(after.recordedCash, 1200);
  assert.equal(after.endBalance, 1200);
  assert.equal(after.unscheduledObligations.length, 0);
  const other = scopedDb(db, 'Morgan');
  assert.equal(other.transactions.length, 0);
  db.transactions = [];
  assert.equal(claimRemaining(db, travel), 300);
  assert.equal(occurrence(rent, '2026-12-15', splitPayments(db)).remaining, 1000);
});

test('confirmed settlement rounding explains personal cash without changing obligations or spending', () => {
  const { db, account, tx } = fixture();
  const { overview } = require('../backend/src/modules/accounts/overview');
  const { movementBreakdown } = require('../backend/src/modules/reporting/movement-breakdown');
  const transfer = { id: 'monthly', amount: 100, date: '2026-12-15', frequency: 'monthly',
    fromPerson: 'Morgan', toPerson: 'Avery', toAccountId: account.id, label: 'Contribution' };
  db.scheduledTransfers = [transfer];
  db.bills = [];
  db.reimbursements = [];
  tx.amount = 100.25;
  account.balance = 600.25;
  db.balanceHistory = [['2026-12-10', 50000], ['2026-12-11', 60025]].map(([date, balanceCents]) =>
    ({ key: 'account:bank', person: 'Avery', group: 'cash', at: date + 'T12:00:00Z', balanceCents }));
  const part = { person: 'Avery', category: 'Transfer', amount: 100,
    settlement: { type: 'scheduled', transferId: transfer.id, dueDate: transfer.date } };
  const rounding = { ...part, amount: 0.25, settlement: { type: 'rounding' } };
  const attribution = owner => overview(db, { owner, today: '2026-12-11',
    range: { start: '2026-12-11', end: '2026-12-11' }, includeAttribution: true }).attribution;
  apply(db, tx, [part, { ...rounding, settlement: { type: 'unallocated' } }]);
  assert.equal(attribution('Avery').unexplained, 0.25);
  apply(db, tx, [part, rounding]);
  assert.equal(attribution('Avery').unexplained, 0);
  assert.equal(attribution('').unexplained, 100.25);
  assert.equal(transfer.amount, 100);
  assert.equal(tx.amount, 100.25);
  assert.equal(movementBreakdown(db.transactions, []).sharedReceived, 100.25);
  assert.equal(financialSummary(db.transactions).net, 0);
  assert.throws(() => apply(db, tx, [{ ...rounding, amount: tx.amount }]), /rounding difference/);
  assert.throws(() => apply(db, tx, [part, { ...rounding, amount: 0.12 }, { ...rounding, amount: 0.13 }]), /rounding difference/);
});

test('partial amounts reconcile independently and reject duplicate, cross-scope and excess allocations', () => {
  const { db, account, tx } = fixture();
  tx.amount = 400;
  const first = apply(db, tx, [{ ...parts[0], amount: 400 }]);
  assert.equal(occurrence(rent, '2026-12-15', splitPayments(db)).remaining, 600);
  const next = { ...tx, id: 'next', amount: 601, date: '2026-12-17', splits: [] };
  db.transactions.push(next);
  assert.throws(() => apply(db, next, [{ ...parts[0], amount: 601 }]), /outstanding bill/);
  assert.equal(next.splits.length, 0);
  assert.throws(() => validate(tx, [first[0], { ...first[0], amount: -1 }]), /duplicated/);
  assert.throws(() => validate(tx, [{ ...parts[0], amount: 400.01 }]), /signed transaction total/);
  assert.throws(() => validateLinks(db, scopedDb(db, 'Morgan'), tx, first), /visible posted/);
  const { input } = prepare(db, { accountId: account.id, days: 18, incomeSource: 'none' }, '2026-12-11', 'Avery');
  const forecast = project(db, account, input);
  assert.equal(forecast.events.find(row => row.id === 'bill:rent:2026-12-15').amount, 600);
  assert.equal(forecast.reservedForLater, 350);
  next.amount = 600;
  apply(db, next, [{ ...parts[0], amount: 600 }]);
  assert.deepEqual(splitPayments(db).map(row => row.timing), ['early', 'late']);
  assert.equal(occurrence(rent, '2026-12-15', splitPayments(db)).settled, 1000);
});

test('outgoing mirrored allocation, advance payments and later bill edits respect dated expected amounts', () => {
  const { db, tx } = fixture();
  tx.amount = -700;
  const January = '2027-01-15';
  db.bills = [{ ...rent, direction: 'outgoing' }];
  db.reimbursements = [{ ...travel, creditor: 'Avery', debtor: 'Morgan' }];
  apply(db, tx, [
    { amount: -1000, category: 'Rent', settlement: { type: 'bill', billId: 'rent', dueDate: January } },
    { amount: 300, category: 'Travel & Vacation', settlement: { type: 'claim', claimId: 'travel' } },
  ]);
  assert.equal(claimRemaining(db, db.reimbursements[0]), 0);
  const recorded = splitPayments(db);
  assert.equal(occurrence(db.bills[0], rent.nextDueDate, recorded).remaining, 1000);
  assert.equal(occurrence(db.bills[0], January, recorded).remaining, 0);
  db.bills[0].amount = 1100;
  assert.equal(occurrence(db.bills[0], January, recorded).expected, 1000);
  assert.equal(occurrence(db.bills[0], '2027-02-15', recorded).expected, 1100);
});

test('verified opposite bank records preserve cash and do not create a second settlement', () => {
  const { transferCandidates, linkTransfer } = require('../backend/src/modules/movements/money-movements');
  const { db, tx } = fixture();
  apply(db, tx, parts);
  db.accounts.push({ id: 'sender', name: 'Sender chequing', person: 'Morgan' });
  const counterpart = { id: 'counterpart', accountId: 'sender', account: 'Sender chequing', person: 'Morgan', date: tx.date, amount: -700, category: 'Other Income' };
  db.transactions.push(counterpart);
  assert.deepEqual(transferCandidates(db, tx).map(row => row.id), ['counterpart']);
  assert.equal(linkTransfer(db, counterpart.id, tx.id, 'Avery').kind, 'household-settlement');
  assert.equal(db.transactions[0].amount, 700);
  assert.equal(counterpart.amount, -700);
  assert.equal(counterpart.category, 'Transfer');
  assert.equal(splitPayments(db).length, 2);
  assert.equal(claimRemaining(db, travel), 0);
  assert.equal(financialSummary(db.transactions).income, 0);
  assert.equal(financialSummary(db.transactions).spending, 0);
  assert.throws(() => linkTransfer(db, counterpart.id, tx.id, 'Morgan'), /posted rows/);
});

test('outside expenses and audited waivers change the obligation without creating bank activity', () => {
  const { recordOutsideExpense, adjustClaim } = require('../backend/src/modules/movements/money-movements');
  const { db } = fixture();
  const claim = recordOutsideExpense(db, { creditor: 'Avery', debtor: 'Morgan', date: '2026-01-01', merchant: 'Synthetic outside groceries', category: 'Groceries', originalAmount: 200, amount: 100, tags: ['Trip'] }, 'Avery');
  assert.throws(() => adjustClaim(db, claim, { kind: 'waiver', amount: 12, reason: 'Synthetic reason' }, 'Morgan'), /creditor/);
  assert.throws(() => adjustClaim(db, claim, { kind: 'waiver', amount: 101, reason: 'Synthetic reason' }, 'Avery'), /outstanding amount/);
  assert.equal(adjustClaim(db, claim, { kind: 'waiver', amount: 10.01, reason: 'Synthetic reason' }, 'Avery').actor, 'Avery');
  assert.equal(claimRemaining(db, claim), 89.99);
  assert.equal(db.transactions.length, 1);
});

test('shared recurring amounts are derived from Bills in both participant views without exposing a hidden transaction', () => {
  const { sharedOccurrences } = require('../backend/src/modules/bills/settlements');
  const { db, tx } = fixture();
  tx.amount = 400;
  db.bills = [{ ...rent, settlementCounterparty: 'Morgan' }];
  apply(db, tx, [{ ...parts[0], amount: 400 }]);
  const [receiver] = sharedOccurrences(db, '2026-12-11', 'Avery', new Set([tx.id]));
  const [sender] = sharedOccurrences(db, '2026-12-11', 'Morgan', new Set());
  assert.deepEqual([receiver.creditor, receiver.debtor, receiver.outstanding], ['Avery', 'Morgan', 600]);
  assert.equal(receiver.allocations[0].transactionId, tx.id);
  assert.equal(sender.allocations[0].transactionId, undefined);
  assert.equal(sender.outstanding, 600);
  assert.equal(sharedOccurrences(db, '2026-12-11', 'Outside household', new Set()).length, 0);
});

test('mutual offsets require both creditors, settle both obligations once and create no cash activity', () => {
  const { proposeOffset, decideOffset } = require('../backend/src/modules/movements/claim-offsets');
  const { db } = fixture();
  const first = { ...travel, amount: 60 };
  const second = { ...travel, id: 'second', creditor: first.debtor, debtor: first.creditor, amount: 60 };
  db.reimbursements = [first, second];
  const input = { amount: 60, reason: 'Offset the two verified obligations' };
  const transactions = structuredClone(db.transactions);
  assert.throws(() => proposeOffset(db, first, second, input, 'Avery'), /owed to you/);
  const request = proposeOffset(db, first, second, input, 'Morgan');
  assert.deepEqual([claimRemaining(db, first), claimRemaining(db, second)], [60, 60]);
  assert.throws(() => proposeOffset(db, second, first, input, 'Avery'), /already awaits/);
  assert.throws(() => decideOffset(db, first, second, request, 'confirm', 'Morgan'), /other creditor/);
  second.amount = 59.99;
  assert.throws(() => decideOffset(db, first, second, request, 'confirm', 'Avery'), /outstanding balances/);
  assert.equal(request.status, 'pending');
  assert.equal(first.adjustments, undefined);
  assert.equal(second.adjustments, undefined);
  second.amount = 60;
  decideOffset(db, first, second, request, 'confirm', 'Avery');
  assert.equal(request.status, 'confirmed');
  assert.deepEqual([claimRemaining(db, first), claimRemaining(db, second)], [0, 0]);
  assert.equal(first.adjustments[0].offsetId, second.adjustments[0].offsetId);
  assert.equal(first.adjustments[0].otherClaimId, second.id);
  assert.equal(second.adjustments[0].otherClaimId, first.id);
  assert.equal(request.proposedBy, 'Morgan');
  assert.equal(request.decidedBy, 'Avery');
  assert.deepEqual(db.transactions, transactions);
  assert.throws(() => decideOffset(db, first, second, request, 'confirm', 'Avery'), /no longer available/);
});

test('a dated recurring occurrence can offset a reciprocal claim and both creditors must reverse it', () => {
  const { offsetObligation, proposeOffset, decideOffset } = require('../backend/src/modules/movements/claim-offsets');
  const { personalClaimPositions } = require('../backend/src/modules/transactions/settlements');
  const { db } = fixture();
  const asOf = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date());
  const prior = require('../backend/src/modules/forecast/dates').addDays(asOf, -1);
  const bill = { ...rent, person: 'Avery', settlementCounterparty: 'Morgan', nextDueDate: prior, amount: 60 };
  const claim = { ...travel, date: prior, amount: 35 };
  db.bills = [bill];
  db.reimbursements = [claim];
  const id = bill.id + ':' + prior;
  const view = name => scopedDb(db, name);
  const current = () => offsetObligation(db, view('Avery'), id, 'Avery', asOf);
  const transactions = structuredClone(db.transactions);
  assert.equal(offsetObligation(db, view('Unrelated'), id, 'Unrelated', asOf), undefined);
  const request = proposeOffset(db, current(), claim, { amount: 30, reason: 'Verified reciprocal charges' }, 'Avery');
  assert.equal(current().outstanding, 60);
  decideOffset(db, current(), claim, request, 'confirm', 'Morgan');
  assert.equal(current().outstanding, 30);
  assert.equal(claimRemaining(db, claim), 5);
  assert.deepEqual(personalClaimPositions(db, 'Avery', [prior, asOf]), [
    { receivables: 60, payables: 35, net: 25 },
    { receivables: 30, payables: 5, net: 25 },
  ]);
  decideOffset(db, current(), claim, request, 'request-reversal', 'Morgan');
  assert.throws(() => decideOffset(db, current(), claim, request, 'reverse', 'Morgan'), /other creditor/);
  decideOffset(db, current(), claim, request, 'reverse', 'Avery');
  assert.equal(current().outstanding, 60);
  assert.equal(claimRemaining(db, claim), 35);
  assert.equal(current().adjustments[1].kind, 'offset-reversal');
  assert.deepEqual(db.transactions, transactions);
  assert.deepEqual(db.billPayments, []);
});

test('the opposite participant reserves a known outgoing bill until its explicit settlement changes cash', () => {
  const { db } = fixture();
  db.transactions = [];
  db.reimbursements = [];
  const account = { id: 'morgan-cash', name: 'Morgan checking', type: 'checking', person: 'Morgan', balance: 400, balanceAsOf: '2026-12-10' };
  db.accounts.push(account);
  db.bills = [{ ...rent, amount: 75, frequency: 'one-time', settlementCounterparty: 'Morgan' }];
  const setup = { accountId: account.id, days: 60, incomeSource: 'none', buffer: 0, dailySpend: 0 };
  const before = prepare(db, setup, '2026-12-11', 'Morgan');
  assert.equal(before.input.unscheduledReserve, 75);
  assert.equal(before.input.unscheduledObligations[0].amount, -75);
  assert.equal(project(db, account, before.input).recordedCash, 400);
  const tx = { id: 'receipt', date: '2026-12-12', accountId: 'bank', account: 'Chequing', person: 'Avery', category: 'Transfer', amount: 75 };
  db.transactions.push(tx, { id: 'payment', date: tx.date, accountId: account.id, account: account.name, person: 'Morgan', category: 'Transfer', amount: -75 });
  apply(db, tx, [{ amount: 75, category: 'Rent', settlement: { type: 'bill', billId: rent.id, dueDate: rent.nextDueDate } }]);
  const after = prepare(db, setup, '2026-12-13', 'Morgan');
  assert.equal(after.input.unscheduledReserve, 0);
  assert.equal(after.input.unscheduledObligations.length, 0);
  assert.equal(project(db, account, after.input).recordedCash, 325);
});

test('a confirmed reimbursement belongs to its expense month without changing the bank day or signed total', () => {
  const { db, account, tx } = fixture();
  db.bills = [];
  db.reimbursements = [];
  tx.amount = 40;
  db.scheduledTransfers = [
    {id:'incoming', amount:100, date:'2026-12-15', frequency:'once', fromPerson:'Morgan', toPerson:'Avery', toAccountId:account.id, category:'Rent'},
    {id:'outgoing', amount:60, date:'2026-12-17', frequency:'once', fromPerson:'Avery', toPerson:'Morgan', fromAccountId:account.id, category:'Travel & Vacation'}
  ];
  const parts = apply(db, tx, db.scheduledTransfers.map(row => ({
    category:'Transfer', amount:row.id==='incoming'?100:-60, person:'Avery',
    settlement:{type:'scheduled', transferId:row.id, dueDate:row.date}
  })));
  const travel = {...parts[1], category:'Travel & Vacation', tags:'Holiday',
    settlement:{...parts[1].settlement, recognizeExpense:true, expenseMonth:'2026-10'}};
  assert.throws(()=>apply(db,tx,[parts[0],{...travel,category:'Rent'}]),/expense category/);
  assert.throws(()=>apply(db,tx,[parts[0],{...travel,settlement:{...travel.settlement,expenseMonth:'2027-01'}}]),/expense month/);
  apply(db,tx,[parts[0],travel]);
  assert.equal(financialSummary(db.transactions).spending,60);
  assert.equal(tx.amount,40);
  assert.equal(tx.date,'2026-12-11');
  const model = require('../backend/src/modules/budget/budget-workspace');
  for (const owner of ['Avery','Morgan','']) {
    const view = require('../backend/src/modules/budget/budget-shares').view(db,owner);
    const actual = month => model.workspace(view,month).families.flatMap(row=>row.children)
      .filter(row=>row.category==='Travel & Vacation').reduce((total,row)=>total+row.actual,0);
    assert.equal(actual('2026-10'), owner==='Morgan'?0:60);
    assert.equal(actual('2026-12'), 0);
  }
});

test('an existing mixed settlement can use its purpose categories without recognizing an incoming expense credit', () => {
  const { db, account, tx } = fixture();
  db.bills = [];
  tx.amount = 75;
  const dueDate = '2026-12-12';
  const incoming = { id: 'incoming', category: 'Internet & Streaming', amount: 100, date: dueDate,
    frequency: 'once', fromPerson: 'Morgan', toPerson: tx.person, toAccountId: account.id };
  const outgoing = { id: 'outgoing', category: 'Auto Insurance', amount: 24.95, date: null, expenseShare: true,
    frequency: 'once', fromPerson: tx.person, toPerson: 'Morgan', fromAccountId: account.id };
  db.scheduledTransfers = [incoming, outgoing];
  const original = apply(db, tx, [
    { person: tx.person, category: 'Transfer', amount: 100, settlement: { type: 'scheduled', transferId: incoming.id, dueDate } },
    { person: tx.person, category: outgoing.category, amount: -24.95,
      settlement: { type: 'scheduled', transferId: outgoing.id, dueDate: 'undated', recognizeExpense: true, expenseMonth: '2026-12' } },
    { person: tx.person, category: 'Transfer', amount: -.05, settlement: { type: 'rounding' } },
  ]);
  assert.throws(() => apply(db, tx, [{ ...original[0], category: 'Rent' }, ...original.slice(1)]), /category of the linked/);
  const saved = apply(db, tx, [{ ...original[0], category: incoming.category }, ...original.slice(1)]);
  assert.deepEqual(saved.map(p => [p.allocationId, p.amount, p.settlement]),
    original.map(p => [p.allocationId, p.amount, p.settlement]));
  assert.equal(financialSummary(db.transactions).spending, 24.95);
  assert.equal(tx.amount, 75);
  const { allocated } = require('../backend/src/modules/bills/scheduled-transfers');
  assert.equal(allocated(db, tx.date).get(incoming.id + ':' + dueDate).cents, 10000);
  assert.equal(allocated(db, tx.date).get(outgoing.id + ':undated').cents, 2495);
  assert.equal(db.transactions.length, 1);
  assert.deepEqual(db.billPayments, []);
});

test('Undated monthly outside repayments retain their own periods, partial receipts and privacy', () => {
  const {db,tx}=fixture();
  const calendar=require('../backend/src/modules/bills/scheduled-transfers');
  const row={id:'series',label:'Finance reimbursement',contact:'Relative',fromPerson:'',toPerson:'Avery',
    toAccountId:'bank',amount:100,date:null,frequency:'monthly',startDate:'2026-12-02',endDate:'2027-03-31'};
  db.scheduledTransfers=[row];
  tx.amount=40;
  const split={person:'Avery',category:'Transfer',amount:40,settlement:{type:'scheduled',transferId:row.id,dueDate:'2026-12'}};
  apply(db,tx,[split]);
  const entries=viewer=>calendar.transferEntries(db,db,'2026-12-01','2027-01-31',viewer,viewer,'2027-01-31',{includeUndated:true});
  assert.deepEqual(entries('Avery').map(t=>[t.period,t.date,t.remaining,t.partial]),[['2026-12',null,60,true],['2027-01',null,100,false]]);
  assert.deepEqual(entries('Morgan'),[]);
  assert.deepEqual(calendar.fundingEvents(db,'bank','2026-12-01','2027-01-31','Avery'),[]);
  assert.equal(financialSummary(db.transactions).income,0);
  const next={...tx,id:'next',splits:[],amount:61};
  db.transactions.push(next);
  assert.throws(()=>apply(db,next,[{...split,amount:61}]),/exceeds/);
  next.amount=60;
  apply(db,next,[{...split,amount:60}]);
  assert.equal(entries('Avery')[0].paid,true);
  row.undatedHistory={startDate:row.startDate,endDate:'2027-01-31'};
  row.date='2027-02-28';
  assert.equal(entries('Avery')[0].remaining,0);
  assert.deepEqual(calendar.fundingEvents(db,'bank','2027-02-01','2027-03-31','Avery').map(t=>[t.date,t.amount]),[['2027-02-28',100],['2027-03-28',100]]);
});
test('Shared card-funded contributions forecast the provider expense once and each distinct fee',()=>{
  const {db,account}=fixture();
  db.transactions=[];
  const card={id:'card',name:'Visa',type:'credit',person:'Avery',balance:0,balanceAsOf:'2026-12-30',
    statementCloseDate:'2026-12-31',paymentDueDate:'2027-01-21',payFromAccountId:account.id};
  db.accounts.push(card);
  const provider={id:'lease',name:'Lease',person:'Morgan',category:'Auto Payment',amount:898.02,
    startDate:'2026-12-31',nextDueDate:'2027-02-01',endDate:'2031-12-01',frequency:'monthly',
    budgetShares:{Avery:50,Morgan:50},processingFeePercent:1.75};
  const advance={id:'share',label:'Lease share',fromPerson:'Avery',toPerson:'Morgan',amount:449.01,
    category:'Auto Payment',frequency:'monthly',date:'2027-01-31',endDate:'2031-11-30',chargeAccountId:card.id,
    processingFeePercent:1.75,providerBillId:provider.id};
  db.bills=[provider];
  db.scheduledTransfers=[advance];
  const dates=require('../backend/src/modules/bills/schedule').dates(provider,'2026-12-31','2032-12-31');
  assert.equal(dates.length,59);
  assert.equal(dates[0],'2027-02-01');
  assert.equal(dates.at(-1),'2031-12-01');
  const estimate=require('../backend/src/modules/budget/budget-bill-estimate').estimatePlans;
  const plans=estimate(db,'2027-01','2026-12-31');
  const sum=category=>plans.filter(x=>x.category===category).reduce((n,x)=>n+Math.round(x.monthlyLimit*100),0);
  assert.equal(sum('Auto Payment'),89802);
  assert.equal(sum('Financial Fees'),2358);
  const cash=require('../backend/src/modules/forecast/card-cash-plan').schedule(db,account,{},'2026-12-31','2027-02-28',0);
  assert.deepEqual(cash.events.flatMap(e=>e.parts).filter(p=>p.label.startsWith('Lease share')).map(p=>p.amount),[449.01,7.86]);
});
