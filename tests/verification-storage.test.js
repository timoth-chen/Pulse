'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { Store } = require('../backend/src/database/storage');
const {
  assertFixtureProfiles,
  assertVerificationDirectory,
  createVerificationDirectory,
  removeVerificationDirectory,
  verificationEnvironment,
} = require('../backend/src/database/verification-storage');

function fixture(t, name) {
  const directory = createVerificationDirectory(name);
  t.after(() => removeVerificationDirectory(directory));
  return directory;
}

function start(env) {
  return spawnSync(process.execPath, [path.join(__dirname, '../scripts/start-verification.js')], {
    env, encoding: 'utf8', timeout: 5000,
  });
}

test('verification entry point fails before creating a database when isolation is missing or wrong', t => {
  const directory = fixture(t, 'configuration');
  const env = verificationEnvironment(directory);
  for (const options of [
    { PATH: env.PATH, TMPDIR: env.TMPDIR },
    { ...env, HF_DATA_DIR: 'data' },
    { ...env, HF_DATA_DIR: '', PULSE_VERIFY_TOKEN: '' },
    { ...env, PULSE_VERIFY_TOKEN: 'different' },
  ]) {
    const result = start(options);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Unsafe Pulse verification storage/);
  }
  assert.throws(() => new Store('synthetic-unconfigured'), /explicit fixture directory and token/);
  assert.equal(fs.existsSync(path.join(directory, 'pulse.sqlite')), false);
});

test('verification rejects directory aliases and linked databases, sidecars and legacy files', t => {
  const directory = fixture(t, 'links');
  const control = fixture(t, 'surrogate');
  const original = path.join(control, 'sentinel');
  fs.writeFileSync(original, 'stand-in for an unrelated database');
  const directoryAlias = `${directory}-alias`;
  fs.symlinkSync(control, directoryAlias);
  try {
    assert.throws(() => assertVerificationDirectory(directoryAlias, verificationEnvironment(directory).PULSE_VERIFY_TOKEN), /resolves through a link/);
    assert.throws(() => removeVerificationDirectory(directoryAlias), /Unsafe Pulse verification storage/);
  } finally {
    fs.unlinkSync(directoryAlias);
  }
  for (const name of ['pulse.sqlite', 'pulse.sqlite-wal', 'pulse.sqlite-shm', 'pulse.sqlite-journal', 'db.json']) {
    const link = path.join(directory, name);
    for (const create of [fs.symlinkSync, fs.linkSync]) {
      create(original, link);
      try {
        assert.throws(() => new Store(directory), /linked or irregular file/);
        assert.throws(() => removeVerificationDirectory(directory), /linked or irregular file/);
      } finally {
        fs.unlinkSync(link);
      }
    }
  }
  assert.equal(fs.readFileSync(original, 'utf8'), 'stand-in for an unrelated database');
});

test('the browser entry rejects seeded databases with unexpected synthetic identities', t => {
  const directory = fixture(t, 'identity');
  assertFixtureProfiles(directory, []);
  assert.throws(() => assertFixtureProfiles(directory, ['review-a']), /database is missing/);
  const store = new Store(directory);
  const data = store.load();
  data.users = [{ id: 'review-b', name: 'Synthetic B' }, { id: 'review-a', name: 'Synthetic A' }];
  store.save(data);
  store.close();
  assertFixtureProfiles(directory, ['review-a', 'review-b']);
  assert.throws(() => assertFixtureProfiles(directory, []), /must start without a database/);
  const result = start({ ...verificationEnvironment(directory), PULSE_VERIFY_PROFILES: '["wrong"]' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /synthetic profile identifiers did not match/);
});
