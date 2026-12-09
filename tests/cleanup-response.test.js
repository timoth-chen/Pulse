const test=require('node:test'),assert=require('node:assert/strict'),{parse}=require('../backend/src/modules/imports/cleanup-response');
const db={categories:[],transactions:[]},stage=()=>({id:'draft',status:'staged',cleanupBatch:{rowIds:['r1']},rows:[{id:'r1',transaction:{merchant:'CAFE RAW',category:'Uncategorized',amount:-5,date:'2026-11-12'},proposals:[]},{id:'other',transaction:{merchant:'Other'}}]});
test('paste validation returns a count and format without mutating the draft',()=>{const s=stage(),before=JSON.stringify(s),result=parse(s,JSON.stringify({importId:'draft',proposals:[{rowId:'r1',changes:{merchant:'Café',category:'Coffee Shops'},reason:'Name'}]}),db);assert.equal(result.count,1);assert.equal(result.format,'JSON');assert.equal(result.rowsReviewed,1);assert.equal(JSON.stringify(s),before);});
test('CSV and fenced JSON responses are accepted; empty responses explicitly mean no changes',()=>{const s=stage();assert.equal(parse(s,'importId,rowId,merchant,category,tags,reason\ndraft,r1,Café,Coffee Shops,,Name',db).count,1);assert.equal(parse(s,'```json\n{"importId":"draft","proposals":[]}\n```',db).count,0);assert.equal(parse(s,'{"importId":"draft","proposals":[{"rowId":"r1","changes":{"merchant":"CAFE RAW"}}]}',db).count,0);});
test('wrong imports, out-of-batch rows, protected fields and malformed responses fail without draft changes',()=>{const s=stage(),before=JSON.stringify(s);for(const payload of [{importId:'other',proposals:[]},{importId:'draft',proposals:[{rowId:'other',changes:{merchant:'Changed'}}]},{importId:'draft',proposals:[{rowId:'r1',changes:{amount:999}}]},{importId:'draft',proposals:[{rowId:'r1',changes:{category:'Invented category'}}]},{importId:'draft',proposals:[{rowId:'r1',changes:{merchant:'A'}},{rowId:'r1',changes:{merchant:'B'}}]}])assert.throws(()=>parse(s,JSON.stringify(payload),db));assert.throws(()=>parse(s,'{"proposals":',db),/incomplete/);assert.equal(JSON.stringify(s),before);delete s.cleanupBatch;assert.throws(()=>parse(s,'{}',db),/Copy a prompt/);});

test('response destination resolves the original draft only for its owner',()=>{const {destination}=require('../backend/src/modules/imports/cleanup-response'),db={transactionImports:[{id:'old',userId:'me',status:'staged',filename:'old.csv',cleanupBatch:{rowIds:['r']},createdAt:'2026-11-12'},{id:'private',userId:'other',status:'staged',filename:'private.csv'}]};assert.equal(destination(db,'{"importId":"old","proposals":[]}','me').id,'old');assert.equal(destination(db,'importId,rowId,merchant,category,tags,reason\nold,r,Shop,Shopping,,Brand','me').hasBatch,true);assert.throws(()=>destination(db,'{"importId":"private","proposals":[]}','me'),/No accessible/);assert.throws(()=>destination(db,'importId,rowId\nold,r\nprivate,p','me'),/one import/);});

test('MCC replies preserve source values and require evidence before acceptance',()=>{
 const s=stage(),reply=changes=>JSON.stringify({importId:'draft',proposals:[{rowId:'r1',changes,reason:'Primary business: https://merchant.example/about; network classification https://visa.com/manual'}]});
 const parsed=parse(s,reply({merchant:'Café',mcc:'5814'}),db);assert.equal(parsed.proposals[0].changes.mcc,'5814');
 assert.equal(parse(s,'importId,rowId,merchant,category,tags,mcc,reason\ndraft,r1,Café,,,5814,https://visa.com/manual',db).count,1);
 assert.throws(()=>parse(s,reply({mcc:'123'}),db),/four digits/);
 assert.throws(()=>parse(s,JSON.stringify({importId:'draft',proposals:[{rowId:'r1',changes:{mcc:'5814'},reason:'Guess'}]}),db),/source URL/);
 s.rows[0].transaction.mcc='5812';assert.throws(()=>parse(s,reply({mcc:'5814'}),db),/existing MCC/);delete s.rows[0].transaction.mcc;
 s.rows[1].proposals=[];require('../backend/src/modules/transactions/workflow').propose(s,parsed.proposals);require('../backend/src/modules/imports/proposal-decisions').decide(s,'accept');assert.equal(s.rows[0].transaction.mcc,'5814');assert.equal(s.rows[0].transaction.mccSource,'suggested');assert.equal(s.rows[0].transaction.amount,-5);
});
test('both prompt formats request evidenced Canadian-context MCC and brand research',()=>{const s=stage();s.rows[0].include=true;for(const prompt of [require('../backend/src/modules/imports/chatgpt-cleanup').cleanupPrompt(s,db),require('../backend/src/modules/imports/cleanup-csv').csvPrompt(s,db)]){assert.match(prompt,/Canadian merchant context/);assert.match(prompt,/already clear and normalized/);assert.match(prompt,/never bank-verified/);assert.match(prompt,/mcc/);}});

test('legacy JSON suggestion upload rejects protected fields and preserves draft state atomically', () => {
  const routes = new Map();
  const item = (id) => ({
    id, include: true, matchedRules: [], proposals: [],
    transaction: { merchant: 'Unlabelled shop', category: 'Uncategorized', tags: 'Work', amount: -7.25 },
  });
  const stage = { id: 'draft', status: 'staged', rows: [item('first'), item('second')] };
  const db = { categories: [], transactions: [] };
  let writes = 0;
  require('../backend/src/modules/imports/cleanup-routes')(
    (method, path, handler) => routes.set(method + path, handler),
    { stageFor: () => stage, getDb: () => db, saveDb: () => writes++ },
  );
  const submit = routes.get('post/api/transaction-imports/:id/proposals');
  const valid = { rowId: 'first', changes: { merchant: 'Test shop' } };
  const second = (changes) => ({ rowId: 'second', changes });
  for (const changes of [
    { person: 'Another owner' }, { include: false }, { notes: 'Proposed note' },
    { originalStatement: 'Replacement' }, { tags: 'Holiday' },
  ]) {
    assert.throws(() => submit({ body: { proposals: [valid, second(changes)] } }, { json() {} }),
      /Only merchant|Keep existing tags/);
    assert.equal(writes, 0);
    assert.equal(stage.rows.flatMap((row) => row.proposals).length, 0);
  }
  submit({ body: { importId: 'draft', proposals: [valid] } }, { json() {} });
  assert.equal(writes, 1);
  assert.equal(stage.rows[0].proposals[0].status, 'pending');
  assert.equal(stage.rows[0].transaction.merchant, 'Unlabelled shop');
});
