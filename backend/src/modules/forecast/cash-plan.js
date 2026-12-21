'use strict';
const {validDate}=require('../../../../lib/payroll');
const {postedActivity,postedDate}=require('../../../../lib/account-ledger');
const {day,addDays,recurring}=require('./dates');
const settlements=require('../bills/settlements');
const cents=v=>Math.round(Number(v)*100);
function project(db,account,input){const start=String(input.start||''),end=String(input.end||''),asOf=String(input.asOf||start);if(!validDate(start)||!validDate(end)||!validDate(asOf)||start>end||asOf>start||(day(end)-day(start))/86400000>366)throw Error('Choose valid dates, with a horizon of at most one year and a balance date no later than the start.');const number=(v,label,negative=false)=>{if(v===''||v===null||!Number.isFinite(Number(v))||!negative&&Number(v)<0||Math.abs(Number(v))>1e10)throw Error('Enter a valid '+label+'.');return cents(v);};const opening=number(input.opening,'bank balance',true),buffer=number(input.buffer??0,'cash buffer'),price=number(input.amount??0,'purchase amount'),rate=Number(input.taxRate||0);if(!Number.isFinite(rate)||rate<0||rate>100)throw Error('Enter a tax rate between 0 and 100%.');const purchase=Math.round(price*(input.priceIncludesTax===false?1+rate/100:1)),purchaseDate=String(input.purchaseDate||start);if(!validDate(purchaseDate)||purchaseDate<start||purchaseDate>end)throw Error('Purchase date must be within the forecast.');
 const events=[],excluded=new Set(Array.isArray(input.excluded)?input.excluded:[]);
 const anchor=account.transactionBalanceAnchor;
 const useLedger=opening===cents(account.balance)&&opening===anchor?.computedCents&&asOf===account.balanceAsOf;
 const verifiedCutoff=useLedger&&validDate(anchor.asOf)?anchor.asOf:asOf;
 const canReplay=useLedger&&Number.isInteger(anchor.balanceCents)&&verifiedCutoff<=start;
 const recordedOpening=canReplay?anchor.balanceCents:opening;
 const through=anchor?.through;
 const from=!canReplay&&useLedger&&validDate(through)&&through>asOf&&through<=start?through:verifiedCutoff;
 const activity=postedActivity(db,account,from,end);
 const recordedActivity=activity.filter(t=>postedDate(t)<=start);
 const bridge=recordedActivity.reduce((sum,t)=>sum+cents(t.amount),0);
 const includedThrough=recordedActivity.reduce((latest,t)=>postedDate(t)>latest?postedDate(t):latest,from);

 const push=(id,date,label,amount,kind,evidence)=>{if(!excluded.has(id))events.push({id,date,label,cents:amount,kind,...evidence});};
 for(const t of activity)if(postedDate(t)>start)push('transaction:'+t.id,postedDate(t),t.displayName||t.merchant||'Recorded activity',cents(t.amount),'Recorded');
 const explicit=settlements.splitPayments(db,input.estimateAsOf||start);
 for(const b of db.bills.filter(b=>b.payFromAccountId===account.id))for(const date of require('../bills/schedule').dates(b,start,end)){
  if(!require('../bills/schedule').active(b,date))continue;
  const amount=settlements.remainingScheduled(db,b,date,explicit,input.estimateAsOf||start);
  if(amount)push('bill:'+b.id+':'+date,date,b.name,cents(amount)*settlements.direction(b),b.direction==='incoming'?'Scheduled incoming bill':'Bill', b.kind==='variable'&&!require('../bills/cost').amounts(b,date).amountConfirmed?{estimated:true}:undefined);
 }

 for(const l of db.loans.filter(l=>l.payFromAccountId===account.id&&Number(l.balance)>0))for(const date of recurring(l.nextDueDate,'monthly',start,end))if(!require('../bills/schedule').loanIsScheduled(db,l.id,date))push('loan:'+l.id+':'+date,date,l.name,-cents(l.monthlyPayment||0),'Loan');
 if(input.incomeAmount!==undefined&&input.incomeAmount!==''){const amount=number(input.incomeAmount,'expected net pay'),first=String(input.incomeDate||'');if(amount&&!validDate(first))throw Error('Enter the next expected pay date.');for(const date of recurring(first,input.incomeFrequency||'biweekly',start,end))push('income:'+date,date,'Expected take-home pay',amount,'Income estimate');}
 const daily=number(input.dailySpend??0,'daily spending');if(daily&&input.dailyPayWith!=='credit')for(let date=start;date<=end;date=addDays(date,1))push('daily:'+date,date,'Additional everyday spending',-daily,'Spending estimate');
 const openingEstimates=[];
 if(!Array.isArray(input.extra||[])||(input.extra||[]).length>6000)throw Error('Too many projected cash flows.');
 for(const [index,row] of (input.extra||[]).entries()){
  if(!['once','monthly','weekly','biweekly','quarterly','yearly'].includes(row.frequency||'once'))throw Error('Choose a supported cash-flow frequency.');
  if(row.kind==='incoming'&&Number(row.amount)<=0)throw Error('Expected incoming payments must be positive.');
  if(!validDate(row.date)||row.date<start||row.date>end)throw Error('Additional cash-flow dates must be within the forecast.');
  const amount=number(row.amount,'cash-flow amount',true),label=String(row.label||'Additional cash flow').slice(0,120);
  if(row.awaitingImport&&validDate(row.expectedDate)&&row.expectedDate<start&&row.date===start&&row.expectedDate<=(input.estimateAsOf||start)){
   if(row.expectedDate>verifiedCutoff)openingEstimates.push({id:row.id||null,date:row.expectedDate,label,amount:amount/100});
   continue;
  }
  for(const date of recurring(row.date,row.frequency||'once',start,end))push('extra:'+index+':'+date,date,label,amount,row.kind==='incoming'?'Expected incoming payment':row.scheduledTransfer?'Expected outgoing payment':'Custom',{...(row.awaitingImport===true&&{awaitingImport:true}),...(row.scheduledTransfer===true&&{scheduledTransfer:true})});
 }
 const estimatedIncome=openingEstimates.reduce((sum,event)=>sum+Math.max(0,cents(event.amount)),0);
 const estimatedExpenses=openingEstimates.reduce((sum,event)=>sum+Math.max(0,-cents(event.amount)),0);
 const estimatedOpening=recordedOpening+bridge+estimatedIncome-estimatedExpenses;
 const purchases=(input.purchases||[]).map(row=>{
  const amount=number(row.amount,'purchase amount');
  if(!amount||!validDate(row.date)||row.date<start||row.date>end)throw Error('Each purchase needs a positive amount and a date within the forecast.');
  return {...row,cents:amount};
 });
 const cardModel=Boolean(input.cardId),cardPlan=withPurchase=>require('./card-cash-plan').schedule(db,account,input,start,end,withPurchase?purchase:0,withPurchase?purchases:[]);const run=withPurchase=>{const cards=cardPlan(withPurchase),rows=[...events.map(e=>({...e})),...cards.events],paidOn=input.payWith==='credit'?String(input.paymentDate||''):purchaseDate;if(withPurchase&&purchase&&!(input.payWith==='credit'&&cardModel)){if(!validDate(paidOn)||paidOn<start)throw Error('Choose when the purchase leaves chequing.');if(paidOn<=end)rows.push({id:'purchase',date:paidOn,label:String(input.purchaseName||'One-time purchase').slice(0,120),cents:-purchase,kind:input.payWith==='credit'?'Planned card payment':'Purchase'});}
 if(withPurchase)for(const [index,row] of purchases.entries())if(!row.cardId)rows.push({id:'purchase:'+index,date:row.date,label:'Proposed purchase',cents:-row.cents,kind:'Purchase'});
 rows.sort((a,b)=>a.date.localeCompare(b.date)||a.cents-b.cents);
 let balance=estimatedOpening,minimum=balance,minimumDate=start,index=0;
 let firstAtOrBelowZero=balance<=0?{date:start,balance:balance/100,label:'Starting balance'}:null;
 let firstNegative=balance<0?{date:start,balance:balance/100,label:'Starting balance'}:null;
 const timeline=[];
 for(let date=start;date<=end;date=addDays(date,1)){
  const opening=balance,dailyRows=[];
  let incoming=0,outgoing=0,low=opening;
  while(index<rows.length&&rows[index].date===date){
   const {cents:amount,...event}=rows[index++];
   balance+=amount;
   if(amount>0)incoming+=amount;
   else outgoing-=amount;
   low=Math.min(low,balance);
   if(balance<=0&&!firstAtOrBelowZero)firstAtOrBelowZero={date,balance:balance/100,label:event.label};
   if(balance<0&&!firstNegative)firstNegative={date,balance:balance/100,label:event.label};
   dailyRows.push({...event,amount:amount/100,balance:balance/100});
  }
  if(low<minimum){minimum=low;minimumDate=date;}
  timeline.push({date,openingBalance:opening/100,incoming:incoming/100,outgoing:outgoing/100,
   netChange:(incoming-outgoing)/100,balance:balance/100,intradayLow:low/100,events:dailyRows});
 }
 return {firstAtOrBelowZero,firstNegative,cardPayments:cards.details,unscheduledCards:cards.warnings,afterHorizon:cards.after.map(({cents,...e})=>({...e,amount:cents/100})),purchasePaymentDate:cards.purchaseDue,additionalCardPayments:cards.purchaseDates,reservedCards:cards.after.reduce((n,e)=>n-e.cents,0)/100,endBalance:balance/100,minimum:minimum/100,minimumDate,timeline,events:rows.map(({cents,...e})=>({...e,amount:cents/100}))};
 };
 const baseline=run(false),scenario=run(true);
 for(const [index,row] of scenario.timeline.entries())
  row.sameDayPurchaseEffect=(cents(row.netChange)-cents(baseline.timeline[index].netChange))/100;
 const cardPurchase=input.payWith==='credit'&&cardModel;
 const directImpact=(date,amount,scheduledDate=date)=>({purchaseDate:date,date:scheduledDate,amount:amount/100,cashAmount:amount/100,accountId:account.id,account:account.name});
 const purchaseImpacts=[
  ...(purchase&&!cardPurchase?[directImpact(purchaseDate,purchase,input.payWith==='credit'?input.paymentDate:purchaseDate)]:[]),
  ...purchases.filter(row=>!row.cardId).map(row=>directImpact(row.date,row.cents)),
  ...cardPurchaseImpacts(db,baseline,scenario,[
   ...(purchase&&cardPurchase?[{purchaseDate,amount:purchase/100,accountId:input.cardId}]:[]),
   ...purchases.filter(row=>row.cardId).map(row=>({purchaseDate:row.date,amount:row.cents/100,accountId:row.cardId}))
  ])
 ];
 const reserved=Math.round(scenario.reservedCards*100)+cents(input.unscheduledReserve||0)+(input.payWith==='credit'&&!cardModel&&String(input.paymentDate||'')>end?purchase:0);return {account:{id:account.id,name:account.name,balanceAsOf:account.balanceAsOf||''},start,end,asOf,verifiedCutoff,includedThrough,snapshotDifference:canReplay?(anchor.snapshotDifferenceCents||0)/100:0,recordedBalance:recordedOpening/100,activitySinceBalance:bridge/100,recordedCash:(recordedOpening+bridge)/100,estimatedIncome:estimatedIncome/100,estimatedExpenses:estimatedExpenses/100,openingEstimates,startingBalance:estimatedOpening/100,buffer:buffer/100,purchaseTotal:(purchase+purchases.reduce((sum,row)=>sum+row.cents,0))/100,reservedForLater:reserved/100,unscheduledObligations:input.unscheduledObligations||[],baseline,...scenario,purchaseImpacts,spendableAtEnd:(Math.round(scenario.endBalance*100)-buffer-reserved)/100,complete:scenario.unscheduledCards.length===0,canAfford:scenario.unscheduledCards.length?null:Math.round(scenario.minimum*100)-reserved>=buffer,unassignedBills:db.bills.filter(b=>!b.payFromAccountId&&require('../bills/schedule').dates(b,start,end).some(date=>require('../bills/schedule').active(b,date)&&!(db.billPayments||[]).some(p=>p.billId===b.id&&p.dueDate===date))).length,assumptions:['Same-day payments are tested before deposits.','Monthly card cycles use the entered statement-close and due-date anchors; bank holiday shifts and interest are not estimated.','Only entered income and spending estimates are included.','No account balances or transactions are changed.']};
}
// A card credit can absorb a purchase or push part of its cash impact into a later statement.
function cardPurchaseImpacts(db,baseline,scenario,purchases){
 const original=new Map([...baseline.events,...baseline.afterHorizon].filter(row=>row.cardId).map(row=>[row.id,cents(row.amount)]));
 const flows=[...scenario.events,...scenario.afterHorizon].filter(row=>row.cardId).map(row=>({
  ...row,remaining:Math.max(0,(original.get(row.id)||0)-cents(row.amount))
 })).sort((a,b)=>a.date.localeCompare(b.date));
 const cycles=scenario.additionalCardPayments.map(row=>({...row}));
 return purchases.sort((a,b)=>a.purchaseDate.localeCompare(b.purchaseDate)).map(purchase=>{
  const index=cycles.findIndex(row=>row.accountId===purchase.accountId&&row.purchaseDate===purchase.purchaseDate&&row.amount===purchase.amount);
  const cycle=index>=0?cycles.splice(index,1)[0]:null;
  let remaining=cents(purchase.amount);
  const cashFlows=[];
  if(cycle)for(const flow of flows){
   if(flow.cardId!==purchase.accountId||flow.date<cycle.dueDate||!flow.remaining||!remaining)continue;
   const amount=Math.min(remaining,flow.remaining);
   remaining-=amount;
   flow.remaining-=amount;
   cashFlows.push({date:flow.date,amount:amount/100});
  }
  return {...purchase,account:db.accounts.find(row=>row.id===purchase.accountId)?.name,
   estimated:true,statementClose:cycle?.statementClose||null,dueDate:cycle?.dueDate||null,
   date:cashFlows[0]?.date||null,cashAmount:cycle?(cents(purchase.amount)-remaining)/100:null,cashFlows};
 });
}
module.exports={project,recurring};
