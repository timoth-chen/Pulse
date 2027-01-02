'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),model=require('./ibkr-flex');
const { createFlexImports, mappedAccount, owns } = require('./ibkr-flex-import');
const { scheduleProviderJob } = require('../../infrastructure/provider-schedule');
module.exports=(app,{requireAuth,getDb,readDb,saveDb,directory,schedulerNotBefore=0})=>{
 const file=path.join(directory,'ibkr-flex.json');let busy=false;
 const imports=createFlexImports({getDb,saveDb,directory});
 const load=()=>{if(!fs.existsSync(file))return [];const data=JSON.parse(fs.readFileSync(file,'utf8'));if(!Array.isArray(data))throw Error('IBKR connection settings could not be read.');return data;};
 const save=rows=>{fs.mkdirSync(directory,{recursive:true,mode:0o700});const temp=file+'.'+crypto.randomUUID()+'.tmp';fs.writeFileSync(temp,JSON.stringify(rows),{flag:'wx',mode:0o600});fs.renameSync(temp,file);fs.chmodSync(file,0o600);};
 const status=c=>c?{accountId:c.accountId,queryId:c.queryId,enabled:c.enabled,tokenSaved:!!c.token,lastSuccessAt:c.lastSuccessAt||null,lastReportDate:c.lastReportDate||null,lastAttemptAt:c.lastAttemptAt||null,lastScheduledAttemptAt:c.lastScheduledAttemptAt||null,lastScheduledSuccessAt:c.lastScheduledSuccessAt||null,sourceAvailable:!!c.lastReportDigest,lastError:c.lastError||null,schedule:'Daily at 2 a.m. · America/Toronto'}:null;
 const visible=(req,accountId)=>readDb(req).accounts.find(a=>a.id===accountId&&a.type==='investment'&&a.brokerAccountId&&(/IBKR/i.test(a.institution||'')||/IBKR/i.test(a.name)));
 const editable=(req,accountId)=>{const a=visible(req,accountId);if(!a)throw Error('Choose a linked IBKR account in this owner view.');if(a.person!==req.user.name&&!a.owners?.includes(req.user.name))throw Error('Switch to the account owner’s profile to manage this IBKR connection.');return a;};
 const update=(accountId,patch)=>{const rows=load(),c=rows.find(c=>c.accountId===accountId);if(c){Object.assign(c,patch);save(rows);}};
 async function sync(accountId,{scheduled=false,userId}={}){
  if(busy)throw Error('An IBKR sync is already running. Please wait.');
  const c=load().find(c=>c.accountId===accountId);
  if(!c?.token||userId&&c.userId!==userId)throw Error('Add a Flex connection from this profile first.');
  const stillAuthorized=()=>{
   const current=load().find(connection=>connection.accountId===accountId);
   return current?.token===c.token&&current.queryId===c.queryId&&current.userId===c.userId&&(!scheduled||current.enabled);
  };
  const mapping=()=>{
   const db=getDb(),account=db.accounts.find(row=>row.id===accountId),user=db.users.find(row=>row.id===c.userId);
   return {account:mappedAccount(db,account,user),user};
  };
  busy=true;
  try{
   const attemptedAt=new Date().toISOString();
   update(accountId,{lastAttemptAt:attemptedAt,lastError:null,...(scheduled&&{lastScheduledAttemptAt:attemptedAt})});
   const before=mapping().account.brokerAccountId;
   const text=await model.report(c);
   if(!stillAuthorized())throw Error('Connection settings changed during retrieval. Review the connection and try again.');
   const {account,user}=mapping();
   if(account.brokerAccountId!==before)throw Error('The linked IBKR account changed during retrieval. Try again.');
   const result=imports.stage({
    bytes:Buffer.from(text,'utf8'),account,user,connected:true,scheduled,name:'IBKR Flex report.xml',
   });
   const now=new Date();
   const latest=!c.lastReportDate||result.date>=c.lastReportDate;
   update(accountId,{lastSuccessAt:now.toISOString(),lastSuccessDay:model.localTime(now).day,
    ...(scheduled&&{lastScheduledSuccessAt:now.toISOString()}),
    ...(latest&&{lastReportDate:result.date,lastReportDigest:result.stage?.hash||c.lastReportDigest}),lastError:null});
   return {status:result.status,date:result.date,stageId:result.stage?.id};
  }catch(e){
   const message=String(e.message||'IBKR sync failed.').split(c.token).join('[redacted]').slice(0,300);
   if(stillAuthorized())update(accountId,{lastError:message,...(e.pauseRetrieval&&{enabled:false})});
   throw Error(message);
  }finally{busy=false;}
 }
 app.get('/api/ibkr/connections',requireAuth,(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  try {
   const ids=new Set(readDb(req).accounts.filter(account=>owns(account,req.user)).map(account=>account.id));
   const pending=getDb().investmentImports.filter(row=>row.kind==='flex'&&row.status==='review'&&
    row.userId===req.user.id&&ids.has(row.accountId)).map(row=>({id:row.id,accountId:row.accountId,date:row.flex.date,start:row.flex.start}));
   pending.sort((a,b)=>a.date.localeCompare(b.date)||a.start.localeCompare(b.start));
   res.json({connections:load().filter(c=>c.userId===req.user.id&&ids.has(c.accountId)).map(status),pending});
  }catch{res.status(400).json({error:'IBKR connection settings could not be read.'});}
 });
 app.post('/api/ibkr/connections/:accountId',requireAuth,(req,res)=>{try{const a=editable(req,req.params.accountId),queryId=String(req.body.queryId||'').trim(),rows=load(),old=rows.find(c=>c.accountId===a.id),token=String(req.body.token||'').trim()||(old?.userId===req.user.id?old.token:undefined);if(!/^\d{1,20}$/.test(queryId)||!/^\d{8,100}$/.test(token||''))throw Error('Enter a numeric Flex Query ID and Flex Web Service token.');const c={...old,accountId:a.id,userId:req.user.id,queryId,token,enabled:req.body.enabled!==false,lastError:null};if(old&&(old.token!==token||old.queryId!==queryId)){c.lastSuccessDay=null;c.lastAttemptAt=null;}if(old)Object.assign(old,c);else rows.push(c);save(rows);res.setHeader('Cache-Control','no-store');res.json({connection:status(c)});}catch(e){res.status(400).json({error:e.message});}});
 app.post('/api/ibkr/connections/:accountId/sync',requireAuth,async(req,res)=>{try{editable(req,req.params.accountId);res.json({result:await sync(req.params.accountId,{userId:req.user.id})});}catch(e){res.status(400).json({error:e.message});}});
 app.delete('/api/ibkr/connections/:accountId',requireAuth,(req,res)=>{try{editable(req,req.params.accountId);save(load().filter(c=>c.accountId!==req.params.accountId));res.json({disconnected:true});}catch(e){res.status(400).json({error:e.message});}});
 function issues(viewer,accounts) {
  const owned=accounts.filter(account=>owns(account,viewer)&&account.type==='investment'&&account.brokerAccountId&&/IBKR/i.test(account.name+' '+account.institution));
  if(!owned.length)return [];
  try {
   const failures=new Map(load().filter(c=>c.userId===viewer.id&&c.lastError).map(c=>[c.accountId,c.lastError]));
   return owned.filter(account=>failures.has(account.id))
    .map(account=>({id:account.id,name:account.name,detail:failures.get(account.id)}));
  } catch {
   return owned.map(account=>({id:account.id,name:account.name,detail:'Pulse could not read the IBKR connection settings.'}));
  }
 }
 const tick=async()=>{if(busy)return;let connections;try{connections=load();}catch{return;}for(const c of connections)if(model.due(c))try{await sync(c.accountId,{scheduled:true});}catch{/* The status endpoint exposes the error; tokens never enter logs. */}};
 scheduleProviderJob(tick, { intervalMs: 60000, startupMs: 10000, notBefore: schedulerNotBefore });
 return {tick,sync,issues};
};
