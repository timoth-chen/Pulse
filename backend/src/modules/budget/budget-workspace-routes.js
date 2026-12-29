'use strict';
const model=require('./budget-workspace');
module.exports=(app,{requireAuth,getDb,readDb,saveDb,id})=>{const viewFor=req=>{readDb(req);return require('./budget-shares').view(getDb(),String(req.query.scopeOwner||''),require('../payroll/payroll').validDate(req.query.date)?req.query.date:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto'}).format(new Date()));},query=req=>({...model.workspace(viewFor(req),req.query.month,require('../payroll/payroll').validDate(req.query.date)?req.query.date:undefined),order:req.user.preferences?.budgetOrderByScope?.[String(req.query.scopeOwner||'')]||[],cardShares:require('./budget-card-shares').cardShares(getDb(),req.query.month,String(req.query.scopeOwner||'')),sharedBills:viewFor(req).bills.filter(b=>!['cancelled','paused'].includes(b.status)).map(b=>({id:b.id,name:b.name,category:b.category,amount:b.amount,shared:Object.keys(b.budgetShares||{}).length>0,shares:b.budgetShares||{},...model.billDetails(viewFor(req),b,req.query.month)}))});app.get('/api/budget-workspace',requireAuth,(req,res)=>{try{res.json(query(req));}catch(e){res.status(400).json({error:e.message});}});
 app.get('/api/budget-workspace/repayments/:id',requireAuth,(req,res)=>{
   const visible=readDb(req),bill=viewFor(req).bills.find(b=>b.id===req.params.id);
   if(!bill)return res.status(404).json({error:'Bill not available.'});
   const rows=visible.transactions.filter(t=>!t.pending&&!t.hidden&&!t.scopePartial).flatMap(t=>{
     const original=getDb().transactions.find(row=>row.id===t.id);
     return (original?.splits?.length?original.splits:[t]).flatMap((part,i)=>{
       if(part.category!==bill.category||!(part.amount>0))return [];
       const splitIndex=original?.splits?.length?i:null;
       const paidBy=bill.budgetRepayments?.find(r=>r.transactionId===t.id&&(r.splitIndex??null)===splitIndex);
       return [{id:t.id,splitIndex,date:t.date,merchant:t.displayName||t.merchant,amount:part.amount,person:part.person||t.person,paidBy:paidBy?.person||'',budgetMonth:paidBy?.month||''}];
     });
   }).sort((a,b)=>b.date.localeCompare(a.date));
   res.json({bill:{id:bill.id,name:bill.name},people:getDb().users.filter(u=>bill.budgetShares?.[u.name]>0).map(u=>u.name),rows});
 });
 app.post('/api/budget-workspace/repayment',requireAuth,(req,res)=>{try{
   const db=getDb(),visible=readDb(req),transaction=db.transactions.find(t=>t.id===req.body.transactionId&&visible.transactions.some(row=>row.id===t.id&&!row.scopePartial));
   const bill=db.bills.find(b=>b.id===req.body.billId&&visible.bills.some(row=>row.id===b.id)),person=String(req.body.person||''),splitIndex=req.body.splitIndex??null,month=req.body.month||'';
   if(month&&!model.validMonth(month))throw Error('Choose a valid bill month.');
   const part=transaction?.splits?.length?(Number.isInteger(splitIndex)?transaction.splits[splitIndex]:null):(splitIndex===null?transaction:null);
   if(!part||!(part.amount>0)||transaction.pending||transaction.hidden||transaction.repaymentOriginal||!bill||bill.category!==part.category||!Object.keys(bill.budgetShares||{}).length)throw Error('Choose an incoming transaction or split and its shared bill.');
   const {ownerMatches,recordOwner}=require('../../app/owner-scope');
   const receiver=recordOwner({...transaction,...part},db);
   if(person&&(!receiver||!db.users.some(u=>u.name===person)||!(bill.budgetShares[person]>0)||ownerMatches(receiver,person)))throw Error('Choose the household member who sent the contribution.');
   for(const b of db.bills)if(b.budgetRepayments)b.budgetRepayments=b.budgetRepayments.filter(r=>r.transactionId!==transaction.id||(r.splitIndex??null)!==splitIndex);
   if(person)(bill.budgetRepayments||=[]).push({transactionId:transaction.id,person,...(month?{month}:{}),...(splitIndex===null?{}:{splitIndex,amount:part.amount})});
   saveDb();res.json({ok:true});
 }catch(e){res.status(400).json({error:e.message});}});
 app.get('/api/budget-workspace/history',requireAuth,(req,res)=>{try{if(!/^\d{4}$/.test(req.query.year||''))throw Error('Choose a year.');const db=viewFor(req);res.json({months:Array.from({length:12},(_,i)=>{const month=req.query.year+'-'+String(i+1).padStart(2,'0');return {month,...model.workspace(db,month).totals,transactions:db.transactions.filter(t=>t.date.startsWith(month)).length};})});}catch(e){res.status(400).json({error:e.message});}});
 app.put('/api/budget-workspace/shared-bills/:id/shares',requireAuth,(req,res)=>{
   const db=getDb();
   const bill=db.bills.find(row=>row.id===req.params.id);
   if(!bill||!viewFor(req).bills.some(row=>row.id===bill.id)||['cancelled','paused'].includes(bill.status))
     return res.status(404).json({error:'Bill not available in this Budget view.'});
   const {budgetShares,previous}=req.body;
   const saved=bill.budgetShares||{};
   if(!previous||typeof previous!=='object'||Array.isArray(previous)||
      Object.keys(previous).length!==Object.keys(saved).length||
      Object.entries(saved).some(([person,share])=>!Object.hasOwn(previous,person)||previous[person]!==share))
     return res.status(409).json({error:'The allocation changed. Reopen the Budget row before saving.'});
   try{
     if(!budgetShares||typeof budgetShares!=='object'||Array.isArray(budgetShares)||!Object.keys(budgetShares).length)
       throw Error('Enter Budget shares that total 100%.');
     require('./budget-shares').validate(db,{budgetShares});
     bill.budgetShares=budgetShares;
     saveDb();
     res.json({budgetShares});
   }catch(error){
     bill.budgetShares=saved;
     res.status(400).json({error:error.message});
   }
 });
 app.get('/api/budget-workspace/shared-bills/:id',requireAuth,(req,res)=>{const bill=viewFor(req).bills.find(b=>b.id===req.params.id);if(!bill)return res.status(404).json({error:'Bill not available in this budget view.'});res.json({bill});});
 app.put('/api/budget-workspace/order',requireAuth,(req,res)=>{try{const scope=String(req.query.scopeOwner||''),order=req.body.order;if(scope&&!getDb().users.some(u=>u.name===scope)&&!['__joint__','__unassigned__'].includes(scope))throw Error('Choose a valid owner view.');if(!Array.isArray(order)||order.length>400||new Set(order).size!==order.length||order.some(k=>typeof k!=='string'||k.length>500))throw Error('Choose a valid group order.');req.user.preferences={...req.user.preferences,budgetOrderByScope:{...req.user.preferences?.budgetOrderByScope,[scope]:order}};saveDb();res.json({order});}catch(e){res.status(400).json({error:e.message});}});
 app.get('/api/budget-workspace/transactions',requireAuth,(req,res)=>{
   try {res.json(model.ledger(viewFor(req), req.query, req.query.date));}
   catch(error){res.status(400).json({error:error.message});}
 });
 app.post('/api/budget-workspace/allocate',requireAuth,(req,res)=>{const db=getDb(),before=structuredClone(db.budgets);try{const row=model.upsert(db,req.body,id);saveDb();res.json({row});}catch(e){db.budgets=before;res.status(400).json({error:e.message});}});
 app.post('/api/budget-workspace/allocate-inline',requireAuth,(req,res)=>{
   readDb(req);const db=getDb(),before=structuredClone(db.budgets);
   try{
     const {allocations}=req.body;
     if(!Array.isArray(allocations)||!allocations.length||allocations.length>20)throw Error('Choose planned amounts to save.');
     const rows=allocations.map(entry=>model.upsert(db,entry,id));
     saveDb();res.json({rows});
   }catch(e){db.budgets=before;res.status(400).json({error:e.message});}
 });
 app.post('/api/budget-workspace/remove',requireAuth,(req,res)=>{try{if(!model.validMonth(req.body.month)||req.body.confirm!==true)throw Error('Confirm the month to remove this allocation from.');const ids=req.body.ids;if(!Array.isArray(ids)||ids.some(id=>!readDb(req).budgets.some(b=>b.id===id)))throw Error('Choose visible allocations.');for(const b of getDb().budgets)if(ids.includes(b.id))b.endMonth=model.next(req.body.month,-1);saveDb();res.json({ok:true});}catch(e){res.status(400).json({error:e.message});}});
 app.get('/api/budget-workspace/sources',requireAuth,(req,res)=>{try{const month=req.query.month;if(!model.validMonth(month))throw Error('Choose a valid month.');const view=viewFor(req),today=require('../payroll/payroll').validDate(req.query.date)?req.query.date:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto'}).format(new Date()),items=require('./budget-bill-estimate').estimatePlans(view,month,today,true).map(r=>({category:r.category,targetType:'category',budgetType:'expense',person:r.person,amount:r.monthlyLimit,group:r.group,source:'bills',reasons:r.reasons}));for(const p of require('../payroll/payroll-forecast').monthlyPlans(view,month,today)){if(req.query.employer&&p.employer!==req.query.employer)continue;let row=items.find(r=>r.budgetType==='income'&&r.person===p.person);if(!row){row={category:'Paychecks',targetType:'category',budgetType:'income',person:p.person,amount:0,group:'Flexible',source:'payroll',reasons:[]};items.push(row);}row.amount=Math.round((row.amount+p.amount)*100)/100;row.reasons.push(p.employer+' · '+p.paydays.length+' scheduled paydays');}res.json({month,items,payrollWarning:'',employer:req.query.employer||'',employers:[...new Set((view.payrollRecords||[]).map(r=>r.employer))]});}catch(e){res.status(400).json({error:e.message});}});
 app.post('/api/budget-workspace/sources',requireAuth,(req,res)=>{const db=getDb(),before=structuredClone(db.budgets);try{if(!Array.isArray(req.body.items)||req.body.items.length>300)throw Error('Review the source allocations.');for(const item of req.body.items)model.upsert(db,{...item,month:req.body.month,apply:'month'},id);saveDb();res.json({ok:true});}catch(e){db.budgets=before;res.status(400).json({error:e.message});}});
};
