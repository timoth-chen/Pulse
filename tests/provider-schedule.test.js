'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { scheduleProviderJob } = require('../backend/src/infrastructure/provider-schedule');

test('automatic provider work waits for the release check and then repeats', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: 100_000 });
  const calls = [];
  scheduleProviderJob(() => calls.push(Date.now()), {
    intervalMs: 60_000,
    startupMs: 10_000,
    notBefore: 220_000,
  });
  t.mock.timers.tick(119_999);
  assert.deepEqual(calls, []);
  t.mock.timers.tick(1);
  assert.deepEqual(calls, [220_000]);
  t.mock.timers.tick(60_000);
  assert.deepEqual(calls, [220_000, 280_000]);
});

test('a normal startup keeps the existing initial and periodic times', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: 100_000 });
  const calls = [];
  scheduleProviderJob(() => calls.push(Date.now()), { intervalMs: 60_000, startupMs: 10_000 });
  t.mock.timers.tick(10_000);
  t.mock.timers.tick(50_000);
  assert.deepEqual(calls, [110_000, 160_000]);
});
