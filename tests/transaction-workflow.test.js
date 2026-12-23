'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {validateRule,applyRules,stageCsv,propose}=require('../backend/src/modules/transactions/workflow');
const csv='Date,Merchant,Amount,Account,Id,Original Statement\n2026-08-01,Old name,-12.50,Visa,1,COFFEE #123\n2026-08-02,Other,-4,Visa,2,Other\n2026-02-30,Invalid,-2,Visa,3,Invalid';
test('staging validates dates, preserves original values and runs ordered rules without changing saved transactions',()=>{const rule=validateRule({name:'Coffee',match:{merchant:'coffee',account:'Visa',maxAmount:20},set:{merchant:'Coffee shop',category:'Coffee',reviewed:true}});const existing=[];const s=stageCsv(csv,'test.csv',existing,[rule]);assert.equal(existing.length,0);assert.equal(s.rows[0].original.merchant,'Old name');assert.equal(s.rows[0].transaction.merchant,'Coffee shop');assert.equal(s.rows[0].transaction.amount,-12.5);assert.equal(s.rows[0].matchedRules[0],rule.id);assert.equal(s.rows[2].include,false);assert.match(s.rows[2].error,/Invalid/);});
test('deduplication uses source identity before cleanup, retaining legitimate similar purchases',()=>{const s=stageCsv(csv,'x',[],[]);const next=stageCsv(csv,'x',[s.rows[0].transaction],[]);assert.equal(next.rows[0].duplicate,true);assert.equal(next.rows[1].include,true);});
test('AI proposals are pending, cannot rewrite money or identity, and reject mixed invalid batches atomically',()=>{const s=stageCsv(csv,'x',[],[]),row=s.rows[0];propose(s,[{rowId:row.id,changes:{category:'Coffee'},reason:'Merchant match'}]);assert.equal(row.proposals[0].status,'pending');assert.equal(row.transaction.category,'Uncategorized');assert.throws(()=>propose(s,[{rowId:row.id,changes:{merchant:'Valid'}},{rowId:row.id,changes:{amount:999}}]),/supported|only/);assert.equal(row.proposals.length,1);assert.throws(()=>propose(s,[{rowId:'missing',changes:{category:'x'}}]),/Unknown/);});
test('rules validate conditions/actions and honor pauses and later overrides',()=>{assert.throws(()=>validateRule({name:'x',match:{},set:{category:'x'}}));assert.throws(()=>validateRule({name:'x',match:{merchant:'x'},set:{amount:123}}));assert.throws(()=>validateRule({name:'x',match:{minAmount:'bad'},set:{category:'x'}}));const a=validateRule({name:'a',match:{merchant:'shop'},set:{category:'A'}}),b=validateRule({name:'b',match:{category:'A'},set:{category:'B'}});assert.equal(applyRules({merchant:'Shop',amount:-2},[a,b]).transaction.category,'B');a.enabled=false;assert.equal(applyRules({merchant:'Shop',amount:-2},[a,b]).matched.length,0);});
test('full-name owners map to existing profiles without overwriting rule assignments, and import preserves status metadata',()=>{const {prepareCsv}=require('../backend/src/modules/transactions/workflow');const d={users:[{name:'Timothy'},{name:'Rebekah'}],transactions:[],transactionRules:[]};const csv='Date,Merchant,Amount,Account,Owner,Pending,Reviewed,Id\n2026-08-01,Shop,-12,Visa,Timothy Chen,true,Reviewed,123\n2026-08-02,Old account,-2,Cashback,Rebekah Luo,false,Needs Review,124';const s=prepareCsv(d,csv,'x',{excludeAccounts:['Cashback']});assert.equal(s.rows[0].transaction.person,'Timothy');assert.equal(s.rows[0].original.person,'Timothy Chen');assert.equal(s.rows[0].transaction.pending,true);assert.equal(s.rows[0].transaction.reviewed,true);assert.equal(s.rows[1].excluded,true);assert.equal(s.rows[1].include,false);d.transactionRules=[validateRule({name:'Owner',match:{merchant:'shop'},set:{person:'Rebekah'}})];assert.equal(prepareCsv(d,csv,'x').rows[0].transaction.person,'Rebekah');});
test('reimporting a posted source row can resolve pending status without duplicating or overwriting manual edits',()=>{const {prepareCsv,reconcilePosted}=require('../backend/src/modules/transactions/workflow');const d={users:[],transactions:[],transactionRules:[]};const first=prepareCsv(d,'Date,Merchant,Amount,Id,Pending\n2026-08-01,Shop,-12,123,true','x');d.transactions.push({...first.rows[0].transaction,notes:'My edit'});const posted=prepareCsv(d,'Date,Merchant,Amount,Id,Pending\n2026-08-01,Shop,-12,123,false','y');assert.equal(posted.rows[0].duplicate,true);assert.equal(reconcilePosted(d,posted),1);assert.equal(d.transactions[0].pending,false);assert.equal(d.transactions[0].notes,'My edit');assert.equal(d.transactions.length,1);});

test('structured rule match operators distinguish statements, names, owners and signed amount bounds',()=>{
 const {matches}=require('../backend/src/modules/transactions/workflow');const tx={merchant:'Coffee shop',displayName:'Coffee shop',originalStatement:'CARD COFFEE #123',account:'Visa',person:'Timothy',amount:-12.50};
 for(const [operator,value,expected] of [['equals','coffee shop',true],['contains','shop',true],['startsWith','Coffee',true],['endsWith','SHOP',true],['notEquals','Coffee shop',false],['equals','Coffee',false]]){const r=validateRule({name:'Names',match:{merchantName:{operator,value}},set:{category:'Coffee'}});assert.equal(matches(tx,r),expected);}
 assert.equal(matches(tx,validateRule({name:'Combined',match:{merchant:{operator:'contains',value:'#123'},person:{operator:'equals',value:'Timothy'},amount:{direction:'debit',operator:'between',value:12.5,upper:13}},set:{hidden:true,goalId:'goal-1'}})),true);
 for(const [direction,operator,value,expected] of [['credit','equals',12.5,false],['debit','equals',12.5,true],['any','greater',12.5,false],['any','less',13,true],['any','atLeast',12.5,true],['any','atMost',12.5,true]])assert.equal(matches(tx,validateRule({name:'Amount',match:{amount:{direction,operator,value}},set:{category:'Coffee'}})),expected);
 assert.throws(()=>validateRule({name:'Bad',match:{merchant:{operator:'regex',value:'.*'}},set:{category:'Coffee'}}));assert.throws(()=>validateRule({name:'Bad range',match:{amount:{direction:'any',operator:'between',value:20,upper:10}},set:{category:'Coffee'}}));
 const result=applyRules(tx,[validateRule({name:'Hide coffee',match:{merchantName:{operator:'startsWith',value:'Coffee'}},set:{hidden:true,merchant:'Cafe'}})]).transaction;assert.equal(result.hidden,true);assert.equal(result.displayName,'Cafe');assert.equal(result.originalStatement,tx.originalStatement);assert.equal(result.amount,-12.5);const tagRule=validateRule({name:'Tags',match:{merchantName:'Coffee shop'},set:{tags:'Work, Coffee'}});assert.equal(applyRules({...tx,tags:'Work, Travel'},[tagRule]).transaction.tags,'Work, Travel, Coffee');
});

test('identical rows retain statement multiplicity across overlapping files and accounts', () => {
 const header = 'Date,Merchant,Amount,Account,Original Statement';
 const purchase = '2026-08-01,Shop,-12,Visa,SHOP 123';
 const different = '2026-08-01,Other,-12,Visa,OTHER 123';
 const otherAccount = '2026-08-01,Shop,-12,Other Card,SHOP 123';
 const first = stageCsv(`${header}\n${purchase}`, 'first.csv', [], []);
 const saved = first.rows.map(({transaction}) => transaction);
 const overlap = `${header}\n${purchase}\n${different}\n${purchase}\n${otherAccount}`;
 const draft = stageCsv(overlap, 'overlap.csv', saved, []);
 assert.deepEqual(draft.rows.map(({duplicate}) => duplicate), [true,false,false,false]);
 assert.equal(new Set(draft.rows.map(({transaction}) => transaction.dedupeKey)).size, 4);
 assert.equal(draft.rows[2].original.originalStatement, 'SHOP 123');
 const all = saved.concat(draft.rows.filter(({include}) => include).map(({transaction}) => transaction));
 assert.ok(stageCsv(overlap, 'retry.csv', all, []).rows.every(({duplicate}) => duplicate));
});

test('pending status requires explicit posted evidence and full owner scope', () => {
 const {reconcilePosted} = require('../backend/src/modules/transactions/workflow');
 const header = 'Date,Merchant,Amount,Account,Id,Pending,Original Statement,Bank Posted Date';
 const original = '2026-08-01,Shop,-12,Visa,stable,true,AUTH SHOP,';
 const first = stageCsv(`${header}\n${original}`, 'first.csv', [], []);
 const transaction = {...first.rows[0].transaction,id:'saved',notes:'Keep',splits:[{amount:-12}]};
 const db = {transactions:[transaction],accounts:[{name:'Visa'}]};
 const prepare = (source) => stageCsv(`${header}\n${source}`, 'second.csv', [transaction], []);
 const posted = '2026-08-02,Other description,-12,Visa,stable,false,POSTED SHOP,2026-08-04';
 assert.equal(reconcilePosted(db,prepare(posted.replace('false',''))),0);
 assert.equal(reconcilePosted(db,prepare(posted.replace('-12','-13'))),0);
 assert.equal(reconcilePosted(db,prepare(posted),[{...transaction,scopePartial:true}]),0);
 assert.equal(reconcilePosted(db,prepare(posted)),1);
 assert.equal(reconcilePosted(db,prepare(posted)),0);
 assert.equal(transaction.originalStatement,'AUTH SHOP');
 assert.equal(transaction.bankOriginalStatement,'POSTED SHOP');
 assert.equal(transaction.date,'2026-08-01');
 assert.equal(transaction.bankPostedDate,'2026-08-04');
 assert.equal(transaction.notes,'Keep');
 assert.deepEqual(transaction.splits,[{amount:-12}]);
});

test('changed bank description and date require an explicit existing match before posting', () => {
 const {canonicalBankCsv} = require('../backend/src/modules/imports/bank-csv');
 const {prepareCsv,reconcilePosted} = require('../backend/src/modules/transactions/workflow');
 const provider = require('../backend/src/modules/imports/reconcile');
 const db = {users:[],accounts:[{id:'card',name:'Visa'}],transactions:[],transactionRules:[]};
 const draft = (row) => {
  const bank = canonicalBankCsv(`Date,Description,Amount,Status,Posted Date\n${row}`,{account:'Visa'});
  const stage = prepareCsv(db,bank.csvText,'statement.csv');
  provider.annotate(db,stage,provider.bankInput(db,stage));
  return stage;
 };
 const pending = draft('2026-08-01,Authorization,-12,Pending,').rows[0];
 db.transactions.push({...pending.transaction,id:'saved',importSources:[{key:pending.providerSource.key}]});
 const posted = draft('2026-08-02,Shop,-12,Posted,2026-08-03');
 const row = posted.rows[0];
 assert.equal(row.existingReviewRequired,true);
 assert.equal(reconcilePosted(db,posted),0);
 assert.throws(()=>provider.plan(db,posted),/Review possible/);
 provider.choose(db,posted,[{rowId:row.id,choice:'skip'}]);
 assert.equal(reconcilePosted(db,posted),0);
 provider.choose(db,posted,[{rowId:row.id,choice:'match',candidateIndex:0}]);
 assert.equal(provider.apply(db,posted,provider.plan(db,posted)),1);
 assert.equal(db.transactions[0].bankPostedDate,'2026-08-03');
 assert.equal(db.transactions[0].originalStatement,'Authorization');
 assert.equal(db.transactions.length,1);
});
