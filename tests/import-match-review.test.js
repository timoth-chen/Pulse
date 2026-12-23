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

const matching = require('../backend/src/modules/imports/reconcile');
const { canonicalBankCsv } = require('../backend/src/modules/imports/bank-csv');
const { prepareCsv } = require('../backend/src/modules/transactions/workflow');

function importFixture() {
 const db = {
  users: [{name:'Avery'}, {name:'Morgan'}],
  accounts: [{id:'visa',name:'Visa',owner:'Avery',owners:['Avery','Morgan']},{id:'cash',name:'Cash',person:'Avery'}],
  transactions: [], transactionRules: [], transactionImports: [],
 };
 const draft = (filename, lines, owner = 'Avery') => {
  const csv = canonicalBankCsv(['Date,Description,Amount,Status,Posted Date,Id', ...lines].join('\n'), {account:'Visa',owner});
  const stage = prepareCsv(db,csv.csvText,filename);
  matching.annotate(db,stage,matching.bankInput(db,stage,undefined));
  return stage;
 };
 const approval = (stage, row, choice='match') => matching.choose(db,stage,[{rowId:row.id,choice,candidateIndex:0}]);
 const load = (stage, row, extra={}) => {
  const transaction = {...row.transaction,id:'existing-'+db.transactions.length,importSources:[{key:row.providerSource.key}],...extra};
  db.transactions.push(transaction);
  return transaction;
 };
 return {db,draft,approval,load};
}

test('tip, fuel, hotel and FX authorizations replace one scoped saved record only after confirmation', () => {
 for (const [name, pending, paid] of [['restaurant',-50,-61],['fuel',-250,-47.92],['hotel',-350,-268.45],['FX',-149.32,-153.7]]) {
  const {db,draft,approval,load}=importFixture();
  const previous=draft('authorization.csv',[`2026-08-01,${name} HOLD,${pending},Pending,,`]);
  const saved=load(previous,previous.rows[0],{notes:'Keep my note',tags:'Business'});
  const next=draft('final.csv',[`2026-08-07,${name} FINAL,${paid},Posted,2026-08-08,`]);
  const row=next.rows[0];
  assert.equal(row.existingCandidates[0].replacement,true);
  assert.deepEqual(matching.bulkDecisions(next,'match'),[]);
  assert.throws(()=>matching.plan(db,next),/Review possible/);
  approval(next,row,'skip');
  assert.deepEqual(matching.plan(db,next),[]);
  assert.equal(saved.amount,pending);
  approval(next,row);
  const plan=matching.plan(db,next);
  assert.equal(saved.pending,true);
  assert.equal(matching.apply(db,next,plan),1);
  assert.equal(saved.amount,paid);
  assert.equal(saved.pending,false);
  assert.equal(saved.bankPostedDate,'2026-08-08');
  assert.equal(saved.bankOriginalStatement,`${name} FINAL`);
  assert.equal(saved.originalStatement,`${name} HOLD`);
  assert.equal(saved.pendingAuthorization.amount,pending);
  assert.equal(saved.notes,'Keep my note');
  assert.equal(saved.tags,'Business');
  assert.equal(db.transactions.length,1);
  assert.equal(draft('final.csv',[`2026-08-07,${name} FINAL,${paid},Posted,2026-08-08,`]).rows[0].duplicate,true);
 }
});

test('overlapping identifier-free subsets require review and preserve an explicitly separate purchase', () => {
 const {db,draft,approval,load}=importFixture();
 const coffee='2026-08-03,COFFEE,-12,Posted,2026-08-04,';
 const first=draft('statement-a.csv',[coffee,coffee]);
 first.rows.forEach(row=>load(first,row));
 assert.ok(draft('statement-a.csv',[coffee,coffee]).rows.every(row=>row.duplicate));
 const overlap=draft('statement-b.csv',[coffee]);
 const row=overlap.rows[0];
 assert.equal(row.duplicate,false);
 assert.equal(row.existingCandidates.length,2);
 assert.equal(row.include,false);
 approval(overlap,row,'new');
 assert.deepEqual(matching.plan(db,overlap),[]);
 const separate=load(overlap,row);
 assert.equal(new Set(db.transactions.map(item=>item.dedupeKey)).size,3);
 assert.ok(separate.importSources[0].key.includes(':statement:'));
 assert.equal(draft('statement-b.csv',[coffee]).rows[0].duplicate,true);
});

test('changed authorization approval refuses another account or owner, partial records and an intervening approval', () => {
 const {db,draft,approval,load}=importFixture();
 const initial=draft('authorization.csv',['2026-08-01,HOLD,-80,Pending,,']);
 const saved=load(initial,initial.rows[0]);
 load(initial,initial.rows[0],{person:'Morgan'});
 load(initial,initial.rows[0],{account:'Cash',accountId:'cash'});
 const line='2026-08-03,SETTLED,-65,Posted,2026-08-04,';
 const left=draft('close-a.csv',[line]);
 const right=draft('close-b.csv',[line]);
 assert.deepEqual(left.rows[0].existingCandidates.map(candidate=>candidate.ids),[[saved.id]]);
 assert.throws(()=>matching.choose(db,left,[{rowId:left.rows[0].id,choice:'match',candidateIndex:0}],[{...saved,scopePartial:true}]),/owner view/);
 approval(left,left.rows[0]);
 approval(right,right.rows[0]);
 const before=structuredClone(db);
 assert.throws(()=>matching.plan(db,left,[{...saved,scopePartial:true}]),/changed/);
 assert.deepEqual(db,before);
 matching.apply(db,left,matching.plan(db,left));
 assert.throws(()=>matching.plan(db,right),/authorization changed/);
 assert.equal(saved.amount,-65);
});

test('a stable provider identifier requires replacement or skip and protects an existing allocated amount', () => {
 const {db,draft,approval,load}=importFixture();
 const auth=draft('auth.csv',['2026-08-01,HOLD,-140,Pending,,bank-reference']);
 const saved=load(auth,auth.rows[0]);
 const result=draft('close.csv',['2026-08-02,POSTED,-96,Posted,,bank-reference']);
 assert.equal(result.rows[0].sameSourceReplacement,true);
 assert.throws(()=>approval(result,result.rows[0],'new'),/same saved transaction/);
 approval(result,result.rows[0]);
 saved.splits=[{amount:-140,category:'Travel'}];
 assert.throws(()=>matching.plan(db,result),/authorization changed/);
 assert.equal(saved.amount,-140);
 assert.equal(saved.pending,true);
});
