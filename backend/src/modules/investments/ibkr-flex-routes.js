'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),model=require('./ibkr-flex');
const { scheduleProviderJob } = require('../../infrastructure/provider-schedule');
module.exports=(app,{requireAuth,getDb,readDb,saveDb,directory,backupDb=async()=>{},schedulerNotBefore=0})=>{
 const file=path.join(directory,'ibkr-flex.json');let busy=false;
 const load=()=>{if(!fs.existsSync(file))return [];const data=JSON.parse(fs.readFileSync(file,'utf8'));if(!Array.isArray(data))throw Error('IBKR connection settings could not be read.');return data;};
 const save=rows=>{fs.mkdirSync(directory,{recursive:true,mode:0o700});const temp=file+'.'+crypto.randomUUID()+'.tmp';fs.writeFileSync(temp,JSON.stringify(rows),{flag:'wx',mode:0o600});fs.renameSync(temp,file);fs.chmodSync(file,0o600);};
 const status=c=>c?{accountId:c.accountId,queryId:c.queryId,enabled:c.enabled,tokenSaved:!!c.token,lastSuccessAt:c.lastSuccessAt||null,lastReportDate:c.lastReportDate||null,lastAttemptAt:c.lastAttemptAt||null,sourceAvailable:!!c.lastReportDigest,lastError:c.lastError||null,schedule:'Daily at 2 a.m. · America/Toronto'}:null;
 const archivePath=(accountId,digest)=>path.join(directory,'investment-documents','ibkr-'+encodeURIComponent(accountId)+'-'+digest+'.xml');
 const visible=(req,accountId)=>readDb(req).accounts.find(a=>a.id===accountId&&a.type==='investment'&&a.brokerAccountId&&(/IBKR/i.test(a.institution||'')||/IBKR/i.test(a.name)));
 const editable=(req,accountId)=>{const a=visible(req,accountId);if(!a)throw Error('Choose a linked IBKR account in this owner view.');if(a.person!==req.user.name&&!a.owners?.includes(req.user.name))throw Error('Switch to the account owner’s profile to manage this IBKR connection.');return a;};
 const update=(accountId,patch)=>{const rows=load(),c=rows.find(c=>c.accountId===accountId);if(c){Object.assign(c,patch);save(rows);}};
 async function sync(accountId,{scheduled=false}={}){
  if(busy)throw Error('An IBKR sync is already running. Please wait.');
  const c=load().find(c=>c.accountId===accountId);
  if(!c?.token)throw Error('Add your Flex token and Query ID first.');
  const stillAuthorized=()=>{
   const current=load().find(connection=>connection.accountId===accountId);
   return current?.token===c.token&&current.queryId===c.queryId&&current.userId===c.userId&&(!scheduled||current.enabled);
  };
  const linkedAccount=()=>{
   const db=getDb(),account=db.accounts.find(row=>row.id===accountId),user=db.users.find(row=>row.id===c.userId);
   if(!user||!account||(account.person!==user.name&&!account.owners?.includes(user.name)))throw Error('The IBKR connection needs authorization from the current account owner.');
   return account;
  };
  busy=true;
  try{
   update(accountId,{lastAttemptAt:new Date().toISOString(),lastError:null});
   const account=linkedAccount();
   const text=await model.report(c);
   const report=model.parse(text,account.brokerAccountId);
   await backupDb();
   if(!stillAuthorized())throw Error('Connection settings changed during the sync. Review the connection and try again.');
   linkedAccount();
   const digest=crypto.createHash('sha256').update(text).digest('hex');
   const result=model.apply(getDb(),accountId,report,{beforeCommit(){
    const source=archivePath(accountId,digest);
    const temp=source+'.'+crypto.randomUUID()+'.tmp';
    try{
     fs.mkdirSync(path.dirname(source),{recursive:true,mode:0o700});
     fs.writeFileSync(temp,text,{flag:'wx',mode:0o600});
     fs.renameSync(temp,source);
    }catch{
     try{fs.rmSync(temp,{force:true});}catch{}
     throw Error('Pulse could not archive the original Flex report. Check server storage and sync again.');
    }
   }});
   saveDb();
   update(accountId,{lastSuccessAt:new Date().toISOString(),lastSuccessDay:model.localTime().day,lastReportDate:result.date,lastReportDigest:digest,lastError:null});
   return result;
  }catch(e){
   const message=String(e.message||'IBKR sync failed.').split(c.token).join('[redacted]').slice(0,300);
   if(stillAuthorized())update(accountId,{lastError:message});
   throw Error(message);
  }finally{busy=false;}
 }
 app.get('/api/ibkr/connections',requireAuth,(req,res)=>{res.setHeader('Cache-Control','no-store');try{const ids=new Set(readDb(req).accounts.map(a=>a.id));res.json({connections:load().filter(c=>ids.has(c.accountId)).map(status)});}catch{res.status(400).json({error:'IBKR connection settings could not be read.'});}});
 app.post('/api/ibkr/connections/:accountId',requireAuth,(req,res)=>{try{const a=editable(req,req.params.accountId),queryId=String(req.body.queryId||'').trim(),rows=load(),old=rows.find(c=>c.accountId===a.id),token=String(req.body.token||'').trim()||old?.token;if(!/^\d{1,20}$/.test(queryId)||!/^\d{8,100}$/.test(token||''))throw Error('Enter a numeric Flex Query ID and Flex Web Service token.');const c={...old,accountId:a.id,userId:req.user.id,queryId,token,enabled:req.body.enabled!==false,lastError:null};if(old&&(old.token!==token||old.queryId!==queryId)){c.lastSuccessDay=null;c.lastAttemptAt=null;}if(old)Object.assign(old,c);else rows.push(c);save(rows);res.setHeader('Cache-Control','no-store');res.json({connection:status(c)});}catch(e){res.status(400).json({error:e.message});}});
 app.post('/api/ibkr/connections/:accountId/sync',requireAuth,async(req,res)=>{try{editable(req,req.params.accountId);res.json({result:await sync(req.params.accountId)});}catch(e){res.status(400).json({error:e.message});}});
 app.delete('/api/ibkr/connections/:accountId',requireAuth,(req,res)=>{try{editable(req,req.params.accountId);if(busy)throw Error('Wait until the current IBKR sync finishes.');save(load().filter(c=>c.accountId!==req.params.accountId));res.json({disconnected:true});}catch(e){res.status(400).json({error:e.message});}});
 const tick=async()=>{if(busy)return;let connections;try{connections=load();}catch{return;}for(const c of connections)if(model.due(c))try{await sync(c.accountId,{scheduled:true});}catch{/* The status endpoint exposes the error; tokens never enter logs. */}};
 scheduleProviderJob(tick, { intervalMs: 60000, startupMs: 10000, notBefore: schedulerNotBefore });
 return {tick,sync};
};
