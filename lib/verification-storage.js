'use strict';

const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const marker = '.pulse-verification';
const database = 'pulse.sqlite';
const leases = new Map();

function tempRoot() {
  return fs.realpathSync(os.tmpdir());
}

function unsafe(reason) {
  throw new Error(`Unsafe Pulse verification storage: ${reason}`);
}

function regularFile(file) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (stat && (!stat.isFile() || stat.nlink !== 1)) unsafe('linked or irregular file');
  return Boolean(stat);
}

function assertVerificationDirectory(directory, token = leases.get(directory)) {
  if (!directory || !token) unsafe('explicit fixture directory and token are required');
  if (path.dirname(directory) !== tempRoot() || !path.basename(directory).startsWith('pulse-verify-')) {
    unsafe('fixture must be a dedicated temporary directory');
  }
  if (fs.realpathSync(directory) !== directory) unsafe('fixture directory resolves through a link');
  const stat = fs.lstatSync(directory);
  if (!stat.isDirectory() || (stat.mode & 0o077) !== 0 || stat.uid !== process.getuid()) {
    unsafe('fixture directory must be private to the current user');
  }
  const markerFile = path.join(directory, marker);
  if (!regularFile(markerFile) || fs.readFileSync(markerFile, 'utf8') !== token) {
    unsafe('fixture token did not match');
  }
  for (const name of [database, `${database}-wal`, `${database}-shm`, `${database}-journal`, 'db.json']) {
    regularFile(path.join(directory, name));
  }
  return directory;
}

function createVerificationDirectory(label) {
  if (!/^[a-z0-9-]+$/.test(label)) unsafe('invalid fixture label');
  const directory = fs.mkdtempSync(path.join(tempRoot(), `pulse-verify-${label}-`));
  const token = randomUUID();
  fs.writeFileSync(path.join(directory, marker), token, { flag: 'wx', mode: 0o600 });
  leases.set(directory, token);
  return assertVerificationDirectory(directory);
}

function removeVerificationDirectory(directory) {
  assertVerificationDirectory(directory);
  fs.rmSync(directory, { recursive: true });
  leases.delete(directory);
}

function verificationEnvironment(directory) {
  assertVerificationDirectory(directory);
  return {
    PATH: process.env.PATH,
    TMPDIR: tempRoot(),
    HF_DATA_DIR: directory,
    PULSE_VERIFY_TOKEN: leases.get(directory),
  };
}

function configuredVerificationDirectory() {
  return assertVerificationDirectory(process.env.HF_DATA_DIR, process.env.PULSE_VERIFY_TOKEN || '');
}

function guardStore(directory) {
  if (Object.hasOwn(process.env, 'PULSE_VERIFY_TOKEN')) {
    if (directory !== configuredVerificationDirectory()) unsafe('Store selected a different directory');
  } else if (process.env.NODE_TEST_CONTEXT || leases.has(directory)) {
    assertVerificationDirectory(directory);
  }
}

function assertFixtureProfiles(directory, profileIds) {
  assertVerificationDirectory(directory, leases.get(directory) || process.env.PULSE_VERIFY_TOKEN);
  const file = path.join(directory, database);
  if (!Array.isArray(profileIds) || !profileIds.every(id => typeof id === 'string' && id)) {
    unsafe('expected synthetic profiles are required');
  }
  if (!profileIds.length) {
    if (fs.existsSync(file) || fs.existsSync(path.join(directory, 'db.json'))) {
      unsafe('a fresh fixture must start without a database');
    }
    return;
  }
  if (!fs.existsSync(file)) unsafe('seeded fixture database is missing');
  const { DatabaseSync } = require('node:sqlite');
  const connection = new DatabaseSync(file, { readOnly: true });
  try {
    const ids = connection.prepare('SELECT id FROM profiles ORDER BY id').all().map(row => row.id);
    if (JSON.stringify(ids) !== JSON.stringify([...profileIds].sort())) {
      unsafe('synthetic profile identifiers did not match');
    }
  } finally {
    connection.close();
  }
}

module.exports = {
  assertFixtureProfiles,
  assertVerificationDirectory,
  configuredVerificationDirectory,
  createVerificationDirectory,
  guardStore,
  removeVerificationDirectory,
  verificationEnvironment,
};
