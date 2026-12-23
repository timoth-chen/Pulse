'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { DatabaseSync } = require('node:sqlite');
const { runStartupMigrations } = require('../backend/src/app/startup');
const { Store } = require('../backend/src/database/storage');
const { createVerificationDirectory, removeVerificationDirectory } = require('../backend/src/database/verification-storage');

function fixture(t, name) {
  const directory = createVerificationDirectory(name);
  t.after(() => removeVerificationDirectory(directory));
  return directory;
}

test('guarded restart refuses a missing database and an incomplete schema without initializing either', t => {
  const directory = fixture(t, 'restart-schema');
  const database = path.join(directory, 'pulse.sqlite');
  const options = { requireExisting: true };
  assert.throws(() => new Store(directory, options), /unable to open database/i);
  assert.equal(fs.existsSync(database), false);

  new Store(directory).close();
  const sql = new DatabaseSync(database);
  sql.exec('DROP INDEX transaction_dates');
  sql.close();

  assert.throws(() => new Store(directory, options), /approved schema or initialization update/);
  const untouched = new DatabaseSync(database, { readOnly: true });
  try {
    assert.equal(untouched.prepare("SELECT name FROM sqlite_schema WHERE name = 'transaction_dates'").get(), undefined);
  } finally {
    untouched.close();
  }
});

test('guarded restart preserves pending source records and opens an already compatible database', t => {
  const directory = fixture(t, 'restart-records');
  const normal = new Store(directory);
  let revision;
  try {
    const data = normal.load();
    data.accounts.push({ id: 'synthetic', name: 'Synthetic account', person: 'Synthetic Restart' });
    normal.save(data);
    revision = normal.getRevision();
  } finally {
    normal.close();
  }

  const guarded = new Store(directory, { requireExisting: true });
  const noSave = () => assert.fail('A guarded restart attempted to save records');
  try {
    const source = guarded.load();
    const expected = structuredClone(source);
    assert.throws(() => runStartupMigrations(source, () => 'unused', noSave, true), /pending record updates \(owner profiles\)/);
    assert.deepEqual(source, expected);
    assert.deepEqual(guarded.load(), expected);
    assert.equal(guarded.getRevision(), revision);
    runStartupMigrations(source, () => 'unused', () => guarded.save(source), false);
    const migratedRevision = guarded.getRevision();
    assert.ok(migratedRevision > revision);
    runStartupMigrations(guarded.load(), () => 'unused', noSave, true);
    assert.equal(guarded.getRevision(), migratedRevision);
  } finally {
    guarded.close();
  }
});
