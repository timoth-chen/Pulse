'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{suggestCleanup}=require('../backend/src/modules/imports/ai');
test('connected cleanup excludes MCC from the schema without lookup and rejects unexpected MCC', async () => {
  const stage = { status: 'staged', rows: [{
    id: 'row', include: true, matchedRules: [], proposals: [],
    transaction: { merchant: 'Unknown', category: 'Uncategorized', amount: -10, date: '2026-11-01' },
  }] };
  const db = { users: [], categories: [], transactions: [] };
  let request;
  const fetchImpl = async (_url, options) => {
    request = JSON.parse(options.body);
    const proposals = [{ rowId: 'row', merchant: 'Store', category: null, mcc: '5411', reason: 'Unverified', confidence: 0.9 }];
    return { ok: true, json: async () => ({
      output: [{ content: [{ type: 'output_text', text: JSON.stringify({ proposals }) }] }],
    }) };
  };
  await assert.rejects(suggestCleanup(db, stage, { key: 'test', fetchImpl }), /requires merchant lookup/);
  const proposalSchema = request.text.format.schema.properties.proposals.items;
  assert.equal(Object.hasOwn(proposalSchema.properties, 'mcc'), false);
  assert.equal(proposalSchema.required.includes('mcc'), false);
  assert.match(request.instructions, /Merchant lookup is off/);
  assert.match(request.instructions, /Preserve original statement text and any existing MCC/);
});

test('connected cleanup rejects protected fields in a mixed response before returning proposals', async () => {
  const stage = { status: 'staged', rows: ['first', 'second'].map((id) => ({
    id, include: true, matchedRules: [], proposals: [],
    transaction: { merchant: 'Unknown', category: 'Uncategorized', amount: -10 },
  })) };
  const valid = { rowId: 'first', merchant: 'Test shop', reason: 'Provided descriptor', confidence: 0.9 };
  const proposals = [valid, { ...valid, rowId: 'second', person: 'Other owner' }];
  const fetchImpl = async () => ({ ok: true, json: async () => ({
    output: [{ content: [{ type: 'output_text', text: JSON.stringify({ proposals }) }] }],
  }) });
  await assert.rejects(suggestCleanup({ users: [], categories: [], transactions: [] }, stage,
    { key: 'test', fetchImpl }), /only merchant, category and optional MCC/);
  assert.equal(stage.rows.flatMap((row) => row.proposals).length, 0);
});
