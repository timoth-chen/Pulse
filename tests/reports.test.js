'use strict';const test=require('node:test'),assert=require('node:assert/strict'),{report}=require('../backend/src/modules/reporting/reports'),{cashMovements}=require('../frontend/src/features/reporting/flow-model.mts');
const fixture=()=>({categories:[],accounts:[{name:'Card'}],transactions:[{id:'pay',date:'2026-01-02',category:'Paychecks',amount:1000},{id:'food',date:'2026-01-05',category:'Coffee Shops',merchant:'Cafe',account:'Card',amount:-100},{id:'refund',date:'2026-01-08',category:'Coffee Shops',merchant:'Cafe',account:'Card',amount:20},{id:'transfer',date:'2026-01-10',category:'Credit Card Payment',amount:500},{id:'pending',date:'2026-01-11',category:'Shopping',amount:-80,pending:true},{id:'hidden',date:'2026-01-12',category:'Shopping',amount:-70,hidden:true},{id:'split',date:'2026-03-02',category:'Split',amount:-50,splits:[{category:'Drinks',amount:-20},{category:'Groceries',amount:-30}]}]});
test('reports reconcile summary, grouped totals, split purchases and zero-filled trends, excluding transfers',()=>{const d=report(fixture());assert.deepEqual(d.summary,{income:1000,spending:130,net:870,savingsRate:87,count:4});assert.equal(d.timeline.length,3);assert.equal(d.timeline[1].count,0);assert.equal(d.expense.reduce((n,r)=>n+r.total,0),130);assert.equal(d.categoryGroups['Food & drink'].length,3);assert.equal(report(fixture(),{grouping:'group'}).expense[0].total,130);assert.equal(report(fixture(),{period:'quarterly'}).timeline.length,1);assert.equal(report(fixture(),{account:'Card'}).summary.spending,80);assert.equal(report(fixture(),{from:'2026-03-01',to:'2026-03-31',category:'Drinks'}).summary.spending,20);assert.throws(()=>report(fixture(),{from:'2026-02-30'}),/valid/);assert.throws(()=>report(fixture(),{from:'2026-03-02',to:'2026-01-01'}),/before/);});
test('report Sankey conserves cents through every parent and leaf, including deficits, refunds and condensed categories',()=>{
 const fixtures=[report(fixture(),{grouping:'both'}),{income:[],expense:[{label:'Food',group:'Food',total:100},{label:'Refund',group:'Food',total:-20}]},{income:[{label:'Pay',group:'Income',total:10000}],expense:Array.from({length:60},(_,i)=>({label:'Item'+i,group:'Group'+i%6,total:i+.01}))}];
 for(const data of fixtures){
  const model=cashMovements({...data,grouping:'both'},'cashflow');
  assert.ok(model.total>0);
  for(const side of [model.sources,model.destinations]){
   assert.equal(side.reduce((sum,row)=>sum+row.cents,0),model.total);
   for(const group of side){
    assert.equal(group.children.reduce((sum,row)=>sum+row.cents,0),group.cents);
    assert.equal(group.children.flatMap(row=>row.selectors).length,group.selectors.length);
   }
  }
 }
 assert.equal(cashMovements({income:[],expense:[],grouping:'both'},'cashflow').total,0);
});

test('report view input preserves supported string settings and rejects invalid names',()=>{
 const {reportViewInput}=require('../backend/src/modules/reporting/saved-view.cts');
 assert.deepEqual(reportViewInput({name:'  Monthly financial review  ',config:{from:'2026-01-01',to:'2026-01-31',grouping:'category',visual:'sankey',owner:'untrusted',mode:123}}),{name:'Monthly financial review',config:{from:'2026-01-01',to:'2026-01-31',grouping:'category',visual:'sankey'}});
 assert.equal(reportViewInput({name:'Long',config:{account:'x'.repeat(600)}}).config.account.length,500);
 assert.throws(()=>reportViewInput({name:' '}),/Name the report/);
 assert.throws(()=>reportViewInput({name:'x'.repeat(81)}),/80 characters/);
});
