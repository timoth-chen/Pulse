'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { categoryIdentity } = require('../lib/category-identity');
const { categoryInfo } = require('../lib/categories');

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

test('legacy visuals retain custom symbols and recover specific defaults after a rename', () => {
  const settings = [
    { id: 'renamed-health', name: 'Clinics', group: 'Health & wellbeing',
      previousNames: ['Healthcare'], icon: '🩺', identityColor: '#f01953' },
    { id: 'legacy-parking', name: 'Parking and Tolls', group: 'Transport', icon: '🅿️' },
    { id: 'custom-grocery', name: 'Groceries', group: 'Food & drink', icon: '🥦' },
  ];
  const health = categoryInfo('Clinics', settings);
  assert.equal(health.id, 'renamed-health');
  assert.equal(health.defaultIconName, 'HeartPulse');
  assert.equal(health.customIcon, undefined);
  assert.equal(health.identityColor, '#f01953');
  assert.equal(categoryInfo('Parking and Tolls', settings).defaultIconName, 'SquareParking');
  assert.equal(categoryInfo('Parking and Tolls', settings).customIcon, undefined);
  assert.equal(categoryInfo('Groceries', settings).customIcon, '🥦');
});

test('category emoji changes preserve legacy icon fields, colour and stable taxonomy', () => {
  const {saveCategory,saveParentIdentity} = require('../lib/category-settings');
  const db = {transactions:[], categories:[
    {id:'saved-medical',name:'Healthcare',group:'Health & wellbeing',type:'expense',lucideIcon:'Pill',identityColor:'#ab1234'},
  ]};
  assert.equal(categoryInfo('Healthcare',db.categories).resolvedEmoji,'💊');
  const edit = {name:'Healthcare',group:'Health & wellbeing',type:'expense'};
  saveCategory(db,{...edit,emoji:'⚕'},()=> 'unused');
  const saved = categoryInfo('Healthcare',db.categories);
  assert.equal(saved.resolvedEmoji,'⚕️');
  assert.equal(saved.id,'saved-medical');
  assert.equal(saved.lucideIcon,'Pill');
  assert.equal(saved.identityColor,'#ab1234');
  assert.throws(()=>saveCategory(db,{...edit,emoji:'𝓪'},()=> 'unused'),/symbol/);
  saveCategory(db,{...edit,emoji:''},()=> 'unused');
  assert.equal(categoryInfo('Healthcare',db.categories).resolvedEmoji,'🩺');
  assert.equal(db.categories[0].lucideIcon,'Pill');
  saveParentIdentity(db,'Health & wellbeing',{emoji:'💚'},()=> 'health-parent');
  assert.equal(categoryInfo('Healthcare',db.categories).groupEmoji,'💚');
  assert.equal(categoryInfo('Healthcare',db.categories).resolvedEmoji,'🩺');
  assert.equal(categoryInfo('Groceries',[{name:'Groceries',icon:'🥦'}]).resolvedEmoji,'🥦');
});
