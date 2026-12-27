'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { canonicalBankCsv, inspectBankCsv, suggestBankAccount } = require('../backend/src/modules/imports/bank-csv');
const { parseCsv } = require('../backend/src/modules/imports/csv');
const { prepareCsv } = require('../backend/src/modules/transactions/workflow');
const matching = require('../backend/src/modules/imports/reconcile');
const { prepare } = require('../backend/src/modules/imports/wealthsimple-csv');
const { financialSummary } = require('../backend/src/modules/categories/categories');
const movements = require('../backend/src/modules/movements/money-movements');
const { positionReport } = require('../backend/src/modules/investments/investment-import');

const card = { id: 'td', name: 'TD Example Visa', type: 'credit', person: 'Avery' };
const cash = { id: 'ws', name: 'Wealthsimple Chequing', type: 'checking', person: 'Avery' };
const empty = { accounts: [card, cash], users: [{ name: 'Avery' }], transactions: [], transferLinks: [] };

test('bank source layouts default to verified dates, directions and original evidence', () => {
  const cases = [
    ['td', '12/07/2026,PREAUTHORIZED PAYMENT,,125.25,0.00\r\n', [
      ['2026-12-07', '', 125.25, 'PREAUTHORIZED PAYMENT', 'Credit Card Payment'],
    ]],
    ['td', '12/07/2026,Example refund,,10.00,20.00\r\n12/06/2026,Example purchase,30.00,,30.00', [
      ['2026-12-07', '', 10, 'Example refund', 'Uncategorized'],
      ['2026-12-06', '', -30, 'Example purchase', 'Uncategorized'],
    ]],
    ['amex', 'Date,Date Processed,Description,Card Member,Account #,Amount\n5 Dec 2026,6 Dec 2026,"Example, Café",Test Person,DEMO,10.23\n6 Dec 2026,7 Dec 2026,PAYMENT RECEIVED - THANK YOU,Test Person,DEMO,-9.87', [
      ['2026-12-05', '2026-12-06', -10.23, 'Example, Café', 'Uncategorized'],
      ['2026-12-06', '2026-12-07', 9.87, 'PAYMENT RECEIVED - THANK YOU', 'Credit Card Payment'],
    ]],
    ['scotia', 'Filter,Date,Description,Sub-description,Status,Type of Transaction,Amount,Associated card number\r\nCurrent,2026-12-06,"Example Store  ",Example Location,Posted,Debit,4.32,DEMO\r\n,2026-12-07,Example refund,,Posted,Credit,-1.23,DEMO', [
      ['2026-12-06', '', -4.32, 'Example Store', 'Uncategorized'],
      ['2026-12-07', '', 1.23, 'Example refund', 'Uncategorized'],
    ]],
  ];
  for (const [profile, text, expected] of cases) {
    const inspection = inspectBankCsv(text);
    assert.equal(inspection.profile, profile);
    assert.equal(inspection.hasHeader, profile !== 'td');
    const input = canonicalBankCsv(text, { account: card.name, owner: card.person });
    const db = structuredClone(empty);
    const stage = prepareCsv(db, input.csvText, 'synthetic.csv');
    matching.annotate(db, stage, matching.bankInput(db, stage, input.evidence));
    assert.deepEqual(stage.rows.map(({ original }) => [
      original.date, original.bankPostedDate || '', original.amount, original.originalStatement, original.category,
    ]), expected);
    const original = parseCsv(text).slice(profile === 'td' ? 0 : 1);
    assert.deepEqual(stage.rows.map((row) => Object.values(row.providerSource.raw)), original);
  }
  assert.equal(suggestBankAccount([cash, card], 'td'), card);
  assert.equal(suggestBankAccount([card, { ...card, id: 'other' }], 'td'), null);
});

test('Rogers identity survives a second statement and leaves rewards as source metadata', () => {
  const header = 'Date,Posted Date,Reference Number,Activity Type,Activity Status,Card Number,Merchant Category Description,Merchant Name,Merchant City,Merchant State or Province,Merchant Country Code,Merchant Postal Code,Amount,Rewards,Name on Card';
  const row = '2026-12-01,2026-12-03,REFERENCE-1,TRANS,APPROVED,DEMO,Example Category,PAYMENT - THANK YOU,,,,,-$12.34,$0.12,Test Person';
  const db = structuredClone(empty);
  const stage = (name) => {
    const input = canonicalBankCsv(header + '\n' + row, { account: card.name, owner: card.person });
    const draft = prepareCsv(db, input.csvText, name);
    matching.annotate(db, draft, matching.bankInput(db, draft, input.evidence));
    return draft.rows[0];
  };
  const first = stage('first.csv');
  assert.equal(first.transaction.amount, 12.34);
  assert.equal(first.transaction.bankPostedDate, '2026-12-03');
  assert.equal(first.transaction.category, 'Credit Card Payment');
  assert.equal(first.providerSource.raw.Rewards, '$0.12');
  assert.equal(first.providerSource.key, 'bank:TD Example Visa:REFERENCE-1');
  db.transactions.push({ ...first.transaction, importSources: [{ key: first.providerSource.key }] });
  assert.equal(stage('overlap.csv').duplicate, true);
});

test('Wealthsimple card payments retain editable tags and only offer eligible posted transfer candidates', () => {
  const text = 'transaction_date,transaction_time,account_number,account_name,account_type,transaction_type,transaction_sub_type,status,payee,payee_email,amount,currency,notes,tags\n2026-12-08,12:10:00,DEMO,Chequing,Cash,Withdrawal,Aft,Completed,TD CARD PYMT,test@example.invalid,-125.25,CAD,Source note,reviewed';
  const db = structuredClone(empty);
  const input = prepare(db, text);
  const stage = prepareCsv(db, input.csvText, 'synthetic.csv');
  assert.equal(stage.rows[0].transaction.tags, 'reviewed');
  assert.equal(stage.rows[0].transaction.notes, 'Source note');
  assert.equal(input.meta[0].raw.transaction_time, '12:10:00');
  assert.equal(Object.hasOwn(input.meta[0].raw, 'payee_email'), false);
  const outgoing = { ...stage.rows[0].transaction, id: 'out', accountId: cash.id, source: 'chequing.csv' };
  const incoming = { id: 'in', date: '2026-12-07', amount: 125.25, account: card.name, accountId: card.id, person: 'Avery', category: 'Credit Card Payment', source: 'td.csv' };
  db.accounts.push({ ...card, id: 'other', name: 'Other TD Visa', person: 'Morgan' },
    { ...card, id: 'scotia', name: 'Scotia Visa' });
  db.transactions.push(outgoing, incoming, { ...incoming, id: 'repeat', date: '2026-12-06' },
    { ...incoming, id: 'foreign-owner', accountId: 'other', person: 'Morgan' },
    { ...incoming, id: 'other-issuer', accountId: 'scotia' },
    { ...incoming, id: 'previously-linked', transferLinkId: 'prior' });
  assert.deepEqual(movements.transferCandidates(db, outgoing).map(({ id }) => id), ['in', 'repeat']);
  assert.equal(db.transferLinks.length, 0);
  assert.throws(() => movements.linkTransfer(db, outgoing.id, 'foreign-owner', 'Avery'));
  const link = movements.linkTransfer(db, outgoing.id, incoming.id, 'Avery');
  assert.equal(link.kind, 'card-payment');
  assert.equal(outgoing.amount + incoming.amount, 0);
  const summary = financialSummary([outgoing, incoming], []);
  assert.equal(summary.income, 0);
  assert.equal(summary.spending, 0);
});

test('a uniquely identified card payment links in either import order without recording spending', () => {
  const cashFile = 'transaction_date,transaction_time,account_number,account_type,transaction_type,transaction_sub_type,status,payee,amount,currency\n2026-12-08,05:00:00,DEMO,Chequing,Withdrawal,Aft,Completed,ROGERS BANK,-137.42,CAD';
  const cardFile = 'Date,Posted Date,Reference Number,Activity Status,Card Number,Merchant Name,Amount\n2026-12-05,2026-12-07,DEMO-1,APPROVED,DEMO,AUTO PAYMENT-THANK-YOU,-137.42';
  const db = structuredClone(empty);
  db.accounts[0].name = 'Rogers Example Mastercard';
  const debit = prepareCsv(db, prepare(db, cashFile).csvText, 'cash.csv').rows[0].transaction;
  const credit = prepareCsv(db, canonicalBankCsv(cardFile, {
    owner: 'Avery', account: db.accounts[0].name,
  }).csvText, 'card.csv').rows[0].transaction;
  assert.equal(debit.category, 'Credit Card Payment');
  assert.equal(credit.category, 'Credit Card Payment');
  assert.equal(debit.originalStatement, 'ROGERS BANK');
  assert.equal(credit.bankPostedDate, '2026-12-07');
  for (const rows of [[debit, credit], [credit, debit]]) {
    const book = structuredClone(db);
    for (const row of rows) {
      const saved = { ...row, id: row.amount < 0 ? 'out' : 'in' };
      book.transactions.push(saved);
      movements.linkImportedCardPayments(book, [saved], 'Avery');
    }
    assert.equal(book.transferLinks.length, 1);
    assert.equal(book.transferLinks[0].kind, 'card-payment');
    assert.equal(book.transferLinks[0].toTransactionId, 'in');
    assert.equal(movements.linkImportedCardPayments(book, book.transactions, 'Avery').length, 0);
    const summary = financialSummary(book.transactions, []);
    assert.equal(summary.spending, 0);
    assert.equal(summary.income, 0);
  }
  for (const extra of [{ ...credit, id: 'repeat' }, { ...debit, id: 'second-debit' }]) {
    const book = structuredClone(db);
    book.transactions = [{ ...debit, id: 'out' }, { ...credit, id: 'in' }, extra];
    assert.deepEqual(movements.linkImportedCardPayments(book, book.transactions, 'Avery'), []);
  }
  for (const change of [{ pending: true }, { person: 'Morgan' }, { bankPostedDate: '2026-11-01' }, { hidden: true }]) {
    const book = structuredClone(db);
    book.transactions = [{ ...debit, id: 'out' }, { ...credit, id: 'in', ...change }];
    assert.deepEqual(movements.linkImportedCardPayments(book, book.transactions, 'Avery'), []);
  }
  assert.doesNotMatch(prepare(db, cashFile.replace('ROGERS BANK', 'ROGERS WIRELESS')).csvText, /Credit Card Payment/);
});

test('Wealthsimple totals matching older components require an explicit decision before posting', () => {
  const db = structuredClone(empty);
  const text = 'transaction_date,account_number,transaction_type,transaction_sub_type,status,payee,amount,currency\n2026-12-08,DEMO,Deposit,E Transfer,Completed,Example,55.50,CAD';
  const draft = () => {
    const input = prepare(db, text);
    const stage = prepareCsv(db, input.csvText, 'cash.csv');
    matching.annotate(db, stage, matching.wealthsimpleStatementInput(db, stage, input));
    return stage;
  };
  const early = draft();
  db.transactions = [10, 15.50, 30].map((amount, i) => ({
    id: String(i), accountId: cash.id, account: cash.name, person: 'Avery',
    date: '2026-12-09', amount, merchant: 'Example', category: 'Groceries',
  }));
  db.transactions.push({ ...db.transactions[0], id: 'other', person: 'Morgan' });
  assert.throws(() => matching.plan(db, early), /fresh review/);
  const stage = draft();
  const row = stage.rows[0];
  assert.equal(row.include, false);
  assert.equal(row.existingReviewRequired, true);
  assert.deepEqual(row.existingCandidates.map(x => x.ids), [['0', '1', '2']]);
  assert.deepEqual(matching.bulkDecisions(stage, 'match'), []);
  assert.throws(() => matching.plan(db, stage), /Review possible/);
  matching.choose(db, stage, [{ rowId: row.id, choice: 'match', candidateIndex: 0 }]);
  matching.apply(db, stage, matching.plan(db, stage));
  assert.equal(db.transactions.length, 4);
  assert.equal(db.transactions[3].importSources, undefined);
  assert.equal(draft().rows[0].duplicate, true);
});

test('a consolidated bank component cannot be reimported by replay or a stale preview', () => {
  const db = structuredClone(empty);
  const parent = { id: 'bank-parent', account: cash.name, person: 'Avery', date: '2026-12-08', amount: -40 };
  const source = { id: 'part', account: cash.name, person: 'Avery', date: '2026-12-08', amount: -15, monarchId: 'bank:cash:demo-1' };
  const csv = 'Date,Merchant,Account,Owner,Amount,Id\n2026-12-08,Example,Wealthsimple Chequing,Avery,-15,bank:cash:demo-1';
  const draft = () => prepareCsv(db, csv, 'historical.csv');
  const stale = draft();
  db.transactions.push(parent);
  db.transactionEvents = [{ kind: 'import-consolidation', transactionId: parent.id, before: source }];
  assert.throws(() => matching.plan(db, stale), /already been consolidated/);
  const replay = draft().rows[0];
  assert.equal(replay.duplicate, true);
  assert.equal(replay.include, false);
  assert.equal(prepareCsv(db, csv.replace('-15', '-16'), 'changed.csv').rows[0].duplicate, false);
  assert.equal(prepareCsv(db, csv, 'other.csv', { visibleTransactions: [] }).rows[0].duplicate, false);
  db.transactions = [];
  assert.equal(draft().rows[0].duplicate, false);
});

test('IBKR full statement review preserves positions and lists the other sections', () => {
  const source = 'Statement,Header,Field Name,Field Value\nStatement,Data,Period,December 7, 2026\nAccount Information,Header,Field Name,Field Value\nAccount Information,Data,Account,DEMO\nCash Report,Header,Currency Summary,Currency,Total\nCash Report,Data,Ending Cash,USD,10\nNet Asset Value,Header,Asset Class,Current Total\nOpen Positions,Header,DataDiscriminator,Asset Category,Currency,Symbol,Quantity,Mult,Cost Price,Cost Basis,Close Price,Value\nOpen Positions,Data,Summary,Stocks,USD,DEMO,2,1,7,14,10,20'.replace('Period,December 7, 2026', 'Period,"December 7, 2026"');
  const { positions, evidenceSections, statementDate } = positionReport(source);
  assert.deepEqual(evidenceSections, ['Cash Report', 'Net Asset Value']);
  assert.equal(statementDate, '2026-12-07');
  assert.equal(positions[0].lastPrice, 10);
  assert.equal(positions[0].costBasis, '');
  assert.equal(positions[0].sourceAccount, 'DEMO');
});
