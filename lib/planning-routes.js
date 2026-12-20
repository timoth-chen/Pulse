'use strict';
const {budgetMonth,coverage,validMonth}=require('./planning');
module.exports=(app,{requireAuth,getDb,readDb,saveDb,id})=>{
 const route=(method,url,fn)=>app[method](url,requireAuth,(req,res)=>{try{fn(req,res);}catch(e){res.status(400).json({error:e.message});}});
 route('get','/api/data-coverage',(req,res)=>res.json(coverage(readDb(req))));
 route('get','/api/budget-plan',(req,res)=>res.json(budgetMonth(readDb(req),req.query.month||new Date().toISOString().slice(0,7))));
 route('put','/api/budgets/:id/month',(req,res)=>{const b=getDb().budgets.find(b=>b.id===req.params.id),{month,amount}=req.body;if(!b||!validMonth(month)||!Number.isFinite(Number(amount))||Number(amount)<0)throw Error('Choose a budget, month and nonnegative amount.');b.overrides={...b.overrides,[month]:Math.round(Number(amount)*100)/100};saveDb();res.json({budget:b});});
 route('get','/api/transaction-events/:id',(req,res)=>{const tx=readDb(req).transactions.find(t=>t.id===req.params.id);if(!tx||tx.scopePartial)throw Error('Choose the full transaction to view its history.');res.json({events:getDb().transactionEvents.filter(e=>e.transactionId===tx.id)});});
 route('get','/api/saved-views',(req,res)=>res.json({views:getDb().savedViews.filter(v=>v.userId===req.user.id)}));
 route('post','/api/saved-views',(req,res)=>{if(typeof req.body.name!=='string'||!req.body.name.trim())throw Error('Name this view.');const allowed=['q','merchant','category','person','account','minAmount','maxAmount','sort','from','to','review','status','facets','chartFrom','chartTo'];const filters={};for(const [k,v]of Object.entries(req.body.filters||{}))if(allowed.includes(k)&&typeof v==='string')filters[k]=v.slice(0,k==='facets'?20000:500);const view={id:id(),userId:req.user.id,name:req.body.name.trim().slice(0,80),filters};getDb().savedViews.push(view);saveDb();res.json({view});});
 route('delete','/api/saved-views/:id',(req,res)=>{getDb().savedViews=getDb().savedViews.filter(v=>v.id!==req.params.id||v.userId!==req.user.id);saveDb();res.json({ok:true});});
};
