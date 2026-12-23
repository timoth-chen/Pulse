'use strict';
const { createVerificationDirectory, removeVerificationDirectory } = require('../backend/src/database/verification-storage');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readdirSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const attachRoutes = require('../backend/src/modules/transactions/attachment-routes');

test('a rejected attachment metadata write removes the staged bytes and permits a safe retry', t => {
  const directory = createVerificationDirectory('attachment');
  t.after(() => removeVerificationDirectory(directory));
  const db = { transactions: [{ id: 'transaction' }], transactionAttachments: [] };
  let writeFails = true;
  let submit;
  attachRoutes({ get() {}, post(_route, _auth, handler) { submit = handler; } }, {
    getDb: () => db, readDb: () => db, saveDb() {
      if (writeFails) throw Error('Database changed in another process. Reload and retry.');
    }, id: () => 'file', directory,
  });
  const bytes = Buffer.from('%PDF-1.7 synthetic receipt');
  const result = {};
  const req = { params: { id: 'transaction' }, body: { data: bytes.toString('base64'), name: 'synthetic-receipt.pdf' } };
  const res = { status(code) { result.code = code; return res; }, json(value) { result.payload = value; } };
  submit(req, res);
  assert.equal(result.code, 400);
  assert.deepEqual(db.transactionAttachments, []);
  assert.deepEqual(readdirSync(join(directory, 'attachments')), []);
  writeFails = false;
  submit(req, res);
  assert.equal(result.payload.attachment.id, 'file');
  assert.deepEqual(readFileSync(join(directory, 'attachments', 'file')), bytes);
  assert.equal(db.transactionAttachments.length, 1);
});
