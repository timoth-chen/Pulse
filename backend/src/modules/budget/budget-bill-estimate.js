'use strict';
const {categoryInfo}=require('../categories/categories');
// Derived planning amounts only. Paid occurrences still belong to the month's plan.
function estimatePlans(db,month,today,ignoreManual=false){if(!ignoreManual&&month<today.slice(0,7))return [];const from=month+'-01',endDate=new Date(from+'T12:00:00Z');endDate.setUTCMonth(endDate.getUTCMonth()+1,0);const end=endDate.toISOString().slice(0,10),rows=new Map(),schedule=require('../bills/schedule');
 const add=(category,person,amount,kind,reason,variable=false)=>{if(db.budgetScopeOwner&&!require('../../app/owner-scope').ownerMatches(person,db.budgetScopeOwner))return;if(categoryInfo(category,db.categories).type!=='expense'||!Number.isFinite(amount)||amount<0)return;const key=person+'\0'+category;if(!rows.has(key))rows.set(key,{id:'auto-bills:'+month+':'+key,category,person,targetType:'category',budgetType:'expense',monthlyLimit:0,startMonth:month,endMonth:month,group:kind,estimated:true,source:'bill-schedule',reasons:[],variable:false});const r=rows.get(key);r.monthlyLimit=Math.round((r.monthlyLimit+amount)*100)/100;r.variable||=variable;if(kind==='Flexible')r.group='Flexible';r.reasons.push(reason);};
 const contributions=(db.scheduledTransfers||[]).filter(row=>row.providerBillId&&!row.cancelledOn);
 for(const b of db.bills||[]){if(['paused','cancelled'].includes(b.status)||contributions.some(t=>t.providerBillId===b.id))continue;const recurring={...b,nextDueDate:b.scheduleAnchorDate||b.nextDueDate};let dates=schedule.dates(recurring,from,end).filter(date=>schedule.active(b,date));if(!dates.length&&(b.frequency||'monthly')==='monthly'){const actual=(db.budgetRecordedBillDates?.[b.id]||[]).filter(date=>date>=from&&date<=end&&(!b.endDate||date<=b.endDate)).sort()[0];if(actual)dates=[actual];}for(const date of dates){const group=!['weekly','biweekly','monthly'].includes(b.frequency||'monthly')?'Non-monthly':'Fixed',person=b.person||'',{baseAmount,processingFee:fee}=require('../bills/cost').amounts(b,date),base=baseAmount-require('../bills/cost').coveredBase(b,date,db.scheduledTransfers);if(base)for(const share of require('./budget-shares').allocate(base,b.budgetShares,person))add(b.category||'Uncategorized',share.person,share.amount,group,b.name+' · '+date+(Object.keys(b.budgetShares||{}).length?' · '+b.budgetShares[share.person]+'% share':''),b.kind==='variable');if(fee)for(const share of require('./budget-shares').allocate(fee,b.budgetFeePerson?{[b.budgetFeePerson]:100}:b.budgetShares,person))add('Financial Fees',share.person,share.amount,group,b.name+' · processing fee · '+date,b.kind==='variable');}}
 for(const transfer of db.scheduledTransfers||[]){
  if(transfer.cancelledOn||!transfer.date||(!transfer.chargeAccountId&&!transfer.providerBillId))continue;
  for(const {date} of require('../bills/scheduled-transfers').occurrences({scheduledTransfers:[transfer]},from,end,transfer.fromPerson,transfer.fromPerson)){
   const fee=transfer.chargeAccountId ? require('../bills/cost').amounts(transfer).processingFee : 0;
   if(fee)add('Financial Fees',transfer.fromPerson,fee,'Fixed',transfer.label+' · card processing fee · '+date);
   const bill=db.bills.find(b=>b.id===transfer.providerBillId);
   if(bill && !['paused','cancelled'].includes(bill.status)){
    const amounts=require('../bills/cost').amounts(bill,date);
    for(const share of require('./budget-shares').allocate(amounts.baseAmount,bill.budgetShares,bill.person))
      add(bill.category,share.person,share.amount,'Fixed',bill.name+' · '+date,bill.kind==='variable');
    if(amounts.processingFee)for(const share of require('./budget-shares').allocate(amounts.processingFee,bill.budgetShares,bill.person))
      add('Financial Fees',share.person,share.amount,'Fixed',bill.name+' · provider fee · '+date);
   }
  }
 }
 for(const l of db.loans||[]){if(!(Number(l.balance)>0))continue;for(const date of require('../forecast/dates').recurring(l.paymentBalanceAnchor?.nextDueDate||l.nextDueDate,'monthly',from,end)){if(schedule.loanIsScheduled(db,l.id,date))continue;add(/student/i.test(l.type||l.name)?'Student Loans':/auto|car|hyundai/i.test(l.type||l.name)?'Auto Payment':'Loan Repayment',l.person||'',Number(l.monthlyPayment||0),'Fixed',l.name+' · '+date);}}
 const active=b=>(!b.startMonth||b.startMonth<=month)&&(!b.endMonth||b.endMonth>=month)&&!(b.excludedMonths||[]).includes(month),owner=p=>['joint','household','household / joint'].includes(String(p||'').toLowerCase())?'Household / Joint':p||'';
 return [...rows.values()].filter(r=>ignoreManual||!(db.budgets||[]).some(b=>active(b)&&(!b.person||owner(b.person)===owner(r.person))&&(b.targetType==='parent'?(b.budgetType||'expense')==='expense'&&b.category===categoryInfo(r.category,db.categories).group:b.category===r.category))).map(r=>({...r,estimateLabel:r.variable?'Bills · estimated amount':'Bills · scheduled amount'}));
}
module.exports={estimatePlans};
