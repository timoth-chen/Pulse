'use strict';
const {XMLParser,XMLValidator}=require('fast-xml-parser'),crypto=require('node:crypto'),values=require('./investment-values'),history=require('./investment-history');
const BASE='https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService',list=v=>v===undefined||v===null||v===''?[]:Array.isArray(v)?v:[v],hash=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
const date=v=>{const s=String(v||'').slice(0,8),out=s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6,8);if(!/^\d{8}$/.test(s)||!require('../payroll/payroll').validDate(out))throw Error('IBKR report has an invalid date.');return out;};
const number=(v,label)=>{if(v===undefined||v===null||v===''||!Number.isFinite(Number(v)))throw Error('IBKR report is missing '+label+'.');return Number(v);};
function xml(text){if(typeof text!=='string'||text.length>12*1024*1024||/<!DOCTYPE|<!ENTITY/i.test(text)||XMLValidator.validate(text)!==true)throw Error('IBKR returned invalid or oversized XML.');return new XMLParser({ignoreAttributes:false,attributeNamePrefix:'',parseAttributeValue:false,parseTagValue:false,processEntities:false}).parse(text);}
async function fetchStatement(url) {
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': `Pulse/3.3 Node.js/${process.versions.node}` },
      signal: AbortSignal.timeout(25000),
      redirect: 'error',
    });
    if (!response.ok) throw Error();
    return await response.text();
  } catch {
    throw Error('Could not reach IBKR. Previous balances are unchanged.');
  }
}
async function report({token,queryId},{fetchText=fetchStatement,wait=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 const request=await fetchText(BASE+'/SendRequest?'+new URLSearchParams({t:token,q:queryId,v:'3'})),response=xml(request).FlexStatementResponse;
 if(response?.Status!=='Success'||!/^\d+$/.test(response.ReferenceCode||''))throw serviceError(response);
 await wait(4000);for(let attempt=0;attempt<6;attempt++){const text=await fetchText(BASE+'/GetStatement?'+new URLSearchParams({t:token,q:response.ReferenceCode,v:'3'})),parsed=xml(text);if(parsed.FlexQueryResponse)return text;const error=parsed.FlexStatementResponse;if(!['1001','1003','1004','1005','1006','1007','1008','1009','1018','1019','1021'].includes(String(error?.ErrorCode)))throw serviceError(error);if(attempt<5)await wait(8000);}
 throw Error('IBKR is still preparing the report. Pulse will retry later; previous balances are unchanged.');
}
function serviceError(response) {
  const code = String(response?.ErrorCode || '');
  const accessErrors = {
    '1012': 'IBKR Flex token expired. Generate a new token and update this connection.',
    '1013': 'IBKR rejected the server IP address. Check the token’s IP restriction.',
    '1014': 'IBKR Query ID is invalid. Check the Activity Flex Query ID.',
    '1015': 'IBKR Flex token is invalid. Update the connection token.',
    '1025': 'IBKR stopped retrieval after too many failed attempts. Check the Flex configuration and wait for access to resume.',
  };
  if (accessErrors[code]) {
    const error = new Error(accessErrors[code] + ' Nightly retrieval paused.');
    error.pauseRetrieval = true;
    return error;
  }
  const detail = /^\d+$/.test(code) ? ' (code ' + code + ')' : '';
  return new Error('IBKR could not provide the report' + detail + '. Previous balances are unchanged.');
}
function parse(text,brokerAccountId,{singleAccount=false}={}){const root=xml(text).FlexQueryResponse,statements=list(root?.FlexStatements?.FlexStatement),matches=statements.filter(s=>s.accountId===brokerAccountId),s=matches[0];if(!s)throw Error('The Flex report does not include the linked IBKR account. Check the query’s account selection.');
 if(matches.length!==1)throw Error('The Flex report repeats the linked account. Select one statement per account.');
 if(singleAccount&&statements.length!==1)throw Error('Use a Flex query for one broker account to protect other account records.');
 for(const section of ['OpenPositions','CashReport','Trades','CashTransactions','Transfers','CorporateActions','EquitySummaryInBase'])if(!Object.hasOwn(s,section))throw Error('Add '+section+' to your IBKR Activity Flex Query.');
 if(list(s.EquitySummaryInBase?.EquitySummaryByReportDateInBase).some(n=>n.currency!=='CAD'))throw Error('Keep the IBKR account base currency set to CAD for this connection.');const end=date(s.toDate),positions=list(s.OpenPositions?.OpenPosition).filter(p=>p.levelOfDetail==='SUMMARY'),allPositions=list(s.OpenPositions?.OpenPosition);if(allPositions.length!==positions.length)throw Error('Open Positions must use Summary only.');
 const from=date(s.fromDate);
 if(from>end)throw Error(`IBKR report dates are reversed (${from} to ${end}).`);
 const navRows=list(s.EquitySummaryInBase?.EquitySummaryByReportDateInBase).map(n=>({
  date:date(n.reportDate),valueCAD:number(n.total,'account value'),cashCAD:number(n.cash,'cash'),stockCAD:number(n.stock,'stock value'),
 })).sort((a,b)=>a.date.localeCompare(b.date));
 const repeat=navRows.find((row,index)=>row.date===navRows[index-1]?.date);
 if(repeat)throw Error(`Review conflicting dates in the IBKR account valuation. More than one row is dated ${repeat.date}.`);
 // The NAV summary can include one prior-period comparison outside the activity dates.
 // Preserve it as evidence without turning it into an in-period balance observation.
 const priorNav=navRows.filter(row=>row.date<from);
 if(priorNav.length>1)throw Error(`IBKR returned multiple valuations before the report start (${from}).`);
 const nav=navRows.filter(row=>row.date>=from);
 if(!nav.length||nav.at(-1).date!==end)throw Error('IBKR has not published a complete closing valuation for this report yet.');
 const cash=list(s.CashReport?.CashReportCurrency),base=cash.find(c=>c.currency==='BASE_SUMMARY');if(!base||date(base.toDate)!==end)throw Error('IBKR Cash Report needs a matching base-currency summary.');const balance=number(base.endingCash,'closing cash'),rows=[],rowIds=new Set();
 if(new Set(cash.map(row=>row.currency)).size!==cash.length||cash.some(row=>date(row.toDate)!==end))throw Error('Review conflicting closing balances in the IBKR Cash Report.');
 for(const section of ['OpenPositions','CashReport','Trades','CashTransactions','Transfers','CorporateActions','EquitySummaryInBase','ConversionRates']){
  if(Object.values(s[section]||{}).flat().some(row=>row?.accountId&&row.accountId!==brokerAccountId))throw Error('The Flex statement contains rows for another account.');
 }
 const add=(r,type,amount,symbol='',quantity=null,suffix='',extras={})=>{const d=date(r.reportDate||r.tradeDate||r.date||r.dateTime),currency=r.currency;if(!['CAD','USD'].includes(currency))throw Error('IBKR activity uses an unsupported currency: '+currency);const identity=r.transactionID||r.tradeID||hash([d,type,currency,amount,symbol,quantity,r.dateTime||'',r.description||'']);const providerKey='ibkr:'+brokerAccountId+':'+identity+suffix;if(rowIds.has(providerKey))throw Error('The report repeats an IBKR transaction identity.');rowIds.add(providerKey);const external=['Deposit','Withdrawal'].includes(type);rows.push({providerKey,date:d,activityType:type,subType:type==='Trade'?(quantity>0?'BUY':'SELL'):'',currency,netCashAmount:amount,merchant:r.description||symbol||type,flowClassification:external?'external':type==='SecurityTransfer'||type==='MoneyMovement'?'internal':'investment',raw:{symbol,quantity,description:r.description||'',name:r.description||symbol,effective_time:r.dateTime||d,fxRateToBase:r.fxRateToBase?number(r.fxRateToBase,'activity FX'):currency==='CAD'?1:null,...extras},sourceProvider:'IBKR'});};
 for(const r of list(s.Trades?.Trade)){if(r.levelOfDetail!=='EXECUTION')throw Error('Trades must use Executions only.');const q=number(r.quantity,'trade quantity');if(r.assetCategory==='STK')add(r,'Trade',number(r.netCash,'net trade cash'),r.symbol,q,'',{price:number(r.tradePrice,'trade price'),commission:number(r.ibCommission,'commission'),conid:r.conid});else if(r.assetCategory==='CASH'){const [baseCurrency,quoteCurrency]=r.symbol.split('.');add({...r,currency:baseCurrency},'MoneyMovement',q,'',null,':base');add({...r,currency:quoteCurrency},'MoneyMovement',number(r.proceeds,'FX proceeds'),'',null,':quote');const commission=number(r.ibCommission,'FX commission');if(commission)add({...r,currency:r.ibCommissionCurrency},'Fee',commission,'',null,':fee');}else throw Error('This Flex connection supports stocks, ETFs and cash. Review other asset classes before syncing.');}
 const types={'Dividends':'Dividend','Payment In Lieu Of Dividends':'Dividend','Withholding Tax':'WithholdingTax','Broker Interest Received':'Interest','Broker Interest Paid':'Interest','Other Fees':'Fee','Fees':'Fee','Deposits/Withdrawals':'funding'};
 for(const r of list(s.CashTransactions?.CashTransaction)){if(r.levelOfDetail!=='DETAIL')throw Error('Cash Transactions must use Detail only.');const amount=number(r.amount,'cash activity'),kind=types[r.type];if(!kind)throw Error('Review unsupported IBKR cash activity: '+String(r.type).slice(0,70));add(r,kind==='funding'?(amount>=0?'Deposit':'Withdrawal'):kind,amount);}
 for(const r of list(s.Transfers?.Transfer)){const quantity=number(r.quantity,'transfer quantity'),sign=String(r.direction).toLowerCase()==='in'?1:String(r.direction).toLowerCase()==='out'?-1:null;if(sign===null)throw Error('IBKR transfer direction is missing.');if(r.assetCategory!=='STK')throw Error('Review this IBKR transfer before syncing.');const native=number(r.positionAmount,'transfer value'),cad=r.positionAmountInBase!==undefined&&r.positionAmountInBase!==''?number(r.positionAmountInBase,'transfer CAD value'):native*number(r.fxRateToBase,'transfer FX');add(r,'SecurityTransfer',null,r.symbol,sign*Math.abs(quantity),'',{transferValueCAD:sign*Math.abs(cad),transferValueNative:sign*Math.abs(native)});}
 for(const r of list(s.CorporateActions?.CorporateAction)){if(r.assetCategory!=='STK'||!r.symbol||number(r.proceeds||0,'corporate action cash')!==0)throw Error('Review this corporate action before syncing.');add(r,'LegacyCorporateAction',null,r.symbol.replace(/\.OLD$/,''),number(r.quantity,'corporate action quantity'));}
 const seen=new Set();for(const p of positions){if(p.assetCategory!=='STK'||p.side!=='Long'||!['CAD','USD'].includes(p.currency)||date(p.reportDate)!==end)throw Error('Review unsupported or incomplete IBKR positions before syncing.');if(seen.has(p.conid||p.symbol))throw Error('IBKR repeats a holding. Use Summary positions.');seen.add(p.conid||p.symbol);for(const key of ['position','markPrice','positionValue','fxRateToBase'])number(p[key],key);for(const key of ['costBasisMoney','costBasisPrice'])if(p[key]!==undefined&&p[key]!=='')number(p[key],key);if(Number(p.position)<0||Number(p.markPrice)<0||Number(p.fxRateToBase)<=0)throw Error('IBKR holding values are invalid.');}
 for(const balance of cash.filter(row=>row.currency!=='BASE_SUMMARY')){if(!['CAD','USD'].includes(balance.currency))throw Error('IBKR closing cash uses an unsupported currency.');number(balance.endingCash,'currency cash');}
 const closing=nav.at(-1);
 const stock=positions.reduce((n,p)=>n+Number(p.positionValue)*Number(p.fxRateToBase),0);
 const markedStock=positions.reduce((n,p)=>n+Number(p.position)*Number(p.markPrice)*Number(p.fxRateToBase),0);
 if(Math.abs(stock-closing.stockCAD)>.05||Math.abs(markedStock-closing.stockCAD)>.05||Math.abs(balance-closing.cashCAD)>.05)throw Error('IBKR holdings or cash do not reconcile to its account summary.');
 const closingSource=list(s.EquitySummaryInBase?.EquitySummaryByReportDateInBase).find(row=>date(row.reportDate)===end);
 const accruedCAD=number(closingSource.interestAccruals||'0','interest accruals')+number(closingSource.dividendAccruals||'0','dividend accruals');
 if(Math.abs(closing.valueCAD-closing.stockCAD-closing.cashCAD-accruedCAD)>.05)throw Error('IBKR net asset value does not reconcile. Include interest and dividend accruals in the closing summary and review any other assets.');
 const usdRates=list(s.ConversionRates?.ConversionRate).filter(row=>row.fromCurrency==='USD'&&row.toCurrency==='CAD'&&date(row.reportDate)===end);
 const usdValues=new Set(usdRates.map(row=>number(row.rate,'closing USD conversion rate')));
 if(usdValues.size>1||[...usdValues].some(rate=>rate<=0))throw Error('IBKR returned conflicting closing currency rates.');
 const [closingUsdFx]=usdValues;
 const dailyAccruals=Object.fromEntries(list(s.EquitySummaryInBase?.EquitySummaryByReportDateInBase).map(row=>[
  date(row.reportDate), Number(row.interestAccruals||0)+Number(row.dividendAccruals||0),
 ]));
 return {accountId:brokerAccountId,from,end,positions,cash,cashCAD:balance,accruedCAD,nav,activities:rows,dailyAccruals,
  ...(priorNav.length&&{priorNav:priorNav[0]}),...(closingUsdFx&&{closingUsdFx})};
}
function activitySignature(row) {
 return JSON.stringify([
  row.date,row.activityType,row.currency,row.netCashAmount ?? null,row.raw?.symbol || '',row.raw?.quantity ?? null,
 ]);
}

function activityPlan(db, accountId, report) {
 const existing = db.investmentActivities.filter(row => row.accountId === accountId);
 const keyed = new Map(), unkeyed = new Map(), incoming = new Map();
 const append = (map,key,row) => {
  if (!map.has(key)) map.set(key,[]);
  map.get(key).push(row);
 };
 for (const row of existing) {
  const keys = new Set([row.providerKey,row.ibkrFlexProviderKey].filter(Boolean));
  for (const key of keys) append(keyed,key,row);
  if (!keys.size && row.sourceProvider === 'IBKR') append(unkeyed,activitySignature(row),row);
 }
 for (const row of report.activities) append(incoming,activitySignature(row),row);
 const matched = [], unmatched = [], conflicts = [];
 for (const row of report.activities) {
  const signature = activitySignature(row);
  const byId = keyed.get(row.providerKey) || [];
  const byValue = unkeyed.get(signature) || [];
  if (byId.length === 1 && byId[0].sourceProvider === 'IBKR' && activitySignature(byId[0]) === signature) {
   matched.push({ row, existing: byId[0] });
  } else if (byId.length || byValue.length > 1 || byValue.length && incoming.get(signature).length !== 1) {
   conflicts.push(row);
  } else if (byValue.length) {
   matched.push({ row, existing: byValue[0] });
  } else {
   unmatched.push(row);
  }
 }
 return {matched,unmatched,conflicts};
}

function apply(db,accountId,parsed,{
 id=()=>crypto.randomUUID(),beforeCommit,automatic=false,activityOnly=false,importId,
}={}) {
 const draft=structuredClone(db);
 const account=draft.accounts.find(row=>row.id===accountId&&row.type==='investment');
 if(!account||account.brokerAccountId!==parsed.accountId||account.currency!=='CAD')
  throw Error('The Flex report does not match this CAD-based IBKR account.');
 if(!activityOnly&&account.balanceAsOf&&parsed.end<account.balanceAsOf)
  throw Error('IBKR returned an older report. Existing balances were retained.');
 const plan=activityPlan(draft,accountId,parsed);
 if(!automatic&&plan.conflicts.length)
  throw Error('IBKR activity conflicts with existing records. Review the matched dates and amounts before saving.');
 for(const {row,existing} of plan.matched)
  if(!existing.providerKey&&!existing.ibkrFlexProviderKey)existing.ibkrFlexProviderKey=row.providerKey;
 if(!automatic)for(const row of plan.unmatched)draft.investmentActivities.push({
  ...row,id:id(),accountId,account:account.name,person:account.person,source:'IBKR Flex',importedAt:new Date().toISOString(),
 });
 if(!activityOnly) {
  const keep=new Set();
  for(const p of parsed.positions) {
   const old=draft.holdings.find(h=>h.accountId===accountId&&(p.conid&&h.brokerConid===p.conid||h.symbol===p.symbol&&h.currency===p.currency));
   if(old&&old.sourceProvider!=='IBKR')throw Error('Review an existing holding from another source before connecting.');
   const holding=values.position({
    accountId,person:account.person,name:p.description,symbol:p.symbol,shares:Number(p.position),currency:p.currency,
    exchange:p.listingExchange,providerSymbol:p.symbol,lastPrice:Number(p.markPrice),fxRate:Number(p.fxRateToBase),
    averageCost:p.costBasisPrice?Number(p.costBasisPrice):null,
    costBasis:p.costBasisMoney?Number(p.costBasisMoney)*Number(p.fxRateToBase):null,
    asOf:parsed.end,broker:'IBKR',assetType:'Stock',autoQuote:false,
   },draft,old||{});
   Object.assign(holding,{id:old?.id||id(),sourceProvider:'IBKR',brokerConid:p.conid,isin:p.isin,
    nativeBookCost:p.costBasisMoney?Number(p.costBasisMoney):null,costBasisFxBasis:'IBKR statement-date FX',
    valuationSource:'IBKR Flex closing statement',
   });
   if(old)Object.assign(old,holding);else draft.holdings.push(holding);
   keep.add(holding.id);
   if(!draft.investmentSnapshots.some(row=>row.holdingId===holding.id&&row.date===parsed.end))
    values.snapshot(draft,old||holding,id);
  }
  for(const h of draft.holdings.filter(h=>h.accountId===accountId&&!keep.has(h.id)))
   if(h.sourceProvider!=='IBKR')throw Error('Unrecognized existing holdings prevent automatic replacement.');
  draft.holdings=draft.holdings.filter(h=>h.accountId!==accountId||keep.has(h.id));
  account.investmentCash={valueCAD:values.round(parsed.cashCAD),date:parsed.end,source:'IBKR Flex Cash Report',
   balances:parsed.cash.filter(c=>c.currency!=='BASE_SUMMARY')
    .map(c=>({currency:c.currency,amount:number(c.endingCash,'currency cash')})),
  };
  account.balance=values.round(parsed.nav.at(-1).valueCAD);
  account.balanceAsOf=parsed.end;
  account.investmentValuationMode='reported';
  account.ibkrFlexManaged=true;
  account.investmentAccruedIncomeCAD=values.round(parsed.accruedCAD);
 }
 updateHistory(draft,account,parsed,{activityOnly,incomplete:automatic&&[...plan.unmatched,...plan.conflicts]
  .some(row=>['Deposit','Withdrawal','SecurityTransfer'].includes(row.activityType)),id,importId});
 beforeCommit?.();
 Object.assign(db,draft);
 return {addedActivities:automatic?0:plan.unmatched.length,holdings:parsed.positions.length,
  valueCAD:account.balance,cashCAD:account.investmentCash?.valueCAD,date:parsed.end};
}

function updateHistory(db,account,parsed,{activityOnly,incomplete,id,importId}) {
 const accountId=account.id;
 const oldRun=db.investmentHistoryRuns.find(row=>row.accountId===accountId);
 if(activityOnly&&!oldRun)return;
 const funding=[];
 let fundingComplete=!!oldRun&&!incomplete&&!db.investmentImports.some(row=>row.id!==importId&&
  row.accountId===accountId&&row.status==='review'&&row.flex?.pendingFunding);
 for(const row of db.investmentActivities.filter(row=>row.accountId===accountId)) {
  if(['Deposit','Withdrawal'].includes(row.activityType)) {
   const rate=row.currency==='CAD'?1:row.raw?.fxRateToBase;
   if(!Number.isFinite(rate)){fundingComplete=false;continue;}
   funding.push({date:row.date,value:row.netCashAmount*rate});
  } else if(row.activityType==='SecurityTransfer') {
   if(!Number.isFinite(row.raw?.transferValueCAD)){fundingComplete=false;continue;}
   funding.push({date:row.date,value:row.raw.transferValueCAD});
  }
 }
 const adapt = row => {
  const net=values.round(funding.filter(f=>f.date<=row.date).reduce((sum,f)=>sum+f.value,0));
  return {...row,netFundingCAD:fundingComplete?net:null,gainCAD:fundingComplete?values.round(row.valueCAD-net):null};
 };
 const points=new Map((oldRun?.points||[]).map(row=>[row.date,row]));
 if(!activityOnly)for(const row of parsed.nav) {
  if(points.has(row.date)&&row.date!==parsed.end)continue;
  const point={date:row.date,valueCAD:values.round(row.valueCAD),source:'IBKR Flex reported account value'};
  points.set(row.date,point);
  const isClosing=row.date===parsed.end;
  if(!db.investmentSnapshots.some(s=>s.kind==='account'&&s.accountId===accountId&&s.date===row.date&&
      (isClosing&&importId?s.importId===importId:s.source===point.source))) {
   db.investmentSnapshots.push({id:id(),kind:'account',accountId,person:account.person,date:row.date,
    valueCAD:point.valueCAD,contributions:adapt(point).netFundingCAD,source:point.source,
    ...(isClosing&&importId&&{importId}),
   });
  }
 }
 const ordered=[...points.values()].map(adapt).sort((a,b)=>a.date.localeCompare(b.date));
 for(let i=1;i<ordered.length;i++)
  if(Date.parse(ordered[i].date)-Date.parse(ordered[i-1].date)>7*86400000)ordered[i].breakBefore=true;
 const run={...oldRun,id:'history:'+accountId,accountId,sourceType:'broker-reported',mappings:[],
  end:activityOnly?oldRun.end:parsed.end,frequency:'daily',builtAt:new Date().toISOString(),
  fingerprint:history.fingerprint(db,account),priceFingerprint:hash([]),points:ordered,completeDays:ordered.length,
  missingDays:0,errors:[],warnings:oldRun?.warnings||[],holdingHistory:oldRun?.holdingHistory||{},
  fundingTotals:fundingComplete?{
   deposited:values.round(funding.reduce((n,f)=>n+Math.max(0,f.value),0)),
   withdrawn:values.round(funding.reduce((n,f)=>n+Math.max(0,-f.value),0)),
  }:null,
 };
 if(!activityOnly)for(const h of db.holdings.filter(h=>h.accountId===accountId)) {
  run.holdingHistory[h.symbol]||=[];
  if(!run.holdingHistory[h.symbol].some(p=>p.date===parsed.end))run.holdingHistory[h.symbol].push({
   date:parsed.end,valueCAD:h.currentValue,priceCAD:h.lastPrice*h.fxRate,shares:h.shares,source:'IBKR Flex closing position',
  });
 }
 db.investmentHistoryRuns=db.investmentHistoryRuns.filter(r=>r.accountId!==accountId).concat(run);
}
function localTime(now=new Date()){const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(now).map(p=>[p.type,p.value]));return {day:parts.year+'-'+parts.month+'-'+parts.day,hour:Number(parts.hour)};}
function due(connection,now=new Date()){const t=localTime(now);return connection.enabled&&t.hour>=2&&connection.lastSuccessDay!==t.day&&(!connection.lastAttemptAt||now.getTime()-Date.parse(connection.lastAttemptAt)>=3600000);}
module.exports={xml,parse,apply,activityPlan,report,localTime,due};
