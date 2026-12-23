const test=require('node:test'),assert=require('node:assert/strict'),{bulkDecisions,comparisons,choose}=require('../backend/src/modules/imports/reconcile');
const row=(id,ids)=>({id,existingReviewRequired:true,existingCandidates:ids.map(id=>({ids:[id]}))});
test('bulk saved matches leaves competing or ambiguous candidates unresolved',()=>{const s={rows:[row('a',['one']),row('b',['two','three']),row('c',['four']),row('d',['four'])]};assert.deepEqual(bulkDecisions(s,'match'),[{rowId:'a',choice:'match',candidateIndex:0}]);});
test('bulk decisions affect only remaining rows and never reuse confirmed saved entries',()=>{const s={status:'staged',rows:[{...row('a',['one']),existingDecision:'match',matchedExistingIds:['one']},row('b',['one']),row('c',['two'])]};assert.deepEqual(bulkDecisions(s,'new').map(d=>d.rowId),['b','c']);assert.deepEqual(bulkDecisions(s,'skip').map(d=>d.choice),['skip','skip']);assert.equal(bulkDecisions(s,'match').length,1);choose({transactions:[{id:'one'},{id:'two'}]},s,bulkDecisions(s,'match'));assert.equal(s.rows[2].existingDecision,'match');assert.equal(s.rows[1].existingDecision,undefined);});
test('comparisons show saved cleanup and splits without exposing entries outside the owner view',()=>{const s={rows:[row('r',['allowed','private'])]},saved={id:'allowed',merchant:'RAW',displayName:'Clean shop',category:'Shopping',tags:'Japan',notes:'Keep this',splits:[{category:'Shopping',amount:-10}]};const result=comparisons(s,[saved,{id:'private',scopePartial:true,notes:'private'}]);assert.equal(result[0].candidates[0].transactions[0].merchant,'Clean shop');assert.equal(result[0].candidates[0].transactions[0].tags,'Japan');assert.equal(result[0].candidates[0].transactions[0].splits.length,1);assert.equal(result[0].candidates[1].transactions.length,0);});

test('approval refuses to bind the same bank source to two different transactions', () => {
 const matching = require('../backend/src/modules/imports/reconcile');
 const a = {id:'a',account:'Visa',date:'2026-08-01',amount:-12};
 const b = {...a,id:'b'};
 const db = {accounts:[{name:'Visa'}],transactions:[a,b]};
 const stage = {provider:'bank',status:'staged',rows:[{
  id:'row',transaction:{...a},providerSource:{key:'bank-source'},existingReviewRequired:true,
  existingDecision:'match',matchedExistingIds:['b'],
 }]};
 const first = structuredClone(stage);
 first.rows[0].matchedExistingIds = ['a'];
 matching.apply(db, first, matching.plan(db, first));
 const before = structuredClone(db);
 assert.throws(()=>matching.plan(db,stage),/already saved to a different transaction/);
 assert.deepEqual(db,before);
 assert.doesNotThrow(()=>matching.plan(db,first));
});
