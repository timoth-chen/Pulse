'use strict';
const {validDate}=require('../payroll/payroll');
const {recurring}=require('./dates');
const {add}=require('./card-cash-plan');
const frequencies=['once','weekly','biweekly','monthly','quarterly','yearly'];
const num=(v,label,max=1e9)=>{if(v===''||v===null||!Number.isFinite(Number(v))||Number(v)<0||Number(v)>max)throw Error('Enter a valid '+label+'.');return Number(v);};
function validate(input,db){const a=db.accounts.find(a=>a.id===input.accountId&&a.type==='checking');if(!a)throw Error('Select your chequing account.');const card=db.accounts.find(a=>a.id===input.cardId&&a.type==='credit'&&a.payFromAccountId===input.accountId);if(input.payWith==='credit'&&!card)throw Error('Select a card paid from this chequing account.');const out={accountId:a.id,cardId:input.cardId||'',payWith:input.payWith==='credit'?'credit':'checking',buffer:num(input.buffer??0,'cash buffer'),days:num(input.days??90,'forecast length',180),dailySpend:num(input.dailySpend??0,'daily spending'),dailyPayWith:input.dailyPayWith==='credit'?'credit':'checking',incomeSource:input.incomeSource==='payroll'?'payroll':input.incomeSource==='none'?'none':'manual',payrollOwner:input.payrollOwner||'',payrollEmployer:String(input.payrollEmployer||'').slice(0,160),incomeAmount:num(input.incomeAmount||0,'net pay'),incomeDate:input.incomeDate||'',incomeFrequency:input.incomeFrequency||'biweekly',extra:[],charges:[]};if(input.skippedOccurrences!==undefined){if(!Array.isArray(input.skippedOccurrences)||input.skippedOccurrences.length>120||input.skippedOccurrences.some(id=>typeof id!=='string'||!id||id.length>160))throw Error('Choose valid skipped forecast occurrences.');out.skippedOccurrences=[...new Set(input.skippedOccurrences)];}if(!Number.isInteger(out.days)||out.days<30)throw Error('Forecast must cover at least 30 days.');if(out.dailyPayWith==='credit'&&(out.payWith!=='credit'||!card))throw Error('Select your default credit card for everyday spending.');if(out.incomeSource==='payroll'&&!db.users.some(u=>u.name===out.payrollOwner))throw Error('Choose the profile for your payroll estimate.');if(out.incomeSource==='manual'&&out.incomeAmount&&(!validDate(out.incomeDate)||!frequencies.includes(out.incomeFrequency)))throw Error('Enter your payday and frequency.');for(const field of ['extra','charges']){if(!Array.isArray(input[field]||[])||(input[field]||[]).length>60)throw Error('Use at most 60 planned items.');out[field]=(input[field]||[]).map((r,i)=>{if(!validDate(r.date)||!frequencies.includes(r.frequency||'once')||!String(r.label||'').trim())throw Error('Give every planned item a name, date and frequency.');let amount=Number(r.amount);if(!Number.isFinite(amount)||Math.abs(amount)>1e9||!amount||r.kind==='incoming'&&amount<0||field==='charges'&&amount<0)throw Error('Enter a valid planned amount.');const row={id:String(r.id||field+':'+i),label:String(r.label).slice(0,120),date:r.date,frequency:r.frequency||'once',kind:r.kind==='incoming'?'incoming':'custom',amount};if(field==='charges'){if(!db.accounts.some(a=>a.id===r.cardId&&a.type==='credit'&&a.payFromAccountId===out.accountId))throw Error('Choose a card paid from this chequing account for each charge.');row.cardId=r.cardId;row.feePercent=num(r.feePercent||0,'processing fee',100);}return row;});}return out;}
const iso=d=>d.toISOString().slice(0,10),norm=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const isInternalTransfer=transaction=>transaction.manualTransfer||transaction.isTransfer||transaction.transferLinkId||transaction.sharedContribution||transaction.splits?.some(part=>part.sharedContribution||part.settlement);
const {belongsToAccount,postedDate}=require('../accounts/account-ledger');
const {matchOccurrence,matches,consumeOccurrence}=require('./forecast-reconciliation');
const {unmatchedCardPayments}=require('./card-payment-reconciliation');
function prepare(db,setup,date,viewer){db=require("../budget/budget-repayments").markContributions(db);let payrollPrediction=null;const incomeSource=setup.incomeSource||'manual';const account=db.accounts.find(a=>a.id===setup.accountId&&a.type==='checking');if(!account)throw Error('Your saved chequing account is missing. Update setup.');const endDate=new Date(date+'T12:00:00Z');endDate.setUTCDate(endDate.getUTCDate()+Number(setup.days||90));const end=iso(endDate),input={...setup,start:date,end,asOf:account.balanceAsOf||date,opening:account.balance,purchaseDate:date,cards:[],extra:[],plannedCharges:[]},confirmed=[],used=new Set();
 const dueCards=db.accounts.filter(a=>a.type==='credit'&&!a.archived&&a.payFromAccountId===account.id);for(const card of dueCards){const override={id:card.id};if(card.statementCloseDate&&card.paymentDueDate){let n=0;while(n<120&&add(card.statementCloseDate,n+1)<=date)n++;if(n===120&&add(card.statementCloseDate,n+1)<=date)throw Error('Update the statement dates for '+card.name+'.');if(n){override.statementCloseDate=add(card.statementCloseDate,n);if(card.statementIssueDate)override.statementIssueDate=add(card.statementIssueDate,n);override.paymentDueDate=add(card.paymentDueDate,n);override.statementBalance=null;override.cycleEstimated=true;}}input.cards.push(override);}
 if(incomeSource==='payroll'){payrollPrediction=require('../payroll/payroll-forecast').predict(db,setup.payrollOwner,setup.payrollEmployer,date,end,{fundingAccount:account});input.incomeAmount='';if(payrollPrediction.amount)setup={...setup,incomeAmount:payrollPrediction.amount,incomeDate:payrollPrediction.sourceDate,incomeFrequency:payrollPrediction.frequency};else setup={...setup,incomeAmount:0};}else if(incomeSource==='none'){input.incomeAmount='';setup={...setup,incomeAmount:0};}
 const anchor=account.transactionBalanceAnchor;
 const cutoff=anchor?.reportedAsOf===account.balanceAsOf&&Number.isInteger(anchor.balanceCents)?anchor.asOf:account.balanceAsOf;
 const sinceBalance=cutoff&&cutoff<date?cutoff:date;
 const skipped=new Set(setup.skippedOccurrences||[]);
 const warnings=[],payrollOccurrences=[];
 const reconcile=(funding,on,row,options={})=>{
  const result=matchOccurrence(db,funding,on,row,date,used,options);
  if(result.ambiguous)warnings.push(row.label+' on '+on+' has multiple possible matches.');
  if(!result.transaction&&!result.transactions)return row.amount;
  const residual=consumeOccurrence(result,row,used);
  for(const transaction of result.transactions||[result.transaction]){
   confirmed.push({id:row.id,date:on,label:row.label,amount:result.payroll?row.amount:transaction.amount,
    transactionId:transaction.id,postedDate:postedDate(transaction),actualAmount:transaction.amount});
  }
  return residual;
 };
 for(const {id,date:expectedDate,label,amount,ambiguous} of unmatchedCardPayments(db,account,dueCards,sinceBalance,date)){
  if(ambiguous)warnings.push(label+' has an ambiguous chequing match.');
  else input.extra.push({id,date,expectedDate,label,amount,awaitingImport:true,frequency:'once'});
 }
 const transfers=require('../bills/scheduled-transfers');
 const scheduled=transfers.fundingEvents(db,account.id,sinceBalance,end,viewer,date);
 const scheduledObligations=new Map(scheduled.filter(row=>row.obligationId)
  .map(row=>[row.obligationId,Math.abs(row.amount)]));
 const confirmation=require('../bills/confirmation'),settlements=require('../bills/settlements');
 const unscheduled=transfers.undatedFunding(db,account.id,viewer,date);
 const payer=require('../../app/owner-scope').recordOwners(account,db);
 if(payer.length===1&&payer[0]&&!['Joint','Household / Joint'].includes(payer[0])){
  const owner=payer[0];
  for(const claim of db.reimbursements||[]){
   if(claim.billId||claim.creditor!==owner&&claim.debtor!==owner)continue;
   const amount=Math.max(0,require('../transactions/settlements').claimRemaining(db,claim,undefined,date)
    -(scheduledObligations.get('claim:'+claim.id)||0));
   if(amount)unscheduled.push({id:claim.id,label:claim.merchant,amount:claim.creditor===owner?amount:-amount});
  }
  const oppositeBills=new Set(db.bills.filter(bill=>bill.settlementCounterparty===owner&&bill.person!==owner&&bill.payFromAccountId!==account.id).map(bill=>bill.id));
  if(oppositeBills.size)for(const claim of settlements.sharedOccurrences(db,date,owner,new Set(),{through:end})){
   if(!oppositeBills.has(claim.billId)||claim.asserted||!claim.outstanding)continue;
   const amount=Math.max(0,claim.outstanding-(scheduledObligations.get('bill:'+claim.billId+':'+claim.date)||0));
   if(amount)unscheduled.push({id:claim.id,label:claim.merchant,amount:claim.creditor===owner?amount:-amount,dueDate:claim.date});
  }
 }
 for(const bill of db.bills){
  if(bill.payFromAccountId!==account.id||bill.nextDueDate||bill.paymentMethod==='chexy'||
     !require('../bills/schedule').active(bill,date)||db.billPayments.some(row=>row.billId===bill.id))continue;
  const amount=require('../bills/cost')(bill)*settlements.direction(bill);
  if(amount)unscheduled.push({id:'undated-bill:'+bill.id,label:bill.name,amount});
 }
 const splitSettlements=settlements.splitPayments(db,date);
 for(const item of splitSettlements){
  const bill=db.bills.find(b=>b.id===item.billId);
  if(bill?.payFromAccountId===account.id)confirmed.push({...item,id:'bill-allocation:'+item.id,label:bill.name,postedDate:item.date});
  used.add(item.transactionId);
 }
 for(const transaction of db.transactions)if(transaction.splits?.some(part=>part.settlement))used.add(transaction.id);

 const reconciledBills=new Set((db.billPayments||[]).filter(row=>confirmation.transactionConfirmed(db,row,date))
  .map(row=>row.transactionId));
 for(const id of reconciledBills)used.add(id);
 for(const bill of confirmation.needsConfirmation(db,date)){
  const expectedDate=bill.dueDate||bill.date;
  const schedule=db.bills.find(row=>row.id===bill.billId);
  const fundingId=bill.accountId||schedule?.payFromAccountId;
  const funding=fundingId===account.id?account:dueCards.find(row=>row.id===fundingId);
  const coveredThrough=funding?.transactionBalanceAnchor?.asOf||funding?.balanceAsOf;
  if(!funding)continue;
  if(schedule?.settlementCounterparty||bill.direction==='incoming'){
   if(bill.amount>0)unscheduled.push({id:bill.billId+':'+expectedDate,label:bill.name,amount:bill.direction==='incoming'?bill.amount:-bill.amount,dueDate:expectedDate});
   continue;
  }
  if(bill.settlementStatus==='partial'&&bill.amount>0){
   unscheduled.push({id:'bill:'+bill.billId+':'+expectedDate,label:bill.name,amount:-bill.amount,dueDate:expectedDate});
   continue;
  }
  if(!coveredThrough||expectedDate<=coveredThrough)continue;
  const row={id:'bill:'+bill.billId+':'+expectedDate,label:bill.name,amount:-Math.abs(bill.amount)};
  const amount=reconcile(funding,expectedDate,row,{partial:true});
  if(!amount)continue;
  if(funding===account){
   input.extra.push({...row,date,expectedDate,awaitingImport:true,frequency:'once',amount});
  }else{
   input.plannedCharges.push({id:row.id,cardId:funding.id,date:expectedDate,label:bill.name+' · awaiting import',amount:-amount});
  }
 }
 for(const row of [...(setup.extra||[]),...scheduled]){
  const from=row.scheduledTransfer||row.frequency&&row.frequency!=='once'?sinceBalance:date;
  for(const on of recurring(row.date,row.frequency,from,end)){
   const occurrence={...row,id:row.scheduledTransfer?row.id:(row.id||row.label)+':'+on};
   if(skipped.has(occurrence.id))continue;
   const amount=row.obligationId||row.explicitAllocation?row.amount:reconcile(account,on,occurrence,{partial:row.scheduledTransfer||row.amount<0});
   if(!amount)continue;
   const awaitingImport=on<date;
   input.extra.push({...occurrence,amount,date:awaitingImport?date:on,expectedDate:on,awaitingImport,frequency:'once'});
  }
 }
 if(setup.incomeAmount){
  input.incomeAmount='';
  for(const on of recurring(setup.incomeDate,setup.incomeFrequency,sinceBalance,end)){
   const row={id:'payroll:'+on,label:'Paycheque',amount:setup.incomeAmount};
   const awaitingImport=on<date;
   const occurrence={date:on,amount:row.amount,status:awaitingImport?'estimated':'scheduled'};
   if(on>sinceBalance||on>=date)payrollOccurrences.push(occurrence);
   if(skipped.has(row.id)){occurrence.status='skipped';continue;}
   if(!reconcile(account,on,row,{payroll:true,employer:setup.payrollEmployer,interval:setup.incomeFrequency})){
    occurrence.status='recorded';
    occurrence.actualAmount=confirmed.find(item=>item.id===row.id)?.actualAmount;
    continue;
   }
   input.extra.push({...row,label:awaitingImport?'Expected take-home pay · awaiting import for '+on:'Expected take-home pay',
    kind:'incoming',date:awaitingImport?date:on,expectedDate:on,awaitingImport,frequency:'once'});
  }
 }
 // Allocate partial deposits only to expectations with matching source evidence.
 const deposits=db.transactions.filter(t=>!t.pending&&!t.hidden&&!used.has(t.id)&&
  belongsToAccount(t,account)&&t.amount>0)
  .map(transaction=>({transaction,remaining:Math.round(transaction.amount*100)}));
 for(const row of input.extra){
  const expectedDate=row.expectedDate||row.date;
  if(row.kind!=='incoming'||row.scheduledTransfer||expectedDate>date)continue;
  for(const deposit of deposits){
   const transaction=deposit.transaction,posted=transaction.bankPostedDate||transaction.date;
   if(row.label.startsWith('Expected take-home pay')&&isInternalTransfer(transaction))continue;
   const source=norm(transaction.displayName||transaction.merchant||transaction.originalStatement);
   if(!deposit.remaining||source.length<6||!norm(row.label).includes(source)||
      !(posted<=date&&Math.abs(Date.parse(posted)-Date.parse(expectedDate))<=172800000))continue;
   const allocated=Math.min(Math.round(row.amount*100),deposit.remaining);
   if(!allocated)break;
   deposit.remaining-=allocated;
   row.amount=(Math.round(row.amount*100)-allocated)/100;
   confirmed.push({id:row.id,label:row.label,date:expectedDate,amount:allocated/100,transactionId:transaction.id,postedDate:posted});
  }
 }
 input.extra=input.extra.filter(row=>row.amount!==0);
 for(const row of setup.charges||[]){const card=db.accounts.find(a=>a.id===row.cardId);if(!card)continue;const amount=Math.round(row.amount*(1+row.feePercent/100)*100)/100;for(const on of recurring(row.date,row.frequency,date,end)){if(matches(db,card,on,-amount,row.label,date,false,used)){confirmed.push({label:row.label,date:on,amount:-amount});continue;}input.plannedCharges.push({...row,date:on,amount});}}
 const known=new Set(input.extra.map(row=>row.id));
 const { reopenedDates }=require('../bills/payment-corrections');
 for(const b of db.bills.filter(bill=>bill.payFromAccountId===account.id&&bill.direction!=='incoming'&&!bill.settlementCounterparty)){
  const corrected=reopenedDates(b);
  for(const dueDate of new Set([b.nextDueDate,...corrected])){
   if(!dueDate||dueDate>=date||!require('../bills/schedule').active(b,dueDate))continue;
   const key='bill:'+b.id+':'+dueDate;
   if(known.has(key)||input.plannedCharges.some(row=>row.id===key)||unscheduled.some(row=>row.id===key))continue;
   if(!corrected.includes(dueDate)&&!splitSettlements.some(row=>row.billId===b.id&&row.dueDate===dueDate))continue;
   const remaining=settlements.remainingScheduled(db,b,dueDate,splitSettlements,date);
   if(remaining)unscheduled.push({id:key,label:b.name,amount:-remaining,dueDate});
  }
 }
 input.unscheduledObligations=unscheduled;
 input.unscheduledReserve=unscheduled.reduce((total,entry)=>total+Math.max(0,-settlements.cents(entry.amount)),0)/100;
 return {account,input,confirmed,payrollPrediction,payrollOccurrences,warnings};}
module.exports={validate,prepare,matches};
