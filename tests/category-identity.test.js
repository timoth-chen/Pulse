'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { categoryIdentity } = require('../backend/src/modules/categories/identity.cts');
const { categoryInfo } = require('../backend/src/modules/categories/categories');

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
  const {saveCategory,saveParentIdentity} = require('../backend/src/modules/categories/settings.js');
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

test('approved default families and inherited shades preserve explicit saved colours until reset', () => {
  const { saveCategory, saveParentIdentity } = require('../backend/src/modules/categories/settings.js');
  const { categoryCatalog } = require('../backend/src/modules/categories/categories');
  const db = { transactions: [], categories: [] };
  const defaults = categoryCatalog(db);
  const shopping = categoryInfo('Shopping', db.categories);
  assert.equal(shopping.groupColor, '#f97316');
  assert.equal(categoryInfo('Healthcare', db.categories).groupColor, '#b91c1c');
  assert.equal(categoryInfo('Travel & Vacation', db.categories).groupColor, '#eab308');
  const id = () => 'custom-colour';
  saveParentIdentity(db, 'Shopping', { color: '#ff00aa' }, id);
  saveCategory(db, { name: 'Shopping', group: 'Shopping', type: 'expense', identityColor: '#ff0099' }, id);
  assert.equal(categoryInfo('Shopping', db.categories).identityColor, '#ff0099');
  assert.equal(categoryInfo('Clothing', db.categories).groupColor, '#ff00aa');
  saveParentIdentity(db, 'Shopping', { color: '' }, id);
  assert.equal(categoryInfo('Shopping', db.categories).identityColor, '#ff0099');
  assert.equal(categoryInfo('Clothing', db.categories).groupColor, '#f97316');
  saveCategory(db, { name: 'Shopping', group: 'Shopping', type: 'expense', identityColor: '' }, id);
  assert.equal(categoryInfo('Shopping', db.categories).identityColor, shopping.identityColor);
  assert.deepEqual(categoryCatalog(db).map(c => [c.name, c.identityColor]), defaults.map(c => [c.name, c.identityColor]));
});

test('compiled and source-only category resolvers agree for catalogue and legacy identities', () => {
  const { existsSync } = require('node:fs');
  const path = require('node:path');
  const compiled = path.join(__dirname, '../backend/dist/modules/categories/identity.cjs');
  if (!existsSync(compiled)) return;
  const runtime = require(compiled);
  const { categoryCatalog } = require('../backend/src/modules/categories/categories');
  const settings = [
    { id: 'medical', name: 'Clinics', group: 'Health & wellbeing', previousNames: ['Healthcare'], lucideIcon: 'UnavailableIcon', identityColor: '#ff0099' },
    { id: 'family', name: '__parent__Shopping', group: 'Shopping', isParent: true, groupColor: '#ff00aa' },
  ];
  const catalog = categoryCatalog({ transactions: [], categories: settings });
  for (const { name, group } of catalog) {
    const saved = settings.find(row => row.name === name);
    assert.deepEqual(runtime.categoryIdentity(name, group, settings, saved), categoryIdentity(name, group, settings, saved));
  }
});
