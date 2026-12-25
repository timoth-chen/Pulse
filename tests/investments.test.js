'use strict';const test=require('node:test'),assert=require('node:assert/strict'),v=require('../backend/src/modules/investments/investment-values'),{refresh}=require('../backend/src/modules/investments/investment-market'),{positionsCsv}=require('../backend/src/modules/investments/investment-import');
const db=()=>({accounts:[{id:'a',name:'Broker',type:'investment',person:'Timothy'}],users:[{name:'Timothy'}],holdings:[],investmentSnapshots:[]});
const input={accountId:'a',name:'Apple',symbol:'AAPL',shares:10,lastPrice:100,currency:'USD',fxRate:1.35,costBasis:1000,asOf:'2026-11-06',autoQuote:true};
test('USD current valuation changes without changing historic CAD cost',()=>{const d=db(),h=v.position(input,d);assert.equal(h.currentValue,1350);v.revalue(h,{rate:1.4,date:'2026-11-09'});assert.equal(h.currentValue,1400);assert.equal(h.costBasis,1000);assert.throws(()=>v.position({...input,shares:1e308,lastPrice:1e308},d),/too large/);});
test('quote refresh validates currency, caches same day and retains value on provider failure',async()=>{const d=db();d.holdings=[{...v.position(input,d),id:'h'}];let calls=0;const fetchJson=async url=>{calls++;if(url.includes('bankofcanada'))return {observations:[{d:'2026-11-06',FXUSDCAD:{v:'1.4'}}]};if(url.includes('SYMBOL_SEARCH'))return {bestMatches:[{'1. symbol':'AAPL','8. currency':'USD'}]};return {'Global Quote':{'05. price':'110','07. latest trading day':'2026-11-06'}};};await refresh(d,{key:'test',id:()=>String(calls),fetchJson,today:'2026-11-09'});assert.equal(d.holdings[0].currentValue,1540);assert.equal(d.holdings[0].costBasis,1000);assert.equal(calls,3);await refresh(d,{key:'test',id:()=>'',fetchJson,today:'2026-11-09'});assert.equal(calls,3);await refresh(d,{key:'test',id:()=>'',fetchJson:async()=>{throw Error('offline');},today:'2026-11-10'});assert.equal(d.holdings[0].currentValue,1540);assert.equal(d.investmentSnapshots.length,1);});
test('holdings CSV requires reviewable positions and rejects mixed accounts or trades',()=>{assert.equal(positionsCsv('Symbol,Quantity,Currency,Price\nAAPL,10,USD,100')[0].lastPrice,100);assert.throws(()=>positionsCsv('Symbol,Quantity,Action\nAAPL,10,Buy'),/not an activity/);assert.throws(()=>positionsCsv('Account,Symbol,Quantity,Currency\nA,AAPL,1,USD\nB,MSFT,2,USD'),/multiple accounts/);assert.throws(()=>positionsCsv(''),/No positions/);});
test('reviewed investment positions preserve transactions and account cash; snapshot updates only its account',async()=>{const d=db();Object.assign(d,{investmentImports:[],marketRates:[],balanceHistory:[],transactions:[{id:'keep',amount:-25}]});d.accounts[0].balance=500;const routes={},app={get:(url,...f)=>routes['get '+url]=f.at(-1),post:(url,...f)=>routes['post '+url]=f.at(-1),delete:()=>{}};let seq=0;require('../backend/src/modules/investments/investment-routes')(app,{requireAuth:()=>{},getDb:()=>d,readDb:()=>d,saveDb:()=>{},id:()=>String(++seq),directory:'/private/tmp'});const invoke=async(key,body,params={})=>{let result,status=200;await routes[key]({body,params,user:{id:'u'},query:{}},{setHeader(){},json:v=>result=v,status:n=>{status=n;return {json:v=>result=v}}});assert.equal(status,200,JSON.stringify(result));return result;};await invoke('post /api/investments/positions',input);assert.equal(d.accounts[0].balance,500);assert.equal(d.transactions.length,1);d.investmentImports.push({id:'stage',accountId:'a',userId:'u',owner:'Timothy',kind:'snapshot',name:'Statement',status:'review'});await invoke('post /api/investments/imports/:id/commit',{verified:true,date:'2026-11-09',valueCAD:1600,contributions:100},{id:'stage'});assert.equal(d.accounts[0].balance,1600);assert.equal(d.transactions[0].id,'keep');assert.equal(d.investmentSnapshots.find(s=>s.kind==='account').contributions,100);const portfolio=await invoke('get /api/investments/portfolio',{});assert.equal(portfolio.holdings.length,1);});

test('IBKR statement account sections prevent mixed-account holdings from being posted together', () => {
  const header = 'Open Positions,Header,DataDiscriminator,Asset Category,Currency,Symbol,Quantity,Mult,Cost Price,Cost Basis,Close Price,Value,Unrealized P/L,Code';
  const first = [
    'Account Information,Data,Account,DEMO-ONE',
    header,
    'Open Positions,Data,Summary,Stocks,CAD,AAA,1,1,4,4,5,5,1,',
  ];
  assert.equal(positionsCsv(first.join('\n'))[0].sourceAccount, 'DEMO-ONE');
  const mixed = [...first,
    'Account Information,Data,Account,DEMO-TWO',
    header,
    'Open Positions,Data,Summary,Stocks,USD,BBB,2,1,7,14,10,20,6,',
  ];
  assert.throws(() => positionsCsv(mixed.join('\n')), /multiple accounts/);
});

test('holdings keep absent prices unknown and require an evidenced quantity', () => {
  const header = 'Symbol,Quantity,Currency,Price,Market Value';
  assert.equal(positionsCsv(header + '\nAAA,2,CAD,,')[0].lastPrice, null);
  assert.equal(positionsCsv(header + '\nAAA,2,CAD,,10')[0].lastPrice, 5);
  assert.equal(positionsCsv(header + '\nAAA,2,CAD,0,')[0].lastPrice, 0);
  assert.throws(() => positionsCsv(header + '\nAAA,,CAD,5,'), /quantity/);
});

test('failed holdings valuation leaves the draft retryable and the portfolio untouched', async () => {
  const account = {
    id: 'broker', name: 'Synthetic brokerage', type: 'investment', person: 'Avery Demo',
    balance: 10, balanceAsOf: '2026-12-01', investmentValuationMode: 'holdings',
    investmentCash: { valueCAD: 10, date: '2026-12-01' },
  };
  const stage = {
    id: 'draft', accountId: account.id, owner: account.person, userId: 'avery-demo',
    kind: 'positions', status: 'review',
    positions: [{ symbol: 'SYNTH', name: 'Synthetic holding', shares: 2, currency: 'USD', lastPrice: 10 }],
  };
  const db = {
    users: [{ name: account.person }], accounts: [account],
    holdings: [], investmentSnapshots: [], investmentImports: [stage],
  };
  const routes = new Map();
  const app = Object.fromEntries(['get', 'post', 'delete'].map(method => [
    method, (url, ...handlers) => routes.set(method + url, handlers.at(-1)),
  ]));
  let writes = 0;
  let sequence = 0;
  require('../backend/src/modules/investments/investment-routes')(app, {
    requireAuth() {}, getDb: () => db, readDb: () => db, saveDb() { writes++; },
    id: () => String(++sequence), directory: '/private/tmp',
  });
  const approve = async (extra = {}) => {
    const response = { code: 200, status(code) { this.code = code; return this; }, json() {} };
    await routes.get('post/api/investments/imports/:id/commit')({
      params: { id: stage.id }, user: { id: stage.userId },
      body: { date: '2026-12-02', verified: true, ...extra },
    }, response);
    return response.code;
  };
  const before = structuredClone(db);
  assert.equal(await approve(), 400);
  assert.deepEqual(db, before);
  assert.equal(writes, 0);
  assert.equal(await approve({ fxRate: 1.4 }), 200);
  assert.equal(writes, 1);
  assert.equal(db.holdings.length, 1);
  assert.equal(db.holdings[0].currentValue, 28);
  assert.equal(account.balance, 38);
  assert.equal(stage.status, 'saved');
});

test('Net Worth includes dated approved statement evidence under its recorded owner', () => {
  const { overview } = require('../backend/src/modules/accounts/overview');
  const account = {
    id: 'statement-account', type: 'investment', name: 'Synthetic plan',
    person: 'Morgan Demo', balance: 1000, balanceAsOf: '2026-12-22',
  };
  const snapshot = {
    kind: 'account', accountId: account.id, importId: 'statement-import',
    person: account.person, date: '2026-12-19', valueCAD: 975,
  };
  const db = {
    accounts: [account], loans: [], transactions: [], investmentSnapshots: [
      snapshot, { ...snapshot, date: '2026-12-20', valueCAD: 900, importId: 'unconfirmed' },
    ],
    investmentImports: [
      { id: snapshot.importId, accountId: account.id, kind: 'snapshot', status: 'saved', valueDate: snapshot.date },
      { id: 'unconfirmed', accountId: account.id, kind: 'snapshot', status: 'review', valueDate: '2026-12-20' },
    ],
    balanceHistory: [
      { key: 'account:' + account.id, at: '2026-12-22T00:00:00.000Z',
        person: account.person, balanceCents: 100000, group: 'investments' },
    ],
  };
  const before = structuredClone(db);
  const selection = { account: 'account:' + account.id, today: '2026-12-24', period: 'all' };
  for (const owner of ['', account.person]) {
    const result = overview(db, { ...selection, owner });
    assert.equal(result.history.find(({ date }) => date === snapshot.date).value, 975);
    assert.equal(result.history.some(({ date }) => date === '2026-12-20'), false);
    assert.equal(result.netWorth, 1000);
  }
  assert.deepEqual(overview(db, { ...selection, owner: 'Avery Demo' }).history, []);
  assert.deepEqual(db, before);
  db.balanceHistory.unshift({ ...db.balanceHistory[0], at: snapshot.date + 'T01:00:00.000Z',
    source: 'balance-csv', balanceCents: 96000 });
  assert.equal(overview(db, selection).history.find(({ date }) => date === snapshot.date).value, 960);
});
