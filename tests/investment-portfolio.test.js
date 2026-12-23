'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { portfolio } = require('../backend/src/modules/investments/portfolio');
const { emptyDb } = require('../backend/src/database/storage');
const { scopedDb } = require('../backend/src/app/owner-scope');

test('portfolio resolves unique legacy holding names and aliases within the visible owner scope without rewriting records', () => {
  const db = emptyDb();
  db.accounts = [
    { id: 'broker', name: 'Renamed investment', nameAliases: ['Original investment'], type: 'investment', person: 'Avery', balance: 1200 },
    { id: 'other', name: 'Other investment', type: 'investment', person: 'Morgan', balance: 500 },
    { id: 'ambiguous-a', name: 'Duplicate name', type: 'investment', person: 'Avery', balance: 100 },
    { id: 'ambiguous-b', name: 'Duplicate name', type: 'investment', person: 'Morgan', balance: 100 },
  ];
  db.holdings = [
    { id: 'legacy', account: 'Original investment', person: 'Avery', currentValue: 900, costBasis: 700 },
    { id: 'modern', accountId: 'broker', account: 'Old label', person: 'Avery', currentValue: 200, costBasis: 100 },
    { id: 'foreign-account', account: 'Other investment', person: 'Avery', currentValue: 25 },
    { id: 'ambiguous', account: 'Duplicate name', person: 'Avery', currentValue: 35 },
    { id: 'stale-id', accountId: 'missing', account: 'Original investment', person: 'Avery', currentValue: 45 },
    { id: 'other-owner', account: 'Other investment', person: 'Morgan', currentValue: 400 },
  ];
  const before = structuredClone(db.holdings);
  const result = portfolio(scopedDb(db, 'Avery'), db, 'avery-demo');
  assert.equal(result.holdings.find(({ id }) => id === 'legacy').accountId, 'broker');
  assert.equal(result.summaries.find(({ accountId }) => accountId === 'broker').holdingsCAD, 1100);
  assert.equal(result.holdings.find(({ id }) => id === 'foreign-account').accountId, undefined);
  assert.equal(result.holdings.find(({ id }) => id === 'ambiguous').accountId, undefined);
  assert.equal(result.holdings.find(({ id }) => id === 'stale-id').accountId, 'missing');
  assert.equal(result.holdings.some(({ id }) => id === 'other-owner'), false);
  assert.deepEqual(db.holdings, before);
  const other = portfolio(scopedDb(db, 'Morgan'), db, 'morgan-demo');
  assert.equal(other.summaries.find(({ accountId }) => accountId === 'other').holdingsCAD, 400);
});
