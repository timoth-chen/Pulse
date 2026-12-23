'use strict';const test=require('node:test'),assert=require('node:assert/strict'),{cashFlow}=require('../backend/src/modules/reporting/cash-flow'),{saveCategory}=require('../backend/src/modules/categories/settings.js'),{categoryInfo}=require('../backend/src/modules/categories/categories');
const fixture=()=>({categories:[],accounts:[{id:'a',name:'Card'}],transactions:[{id:'salary',date:'2026-01-05',category:'Paychecks',amount:1000,account:'Card'},{id:'coffee',date:'2026-01-06',category:'Coffee Shops',amount:-100,account:'Card'},{id:'refund',date:'2026-01-07',category:'Coffee Shops',amount:20,account:'Card'},{id:'transfer',date:'2026-01-08',category:'Credit Card Payment',amount:200,account:'Card'},{id:'pending',date:'2026-01-08',category:'Shopping',amount:-90,pending:true,account:'Card'},{id:'march',date:'2026-03-05',category:'Groceries',amount:-50,account:'Card'}],budgets:[],bills:[],transactionRules:[]});
test('cash flow uses refunds, excludes transfers and pending, includes empty months, and conserves quarterly totals',()=>{const d=fixture(),m=cashFlow(d,{selected:'2026-01'});assert.deepEqual(m.timeline.map(r=>r.key),['2026-01','2026-02','2026-03']);assert.equal(m.selected.income,1000);assert.equal(m.selected.spending,80);assert.equal(m.selected.net,920);assert.equal(m.expense[0].total,80);const q=cashFlow(d,{period:'quarterly'});assert.equal(q.selected.spending,130);assert.equal(q.selected.net,870);assert.equal(cashFlow(d,{account:'Missing'}).timeline.length,0);});
test('all subcategories inherit the parent colour; rename updates references without touching money or source text',()=>{const d=fixture();d.transactions[1].originalName='CAFE STATEMENT';const before=d.transactions.map(t=>t.amount);saveCategory(d,{originalName:'Coffee Shops',name:'Coffee',group:'Food & drink',type:'expense',icon:'☕',color:'#123456'},()=> 'c');assert.equal(d.transactions[1].category,'Coffee');assert.equal(d.transactions[1].originalName,'CAFE STATEMENT');assert.deepEqual(d.transactions.map(t=>t.amount),before);assert.equal(categoryInfo('Groceries',d.categories).color,'#123456');const {categoryCatalog}=require('../backend/src/modules/categories/categories');assert.ok(!categoryCatalog(d).some(c=>c.name==='Coffee Shops'));assert.throws(()=>saveCategory(d,{name:'Other',group:'Food',type:'expense',color:'url(bad)'},()=> 'bad'));});

test('breakdowns share gross spending, signed credits and net across reports and cash flow', () => {
 const db = fixture();
 db.transactions.push(
  {id:'credit',date:'2026-01-09',category:'Parking & Tolls',amount:150,account:'Card'},
  {id:'advance',date:'2026-01-09',category:'Parking & Tolls',amount:87.50,account:'Card',sharedContribution:true}
 );
 const selected = cashFlow(db, {selected:'2026-01'});
 const report = require('../backend/src/modules/reporting/reports').report(db, {from:'2026-01-01',to:'2026-01-31'});
 for (const result of [selected, report]) {
  assert.deepEqual(result.expense.map(({label,gross,adjustments,total})=>[label,gross,adjustments,total]),
    [['Coffee Shops',100,20,80],['Parking & Tolls',0,150,-150]]);
 }
 assert.equal(selected.selected.spending,-70);
 assert.equal(report.summary.spending,-70);
});
