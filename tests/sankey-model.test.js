'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {cashMovements}=require('../frontend/src/features/reporting/flow-model.mts');
const sum=nodes=>nodes.reduce((n,r)=>n+r.cents,0);
function check(model){
 assert.ok(model.total>0);
 for(const side of [model.sources,model.destinations]){
  assert.equal(sum(side),model.total);
  for(const node of side){
   assert.ok(node.cents>0);
   if(node.children){
    assert.equal(sum(node.children),node.cents);
    assert.ok(node.children.every(child=>child.cents>0));
   }
  }
 }
}
test('Sankey preserves cents and evidence selectors across extreme merchant sizes',()=>{
 const data={grouping:'merchant',income:[{label:'Pay',total:5131.66}],expense:Array.from({length:65},(_,i)=>({label:'Merchant '+i,total:i===0?2800:i===1?656.33:Math.round((80/(i+1))*100)/100}))};
 const model=cashMovements(data,'cashflow');
 check(model);
 assert.ok(model.destinations.length<=12);
 const other=model.destinations.find(n=>n.label==='Other uses');
 assert.ok(other);
 const represented=new Set(other.selectors.map(item=>item.label));
 assert.equal(other.cents,data.expense.filter(row=>represented.has(row.label)).reduce((value,row)=>value+Math.round(row.total*100),0));
});
test('Sankey balances spending-only, income-only and negative category adjustments',()=>{
 const flow=(income,expense)=>cashMovements({grouping:'category',income,expense},'cashflow');
 const spending=flow([],[{label:'Rent',total:100}]);
 check(spending);
 assert.equal(spending.sources[0].label,'From existing funds');
 const income=flow([{label:'Pay',total:200}],[]);
 check(income);
 assert.equal(income.destinations[0].label,'Net savings');
 const adjustments=flow([{label:'Pay',total:200},{label:'Income reversal',total:-5}],[{label:'Food',total:100},{label:'Shopping',total:-10}]);
 check(adjustments);
 assert.equal(adjustments.total,21000);
 assert.ok(adjustments.sources.some(n=>n.label==='Shopping refunds'));
 assert.ok(adjustments.destinations.some(n=>n.label==='Income reversal reversals'));
 assert.equal(flow([],[]).total,0);
});
