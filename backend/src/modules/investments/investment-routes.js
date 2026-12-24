'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),values=require('./investment-values');
const flex=require('./ibkr-flex');
module.exports=(app,{requireAuth,getDb,readDb,saveDb,id,directory,round})=>{let refreshing=false;const folder=path.join(directory,'investment-documents'),visible=(req,accountId)=>readDb(req).accounts.find(a=>a.id===accountId&&a.type==='investment'),stageFor=req=>{const s=getDb().investmentImports.find(s=>s.id===req.params.id&&s.userId===req.user.id);if(!s||!visible(req,s.accountId))throw Error('Investment import not available in this owner view.');return s;},route=(method,url,fn)=>app[method](url,requireAuth,async(req,res)=>{try{await fn(req,res);}catch(e){res.status(400).json({error:e.message});}});
 async function refresh(){if(refreshing)return {messages:['A refresh is already running.']};refreshing=true;try{const result=await require('./investment-market').refresh(getDb(),{id});const sectors=await require('./investment-sectors').refresh(getDb());result.sectorsUpdated=sectors.updated;result.messages.push(...sectors.messages);const silver=await require('./silver-market').refresh(getDb(),{id});result.messages.push(...silver.messages);result.silverUpdated=silver.updated;saveDb();return result;}finally{refreshing=false;}}
 route('get','/api/investments/portfolio',(req,res)=>{
  const start=performance.now();
  const view=readDb(req),scoped=performance.now();
  const result=require('./portfolio').portfolio(view,getDb(),req.user.id);
  res.setHeader('Server-Timing',`scope;dur=${(scoped-start).toFixed(1)}, portfolio;dur=${(performance.now()-scoped).toFixed(1)}`);
  res.json(result);
 });
 route('post','/api/investments/accounts/:id/reconstruction/preview',(req,res)=>{if(!visible(req,req.params.id))throw Error('Choose an investment account in this owner view.');res.json({preview:require('./investment-reconcile').preview(getDb(),req.params.id,req.body)});});
 route('post','/api/investments/accounts/:id/reconstruction/apply',(req,res)=>{if(!visible(req,req.params.id))throw Error('Choose an investment account in this owner view.');const result=require('./investment-reconcile').apply(getDb(),req.params.id,req.body,{id,actor:req.user.name});saveDb();res.json(result);});
 route('post','/api/investments/accounts/:id/cash',(req,res)=>{const a=visible(req,req.params.id);if(!a)throw Error('Choose an account in this owner view.');const b=req.body,cad=Number(b.valueCAD);if(b.valueCAD===''||!Number.isFinite(cad)||cad<0||!require('../payroll/payroll').validDate(b.date))throw Error('Enter a dated cash balance in CAD.');const account=getDb().accounts.find(v=>v.id===a.id);const mode=b.mode==='holdings'?'holdings':'reported';if(mode==='holdings'&&!getDb().holdings.some(h=>h.accountId===a.id))throw Error('Add holdings before using holdings + cash.');if(mode==='holdings'&&getDb().holdings.some(h=>h.accountId===a.id&&!Number.isFinite(h.currentValue)))throw Error('Price every holding before using holdings + cash.');account.investmentCash={valueCAD:values.round(cad),date:b.date};account.investmentValuationMode=mode;require('./investment-review').updateValuation(getDb(),account,id);saveDb();res.json({cash:account.investmentCash});});
 route('post','/api/investments/activities/:id/classify',(req,res)=>{const db=getDb(),activity=db.investmentActivities.find(a=>a.id===req.params.id);if(!activity||!visible(req,activity.accountId))throw Error('Activity not found in this owner view.');if(!['external','internal','investment','review'].includes(req.body.classification))throw Error('Choose an activity classification.');activity.flowClassification=req.body.classification;saveDb();res.json({review:require('./investment-review').review(db.accounts.find(a=>a.id===activity.accountId),db.investmentActivities)});});
 route('post','/api/investments/positions',(req,res)=>{const db=getDb(),old=req.body.id?db.holdings.find(h=>h.id===req.body.id&&readDb(req).holdings.some(v=>v.id===h.id)):null;if(req.body.id&&!old)throw Error('Holding not found.');if(!visible(req,req.body.accountId))throw Error('Choose an account in this owner view.');const holding=values.position(req.body,db,old||{});if(!old&&db.holdings.some(h=>h.accountId===holding.accountId&&holding.mode==='shares'&&h.symbol===holding.symbol&&(h.currency||'CAD')===holding.currency))throw Error('That position already exists. Edit its quantity instead.');holding.id=old?.id||id();if(old)Object.assign(old,holding);else db.holdings.push(holding);values.snapshot(db,old||holding,id);require('./investment-review').updateValuation(db,db.accounts.find(a=>a.id===holding.accountId),id);saveDb();res.json({holding});});
 route('post','/api/investments/refresh',async(_req,res)=>res.json(await refresh()));
 function flexAccount(req, account) {
  if (
   !account?.brokerAccountId ||
   account.currency !== 'CAD' ||
   (account.person !== req.user.name && !account.owners?.includes(req.user.name))
  ) throw Error('Choose a linked CAD-based IBKR account from its owner’s profile.');
  return account;
 }
 const parseFlex = (bytes, account) =>
  flex.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes), account.brokerAccountId);
 const alreadySaved = stage => getDb().investmentImports.some(saved =>
  saved.hash === stage.hash && saved.accountId === stage.accountId && saved.status === 'saved');
 route('post','/api/investments/imports',async(req,res)=>{
  const account=visible(req,req.body.accountId);
  if(!account)throw Error('Choose an investment account.');
  const data=req.body.data;
  if(typeof data!=='string'||data.length>11500000)throw Error('Choose a document up to 8 MB.');
  const bytes=Buffer.from(data,'base64');
  if(!bytes.length||bytes.length>8*1024*1024)throw Error('Choose a document up to 8 MB.');
  const name=path.basename(String(req.body.name||'Statement')).slice(0,200);
  const csv=/\.csv$/i.test(name),xml=/\.xml$/i.test(name);
  const mime=csv?'text/csv':xml?'application/xml':bytes.subarray(0,5).toString()==='%PDF-'?'application/pdf':bytes[0]===137&&bytes[1]===80?'image/png':bytes[0]===255&&bytes[1]===216?'image/jpeg':'';
  if(!mime)throw Error('Use a holdings CSV, IBKR Flex XML, PDF, PNG or JPEG.');
  const stage={
   id:id(),userId:req.user.id,accountId:account.id,owner:xml?account.person:req.body.owner||account.person||'',
   name,mime,hash:crypto.createHash('sha256').update(bytes).digest('hex'),
   createdAt:new Date().toISOString(),status:'review',kind:csv?'positions':xml?'flex':'snapshot',
  };
  if(alreadySaved(stage))throw Error('This file is already saved for that account.');
  if(csv){
   const report=require('./investment-import').positionReport(bytes.toString('utf8'));
   const sourceAccount=report.positions[0]?.sourceAccount;
   if(sourceAccount&&account.brokerAccountId&&sourceAccount!==account.brokerAccountId)
    throw Error('The report account does not match the broker account linked to this investment account.');
   Object.assign(stage,report);
  }
  if(xml){
   const report=parseFlex(bytes,flexAccount(req,account));
   const totals=report.nav.at(-1);
   stage.flex={
    account:account.name,date:report.end,start:report.from,
    positions:report.positions.length,activities:report.activities.length,
    valueCAD:totals.valueCAD,cashCAD:report.cashCAD,stockCAD:totals.stockCAD,accruedCAD:report.accruedCAD,
   };
  }
  fs.mkdirSync(folder,{recursive:true,mode:0o700});
  fs.writeFileSync(path.join(folder,stage.id),bytes,{flag:'wx',mode:0o600});
  let text='';
  if(stage.kind==='snapshot')try{
   const document=await require('../payroll/payroll-extract').extract(path.join(folder,stage.id),mime);
   text=document.text;
   stage.engine=document.engine;
  }catch(error){stage.extractionError=error.message;}
  stage.text=text;
  getDb().investmentImports.push(stage);
  saveDb();
  res.json({stage});
 });
 route('get','/api/investments/imports/:id',(req,res)=>res.json({stage:stageFor(req)}));
 route('get','/api/investments/imports/:id/source',(req,res)=>{const s=stageFor(req);res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type',s.mime);res.setHeader('X-Content-Type-Options','nosniff');if(s.kind==='flex')return res.download(path.join(folder,s.id),s.name);res.sendFile(path.join(folder,s.id));});
 route('post','/api/investments/imports/:id/commit',(req,res)=>{const stage=stageFor(req),db=getDb(),a=visible(req,stage.accountId);if(stage.status!=='review'||req.body.verified!==true)throw Error('Review the source and confirm its amounts before saving.');
  if(alreadySaved(stage))throw Error('This file is already saved for that account.');
  if(stage.kind==='flex'){
   const bytes=fs.readFileSync(path.join(folder,stage.id));
   if(crypto.createHash('sha256').update(bytes).digest('hex')!==stage.hash)throw Error('The original Flex file changed. Upload it again for review.');
   const account=flexAccount(req,a);
   if(account.person!==stage.owner)throw Error('Account ownership changed. Upload the report again.');
   const report=parseFlex(bytes,account);
   const result=flex.apply(db,account.id,report);
   const saved=db.investmentImports.find(row=>row.id===stage.id);
   Object.assign(saved,{status:'saved',valueDate:result.date,savedCount:result.addedActivities});
   saveDb();
   return res.json({stage:saved});
  }
  if(!require('../payroll/payroll').validDate(req.body.date))throw Error('Enter the statement/value date.');
  if(stage.kind==='positions'){
   if(stage.statementDate&&req.body.date!==stage.statementDate)throw Error('Use the closing date printed on the statement.');
   const rows=req.body.positions||stage.positions;
   if(!Array.isArray(rows)||rows.length>500)throw Error('Invalid positions.');
   const prepared=rows.map(row=>values.position({
    ...row,accountId:a.id,person:stage.owner,asOf:req.body.date,fxRate:row.fxRate||req.body.fxRate,
   },db));
   if(new Set(prepared.map(h=>h.symbol+'|'+h.currency)).size!==prepared.length)
    throw Error('Consolidate duplicate symbols before saving.');

   const account=db.accounts.find(row=>row.id===a.id);
   const nextAccount={...account};
   const accountHoldings=db.holdings.filter(row=>row.accountId===a.id);
   const holdingIds=new Set(accountHoldings.map(row=>row.id));
   const next={
    holdings:accountHoldings.map(row=>({...row})),
    investmentSnapshots:db.investmentSnapshots.map(row=>
     row.accountId===a.id||holdingIds.has(row.holdingId)?{...row}:row),
   };
   for(const holding of prepared){
    const old=next.holdings.find(row=>row.symbol===holding.symbol&&row.currency===holding.currency);
    holding.id=old?.id||id();
    if(old)Object.assign(old,holding);else next.holdings.push(holding);
    values.snapshot(next,holding,id);
   }
   if(req.body.complete===true){
    const keep=new Set(prepared.map(row=>row.id));
    next.holdings=next.holdings.filter(row=>keep.has(row.id));
   }
   require('./investment-review').updateValuation(next,nextAccount,id);
   const changed=new Map(next.holdings.map(row=>[row.id,row]));
   db.holdings=db.holdings.flatMap(row=>{
    if(row.accountId!==a.id)return [row];
    const revised=changed.get(row.id);
    return revised?[revised]:[];
   });
   db.holdings.push(...next.holdings.filter(row=>!holdingIds.has(row.id)));
   db.investmentSnapshots=next.investmentSnapshots;
   Object.assign(account,nextAccount);
   stage.savedCount=prepared.length;
  }else{const amount=Number(req.body.valueCAD);if(req.body.valueCAD===''||!Number.isFinite(amount)||amount<0)throw Error('Enter the verified total account value in CAD.');if(db.investmentSnapshots.some(s=>s.kind==='account'&&s.accountId===a.id&&s.date===req.body.date))throw Error('This account already has a snapshot for that date.');const contributions=req.body.contributions===''||req.body.contributions===undefined?null:Number(req.body.contributions);if(contributions!==null&&!Number.isFinite(contributions))throw Error('Enter valid net contributions or leave blank.');db.investmentSnapshots.push({id:id(),kind:'account',accountId:a.id,person:stage.owner,date:req.body.date,valueCAD:values.round(amount),contributions,source:stage.name,importId:stage.id});if(!a.balanceAsOf||req.body.date>=a.balanceAsOf){const account=db.accounts.find(v=>v.id===a.id);account.balance=values.round(amount);account.balanceAsOf=req.body.date;}stage.savedCount=1;}stage.status='saved';stage.valueDate=req.body.date;saveDb();res.json({stage});});
 const timer=setInterval(()=>{const db=getDb();if(db.holdings.some(h=>h.autoQuote)||db.holdings.some(h=>h.mode==='shares'&&h.currency==='USD')||(db.otherInvestments||[]).some(r=>r.kind==='silver'&&r.autoSpot))refresh().catch(()=>{});},3600000);timer.unref();

  app.get('/api/investments-overview', requireAuth, (req, res) => {
    const view=readDb(req);
    const totalValue = round(view.holdings.reduce((s, h) => s + (Number(h.currentValue) || 0), 0));
    const costKnown=view.holdings.length>0&&view.holdings.every(h=>h.costBasis!==null&&h.costBasis!==undefined&&h.costBasis!=='');
    const totalCost = round(view.holdings.reduce((s, h) => s + (Number(h.costBasis) || 0), 0));
    const byAccountMap = {}, byTypeMap = {};
    view.holdings.forEach(h => {
      byAccountMap[h.account || 'No account'] = (byAccountMap[h.account || 'No account'] || 0) + (Number(h.currentValue) || 0);
      byTypeMap[h.assetType || 'Other'] = (byTypeMap[h.assetType || 'Other'] || 0) + (Number(h.currentValue) || 0);
    });
    const toList = m => Object.entries(m).map(([label, total]) => ({ label, total: round(total) })).sort((a, b) => b.total - a.total);
    res.json({ holdings: view.holdings, totalValue,totalCost:costKnown?totalCost:null,gain:costKnown?round(totalValue-totalCost):null,costKnown,
      gainPct:costKnown&&totalCost>0?Math.round((totalValue-totalCost)/totalCost*1000)/10:null,
      byAccount: toList(byAccountMap), byType: toList(byTypeMap),
      investmentAccountsTotal: round(view.accounts.filter(a => a.type === 'investment').reduce((s, a) => s + (Number(a.balance) || 0), 0)) });
  });
};
