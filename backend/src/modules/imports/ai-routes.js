'use strict';
const fs=require('node:fs'),path=require('node:path');
const {unknownRows,suggestCleanup,extractScreenshot}=require('./ai');const {prepareCsv,propose}=require('../transactions/workflow');
module.exports=(app,{requireAuth,getDb,saveDb,id,directory})=>{
 const stageFor=req=>{const s=getDb().transactionImports.find(s=>s.id===req.params.id&&s.userId===req.user.id);if(!s||s.status!=='staged')throw Error('Staged import not found.');return s;};
 app.get('/api/import-ai/status',requireAuth,(_req,res)=>res.json({configured:!!process.env.OPENAI_API_KEY,model:process.env.OPENAI_MODEL||'gpt-4.1-mini',maxRows:50}));
 app.post('/api/transaction-imports/:id/ai-cleanup',requireAuth,async(req,res)=>{try{if(req.body.consent!==true)throw Error('Confirm sending unknown rows to OpenAI.');const s=stageFor(req);if(s.cleanupBatch)throw Error('Finish the current ChatGPT batch before starting connected AI.');const reviewedIds=unknownRows(s,{webLookup:req.body.webLookup===true}).map(r=>r.id),revision=JSON.stringify(s.rows),result=await suggestCleanup(getDb(),s,{webLookup:req.body.webLookup===true});const current=stageFor(req);if(JSON.stringify(current.rows)!==revision)throw Error('This draft changed during the AI review. Run cleanup again.');propose(current,result.proposals);for(const row of current.rows)if(reviewedIds.includes(row.id))row.cleanupReviewed=true;current.aiReview={sources:result.sources||[],webLookup:req.body.webLookup===true,sent:result.sent,at:new Date().toISOString(),model:process.env.OPENAI_MODEL||'gpt-4.1-mini'};saveDb();res.json({stage:current,sent:result.sent});}catch(e){res.status(400).json({error:e.message});}});
 app.post('/api/transaction-imports/:id/verify',requireAuth,(req,res)=>{try{const s=stageFor(req);if(req.body.verified!==true||s.format!=='screenshot')throw Error('Confirm screenshot dates and amounts.');s.imageVerified=true;s.imageVerifiedAt=new Date().toISOString();s.imageVerifiedBy=req.user.id;saveDb();res.json({stage:s});}catch(e){res.status(400).json({error:e.message});}});
 app.post('/api/screenshot-imports',requireAuth,async(req,res)=>{
  try {
   if(req.body.consent!==true)throw Error('Confirm sending the screenshot to OpenAI.');
   if(!process.env.OPENAI_API_KEY)throw Error('Set OPENAI_API_KEY on the server to extract screenshots, or use CSV/manual entry.');
   const match=String(req.body.image||'').match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
   if(!match||match[2].length>7100000)throw Error('Choose a PNG, JPEG or WebP image up to 5 MB.');
   const bytes=Buffer.from(match[2],'base64');
   if(bytes.length>5*1024*1024)throw Error('Choose an image up to 5 MB.');
   const png=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
   const jpg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
   const webp=bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP';
   if(!(match[1]==='image/png'&&png||match[1]==='image/jpeg'&&jpg||match[1]==='image/webp'&&webp))throw Error('The file is not a supported image.');
   const scope=String(req.query.importOwner||req.query.scopeOwner||'');
   const visible=()=>require('../../app/owner-scope').scopedDb(getDb(),scope==='__everyone__'?'':scope);
   const account=visible().accounts.find(a=>a.name===req.body.account);
   if(!account)throw Error('Choose an existing account in this owner view.');
   const owner=req.body.owner||account.owners?.[0]||account.person||'';
   if(req.body.owner&&!getDb().users.some(u=>u.name===req.body.owner))throw Error('Choose an existing owner.');
   const rows=await extractScreenshot(req.body.image);
   const cell=value=>'"'+String(value??'').replace(/"/g,'""')+'"';
   const {isCardPaymentDebit}=require('../movements/payment-names');
   const csv=[['Date','Merchant','Amount','Account','Owner','Category','Original Statement'],...rows.map(row=>[
    row.date,row.merchant,row.amount,account.name,req.body.owner||(account.owners?.length>1?'':owner),
    isCardPaymentDebit(row.originalStatement||row.merchant,row.amount)?'Credit Card Payment':row.category||'Uncategorized',row.originalStatement,
   ])].map(row=>row.map(cell).join(',')).join('\n');
   const db=getDb(), current=visible();
   if(!current.accounts.some(a=>a.id===account.id&&a.name===account.name))throw Error('The selected account changed. Review the screenshot again.');
   const stage=prepareCsv(db,csv,req.body.filename||'screenshot',{visibleTransactions:current.transactions});
   require('./owner').assertAccounts(db,stage.rows,scope);
   const matching=require('./reconcile');
   const hash=require('node:crypto').createHash('sha256').update(bytes).digest('hex');
   const input=matching.bankInput(db,{...stage,filename:`screenshot:${hash}`});
   matching.annotate(db,stage,{...input,provider:'screenshot'},current.transactions);
   stage.userId=req.user.id;
   stage.importOwner=scope||null;
   stage.format='screenshot';
   stage.imageVerified=false;
   stage.rows.forEach((row,index)=>{
    row.confidence=rows[index].confidence;
    row.directionText=rows[index].directionText;
    if(rows[index].amount===null)row.error='Confirm the signed amount from the source image.';
    if(!Number.isFinite(row.confidence)||row.confidence<.8)row.include=false;
   });
   const name=id(), folder=path.join(directory,'imports');
   fs.mkdirSync(folder,{recursive:true,mode:0o700});
   fs.writeFileSync(path.join(folder,name),bytes,{flag:'wx',mode:0o600});
   stage.sourceImage={file:name,mime:match[1],size:bytes.length};
   db.transactionImports.push(stage);
   saveDb();
   res.json({stage});
  }catch(e){res.status(400).json({error:e.message});}
 });
 app.get('/api/transaction-imports/:id/source-image',requireAuth,(req,res)=>{const s=getDb().transactionImports.find(s=>s.id===req.params.id&&s.userId===req.user.id);if(!s?.sourceImage)return res.status(404).json({error:'Image not found.'});res.type(s.sourceImage.mime).sendFile(path.resolve(directory,'imports',s.sourceImage.file));});
};
