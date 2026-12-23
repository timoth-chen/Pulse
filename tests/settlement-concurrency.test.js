'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { join } = require('node:path');
const { Store } = require('../backend/src/database/storage');
const { createVerificationDirectory, removeVerificationDirectory, verificationEnvironment } = require('../backend/src/database/verification-storage');
const { occurrence, splitPayments } = require('../backend/src/modules/bills/settlements');

const worker = `
  const [directory, root, id] = process.argv.slice(1);
  const { Store } = require(root + '/backend/src/database/storage');
  const { validateLinks } = require(root + '/backend/src/modules/transactions/settlements');
  const store = new Store(directory);
  const db = store.load();
  const tx = db.transactions.find(row => row.id === id);
  const parts = [{ amount: -100, category: 'Utilities', allocationId: id + '-allocation',
    settlement: { type: 'bill', billId: 'b', dueDate: '2026-12-11' } }];
  validateLinks(db, db, tx, parts);
  process.once('message', () => {
    tx.splits = parts;
    let result = 'committed';
    try { store.save(db); } catch (error) { result = error.message; }
    store.close();
    process.send(result, () => process.disconnect());
  });
  process.send('ready');
`;

test('two SQLite processes cannot both settle the same occurrence from a stale state', { timeout: 10000 }, async t => {
  const directory = createVerificationDirectory('settlement-processes');
  t.after(() => removeVerificationDirectory(directory));
  const store = new Store(directory);
  const db = store.load();
  db.accounts = [{ id: 'bank', name: 'Synthetic bank', type: 'checking', person: 'Avery' }];
  db.bills = [{ id: 'b', name: 'Synthetic utilities', category: 'Utilities', amount: 100,
    payFromAccountId: 'bank', person: 'Avery', frequency: 'one-time', nextDueDate: '2026-12-11' }];
  db.transactions = ['a', 'b'].map(id => ({ id, accountId: 'bank', account: 'Synthetic bank',
    date: '2026-12-11', category: 'Transfer', amount: -100, person: 'Avery' }));
  store.save(db);
  store.close();
  const processes = db.transactions.map(({ id }) => spawn(process.execPath,
    ['-e', worker, directory, join(__dirname, '..'), id], {
      env: verificationEnvironment(directory), stdio: ['ignore', 'ignore', 'inherit', 'ipc']
    }));
  t.after(() => processes.forEach(child => { if (child.exitCode === null) child.kill(); }));
  const ready = await Promise.all(processes.map(child => once(child, 'message')));
  assert.deepEqual(ready.map(([message]) => message), ['ready', 'ready']);
  const results = processes.map(child => once(child, 'message'));
  const exits = processes.map(child => once(child, 'exit'));
  processes.forEach(child => child.send('commit'));
  const outcomes = (await Promise.all(results)).map(([message]) => message).sort();
  assert.deepEqual(outcomes, ['Database changed in another process. Reload and retry.', 'committed']);
  assert.deepEqual(await Promise.all(exits), [[0, null], [0, null]]);

  const recovered = new Store(directory);
  const saved = recovered.load();
  recovered.close();
  assert.equal(saved.transactions.filter(row => row.splits?.length).length, 1);
  assert.deepEqual(saved.transactions.map(row => row.amount), [-100, -100]);
  const state = occurrence(saved.bills[0], '2026-12-11', splitPayments(saved));
  assert.equal(state.remaining, 0);
  assert.equal(state.settled, 100);
  assert.equal(state.payments.length, 1);
});
