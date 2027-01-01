'use strict';
const {validDate}=require('../payroll/payroll');
const {ownerMatches,recordOwners}=require('../../app/owner-scope');
const {recurring}=require('../forecast/dates');
const {cashTypes,canSeeTransfer,visible,linkedObligation,availableObligations,transferEntries}=require('./scheduled-transfers');
const localDay=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto'});

function install(app,{requireAuth,getDb,readDb,saveDb,id}){
 const route='/api/cash-calendar';
 app.get(route,requireAuth,(req,res)=>{
  const {month,today}=req.query,owner=String(req.query.scopeOwner||'');
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month||'')||!validDate(today))return res.status(400).json({error:'Choose a valid month and date.'});
  const from=month+'-01',end=new Date(from+'T12:00:00Z');end.setUTCMonth(end.getUTCMonth()+1,0);
  const to=end.toISOString().slice(0,10),start=today>from?today:from,db=getDb(),view=readDb(req);
  const accounts=db.accounts.filter(a=>!a.archived&&(cashTypes.includes(a.type)||a.type==='credit'&&a.person===req.user.name)).map(a=>({id:a.id,name:a.name,type:a.type,owners:recordOwners(a,db)}));
  const entries=transferEntries(db,view,from,to,owner,req.user.name,today,{includeUndated:true}).filter(item=>!item.cancelled);
  const events=entries.filter(item=>item.date);
  const undatedEntries=entries.filter(item=>!item.date&&!item.paid);
  const confirmedUndated=entries.filter(item=>!item.date&&item.paid&&(item.ownerConfirmedAsOf||item.recorded));
  const unscheduledBills=require('./schedule').unscheduledBills(view,today).map(bill=>({
    billId:bill.id,label:bill.name,kind:'Bill',date:'',frequency:bill.frequency,category:bill.category,
    direction:bill.direction==='incoming'?'in':'out',person:bill.person,estimated:bill.kind==='variable',
    paymentAccount:view.accounts.find(a=>a.id===bill.payFromAccountId)?.name,
    ...require('./cost').amounts(bill)
  }));
  {
   const asOf=today>to?to:today;
   const days=1+Math.round((Date.parse(to)-Date.parse(asOf))/86400000);
   const agenda=require('./schedule').agenda(view,asOf,days);
   const occurrenceKey=row=>`${row.billId}:${row.dueDate}`;
   const {priority}=require('./priority');
   const recorded=agenda.paid.map(row=>{
    const item={...row,type:'paid',manualConfirmation:!row.transactionId};
    return {...item,priority:priority(item,asOf)};
   });
   const inMonth=new Set(recorded.filter(row=>row.date>=from&&row.date<=to).map(occurrenceKey));
   const bills=[...agenda.prioritized.filter(row=>!row.manualConfirmation||!inMonth.has(occurrenceKey(row))),...recorded];
   const seen=new Set(),cardIdentity=require('../categories/categories').categoryInfo('Credit Card Payment',db.categories);
   for(const bill of bills){
    if(bill.date<from||bill.date>to)continue;
    const key=bill.type==='paid'?bill.id:`${bill.type}:${bill.id}:${bill.date}`;
    if(seen.has(key))continue;
    seen.add(key);
    const account=view.accounts.find(a=>a.id===bill.accountId);
    const card=bill.type==='bill'&&account?.type==='credit';
    const source=view.bills.find(row=>row.id===(bill.billId||bill.id));
    const cardPayment=bill.type==='credit-card'||bill.paymentType==='credit-card';
    events.push({
     key,date:bill.date,label:bill.name,amount:bill.amount,baseAmount:bill.baseAmount,processingFee:bill.processingFee,frequency:source?.frequency,
     direction:(bill.direction||source?.direction)==='incoming'?'in':card?'card':'out',
     kind:card?'Charge to card':cardPayment?'Card payment':bill.type==='loan'?'Loan payment':'Bill',
     paymentAccount:account?.name,paymentAccountId:bill.type==='credit-card'?bill.id:undefined,category:bill.category||source?.category||(cardPayment?cardIdentity.name:undefined),categoryIdentity:cardPayment?cardIdentity:undefined,estimated:!!bill.estimate,
     billId:source?.id,person:source?.person,paymentId:bill.type==='paid'&&!bill.ownerConfirmedAsOf?bill.id:undefined,dueDate:bill.dueDate||bill.date,transactionId:bill.transactionId,
     paid:bill.type==='paid',amountConfirmed:!!bill.amountConfirmed,settlementStatus:bill.settlementStatus,priority:bill.priority,
     ownerConfirmedAsOf:bill.ownerConfirmedAsOf,
     paymentMethod:bill.paymentMethod,providerDueDate:bill.providerDueDate,
     statementCloseDate:bill.statementCloseDate
    });
   }
   if(start<=to)for(const pay of require('../payroll/payroll-forecast').schedules(view,today,to,owner)){
    for(const date of pay.dates||[])if(date>=from)events.push({date,label:pay.employer+' · '+pay.owner,amount:pay.amount,direction:'in',kind:'Estimated pay',category:'Paychecks'});
   }
  }
  const contacts={from:new Set(),to:new Set()},purposes=new Map();
  const addPurpose=value=>{
   const name=String(value||'').trim(),key=name.toLowerCase();
   if(name&&name.length<=120&&!purposes.has(key))purposes.set(key,name);
  };
  for(const bill of view.bills||[])addPurpose(bill.name);
  for(const row of (db.scheduledTransfers||[]).filter(row=>visible(row,owner,req.user.name)))if(row.contact)contacts[row.fromPerson?'to':'from'].add(row.contact);
  for(const t of [...view.transactions].sort((a,b)=>b.date.localeCompare(a.date))){
   const name=String(t.displayName||t.merchant||'').trim();
   const generic=/^(e[- ]?transfer|interac|transfer|cash received|payment)(\s|$)/i.test(name);
   if(!t.hidden&&!t.isTransfer&&!generic)addPurpose(name);
   if(!t.pending&&!t.hidden&&name&&name.length<=120&&!generic&&
     /interac|e[- ]?transfer/i.test([t.originalStatement,t.originalName,t.notes,t.transactionType].join(' '))&&t.amount)contacts[t.amount>0?'from':'to'].add(name);
  }
  const unscheduled=[...new Map(undatedEntries.map(entry=>[entry.id,entry.transfer])).values()];
  const transfers=(db.scheduledTransfers||[]).filter(row=>events.some(event=>event.id===row.id));
  res.json({events,unscheduled,unscheduledBills,undatedEntries,confirmedUndated,transfers,obligations:availableObligations(db,owner,today),
   purposes:[...purposes.values()],accounts,people:db.users.map(user=>user.name),contacts:{from:[...contacts.from].slice(0,25),to:[...contacts.to].slice(0,25)},
   categories:require('../categories/categories').categoryCatalog(db).filter(c=>['expense','income'].includes(c.type))});
 });
 function saveTransfer(req,res){
  const db=getDb();
  const existing=req.params.id?db.scheduledTransfers.find(row=>row.id===req.params.id&&canSeeTransfer(row,req.user.name)):null;
  if(req.params.id&&!existing)return res.status(404).json({error:'This transfer is unavailable.'});
  const input={...existing,...req.body};
  const {date,fromPerson,toPerson,fromAccountId='',toAccountId='',frequency='once',endDate=null}=input;
  const startDate = date || frequency === 'once' ? null : input.startDate || null;
  const undatedMonthly = date === null && frequency === 'monthly';
  if (undatedMonthly && !validDate(startDate))
   return res.status(400).json({error:'Choose when the monthly arrangement begins.'});
  if(endDate&&(!validDate(endDate)||endDate<(date||startDate)||frequency==='once')){
   return res.status(400).json({error:'Choose an end date on or after the first payment date for a repeating transfer.'});
  }
  if(existing&&Object.keys(existing.ownerConfirmations||{}).length)
   return res.status(409).json({error:'Undo the owner confirmation before editing this transfer.'});
  if(existing?.cancelledOn)return res.status(409).json({error:'This transfer has already been cancelled.'});
  const matched = existing && db.transactions.some(tx=>tx.splits?.some(part=>part.settlement?.transferId===existing.id));
  const scheduling = existing && !existing.date && existing.frequency==='monthly' && validDate(req.body.date) &&
    req.body.date.slice(0,7)>localDay.format(new Date()).slice(0,7);
  if (matched && scheduling && Object.keys(req.body).some(key=>!['date','startDate','revision','endDate'].includes(key) &&
    req.body[key] !== existing[key]))
   return res.status(409).json({error:'Keep past linked payments unchanged when setting the next date.'});
  if(matched && !scheduling)
   return res.status(409).json({error:'Remove the linked settlement before editing this transfer.'});
  if(existing&&req.body.revision!==undefined&&req.body.revision!==(existing.revision||0))
   return res.status(409).json({error:'This transfer changed. Reopen it before saving.'});
  if(endDate&&existing?.paidDates?.some(paid=>paid>endDate)){
   return res.status(400).json({error:'The end date must include all recorded payments.'});
  }
  if(existing?.paidDates?.length&&(date!==existing.date||frequency!==existing.frequency)){
   return res.status(400).json({error:'Undo recorded payments before changing the transfer schedule.'});
  }
  const label=String(input.label||'').trim(),amount=Number(input.amount);
  const contact=String(input.contact||'').trim();
  const category=String(input.category||'').trim();
  const obligationId=String(input.obligationId||'');
  if(category&&category!==existing?.category&&!require('../categories/categories').categoryCatalog(db).some(c=>c.name===category&&['expense','income'].includes(c.type)))return res.status(400).json({error:'Choose an existing category.'});
  const external=!fromPerson||!toPerson;
  const validSide=(person,accountId)=>!person?external&&!accountId:db.users.some(u=>u.name===person)&&(!accountId||db.accounts.some(a=>a.id===accountId&&!a.archived&&cashTypes.includes(a.type)&&ownerMatches(recordOwners(a,db),person)));
  if(!label||label.length>120||(date!==null&&!validDate(date))||(date===null&&frequency!=='once'&&!undatedMonthly)||!Number.isFinite(amount)||amount<=0||amount>1e9||(!fromPerson&&!toPerson)||fromPerson===toPerson||(external&&(!contact||contact.length>120||(fromPerson||toPerson)!==req.user.name))||
   (fromAccountId&&fromAccountId===toAccountId)||!['once','weekly','biweekly','monthly','quarterly','yearly'].includes(frequency)||
   !validSide(fromPerson,fromAccountId)||!validSide(toPerson,toAccountId))return res.status(400).json({error:'Enter an amount and different payer and recipient. Payment accounts must belong to the person on that side.'});
  const row={...existing,id:existing?.id||id(),label,category,date,startDate,fromPerson,toPerson,contact:external?contact:'',fromAccountId,toAccountId,frequency,endDate:endDate||null,
   revision:(existing?.revision||0)+1,amount:Math.round(amount*100)/100,paidDates:existing?.paidDates||[],obligationId,
   note:String(input.note||'').trim().slice(0,500),tags:String(input.tags||'').trim().slice(0,300)};
  const charge = input.chargeAccountId && db.accounts.find(a => a.id === input.chargeAccountId && !a.archived &&
    a.person === fromPerson && a.type === 'credit');
  const rate = Number(input.processingFeePercent || 0);
  if (input.chargeAccountId && (!charge || external || fromAccountId || !Number.isFinite(rate) || rate < 0 || rate > 100))
    return res.status(400).json({error:'Choose a credit card belonging to the sender and a valid fee.'});
  if (charge) Object.assign(row,{chargeAccountId:charge.id,processingFeePercent:rate});
  else { delete row.chargeAccountId; delete row.processingFeePercent; }
  if (input.providerBillId) {
   const provider=db.bills.find(b=>b.id===input.providerBillId);
   if (!provider || external || provider.person !== toPerson || provider.category !== category ||
       !provider.budgetShares?.[fromPerson] || !provider.budgetShares?.[toPerson])
    return res.status(400).json({error:'Choose the matching shared provider bill.'});
   row.providerBillId=provider.id;
  } else delete row.providerBillId;
  if (input.expenseShare === true && !external && category && !obligationId && (fromPerson===req.user.name || existing?.expenseShare)) row.expenseShare = true;
  else delete row.expenseShare;
  const obligation=linkedObligation(db,row,localDay.format(new Date()));
  if(obligationId&&(external||frequency!=='once'||!obligation||
   (obligationId!==existing?.obligationId&&(!obligation.outstanding||row.amount>obligation.outstanding))||
   db.scheduledTransfers.some(item=>item.id!==row.id&&!item.cancelledOn&&item.obligationId===obligationId))){
   return res.status(400).json({error:'Choose an outstanding obligation between these people for a single transfer.'});
  }
  if(!row.amount)return res.status(400).json({error:'Enter at least one cent.'});
  if(existing && (existing.fromAccountId!==row.fromAccountId || existing.contact!==row.contact)){
   row.preferenceHistory=[...(existing.preferenceHistory||[]),{
     at:new Date().toISOString(),actor:req.user.name,revision:existing.revision||0,
     fromAccountId:existing.fromAccountId||'',contact:existing.contact||''
   }];
  }
  if (scheduling && existing.startDate.slice(0,7)<date.slice(0,7)) row.undatedHistory={startDate:existing.startDate,endDate:require('../forecast/dates').addDays(date.slice(0,7)+'-01',-1)};
  if(existing)Object.assign(existing,row);else db.scheduledTransfers.push(row);
  saveDb();res.json({item:row});
 }
 app.post(route+'/transfers',requireAuth,saveTransfer);
 app.put(route+'/transfers/:id',requireAuth,saveTransfer);
 app.post(route+'/transfers/:id/cancel',requireAuth,(req,res)=>{
  const db=getDb(),row=db.scheduledTransfers.find(item=>item.id===req.params.id&&canSeeTransfer(item,req.user.name));
  if(!row)return res.status(404).json({error:'This transfer is unavailable.'});
  if(db.transactions.some(tx=>tx.splits?.some(part=>part.settlement?.transferId===row.id)))
   return res.status(409).json({error:'Remove the linked settlement before cancelling this transfer.'});
  if(!row.cancelledOn){row.cancelledOn=localDay.format(new Date());saveDb();}
  res.json({item:row});
 });
 app.put(route+'/transfers/:id/occurrence',requireAuth,(req,res)=>{
  const db=getDb(),row=db.scheduledTransfers.find(item=>item.id===req.params.id),{date,paid}=req.body;
  if(row&&!row.date&&row.frequency==='once'&&!row.cancelledOn&&!row.obligationId&&canSeeTransfer(row,req.user.name)&&date===null&&typeof paid==='boolean'){
   const history=row.ownerConfirmations||={};
   if(paid){
    history.undated||={actor:req.user.name,asOf:localDay.format(new Date())};
   }else if(history.undated){
    (row.confirmationCorrections||=[]).push({previous:history.undated,contact:row.contact,amount:row.amount,
     actor:req.user.name,at:new Date().toISOString()});
    delete history.undated;
   }
   row.revision=(row.revision||0)+1;
   saveDb();return res.json({item:row});
  }
  if(!row?.date||row.cancelledOn||row.obligationId||!canSeeTransfer(row,req.user.name)||typeof paid!=='boolean'||!validDate(date)||(row.endDate&&date>row.endDate)||!recurring(row.date,row.frequency,date,date).length)return res.status(400).json({error:'Choose a valid unlinked transfer occurrence.'});
  const dates=new Set(row.paidDates||[]);
  if(db.transactions.some(tx=>tx.splits?.some(part=>part.settlement?.transferId===row.id&&part.settlement.dueDate===date)))
   return res.status(409).json({error:'This occurrence has a posted settlement. Correct it on the bank transaction.'});
  if(paid)dates.add(date);else {
   dates.delete(date);
   if(row.ownerConfirmations?.[date]){
    (row.confirmationCorrections||=[]).push({previous:row.ownerConfirmations[date],date,actor:req.user.name,at:new Date().toISOString()});
    delete row.ownerConfirmations[date];
   }
  }
  row.revision=(row.revision||0)+1;row.paidDates=[...dates].sort();saveDb();res.json({item:row});
 });
}
module.exports={install};
