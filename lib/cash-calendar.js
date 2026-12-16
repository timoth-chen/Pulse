'use strict';
const {validDate}=require('./payroll');
const {ownerMatches,recordOwners}=require('./owner-scope');
const {recurring}=require('../backend/src/modules/forecast/dates');
const cashTypes=['checking','savings','cash'];
const canSeeTransfer=(row,viewer)=>!row.contact||viewer===(row.fromPerson||row.toPerson);
const visible=(row,owner,viewer)=>canSeeTransfer(row,viewer)&&(!owner||ownerMatches(row.fromPerson,owner)||ownerMatches(row.toPerson,owner));
const localDay=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto'});
const {addDays}=require('../backend/src/modules/forecast/dates');
const billSettlements=require('../backend/src/modules/bills/settlements');
const claims=require('../backend/src/modules/transactions/settlements');

function linkedObligation(db,row,today){
 const reference=row.obligationId;
 if(!reference)return null;
 if(reference.startsWith('claim:')){
  const claim=(db.reimbursements||[]).find(item=>'claim:'+item.id===reference&&item.debtor===row.fromPerson&&item.creditor===row.toPerson);
  return claim&&{id:reference,label:claim.merchant,outstanding:claims.claimRemaining(db,claim,undefined,today),
   transactions:(claims.indexClaimPayments(db,{claimId:claim.id}).get(claim.id)||[]).filter(item=>item.date<=today).map(item=>item.transactionId)};
 }
 const match=/^bill:([^:]+):(\d{4}-\d{2}-\d{2})$/.exec(reference);
 if(!match)return null;
 const [,id,due]=match,bill=db.bills.find(item=>item.id===id);
 if(!bill||!bill.settlementCounterparty||!billSettlements.isOccurrence(bill,due))return null;
 const incoming=bill.direction==='incoming';
 if(row.fromPerson!==(incoming?bill.settlementCounterparty:bill.person)||row.toPerson!==(incoming?bill.person:bill.settlementCounterparty))return null;
 const state=billSettlements.occurrence(bill,due,billSettlements.splitPayments(db,today),db.billPayments,today);
 return {id:reference,label:bill.name,outstanding:state.remaining,transactions:state.payments.map(item=>item.transactionId),bill};
}

function availableObligations(db,owner,today){
 const ordinary=(db.reimbursements||[]).filter(claim=>!claim.billId).map(claim=>({
  id:'claim:'+claim.id,name:claim.merchant,from:claim.debtor,to:claim.creditor,
  remaining:claims.claimRemaining(db,claim,undefined,today),
 }));
 const planned=billSettlements.sharedOccurrences(db,today,owner,new Set(),{through:addDays(today,90)}).map(item=>({
  id:'bill:'+item.billId+':'+item.date,name:item.merchant+' · '+item.date,from:item.debtor,to:item.creditor,
  remaining:item.outstanding,
 }));
 return ordinary.concat(planned).filter(item=>item.remaining>0&&(!owner||ownerMatches(item.from,owner)||ownerMatches(item.to,owner)));
}

function occurrences(db,from,to,owner='',viewer=''){
 return (db.scheduledTransfers||[]).filter(row=>row.date&&visible(row,owner,viewer)).flatMap(row=>
  recurring(row.date,row.frequency,from,row.endDate&&row.endDate<to?row.endDate:to).map(date=>({row,date,paid:(row.paidDates||[]).includes(date)})));
}
function transferEntries(db,view,from,to,owner,viewer,today,{includeUndated=false}={}){
 const {matchOccurrence,consumeOccurrence}=require('../backend/src/modules/forecast/forecast-reconciliation');
 const used=new Set(db.transactions.filter(item=>item.splits?.some(part=>part.settlement)).map(item=>item.id));
 const dated=occurrences(db,from,to,owner,viewer);
 const undated=includeUndated?(db.scheduledTransfers||[]).filter(row=>!row.date&&visible(row,owner,viewer)).map(row=>({row,date:null,paid:false})):[];
 return dated.concat(undated).sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999')||a.row.label.localeCompare(b.row.label)).map(({row,date,paid})=>{
  const selected=owner||(row.contact?viewer:'');
  const direction=selected&&ownerMatches(row.fromPerson,selected)?'out':selected&&ownerMatches(row.toPerson,selected)?'in':'shared';
  const obligation=linkedObligation(db,row,today);
  const accountIds=direction==='out'?[row.fromAccountId]:direction==='in'?[row.toAccountId]:[row.fromAccountId,row.toAccountId];
  let remaining=obligation?Math.min(row.amount,obligation.outstanding):row.amount;
  const scopedIds=obligation?.transactions.length?new Set(view.transactions.map(item=>item.id)):null;
  const posted=obligation?.transactions.filter(id=>scopedIds.has(id))||[];
  if(date&&!row.obligationId&&!row.cancelledOn){
   for(const accountId of accountIds){
    const account=view.accounts.find(item=>item.id===accountId);
    if(!account)continue;
    const incoming=accountId===row.toAccountId;
    const expected={amount:(incoming?1:-1)*row.amount,label:row.label,counterparty:row.contact||(incoming?row.fromPerson:row.toPerson)};
    const match=matchOccurrence(view,account,date,expected,today,used,{partial:true});
    if(!match.transaction&&!match.transactions)continue;
    remaining=Math.min(remaining,Math.abs(consumeOccurrence(match,expected,used)));
    posted.push(...(match.transactions||[match.transaction]).map(item=>item.id));
   }
  }
  const settled=remaining===0;
  const recorded=settled&&posted.length>0;
  return {id:row.id,date, label:row.label, amount:row.amount, remaining, paid:paid||settled,
   settled,recorded,cancelled:!!row.cancelledOn&&!paid&&!settled,partial:remaining>0&&remaining<row.amount,
   transactionId:posted[0]||null, category:row.category||'', frequency:row.frequency, direction,
   fromPerson:row.fromPerson||row.contact,toPerson:row.toPerson||row.contact,
   kind:row.contact?'Outside e-transfer':'Household e-transfer',obligation:obligation?.label,
   estimated:!!date&&date<=today&&!recorded,transfer:row};
 });
}

function fundingEvents(db,accountId,from,to,viewer,today=from){
 return occurrences(db,from,to,'',viewer).filter(({row,date,paid})=>(!paid||date<=today)&&
   (!row.cancelledOn||paid)&&(row.fromAccountId===accountId||row.toAccountId===accountId))
  .flatMap(({row,date})=>{
   const incoming=row.toAccountId===accountId;
   const obligation=linkedObligation(db,row,today);
   if(row.obligationId&&!obligation||obligation?.bill?.payFromAccountId===accountId)return [];
   const amount=obligation?Math.min(row.amount,obligation.outstanding):row.amount;
   return amount?[{id:row.id+':'+date,date,frequency:'once',label:row.label,kind:incoming?'incoming':'custom',
    amount:(incoming?1:-1)*amount,scheduledTransfer:true,obligationId:row.obligationId,
    counterparty:row.contact||(incoming?row.fromPerson:row.toPerson)}]:[];
  });
}
function install(app,{requireAuth,getDb,readDb,saveDb,id}){
 const route='/api/cash-calendar';
 app.get(route,requireAuth,(req,res)=>{
  const {month,today}=req.query,owner=String(req.query.scopeOwner||'');
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month||'')||!validDate(today))return res.status(400).json({error:'Choose a valid month and date.'});
  const from=month+'-01',end=new Date(from+'T12:00:00Z');end.setUTCMonth(end.getUTCMonth()+1,0);
  const to=end.toISOString().slice(0,10),start=today>from?today:from,db=getDb(),view=readDb(req);
  const accounts=db.accounts.filter(a=>!a.archived&&cashTypes.includes(a.type)).map(a=>({id:a.id,name:a.name,type:a.type,owners:recordOwners(a,db)}));
  const events=transferEntries(db,view,from,to,owner,req.user.name,today).filter(item=>!item.cancelled);
  {
   const asOf=today>to?to:today;
   const days=1+Math.round((Date.parse(to)-Date.parse(asOf))/86400000);
   const agenda=require('../backend/src/modules/bills/schedule').agenda(view,asOf,days);
   const occurrenceKey=row=>`${row.billId}:${row.dueDate}`;
   const {priority}=require('../backend/src/modules/bills/priority');
   const recorded=agenda.paid.map(row=>{
    const item={...row,type:'paid',manualConfirmation:!row.transactionId};
    return {...item,priority:priority(item,asOf)};
   });
   const inMonth=new Set(recorded.filter(row=>row.date>=from&&row.date<=to).map(occurrenceKey));
   const bills=[...agenda.prioritized.filter(row=>!row.manualConfirmation||!inMonth.has(occurrenceKey(row))),...recorded];
   const seen=new Set(),cardIdentity=require('./categories').categoryInfo('Credit Card Payment',db.categories);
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
     billId:source?.id,dueDate:bill.dueDate||bill.date,transactionId:bill.transactionId,
     paid:bill.type==='paid',amountConfirmed:!!bill.amountConfirmed,settlementStatus:bill.settlementStatus,priority:bill.priority,
     paymentMethod:bill.paymentMethod,providerDueDate:bill.providerDueDate,
     statementCloseDate:bill.statementCloseDate
    });
   }
   if(start<=to)for(const pay of require('./payroll-forecast').schedules(view,today,to,owner)){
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
  const unscheduled=(db.scheduledTransfers||[]).filter(row=>!row.date&&visible(row,owner,req.user.name));
  const transfers=(db.scheduledTransfers||[]).filter(row=>events.some(event=>event.id===row.id));
  res.json({events,unscheduled:unscheduled.filter(row=>!row.cancelledOn),transfers,obligations:availableObligations(db,owner,today),
   purposes:[...purposes.values()],accounts,people:db.users.map(user=>user.name),contacts:{from:[...contacts.from].slice(0,25),to:[...contacts.to].slice(0,25)},
   categories:require('./categories').categoryCatalog(db).filter(c=>['expense','income'].includes(c.type))});
 });
 function saveTransfer(req,res){
  const db=getDb();
  const existing=req.params.id?db.scheduledTransfers.find(row=>row.id===req.params.id&&canSeeTransfer(row,req.user.name)):null;
  if(req.params.id&&!existing)return res.status(404).json({error:'This transfer is unavailable.'});
  const input={...existing,...req.body};
  const {date,fromPerson,toPerson,fromAccountId='',toAccountId='',frequency='once',endDate=null}=input;
  if(endDate&&(!validDate(endDate)||!validDate(date)||endDate<date||frequency==='once')){
   return res.status(400).json({error:'Choose an end date on or after the first payment date for a repeating transfer.'});
  }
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
  if(category&&category!==existing?.category&&!require('./categories').categoryCatalog(db).some(c=>c.name===category&&['expense','income'].includes(c.type)))return res.status(400).json({error:'Choose an existing category.'});
  const external=!fromPerson||!toPerson;
  const validSide=(person,accountId)=>!person?external&&!accountId:db.users.some(u=>u.name===person)&&(!accountId||db.accounts.some(a=>a.id===accountId&&!a.archived&&cashTypes.includes(a.type)&&ownerMatches(recordOwners(a,db),person)));
  if(!label||label.length>120||(date!==null&&!validDate(date))||(date===null&&frequency!=='once')||!Number.isFinite(amount)||amount<=0||amount>1e9||(!fromPerson&&!toPerson)||fromPerson===toPerson||(external&&(!contact||contact.length>120||(fromPerson||toPerson)!==req.user.name))||
   (fromAccountId&&fromAccountId===toAccountId)||!['once','weekly','biweekly','monthly','quarterly','yearly'].includes(frequency)||
   !validSide(fromPerson,fromAccountId)||!validSide(toPerson,toAccountId))return res.status(400).json({error:'Enter an amount and different payer and recipient. Payment accounts must belong to the person on that side.'});
  const row={...existing,id:existing?.id||id(),label,category,date,fromPerson,toPerson,contact:external?contact:'',fromAccountId,toAccountId,frequency,endDate:endDate||null,
   amount:Math.round(amount*100)/100,paidDates:existing?.paidDates||[],obligationId,
   note:String(input.note||'').trim().slice(0,500),tags:String(input.tags||'').trim().slice(0,300)};
  const obligation=linkedObligation(db,row,localDay.format(new Date()));
  if(obligationId&&(external||frequency!=='once'||!obligation||
   (obligationId!==existing?.obligationId&&(!obligation.outstanding||row.amount>obligation.outstanding))||
   db.scheduledTransfers.some(item=>item.id!==row.id&&!item.cancelledOn&&item.obligationId===obligationId))){
   return res.status(400).json({error:'Choose an outstanding obligation between these people for a single transfer.'});
  }
  if(!row.amount)return res.status(400).json({error:'Enter at least one cent.'});
  if(existing)Object.assign(existing,row);else db.scheduledTransfers.push(row);
  saveDb();res.json({item:row});
 }
 app.post(route+'/transfers',requireAuth,saveTransfer);
 app.put(route+'/transfers/:id',requireAuth,saveTransfer);
 app.post(route+'/transfers/:id/cancel',requireAuth,(req,res)=>{
  const db=getDb(),row=db.scheduledTransfers.find(item=>item.id===req.params.id&&canSeeTransfer(item,req.user.name));
  if(!row)return res.status(404).json({error:'This transfer is unavailable.'});
  if(!row.cancelledOn){row.cancelledOn=localDay.format(new Date());saveDb();}
  res.json({item:row});
 });
 app.put(route+'/transfers/:id/occurrence',requireAuth,(req,res)=>{
  const db=getDb(),row=db.scheduledTransfers.find(item=>item.id===req.params.id),{date,paid}=req.body;
  if(!row?.date||row.cancelledOn||row.obligationId||!canSeeTransfer(row,req.user.name)||typeof paid!=='boolean'||!validDate(date)||(row.endDate&&date>row.endDate)||!recurring(row.date,row.frequency,date,date).length)return res.status(400).json({error:'Choose a valid unlinked transfer occurrence.'});
  const dates=new Set(row.paidDates||[]);
  if(paid)dates.add(date);else dates.delete(date);
  row.paidDates=[...dates].sort();saveDb();res.json({item:row});
 });
}
module.exports={install,fundingEvents,occurrences,canSeeTransfer,transferEntries};
