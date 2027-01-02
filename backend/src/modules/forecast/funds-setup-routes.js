'use strict';
const setupModel=require('./funds-setup');
const {cashBufferStatus}=require('./buffer-status');
const {possiblePayer}=require('./funding-coverage');
module.exports=(app,{requireAuth,getDb,readDb,saveDb,id})=>{
 const find=req=>(getDb().fundsSetups||[]).find(s=>s.userId===req.user.id&&s.scope===String(req.query.scopeOwner||''));
 app.get('/api/funds-setup',requireAuth,(req,res)=>res.json({setup:find(req)||null}));
 app.get('/api/funds-card-status',requireAuth,(req,res)=>{
  const {accountId,date}=req.query,view=readDb(req);
  if(!require('../payroll/payroll').validDate(date)||!view.accounts.some(a=>a.id===accountId&&a.type==='checking'))return res.status(400).json({error:'Choose a chequing account and forecast date.'});
  const cards=view.accounts.filter(a=>a.type==='credit'&&!a.archived&&a.payFromAccountId===accountId);
  res.json({items:cards.map(card=>({id:card.id,cycle:require('../bills/card-statement').estimate(getDb(),card,date)}))});
 });
 app.get('/api/funds-payroll-estimate',requireAuth,(req,res)=>{
  const db=getDb(),owner=String(req.query.owner||req.user.name),date=String(req.query.date||'');
  if(!db.users.some(u=>u.name===owner))return res.status(400).json({error:'Choose a profile.'});
  if(!require('../payroll/payroll').validDate(date))return res.status(400).json({error:'Choose a valid date.'});
  const accountId=String(req.query.accountId||'');
  const fundingAccount=accountId?readDb(req).accounts.find(a=>a.id===accountId&&a.type==='checking'&&!a.archived):undefined;
  if(accountId&&!fundingAccount)return res.status(400).json({error:'Choose a chequing account in this owner view.'});
  const end=new Date(date+'T12:00:00Z');end.setUTCDate(end.getUTCDate()+180);
  res.json(require('../payroll/payroll-forecast').predict(db,owner,String(req.query.employer||''),date,end.toISOString().slice(0,10),{fundingAccount}));
 });
 app.put('/api/funds-setup',requireAuth,(req,res)=>{try{const value=setupModel.validate({skippedOccurrences:find(req)?.skippedOccurrences,...req.body},readDb(req)),db=getDb();db.fundsSetups||=[];let record=find(req);if(!record){record={id:id(),userId:req.user.id,scope:String(req.query.scopeOwner||'')};db.fundsSetups.push(record);}Object.assign(record,value,{updatedAt:new Date().toISOString()});require('../bills/funds-bills-migration')(db,id);saveDb();res.json({setup:record});}catch(error){res.status(400).json({error:error.message});}});
 app.put('/api/funds-setup/payroll-occurrence',requireAuth,(req,res)=>{
  try{
   const {date,skip}=req.body||{},record=find(req);
   if(!record||typeof skip!=='boolean'||!require('../payroll/payroll').validDate(date))throw Error('Choose a paycheque from the saved forecast.');
   const view=readDb(req);
   if(!view.accounts.some(a=>a.id===record.accountId&&a.type==='checking'&&!a.archived))throw Error('The saved chequing account is not in this owner view.');
   const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto'}).format(new Date());
   const {payrollOccurrences}=setupModel.prepare(getDb(),{...record,days:365},today,req.user.name);
   const occurrence=payrollOccurrences.find(row=>row.date===date);
   if(!occurrence||occurrence.status==='recorded')throw Error('Choose an outstanding expected paycheque.');
   const skipped=new Set(record.skippedOccurrences||[]);
   if(skip)skipped.add('payroll:'+date);else skipped.delete('payroll:'+date);
   if(skipped.size>120)throw Error('Restore an older exception before adding another.');
   record.skippedOccurrences=[...skipped];record.updatedAt=new Date().toISOString();
   saveDb();res.json({setup:record});
  }catch(error){res.status(400).json({error:error.message});}
 });
 app.post('/api/funds-setup/check',requireAuth,(req,res)=>{try{const setup=find(req);if(!setup)throw Error('Save your cash-flow setup first.');const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto'}).format(new Date());const date=req.body.forecastFromToday===true?today:req.body.date;const purchaseDate=req.body.purchaseDate??req.body.date??date;if(!require('../payroll/payroll').validDate(date)||!require('../payroll/payroll').validDate(purchaseDate))throw Error('Enter a valid purchase date.');const view=readDb(req);if(!view.accounts.some(a=>a.id===setup.accountId&&a.type==='checking'&&!a.archived))throw Error('The saved chequing account is not in this owner view. Update your setup.');const days=req.body.days===undefined?setup.days:Number(req.body.days);if(!Number.isInteger(days)||days<7||days>365)throw Error('Choose a forecast length from 7 to 365 days.');const db=getDb(),prepared=setupModel.prepare(db,{...setup,days},date,req.user.name),input={...prepared.input,estimateAsOf:today,purchaseDate,amount:req.body.amount,priceIncludesTax:req.body.priceIncludesTax!==false,taxRate:req.body.taxRate||0,purchaseName:req.body.purchaseName||'Proposed purchase'};if(req.body.purchases!==undefined){
 if(!Array.isArray(req.body.purchases)||req.body.purchases.length>20)throw Error('Enter up to 20 additional purchases.');
 input.purchases=req.body.purchases.map(row=>{
  const payment=view.accounts.find(a=>a.id===row?.purchaseAccountId&&!a.archived);
  if(!payment||(payment.id!==setup.accountId&&(payment.type!=='credit'||payment.payFromAccountId!==setup.accountId)))throw Error('Choose a payment account for each purchase.');
  return {amount:row.amount,date:row.date,accountId:payment.id,cardId:payment.type==='credit'?payment.id:''};
 });
 }if(req.body.purchaseAccountId!==undefined){
 const payment=view.accounts.find(a=>a.id===req.body.purchaseAccountId&&!a.archived);
 if(!payment||(payment.id!==setup.accountId&&(payment.type!=='credit'||payment.payFromAccountId!==setup.accountId)))throw Error('Choose your forecast chequing account or a card it pays.');
 input.purchaseAccountId=payment.id;
 input.dailyCardId=setup.payWith==='credit'?setup.cardId:'';
 input.payWith=payment.type==='credit'?'credit':'checking';
 input.cardId=payment.type==='credit'?payment.id:'';
 }const result=require('./cash-plan').project(db,prepared.account,input);const unassigned=view.accounts.filter(a=>a.type==='credit'&&!a.archived&&Number(a.balance)>0&&!a.payFromAccountId&&possiblePayer(db,prepared.account,a));for(const a of unassigned)result.unscheduledCards.push({id:a.id,name:a.name,reason:'Choose the account that pays this card.'});if(unassigned.length||result.unassignedBills){result.complete=false;result.canAfford=null;}const dataWarnings=[...prepared.warnings];if(prepared.warnings.length){result.complete=false;result.canAfford=null;}if(prepared.payrollPrediction?.warning)dataWarnings.push(prepared.payrollPrediction.warning);if(setup.incomeSource==='payroll'&&!prepared.payrollPrediction?.amount){result.complete=false;result.canAfford=null;}if(!prepared.account.balanceAsOf){dataWarnings.push('Chequing balance has no observation date. Set its balance date in Accounts before relying on this check.');result.complete=false;result.canAfford=null;}result.purchaseImpacts=result.purchaseImpacts.map(impact=>{
 const account=view.accounts.find(a=>a.id===impact.accountId);
 return {...impact,account:account?.name||impact.account,accountType:account?.type||(impact.account?'credit':'checking')};
 });res.json({...result,bufferStatus:cashBufferStatus(result),purchaseDate,dataWarnings,balanceDate:prepared.account.balanceAsOf||'',confirmedForecasts:prepared.confirmed,payrollPrediction:prepared.payrollPrediction,payrollOccurrences:prepared.payrollOccurrences,setupSavedAt:setup.updatedAt});}catch(error){res.status(400).json({error:error.message});}});
};
