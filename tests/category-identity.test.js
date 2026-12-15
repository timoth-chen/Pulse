'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { categoryIdentity } = require('../lib/category-identity');

test('known subcategories keep their own icon and colour alongside saved identity settings', () => {
  const health = categoryIdentity('healthcare', 'Health & wellbeing', []);
  const card = categoryIdentity('Credit Card Payment', 'Transfers', []);
  const parking = categoryIdentity('  Parking & Tolls  ', 'Transport', []);
  assert.deepEqual([health, card, parking].map(identity => identity.iconName),
    ['HeartPulse', 'CreditCard', 'SquareParking']);
  assert.equal(new Set([health, card, parking].map(identity => identity.identityColor)).size, 3);
  const saved = categoryIdentity('Healthcare', 'Health & wellbeing', [], { lucideIcon: 'Pill', identityColor: '#ab1234' });
  assert.equal(saved.iconName, 'Pill');
  assert.equal(saved.defaultIconName, 'HeartPulse');
  assert.equal(saved.identityColor, '#ab1234');
});
