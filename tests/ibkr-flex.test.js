'use strict';
const { createVerificationDirectory, removeVerificationDirectory } = require('../backend/src/database/verification-storage');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),model=require('../backend/src/modules/investments/ibkr-flex'),{emptyDb}=require('../backend/src/database/storage');
const report=({date='20261113',positions='<OpenPosition accountId="U1" assetCategory="STK" symbol="ABC" description="Example" currency="USD" conid="11" position="2" markPrice="10" positionValue="20" costBasisMoney="16" costBasisPrice="8" fxRateToBase="1.4" reportDate="20261113" side="Long" levelOfDetail="SUMMARY" listingExchange="NASDAQ"/>',stock=28,cash=7,total=35,trades='',transactions='',transfers='',actions=''}={})=>`<FlexQueryResponse><FlexStatements><FlexStatement accountId="U1" fromDate="20260101" toDate="${date}"><OpenPositions>${positions}</OpenPositions><CashReport><CashReportCurrency currency="BASE_SUMMARY" endingCash="${cash}" toDate="${date}"/><CashReportCurrency currency="USD" endingCash="5" toDate="${date}"/></CashReport><Trades>${trades}</Trades><CashTransactions>${transactions}</CashTransactions><Transfers>${transfers}</Transfers><CorporateActions>${actions}</CorporateActions><EquitySummaryInBase><EquitySummaryByReportDateInBase currency="CAD" reportDate="${date}" stock="${stock}" cash="${cash}" total="${total}"/></EquitySummaryInBase></FlexStatement></FlexStatements></FlexQueryResponse>`;
function db(){const d=emptyDb();d.users=[{id:'u',name:'Timothy'},{id:'v',name:'Other'}];d.accounts=[{id:'a',name:'IBKR TFSA',person:'Timothy',type:'investment',currency:'CAD',brokerAccountId:'U1',institution:'IBKR',balance:20,balanceAsOf:'2026-01-01'},{id:'other',name:'Other',person:'Other',type:'investment',balance:500}];d.transactions=[{id:'keep',amount:-123}];d.investmentActivities=[{id:'fund',accountId:'a',sourceProvider:'IBKR',providerKey:'old',activityType:'Deposit',currency:'CAD',date:'2025-01-01',netCashAmount:20,raw:{}}];d.investmentHistoryRuns=[{accountId:'a',points:[{date:'2025-01-01',valueCAD:20,netFundingCAD:20}],holdingHistory:{},warnings:[]}];return d;}
test('Flex report import is idempotent, retains earlier history and preserves unrelated financial data',()=>{const d=db(),tx=structuredClone(d.transactions),other=structuredClone(d.accounts[1]),p=model.parse(report(),'U1');let i=0;const first=model.apply(d,'a',p,{id:()=>String(++i)});assert.equal(first.valueCAD,35);assert.equal(d.holdings[0].currency,'USD');assert.equal(d.holdings[0].lastPrice,10);assert.equal(d.holdings[0].currentValue,28);assert.equal(d.holdings[0].costBasis,22.4);assert.equal(d.accounts[0].investmentCash.valueCAD,7);assert.equal(d.accounts[0].ibkrFlexManaged,true);assert.equal(d.accounts[0].investmentValuationMode,'reported');assert.equal(d.investmentHistoryRuns[0].points[0].date,'2025-01-01');assert.equal(d.investmentHistoryRuns[0].points.at(-1).gainCAD,15);const before={holdings:d.holdings.length,snapshots:d.investmentSnapshots.length,activities:d.investmentActivities.length};model.apply(d,'a',p);assert.deepEqual({holdings:d.holdings.length,snapshots:d.investmentSnapshots.length,activities:d.investmentActivities.length},before);assert.deepEqual(d.transactions,tx);assert.deepEqual(d.accounts[1],other);});
test('incomplete, foreign-base, duplicate-lot and unsupported reports cannot silently clear holdings',()=>{assert.throws(()=>model.parse(report().replace('<OpenPositions>','<Wrong>').replace('</OpenPositions>','</Wrong>'),'U1'),/OpenPositions/);assert.throws(()=>model.parse(report().replace('levelOfDetail="SUMMARY"','levelOfDetail="LOT"'),'U1'),/Summary/);assert.throws(()=>model.parse(report().replace('currency="CAD" reportDate','currency="USD" reportDate'),'U1'),/base currency/);assert.throws(()=>model.parse(report({stock:99}),'U1'),/reconcile/);assert.throws(()=>model.parse(report(),'WRONG'),/does not include/);assert.throws(()=>model.xml('<!DOCTYPE test><x/>'),/invalid/);const d=db(),before=structuredClone(d);const p=model.parse(report(),'U1');p.end='2024-01-01';assert.throws(()=>model.apply(d,'a',p),/older report/);assert.deepEqual(d,before);});
test('closing all positions is allowed only with an explicit complete zero-stock report',()=>{const d=db();model.apply(d,'a',model.parse(report(),'U1'));model.apply(d,'a',model.parse(report({positions:'',stock:0,cash:35,total:35}),'U1'));assert.equal(d.holdings.length,0);assert.equal(d.accounts[0].balance,35);assert(d.investmentSnapshots.some(s=>s.holdingId));});
test('ambiguous Flex accounts, nested source accounts and closing totals stop before posting', () => {
  const original = report();
  const statement = original.match(/<FlexStatement .*?<\/FlexStatement>/)[0];
  assert.throws(() => model.parse(original.replace(statement, statement + statement), 'U1'), /repeats the linked account/);
  assert.throws(() => model.parse(original.replace('<OpenPosition accountId="U1"', '<OpenPosition accountId="U2"'), 'U1'), /rows for another account/);
  const cash = original.match(/<CashReportCurrency currency="BASE_SUMMARY".*?\/>/)[0];
  assert.throws(() => model.parse(original.replace(cash, cash + cash), 'U1'), /conflicting closing balances/);
  const valuation = original.match(/<EquitySummaryByReportDateInBase .*?\/>/)[0];
  assert.throws(() => model.parse(original.replace(valuation, valuation + valuation), 'U1'), /conflicting dates/);
  assert.throws(() => model.parse(original.replace('markPrice="10"', 'markPrice="11"'), 'U1'), /holdings or cash do not reconcile/);
  const withAccruals = report({total: 36});
  assert.throws(() => model.parse(withAccruals, 'U1'), /net asset value does not reconcile/);
  const parsed = model.parse(withAccruals.replace('total="36"', 'total="36" interestAccruals="0.25" dividendAccruals="0.75"'), 'U1');
  const draft = db();
  model.apply(draft, 'a', parsed);
  assert.equal(draft.accounts[0].investmentAccruedIncomeCAD, 1);
});
test('a prior-period NAV comparison does not add a balance outside the Flex reporting window', () => {
  const opening = '<EquitySummaryByReportDateInBase currency="CAD" reportDate="20251231" stock="21" cash="4" total="25"/>';
  const original = report().replace('<EquitySummaryInBase>', '<EquitySummaryInBase>' + opening);
  const parsed = model.parse(original, 'U1', { singleAccount: true });
  assert.equal(parsed.from, '2026-01-01');
  assert.deepEqual(parsed.priorNav, { date: '2025-12-31', stockCAD: 21, cashCAD: 4, valueCAD: 25 });
  assert.deepEqual(parsed.nav.map(row => row.date), ['2026-11-13']);
  const draft = db();
  assert.equal(model.apply(draft, 'a', parsed).valueCAD, 35);
  assert.ok(!draft.investmentSnapshots.some(row => row.date === '2025-12-31'));
  assert.throws(() => model.parse(original.replace(opening, opening + opening.replace('20251231', '20251230')), 'U1'), /multiple valuations before/);
  assert.throws(() => model.parse(original.replace('fromDate="20260101"', 'fromDate="20261201"'), 'U1'), /report dates are reversed/);
});
test('Flex financial state stays intact if original source preservation fails', () => {
  const draft = db();
  const before = structuredClone(draft);
  const parsed = model.parse(report(), 'U1');
  assert.throws(() => model.apply(draft, 'a', parsed, {
    beforeCommit() { throw Error('Original source could not be archived.'); },
  }), /could not be archived/);
  assert.deepEqual(draft, before);
});
test('IBKR deposits are funding, FX conversions are internal and duplicate transaction IDs stop import',()=>{const transaction='<CashTransaction transactionID="123" reportDate="20261113" currency="CAD" amount="100" type="Deposits/Withdrawals" levelOfDetail="DETAIL"/>';const p=model.parse(report({transactions:transaction}),'U1');assert.equal(p.activities[0].activityType,'Deposit');assert.equal(p.activities[0].flowClassification,'external');const d=db();model.apply(d,'a',p);assert.equal(model.apply(d,'a',p).addedActivities,0);assert.equal(d.investmentActivities.length,2);assert.throws(()=>model.parse(report({transactions:transaction+transaction}),'U1'),/repeats/);});
test('Flex client polls IBKR fixed endpoints, handles preparation, and never follows a response URL',async()=>{const urls=[],waits=[];let n=0;const text=await model.report({token:'123456789',queryId:'77'},{wait:async ms=>waits.push(ms),fetchText:async url=>{urls.push(new URL(url));n++;return n===1?'<FlexStatementResponse><Status>Success</Status><ReferenceCode>55</ReferenceCode><Url>https://evil.invalid</Url></FlexStatementResponse>':n===2?'<FlexStatementResponse><Status>Fail</Status><ErrorCode>1019</ErrorCode></FlexStatementResponse>':report();}});assert.match(text,/FlexQueryResponse/);assert(urls.every(u=>u.hostname==='ndcdyn.interactivebrokers.com'));assert.equal(urls[1].searchParams.get('q'),'55');assert.deepEqual(waits,[4000,8000]);await assert.rejects(()=>model.report({token:'SECRET',queryId:'77'},{fetchText:async()=>'<FlexStatementResponse><Status>Fail</Status><ErrorCode>1012</ErrorCode><ErrorMessage>SECRET</ErrorMessage></FlexStatementResponse>'}),/token expired/);});
test('nightly schedule follows Toronto DST, catches up after startup, and throttles retries',()=>{const c={enabled:true};assert.equal(model.due(c,new Date('2026-07-01T05:59:00Z')),false);assert.equal(model.due(c,new Date('2026-07-01T06:00:00Z')),true);assert.equal(model.due(c,new Date('2026-11-14T06:59:00Z')),false);assert.equal(model.due(c,new Date('2026-11-14T07:00:00Z')),true);assert.equal(model.due({...c,lastSuccessDay:'2026-11-14'},new Date('2026-11-14T15:00:00Z')),false);assert.equal(model.due({...c,lastAttemptAt:'2026-11-14T14:30:00Z'},new Date('2026-11-14T15:00:00Z')),false);assert.equal(model.due({...c,enabled:false},new Date('2026-11-14T15:00:00Z')),false);});
test('connection settings enforce owner access, retain saved tokens, redact credentials and use private file permissions',async()=>{const directory=createVerificationDirectory('flex-test'),d=db(),routes={},app=Object.fromEntries(['get','post','delete'].map(method=>[method,(url,...f)=>routes[method+' '+url]=f.at(-1)]));require('../backend/src/modules/investments/ibkr-flex-routes')(app,{requireAuth:()=>{},getDb:()=>d,readDb:()=>d,saveDb:()=>{},directory});const call=async(key,body,user=d.users[0])=>{let status=200,payload;await routes[key]({params:{accountId:'a'},body,user},{setHeader:()=>{},status:n=>{status=n;return {json:v=>payload=v};},json:v=>payload=v});return {status,payload};};const token='123456789123456789';const saved=await call('post /api/ibkr/connections/:accountId',{queryId:'77',token,enabled:false});assert.equal(saved.status,200);assert(!JSON.stringify(saved.payload).includes(token));await call('post /api/ibkr/connections/:accountId',{queryId:'88',token:'',enabled:false});assert.equal(JSON.parse(fs.readFileSync(path.join(directory,'ibkr-flex.json')))[0].token,token);assert.equal(fs.statSync(path.join(directory,'ibkr-flex.json')).mode&0o777,0o600);const listed=await call('get /api/ibkr/connections',{});assert(!JSON.stringify(listed.payload).includes(token));assert.equal((await call('post /api/ibkr/connections/:accountId',{queryId:'99',token},d.users[1])).status,400);await call('delete /api/ibkr/connections/:accountId',{});assert.equal(JSON.parse(fs.readFileSync(path.join(directory,'ibkr-flex.json'))).length,0);assert.equal(d.accounts[0].balance,20);removeVerificationDirectory(directory);});
test('generic market refresh never changes Flex-managed USD prices, exchange rates or account totals',async()=>{const d=db();model.apply(d,'a',model.parse(report(),'U1'));d.marketRates=[{id:'fx',pair:'USDCAD',rate:1.9,date:'2026-11-14',checkedDate:'2026-11-14'}];const before=structuredClone(d.holdings[0]);await require('../backend/src/modules/investments/investment-market').refresh(d,{id:()=>Math.random().toString(),today:'2026-11-14',key:'',fetchJson:async()=>{throw Error('unexpected network');}});assert.deepEqual(d.holdings[0],before);assert.equal(d.accounts[0].balance,35);});

test('connected and scheduled retrieval stage evidence once and require separate approval', async (t) => {
  const directory = createVerificationDirectory('connected-flex');
  t.after(() => removeVerificationDirectory(directory));
  const d = db();
  const routes = {};
  const app = Object.fromEntries(['get', 'post', 'delete'].map(method =>
    [method, (url, ...handlers) => { routes[method + ' ' + url] = handlers.at(-1); }]));
  const transaction = '<CashTransaction transactionID="123" reportDate="20261113" currency="CAD" amount="10" type="Deposits/Withdrawals" levelOfDetail="DETAIL"/>';
  const text = report({transactions: transaction});
  let returned = text;
  let saves = 0;
  const originalReport = model.report;
  t.mock.method(model, 'report', async () => returned);
  const routesInstalled = require('../backend/src/modules/investments/ibkr-flex-routes')(app, {
    requireAuth: () => {},
    getDb: () => d,
    readDb: () => d,
    directory,
    saveDb: () => {
      const folder = path.join(directory, 'investment-documents');
      const archived = fs.readdirSync(folder);
      assert.ok(archived.length >= 1);
      assert.ok(archived.some(file => fs.readFileSync(path.join(folder, file), 'utf8') === text));
      saves++;
    },
  });
  async function send(endpoint, body) {
    let status = 200;
    let payload;
    const response = {
      setHeader() {},
      status(value) { status = value; return this; },
      json(value) { payload = value; },
    };
    await routes['post /api/ibkr/connections/:accountId' + endpoint](
      {params:{accountId:'a'}, user:d.users[0], body}, response);
    return {status, payload};
  }
  assert.equal((await send('', { queryId: '77', token: '123456789', enabled: false })).status, 200);
  assert.equal(saves, 0);
  const service = require('../backend/src/modules/investments/ibkr-flex-import').createFlexImports({
    getDb: () => d, saveDb: () => saves++, directory,
  });
  const first = (await send('/sync')).payload.result;
  assert.equal(first.status, 'review');
  const stage = d.investmentImports[0];
  assert.equal(first.stageId, stage.id);
  assert.deepEqual((await send('/sync')).payload.result, first);
  assert.equal(saves, 1);
  assert.equal(d.accounts[0].balance, 20);
  assert.equal(d.holdings.length, 0);
  assert.equal(d.investmentActivities.length, 1);

  const manual = service.stage({
    bytes: Buffer.from(text), account: d.accounts[0], user: d.users[0], name: 'Synthetic.xml',
  });
  assert.deepEqual(manual.stage.flex, stage.flex);
  assert.equal(manual.stage.id, stage.id);
  assert.throws(() => service.approve(stage, d.accounts[0], d.users[1]), /owner/);

  await send('', { queryId: '77', enabled: true });
  const connectionFile = path.join(directory, 'ibkr-flex.json');
  const [configuration] = JSON.parse(fs.readFileSync(connectionFile));
  delete configuration.lastAttemptAt;
  delete configuration.lastSuccessDay;
  fs.writeFileSync(connectionFile, JSON.stringify([configuration]));
  t.mock.method(model, 'due', () => true);
  const next = report({date: '20261114', positions: '', stock: 0, cash: 36, total: 36});
  returned = next;
  await routesInstalled.tick();
  assert.equal(d.investmentImports.length, 2);
  assert.equal(d.investmentImports[0].status, 'review');
  assert.equal(d.investmentImports[1].status, 'review');
  assert.equal(d.accounts[0].balance, 20);

  assert.equal(service.approve(stage, d.accounts[0], d.users[0]).savedCount, 1);
  assert.equal(d.accounts[0].balance, 35);
  assert.equal(d.accounts[0].investmentCash.valueCAD, 7);
  assert.equal(d.holdings[0].currentValue, 28);
  assert.equal(d.accounts[1].balance, 500);
  assert.throws(() => service.approve(stage, d.accounts[0], d.users[0]), /already saved/);
  service.approve(d.investmentImports[1], d.accounts[0], d.users[0]);
  assert.equal(d.accounts[0].balance, 36);
  assert.equal(d.holdings.length, 0);

  const before = structuredClone(d);
  returned = report({stock: 900});
  const rejected = await send('/sync');
  assert.equal(rejected.status, 400);
  assert.match(rejected.payload.error, /reconcile/);
  assert.deepEqual(d, before);

  const fetch = t.mock.method(globalThis, 'fetch', async (_url, options) => {
    assert.match(options.headers['User-Agent'], /^Pulse\/.* Node.js\//);
    return new Response('<FlexStatementResponse><Status>Fail</Status><ErrorCode>1025</ErrorCode></FlexStatementResponse>');
  });
  t.mock.method(model, 'report', originalReport);
  await routesInstalled.tick();
  const [paused] = JSON.parse(fs.readFileSync(connectionFile));
  assert.equal(paused.enabled, false);
  assert.match(paused.lastError, /too many failed attempts/);
  assert.deepEqual(d, before);
  assert.equal(routesInstalled.issues(d.users[0],d.accounts).length,1);
  assert.deepEqual(routesInstalled.issues(d.users[1],d.accounts),[]);
  assert.equal(fetch.mock.callCount(), 1);
  assert.ok(paused.lastScheduledAttemptAt);
  assert.ok(paused.lastScheduledSuccessAt);
  await send('', {queryId:'77', enabled:false});
  fetch.mock.mockImplementation(async () => { throw new DOMException('Timeout', 'TimeoutError'); });
  assert.equal((await send('/sync')).status, 400);
  assert.deepEqual(d, before);
  t.mock.method(model, 'report', async () => text);
  assert.equal((await send('/sync')).payload.result.status, 'saved');
  assert.deepEqual(d, before);
});

test('scheduled Flex closes update verified values once and keep unmatched activity in review', t => {
  const directory = createVerificationDirectory('scheduled-flex-valuation');
  t.after(() => removeVerificationDirectory(directory));
  const data = db();
  const account = () => data.accounts[0];
  const user = data.users[0];
  const service = require('../backend/src/modules/investments/ibkr-flex-import').createFlexImports({
    getDb:()=>data,saveDb(){},directory,
  });
  const importReport = (source,scheduled=false) => service.stage({
    bytes:Buffer.from(source),account:account(),user,name:'Synthetic.xml',connected:true,scheduled,
  });
  const range = {start:'2026-11-13',end:'2026-11-14'};
  const {overview}=require('../backend/src/modules/accounts/overview');
  service.approve(importReport(report()).stage,account(),user);
  data.balanceHistory.push({key:'account:a',at:'2026-11-15T03:00:00.000Z',group:'investments',person:user.name,balanceCents:3500});
  const dividend='<CashTransaction transactionID="DIV1" reportDate="20261114" currency="USD" amount="1" type="Dividends" levelOfDetail="DETAIL"/>';
  const datedReport=(date,transactions='')=>report({transactions}).replaceAll('20261113',date)
    .replace('markPrice="10" positionValue="20"','markPrice="11" positionValue="22"')
    .replace('stock="28" cash="7" total="35"','stock="30.8" cash="7" total="37.8"');
  const pendingSource=datedReport('20261114',dividend);
  const first=importReport(pendingSource,true);
  assert.equal(first.status,'review');
  assert.equal(first.stage.flex.pendingActivity,1);
  assert.equal(first.stage.flex.valuationApplied,true);
  assert.equal(account().balance,37.8);
  assert.equal(data.investmentActivities.length,1);
  assert.equal(overview(data,{owner:user.name,range,today:'2026-11-16',includeAttribution:true}).attribution.closing,37.8);
  assert.equal(data.balanceHistory[0].balanceCents,3500);
  const files=fs.readdirSync(path.join(directory,'investment-documents')).length;
  assert.equal(importReport(pendingSource,true).stage.id,first.stage.id);
  assert.equal(fs.readdirSync(path.join(directory,'investment-documents')).length,files);
  const newest=datedReport('20261115');
  assert.equal(importReport(newest,true).status,'saved');
  assert.equal(account().balanceAsOf,'2026-11-15');
  assert.equal(service.approve(data.investmentImports.find(row=>row.id===first.stage.id),account(),user).savedCount,1);
  assert.equal(account().balanceAsOf,'2026-11-15');
  assert.equal(data.investmentActivities.length,2);
  assert.equal(importReport(pendingSource,true).status,'saved');
  assert.equal(importReport(newest,true).status,'saved');
  assert.equal(data.accounts[1].balance,500);
});

test('Flex matches a unique existing unkeyed broker row and stages ambiguous or conflicting activity', () => {
  const data=db();
  const dividend='<CashTransaction transactionID="DIV1" reportDate="20261113" currency="CAD" amount="1" type="Dividends" levelOfDetail="DETAIL"/>';
  const parsed=model.parse(report({transactions:dividend}),'U1');
  const [activity]=parsed.activities;
  const existing={...activity,accountId:'a',id:'historical'};
  delete existing.providerKey;
  data.investmentActivities.push(existing);
  assert.equal(model.activityPlan(data,'a',parsed).matched.length,1);
  assert.equal(model.apply(data,'a',parsed,{automatic:true}).addedActivities,0);
  assert.equal(data.investmentActivities.find(row=>row.id==='historical').ibkrFlexProviderKey,activity.providerKey);
  const changed=model.parse(report({transactions:dividend.replace('amount="1"','amount="2"')}),'U1');
  assert.equal(model.activityPlan(data,'a',changed).conflicts.length,1);
  assert.throws(()=>model.apply(data,'a',changed),/conflicts with existing/);
  data.investmentActivities.find(row=>row.id==='historical').ibkrFlexProviderKey=undefined;
  const duplicates=model.parse(report({transactions:dividend+dividend.replace('DIV1','DIV2')}),'U1');
  assert.equal(model.activityPlan(data,'a',duplicates).conflicts.length,2);
});

test('Flex keeps absent cost basis unknown and rejects mixed-account original evidence', () => {
  const original = report();
  const withoutCost = original.replace(/ costBasis(?:Money|Price)="[^"]+"/g, '');
  const d = db();
  model.apply(d, 'a', model.parse(withoutCost, 'U1'));
  assert.equal(d.holdings[0].costBasis, null);
  assert.equal(d.holdings[0].nativeBookCost, null);
  const statement = original.match(/<FlexStatement .*?<\/FlexStatement>/)[0];
  assert.throws(() => model.parse(original.replace(statement, statement + statement.replaceAll('U1', 'U2')), 'U1', { singleAccount: true }), /one broker account/);
});
