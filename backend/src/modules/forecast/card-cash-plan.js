'use strict';
const {validDate}=require('../payroll/payroll');
const cents=n=>Math.round(Number(n)*100),add=(date,n)=>{const d=new Date(date+'T12:00:00Z'),dom=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+n);d.setUTCDate(Math.min(dom,new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()));return d.toISOString().slice(0,10);};
function validate(a){if(a.creditLimitType!==undefined&&!['unknown','fixed','none'].includes(a.creditLimitType))throw Error('Choose a credit limit type.');if(a.creditLimitType==='fixed'&&(a.creditLimit===null||a.creditLimit===''||!Number.isFinite(Number(a.creditLimit))||Number(a.creditLimit)<=0))throw Error('Enter a credit limit greater than zero.');for(const k of ['statementCloseDate','statementIssueDate','paymentDueDate','balanceAsOf','statementBalanceAsOf'])if(a[k]&&!validDate(a[k]))throw Error('Enter a valid '+k+'.');if(a.statementBalance!==undefined&&a.statementBalance!==null&&a.statementBalance!==''&&(!Number.isFinite(Number(a.statementBalance))||Number(a.statementBalance)<0))throw Error('Statement amount remaining must be nonnegative.');if(a.statementIssueDate&&a.statementCloseDate&&(a.statementIssueDate<a.statementCloseDate||a.paymentDueDate&&a.statementIssueDate>a.paymentDueDate))throw Error('Statement issue date must be on or after the cycle end and no later than payment due.');if(a.statementCloseDate&&a.paymentDueDate&&(a.paymentDueDate<=a.statementCloseDate||Date.parse(a.paymentDueDate)-Date.parse(a.statementCloseDate)>62*86400000))throw Error('Payment due date must follow its statement close date by at most 62 days.');}
function schedule(db,checking,input,start,end,purchase,purchases=[]){const dailyCardId=input.dailyCardId??(input.payWith==='credit'?input.cardId:'');if(input.dailyPayWith==='credit'&&!dailyCardId)throw Error('Select the card used for everyday spending.');const overrides=input.cards||[];if(!Array.isArray(overrides)||overrides.length>100)throw Error('Invalid card setup.');const cards=db.accounts.filter(a=>a.type==='credit'&&!a.archived&&a.payFromAccountId===checking.id).map(a=>({...a,...(overrides.find(r=>r.id===a.id)||{}),id:a.id,name:a.name,payFromAccountId:a.payFromAccountId})),warnings=[],events=[],after=[],details=[];let purchaseDue='';const purchaseDates=[];
 for(const card of cards){validate(card);const selected=input.payWith==='credit'&&input.cardId===card.id;if(!card.statementCloseDate||!card.paymentDueDate||!card.balanceAsOf){warnings.push({id:card.id,name:card.name,reason:'Set the balance date, statement close date and payment due date.'});continue;}if(card.balanceAsOf>start){warnings.push({id:card.id,name:card.name,reason:'Use a balance date no later than the forecast start.'});continue;}
 const estimate=require('../bills/card-statement').estimate(db,card,start),balance=cents(estimate.balance),exact=!estimate.estimated,statement=cents(estimate.statementRemaining),unbilled=cents(estimate.unbilled),cycles=new Map();if(estimate.warning)warnings.push({id:card.id,name:card.name,reason:estimate.warning});
 const bucket=(close,due)=>{if(!cycles.has(due))cycles.set(due,{close,due,cents:0,parts:[]});return cycles.get(due);};const current=bucket(estimate.statementCloseDate,estimate.paymentDueDate);current.cents=statement;if(statement)current.parts.push({label:exact?'Remaining current statement':estimate.mode==='estimated'?'Estimated statement due':'Current balance reserved conservatively',amount:statement/100});
 // A dated older statement stays due after the next close until posted credits cover it.
 const original=db.accounts.find(account=>account.id===card.id);
 if(original.statementBalanceAsOf&&original.statementCloseDate<estimate.statementCloseDate&&
    original.statementBalance!==null&&original.statementBalance!==undefined&&original.statementBalance!==''){
  const {belongsToAccount,postedDate}=require('../accounts/account-ledger');
  const credits=db.transactions.filter(t=>belongsToAccount(t,card)&&!t.pending&&t.amount>0&&
   postedDate(t)>original.statementBalanceAsOf&&postedDate(t)<=start);
  const oldRemaining=Math.min(current.cents,Math.max(0,cents(original.statementBalance)-
   credits.reduce((sum,t)=>sum+cents(t.amount),0)));
  if(oldRemaining){
   current.cents-=oldRemaining;
   current.parts[0].amount=current.cents/100;
   const previousDue=require('../bills/card-due-date').effective(card,original.paymentDueDate);
   const previous=bucket(original.statementCloseDate,previousDue);
   previous.cents=oldRemaining;
   previous.parts.push({label:'Unpaid earlier statement',amount:oldRemaining/100});
  }
 }
 const assign=(date,amount,label)=>{let n=0;while(n<1200&&add(card.statementCloseDate,n)<date)n++;const close=add(card.statementCloseDate,n),due=require('../bills/card-due-date').effective(card,add(card.paymentDueDate,n));if(due<=close)throw Error('Card due date must follow the closing date.');const b=bucket(close,due);b.cents+=amount;b.parts.push({label,amount:amount/100});return {statementClose:close,dueDate:due};};
 const afterLastClose=new Date(estimate.statementCloseDate+'T12:00:00Z');
 afterLastClose.setUTCDate(afterLastClose.getUTCDate()+1);
 const firstUnbilledDate=afterLastClose.toISOString().slice(0,10);
 if(unbilled)assign(start>firstUnbilledDate?start:firstUnbilledDate,unbilled,'Unbilled balance');
 for(const tx of db.transactions){
  if(tx.accountId?tx.accountId!==card.id:!require('../accounts/account-names').matches(card,tx.account))continue;
  const date=tx.bankPostedDate||tx.date;
  if(!validDate(date)||date>end||!Number.isFinite(tx.amount))continue;
  const label=tx.displayName||tx.merchant||'Logged card activity';
  if(tx.pending){
   // Pending debits have not posted to a statement. Pending credits do not reduce projected payments.
   if(tx.amount<0)assign([date,start,firstUnbilledDate].sort().at(-1),-cents(tx.amount),label+' (pending)');
  }else if(date>start)assign(date,-cents(tx.amount),label);
 }
 const {recurring}=require('./dates'),settlements=require('../bills/settlements');
 const explicit=settlements.splitPayments(db,input.estimateAsOf||start);
 for(const bill of (db.bills||[]).filter(b=>b.payFromAccountId===card.id))for(const date of require('../bills/schedule').dates(bill,start,end)){
  if(!require('../bills/schedule').active(bill,date))continue;
  const amount=settlements.remainingScheduled(db,bill,date,explicit,input.estimateAsOf||start);
  if(amount)assign(date,-settlements.direction(bill)*cents(amount),bill.name);
 }

 const transfers = require('../bills/scheduled-transfers');
 const allocated = transfers.allocated(db,input.estimateAsOf||start);
 for (const {row,date,paid} of transfers.occurrences(db,start,end,card.person,card.person)) {
  if (paid || row.cancelledOn || row.chargeAccountId !== card.id) continue;
  const remaining = cents(row.amount) - (allocated.get(row.id+':'+date)?.cents || 0);
  if (remaining <= 0) continue;
  assign(date,remaining,row.label);
  const fee = Math.round(remaining * row.processingFeePercent / 100);
  if (fee) assign(date,fee,row.label+' · processing fee');
 }
 for(const loan of (db.loans||[]).filter(l=>l.payFromAccountId===card.id&&Number(l.balance)>0))for(const date of recurring(loan.nextDueDate,'monthly',start,end))if(!require('../bills/schedule').loanIsScheduled(db,loan.id,date))assign(date,cents(loan.monthlyPayment||0),loan.name);
 if(input.dailyPayWith==='credit'&&dailyCardId===card.id&&Number(input.dailySpend)>0)for(let d=start;d<=end;){assign(d,cents(input.dailySpend),'Estimated everyday card spending');const date=new Date(d+'T12:00:00Z');date.setUTCDate(date.getUTCDate()+1);d=date.toISOString().slice(0,10);}
 for(const charge of input.plannedCharges||[])if(charge.cardId===card.id)assign(charge.date,cents(charge.amount),charge.label);
 const recordPurchase=(date,amount,label)=>{
  const cycle=assign(date,amount,label);
  purchaseDates.push({...cycle,purchaseDate:date,amount:amount/100,account:card.name,accountId:card.id});
  return cycle.dueDate;
 };
 if(selected&&purchase)purchaseDue=recordPurchase(input.purchaseDate,purchase,input.purchaseName||'Proposed purchase');
 for(const row of purchases.filter(row=>row.cardId===card.id))recordPurchase(row.date,row.cents,'Proposed purchase');
 let credit=0;for(const b of [...cycles.values()].sort((a,b)=>a.due.localeCompare(b.due))){const amount=Math.max(0,b.cents-credit);credit=Math.max(0,credit-b.cents);const event={id:'card:'+card.id+':'+b.due,date:b.due<start?start:b.due,label:card.name+' · full statement payment',cents:-amount,kind:'Card payment',cardId:card.id,statementClose:b.close,parts:b.parts,estimated:b.close===estimate.statementCloseDate?!exact:true};if(amount)(event.date<=end?events:after).push(event);}
 details.push({id:card.id,name:card.name,balance:balance/100,statementRemaining:statement/100,estimated:!exact,pastDue:estimate.pastDue,paymentDueDate:estimate.paymentDueDate,nextCloseDate:estimate.nextCloseDate,mode:estimate.mode});
 }
 if(input.payWith==='credit'&&input.cardId&&!cards.some(c=>c.id===input.cardId))throw Error('Choose a card paid from this chequing account.');return {events,after,details,warnings,purchaseDue,purchaseDates};}
module.exports={schedule,validate,add};
