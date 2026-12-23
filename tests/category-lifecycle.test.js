'use strict';const test=require('node:test'),assert=require('node:assert/strict');const {deleteCategory,categoryUsage,canonicalCategory,saveParentColor,saveCategory}=require('../backend/src/modules/categories/settings.js');const {categoryCatalog,categoryInfo,financialSummary}=require('../backend/src/modules/categories/categories');const {filterTransactions}=require('../backend/src/modules/transactions/query');
function fixture(){return {categories:[],transactions:[{id:'x',date:'2026-11-06',merchant:'Cafe',category:'Coffee Shops',amount:-10,account:'Card',splits:[{category:'Coffee Shops',amount:-6,person:'Timothy'},{category:'Groceries',amount:-4,person:'Rebekah'}],originalName:'ORIGINAL'}],budgets:[{category:'Coffee Shops'}],bills:[{category:'Coffee Shops'}],transactionRules:[{match:{category:'Coffee Shops'},set:{category:'Coffee Shops'},split:{baseCategory:'Coffee Shops'}}],reimbursements:[{originalSplits:[{category:'Coffee Shops',amount:-6}],createdSplits:[{category:'Coffee Shops',amount:-6}]}],transferLinks:[{prior:[{category:'Coffee Shops'}]}]};}
test('deletion requires valid reassignment before mutation and preserves balances, original names and split sums',()=>{const d=fixture(),before=structuredClone(d);assert.throws(()=>deleteCategory(d,'Coffee Shops','',()=> 'id'));assert.deepEqual(d,before);assert.throws(()=>deleteCategory(d,'Coffee Shops','Paychecks',()=> 'id'));assert.deepEqual(d,before);const spending=financialSummary(d.transactions).spending;deleteCategory(d,'Coffee Shops','Groceries',()=> 'id');assert.equal(d.transactions[0].splits[0].category,'Groceries');assert.equal(d.transactions[0].originalName,'ORIGINAL');assert.equal(financialSummary(d.transactions).spending,spending);assert.equal(d.reimbursements[0].originalSplits[0].category,'Groceries');assert.equal(d.transferLinks[0].prior[0].category,'Groceries');assert.equal(categoryUsage(d,'Coffee Shops').transactions,0);assert.ok(!categoryCatalog(d).some(c=>c.name==='Coffee Shops'));assert.equal(canonicalCategory(d,'Coffee Shops'),'Groceries');});
test('parent colour is shared and parent metadata never becomes a subcategory',()=>{const d=fixture();saveParentColor(d,'Food & drink','#123456',()=> 'parent');assert.equal(categoryInfo('Coffee Shops',d.categories).color,'#123456');assert.equal(categoryInfo('Groceries',d.categories).color,'#123456');assert.ok(!categoryCatalog(d).some(c=>c.isParent));saveCategory(d,{originalName:'Coffee Shops',name:'Coffee',group:'Food & drink',type:'expense'},()=> 'leaf');assert.equal(canonicalCategory(d,'Coffee Shops'),'Coffee');deleteCategory(d,'Coffee','Groceries',()=> 'deleted');assert.equal(canonicalCategory(d,'Coffee Shops'),'Groceries');});
test('facet filters project only selected split portions and combine with dates and account filters',()=>{const d=fixture();const rows=filterTransactions(d.transactions,{facets:JSON.stringify({categories:['Coffee Shops'],accounts:['Card']}),from:'2026-11-01',to:'2026-11-30'});assert.equal(rows[0].amount,-6);assert.equal(rows[0].bankAmount,-10);assert.equal(rows[0].scopePartial,true);assert.equal(filterTransactions(d.transactions,{facets:JSON.stringify({categories:['Shopping']})}).length,0);assert.throws(()=>filterTransactions(d.transactions,{facets:'{"categories":"bad"}'}));});
test('owner facets select the assigned portion rather than the whole shared charge',()=>{const d=fixture(),rows=filterTransactions(d.transactions,{facets:JSON.stringify({owners:['Rebekah']})});assert.equal(rows.length,1);assert.equal(rows[0].amount,-4);assert.equal(rows[0].personResolved,'Rebekah');assert.equal(rows[0].scopePartial,true);});
test('detail timelines preserve empty months and exclude transfers while netting refunds',()=>{const {transactionTimeline}=require('../backend/src/modules/transactions/insight');const rows=[{date:'2026-01-10',category:'Shopping',amount:-20},{date:'2026-01-11',category:'Shopping',amount:5},{date:'2026-03-05',category:'Transfer',amount:100}];const months=transactionTimeline(rows,'monthly');assert.deepEqual(months.map(m=>m.key),['2026-01','2026-02','2026-03']);assert.equal(months[0].spending,15);assert.equal(months[1].spending,0);assert.equal(months[2].income,0);assert.throws(()=>transactionTimeline(rows,'bad'));});

test('subcategory colours inherit parent shades and preserve saved overrides and taxonomy', () => {
  const { saveParentIdentity } = require('../backend/src/modules/categories/settings.js');
  const db = fixture();
  const before = structuredClone(db.transactions);
  const get = name => categoryInfo(name, db.categories);
  const food = ['Groceries', 'Restaurants & Eating out', 'Coffee Shops', 'Desserts', 'Drinks'];
  assert.equal(new Set(food.map(name => get(name).identityColor)).size, 5);
  assert.equal(new Set(food.map(name => get(name).iconName)).size, 5);
  const grocery = get('Groceries');
  saveParentIdentity(db, 'Food & drink', {color: '#123456', lucideIcon: 'ShoppingBasket'}, () => 'group-id');
  saveCategory(db, {name: 'Coffee Shops', group: 'Food & drink', type: 'expense', identityColor: '#925532', lucideIcon: 'Coffee'}, () => 'coffee-id');
  assert.equal(get('Coffee Shops').id, 'coffee-id');
  assert.equal(get('Coffee Shops').identityColor, '#925532');
  assert.equal(get('Coffee Shops').groupColor, '#123456');
  assert.equal(get('Coffee Shops').groupIcon, 'ShoppingBasket');
  assert.notEqual(get('Groceries').identityColor, grocery.identityColor);
  const inherited = get('Groceries').identityColor;
  db.categories.reverse();
  assert.equal(get('Groceries').identityColor, inherited);
  saveCategory(db, {name: 'Food stand', group: 'Food & drink', type: 'expense', create: true}, () => 'new-category');
  assert.equal(get('Groceries').identityColor, inherited);
  assert.deepEqual(db.transactions, before);
  assert.throws(() => saveCategory(db, {name: 'Coffee Shops', group: 'Food & drink', type: 'expense', identityColor: 'invalid'}, () => 'id'));
  saveCategory(db, {name: 'Coffee Shops', group: 'Food & drink', type: 'expense', identityColor: ''}, () => 'new-id');
  assert.equal(get('Coffee Shops').id, 'coffee-id');
  assert.equal(get('Coffee Shops').identityColor, get('Coffee Shops').defaultColor);
  assert.notEqual(get('Coffee Shops').identityColor, '#925532');
  const coffee = get('Coffee Shops').identityColor;
  saveCategory(db, {originalName: 'Coffee Shops', name: 'Cafés', group: 'Food & drink', type: 'expense'}, () => 'unused');
  assert.equal(get('Cafés').identityColor, coffee);
});
