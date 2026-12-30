'use strict';
const {categoryInfo,categoryCatalog,flowKind,expand}=require('../categories/categories');
const cents=n=>Math.round(Number(n||0)*100),money=n=>Math.round(n)/100,validMonth=m=>/^\d{4}-(0[1-9]|1[0-2])$/.test(m||'');
const next=(m,n=1)=>{const d=new Date(m+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+n);return d.toISOString().slice(0,7);};
function setting(b,month){const active=(!b.startMonth||b.startMonth<=month)&&(!b.endMonth||b.endMonth>=month)&&!(b.excludedMonths||[]).includes(month);let amount=Number(b.monthlyLimit||0),kind=b.group||'Flexible',rollover=!!b.rollover;for(const key of Object.keys(b.planHistory||{}).sort())if(key<=month){amount=Number(b.planHistory[key].amount);kind=b.planHistory[key].group||kind;rollover=b.planHistory[key].rollover??rollover;}return {rollover:b.rolloverOverrides?.[month]??rollover,amount:active?Number(b.overrides?.[month]??amount):0,kind:b.groupOverrides?.[month]||kind,active};}
const normalizePerson=(db,p)=>['joint','household','household / joint','__joint__'].includes(String(p||'').toLowerCase())?'Household / Joint':db.users?.find(u=>u.name.toLowerCase()===String(p||'').toLowerCase())?.name||p||'';
const personFor=(t,db)=>normalizePerson(db,t.person||db.accounts.find(a=>a.name===t.account)?.person||'');
// One fixed category limit for a shared variable bill is the household cap.
function sharedFixedCaps(db, month) {
  const budgets = db.budgetOriginalAllocations || db.budgets || [];
  const caps = [];
  for (const bill of db.bills || []) {
    if (bill.kind !== 'variable' || ['paused','cancelled'].includes(bill.status) ||
        !Object.keys(bill.budgetShares || {}).length) continue;
    if (db.bills.filter(other => other.category === bill.category &&
        !['paused','cancelled'].includes(other.status)).length !== 1) continue;
    const records = budgets.filter(b => !b.estimated && (b.targetType || 'category') === 'category' &&
      b.category === bill.category && setting(b, month).active);
    if (records.length !== 1) continue;
    const [record] = records;
    const plan = setting(record, month);
    if (plan.kind !== 'Fixed' || (record.person && normalizePerson(db, record.person) !== normalizePerson(db, bill.person))) continue;
    caps.push({bill, record, plan});
  }
  return caps;
}

function shareFixedAllocations(db, month) {
  const projected = [...db.budgets];
  for (const {bill, record, plan} of sharedFixedCaps(db, month)) {
    const index = projected.findIndex(budget => budget.id === record.id);
    if (index >= 0) projected.splice(index, 1);
    for (const share of require('./budget-shares').allocate(plan.amount, bill.budgetShares, bill.person)) {
      if (db.budgetScopeOwner && !require('../../app/owner-scope').ownerMatches(share.person, db.budgetScopeOwner)) continue;
      projected.push({
        id: record.id, category: record.category, targetType: 'category', budgetType: 'expense',
        person: share.person, group: 'Fixed', monthlyLimit: share.amount, startMonth: month, endMonth: month,
        sharedCap:{id:record.id,person:record.person||'',amount:plan.amount,rollover:plan.rollover}
      });
    }
  }
  return projected;
}

// A fixed category limit can cover a matched variable bill without absorbing unrelated purchases.
function transactionPlanGroup(db, transaction, month) {
  const group = transaction.budgetPlanGroup || 'Flexible';
  if (group !== 'Flexible' || !transaction.budgetBillId) return group;
  const person = personFor(transaction, db);
  const fixed = (db.budgets || []).some(budget => {
    if (budget.estimated || (budget.targetType || 'category') !== 'category' ||
        budget.category !== transaction.category ||
        (budget.person && normalizePerson(db, budget.person) !== person)) return false;
    const plan = setting(budget, month);
    return plan.active && plan.kind === 'Fixed';
  });
  const shared = sharedFixedCaps(db, month).some(({bill})=>
    bill.id===transaction.budgetBillId && bill.category===transaction.category && bill.budgetShares[person]>0);
  return fixed || shared ? 'Fixed' : group;
}
// An owner-confirmed month is a planning period, not an invented purchase day.
const expensePeriod = entry => entry.settlement?.expenseMonth || entry.date.slice(0,7);
function categoryWorkspace(db,month,today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto'}).format(new Date()),capture){if(!validMonth(month))throw Error('Choose a valid month.');db={...db,budgets:shareFixedAllocations(db,month)};db={...db,budgets:[...db.budgets.filter(b=>b.targetType!=='pool'),...require('./budget-paycheck-estimate').estimatePlans(db,month,today),...require('./budget-bill-estimate').estimatePlans(db,month,today)]};const catalog=categoryCatalog(db),transactions=expand(db.transactions.filter(t=>!t.pending&&!t.hidden)).filter(t=>flowKind(t,db.categories)!=='transfer'),plans=[],map=new Map();for(const b of db.budgets){if(!setting(b,month).active)continue;const type=b.targetType==='parent'?'parent':'category',kind=type==='parent'?(b.budgetType||'expense'):categoryInfo(b.category,db.categories).type;if(kind==='transfer')continue;const owner=normalizePerson(db,b.person),key=[owner,kind,type,b.category].join('\0');if(!map.has(key)){const p={id:b.id,ids:[],records:[],category:b.category,targetType:type,type:kind,person:owner};map.set(key,p);plans.push(p);}const p=map.get(key);if(b.sharedCap)p.sharedCap=b.sharedCap;else if(!b.estimated)p.ids.push(b.id);p.records.push(b);}
 const matches=(p,t)=>(!(db.budgetBillCategories||[]).includes(t.category)||t.amount>=0||p.targetType==='parent'||p.records.some(b=>setting(b,month).kind===transactionPlanGroup(db,t,month)))&&flowKind(t,db.categories)===p.type&&(!p.person||personFor(t,db).toLowerCase()===p.person.toLowerCase())&&(p.targetType==='parent'?categoryInfo(t.category,db.categories).group===p.category:t.category===p.category);
 for(const p of plans){const settings=p.records.map(b=>setting(b,month));p.planned=money(settings.reduce((s,r)=>s+cents(r.amount),0));p.group=settings[0].kind;p.rollover=settings.every(r=>r.rollover)&&p.type==='expense';p.estimated=p.records.every(b=>b.estimated);p.estimateMonths=p.records[0].estimateMonths||0;p.estimateLabel=p.records[0].estimateLabel||'';p.source=p.records.map(b=>b.source).find(Boolean)||'manual';p.duplicatePlans=p.records.length>1;p.actual=money(transactions.filter(t=>expensePeriod(t)===month&&matches(p,t)).reduce((s,t)=>s+(p.type==='income'?1:-1)*cents(t.amount),0));let carry=0;if(p.rollover){const starts=p.records.map(b=>b.startMonth||month).sort();let guard=0;for(let m=starts[0];m<month&&guard++<1200;m=next(m)){const assigned=p.records.reduce((s,b)=>s+cents(setting(b,m).amount),0),spent=transactions.filter(t=>expensePeriod(t)===m&&matches(p,t)).reduce((s,t)=>s-cents(t.amount),0);if(p.records.every(b=>setting(b,m).rollover))carry+=assigned-spent;else carry=0;}}p.carry=money(carry);p.available=money(cents(p.planned)+carry);p.remaining=p.type==='income'?Math.max(0,money(cents(p.available)-cents(p.actual))):money(cents(p.available)-cents(p.actual));}
 // A transaction belongs to its most specific owner plan, then to a shared plan.
 const families=new Map(),family=(group,type,owner)=>{const key=[owner,type,group].join('\0');if(!families.has(key)){const c=catalog.find(c=>c.group===group&&c.type===type);families.set(key,{key,group,type,person:owner,color:c?.color||'#8fa0d2',children:[],actual:0,planned:0,carry:0,kind:'Flexible'});}return families.get(key);};
 for(const p of plans){const group=p.targetType==='parent'?p.category:categoryInfo(p.category,db.categories).group,f=family(group,p.type,p.person);if(p.targetType==='parent')f.parent=p;else f.children.push({...p,actual:0});}
 const unplanned=new Map();for(const t of transactions.filter(t=>expensePeriod(t)===month)){const info=categoryInfo(t.category,db.categories),specific=plans.filter(p=>matches(p,t)).sort((a,b)=>Number(!!b.person)-Number(!!a.person)||Number(a.targetType==='parent')-Number(b.targetType==='parent'))[0],owner=specific?.person??personFor(t,db),f=family(info.group,info.type,owner),amount=(info.type==='income'?1:-1)*cents(t.amount);f.actual+=amount;const transactionKind=(db.budgetBillCategories||[]).includes(t.category)&&t.amount<0?transactionPlanGroup(db,t,month):null;const child=f.children.find(c=>c.category===t.category&&(!transactionKind||c.group===transactionKind));if(capture)capture(t,info,owner,child?.group||transactionKind||f.parent?.group||'Flexible');if(child)child.actual+=amount;else{const key=f.key+'\0'+t.category+'\0'+(transactionKind||f.parent?.group||'Flexible');if(!unplanned.has(key))unplanned.set(key,{id:null,ids:[],category:t.category,targetType:'category',type:info.type,person:owner,planned:0,available:0,carry:0,actual:0,remaining:0,group:transactionKind||f.parent?.group||'Flexible',familyKey:f.key,unplanned:true});unplanned.get(key).actual+=amount;}}
 for(const [key,p]of unplanned){p.actual=money(p.actual);p.remaining=p.type==='income'?0:-p.actual;families.get(p.familyKey).children.push(p);}
 const groups={Fixed:{planned:0,actual:0},Flexible:{planned:0,actual:0},'Non-monthly':{planned:0,actual:0}},totals={plannedIncome:0,actualIncome:0,plannedExpenses:0,actualExpenses:0,allocatedChildren:0,unplannedSpending:0};
 for(const f of families.values()){for(const c of f.children)if(!c.unplanned){c.actual=money(c.actual);c.remaining=f.type==='income'?Math.max(0,money(cents(c.available)-cents(c.actual))):money(cents(c.available)-cents(c.actual));}f.actual=money(f.actual);const assigned=f.children.filter(c=>!c.unplanned),childTotal=assigned.reduce((s,c)=>s+cents(c.planned),0);f.planned=f.parent?f.parent.planned:money(childTotal);f.carry=f.parent?f.parent.carry:money(assigned.reduce((s,c)=>s+cents(c.carry),0));f.available=money(cents(f.planned)+cents(f.carry));f.remaining=f.type==='income'?(f.parent?Math.max(0,money(cents(f.available)-cents(f.actual))):money(f.children.reduce((n,c)=>n+cents(c.remaining),0))):money(cents(f.available)-cents(f.actual));f.unallocated=money(cents(f.planned)-childTotal);f.overAllocated=f.unallocated<0;f.kind=f.parent?.group||assigned[0]?.group||'Flexible';if(assigned.some(c=>c.group!==f.kind))f.kind='Mixed';f.children.sort((a,b)=>a.category.localeCompare(b.category));if(f.type==='income'){totals.plannedIncome+=cents(f.planned);totals.actualIncome+=cents(f.actual);}else{totals.plannedExpenses+=cents(f.planned);totals.actualExpenses+=cents(f.actual);if(!f.parent)totals.unplannedSpending+=f.children.filter(c=>c.unplanned).reduce((s,c)=>s+cents(c.actual),0);for(const c of assigned){groups[c.group]||={planned:0,actual:0};groups[c.group].planned+=cents(c.planned);groups[c.group].actual+=cents(c.actual);}const remainder=f.parent?Math.max(0,cents(f.planned)-childTotal):0,restActual=cents(f.actual)-assigned.reduce((s,c)=>s+cents(c.actual),0),kind=f.parent?.group||'Flexible';groups[kind]||={planned:0,actual:0};groups[kind].planned+=remainder;groups[kind].actual+=restActual;}}
 for(const key of Object.keys(totals))totals[key]=money(totals[key]);for(const g of Object.values(groups)){g.planned=money(g.planned);g.actual=money(g.actual);g.remaining=money(cents(g.planned)-cents(g.actual));}
 const projectedIncome=[...families.values()].filter(f=>f.type==='income').reduce((n,f)=>n+(f.parent?cents(Math.max(f.planned,f.actual)):f.children.reduce((sum,c)=>sum+cents(Math.max(c.planned,c.actual)),0)),0),projectedExpenses=[...families.values()].filter(f=>f.type==='expense').reduce((n,f)=>n+f.children.filter(c=>!c.unplanned).reduce((s,c)=>s+cents(Math.max(c.planned,c.actual)),0)+Math.max(f.parent?Math.max(0,cents(f.unallocated)):0,f.children.filter(c=>c.unplanned).reduce((s,c)=>s+cents(c.actual),0)),0);
 totals.leftToAllocate=money(cents(totals.plannedIncome)-cents(totals.plannedExpenses));totals.actualLeft=money(cents(totals.actualIncome)-cents(totals.actualExpenses));const past=month<today.slice(0,7);totals.projectedLeft=past?totals.actualLeft:money(projectedIncome-projectedExpenses);return {month,past,totals,groups,families:[...families.values()].sort((a,b)=>a.type.localeCompare(b.type)||a.group.localeCompare(b.group)||a.person.localeCompare(b.person)),catalog,historyNote:'Recorded transactions only. Incomplete imports understate actual spending. Projected left uses at least each expense allocation and spending already above it; it is not a bank balance.'};}
function workspace(db,month,today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto'}).format(new Date())){return require('./budget-flex-pool').apply(db,categoryWorkspace(db,month,today),month,today,setting,categoryWorkspace);}
function upsert(db,input,id){const month=input.month;if(!validMonth(month)||!['month','future'].includes(input.apply||'month'))throw Error('Choose a month and application scope.');const targetType=input.targetType==='pool'?'pool':input.targetType==='parent'?'parent':'category',category=String(input.category||'').trim(),person=normalizePerson(db,String(input.person||'')),type=input.budgetType||categoryInfo(category,db.categories).type,group=input.group||'Flexible',amount=Number(input.amount);if(!category||!['income','expense'].includes(type)||!['Fixed','Flexible','Non-monthly'].includes(group)||!Number.isFinite(amount)||amount<0||amount>1e10||person&&!['Household / Joint','Joint'].includes(person)&&!db.users.some(u=>u.name===person))throw Error('Choose a category, owner, nonnegative amount and planning group.');if(targetType==='pool'&&(category!=='Flexible'||type!=='expense'||group!=='Flexible'))throw Error('Choose the overall Flexible allowance.');const catalog=categoryCatalog(db);if(targetType==='category'&&!catalog.some(c=>c.name===category&&c.type===type)||targetType==='parent'&&!catalog.some(c=>c.group===category&&c.type===type))throw Error('Create the category first.');if(input.ids!==undefined){if(!Array.isArray(input.ids)||input.ids.some(key=>!db.budgets.some(b=>b.id===key)))throw Error('Choose existing allocations to edit.');for(const old of db.budgets.filter(b=>input.ids.includes(b.id)))if((old.targetType||'category')!==targetType||old.category!==category||normalizePerson(db,old.person)!==person){if(input.apply==='month')old.excludedMonths=[...new Set([...(old.excludedMonths||[]),month])];else old.endMonth=next(month,-1);}}const keyMatch=b=>(b.targetType||'category')===targetType&&b.category===category&&normalizePerson(db,b.person)===person&&(!b.endMonth||b.endMonth>=month);let b=db.budgets.find(keyMatch);if(!b){b={id:id(),category,targetType,budgetType:type,person,monthlyLimit:0,startMonth:month,...((input.apply||'month')==='month'?{endMonth:month}:{}),group,overrides:{},planHistory:{},rollover:false};db.budgets.push(b);}else if(!b.planHistory?.[b.startMonth||month])b.planHistory={...(b.planHistory||{}),[b.startMonth||month]:{amount:Number(b.monthlyLimit||0),group:b.group||'Flexible',rollover:!!b.rollover}};for(const duplicate of db.budgets.filter(x=>x!==b&&keyMatch(x)))duplicate.endMonth=next(month,-1);if(b.startMonth&&b.startMonth>month)b.startMonth=month;if(b.excludedMonths)b.excludedMonths=b.excludedMonths.filter(m=>m!==month);if(input.apply==='future'){delete b.endMonth;b.planHistory={...(b.planHistory||{}),[month]:{amount,group,rollover:input.rollover??setting(b,month).rollover}};delete b.overrides?.[month];delete b.groupOverrides?.[month];}else{b.overrides={...(b.overrides||{}),[month]:amount};b.groupOverrides={...(b.groupOverrides||{}),[month]:group};}if(input.rollover!==undefined&&input.apply!=='future')b.rolloverOverrides={...(b.rolloverOverrides||{}),[month]:!!input.rollover};if(['bills','payroll'].includes(input.source))b.source=input.source;const result=workspace(db,month),bad=result.families.find(f=>f.overAllocated);if(bad)throw Error('Subcategory allocations exceed the '+bad.group+' parent allocation. Raise the parent or reduce a subcategory.');if(result.flexPoolSummary?.overAllocated)throw Error('Flexible category allocations exceed the overall allowance. Raise the allowance or reduce a category allocation.');return b;}
function ledger(db, query, today) {
 const { month, category, person, level, planSection, account } = query;
 const categories=query.categories?JSON.parse(query.categories):null;
 if(categories!==null&&(!Array.isArray(categories)||categories.length>300||categories.some(c=>typeof c!=='string')))
  throw Error('Choose valid section categories.');
 const rows=[];
 categoryWorkspace(db,month,today,(entry,info,owner,group)=>{
  if((person&&owner!==person)||(account&&entry.account!==account)||
    (planSection&&planSection!==group)||(categories&&!categories.includes(entry.category))||
    (level==='parent'?info.group!==category:entry.category!==category))return;
  rows.push({id:entry.id,date:entry.budgetSourceDate||entry.date,merchant:entry.displayName||entry.merchant,
    account:entry.account,person:entry.person,category:entry.category,amount:entry.amount,
    budgetRepayment:!!entry.budgetRepayment,sourceAmount:entry.sourceAmount,fundedBy:entry.fundedBy,
    tags:entry.tags,allocationId:entry.allocationId,posted:true,type:info.type,outsideExpense:entry.outsideExpense});
 });
 rows.sort((a,b)=>b.date.localeCompare(a.date));
 return {month,category,rows,actual:money(rows.reduce((sum,row)=>sum+cents(row.amount)*(row.type==='income'?1:-1),0))};
}
function billDetails(db, bill, month) {
 const {dates}=require('../bills/schedule');
 const from=month+'-01',through=next(month)+'-01';
 const due=dates({...bill,nextDueDate:bill.scheduleAnchorDate||bill.nextDueDate},from,through).find(d=>d<through);
 const paid=(db.postedShares||[]).find(row=>row.billId===bill.id&&row.month===month);
 const expected=due&&require('../bills/cost').amounts({...bill,occurrenceAmounts:undefined},due).baseAmount;
 const {occurrence,splitPayments}=require('../bills/settlements');
 const state=due&&bill.kind==='variable'?occurrence(bill,due,splitPayments(db),db.billPayments):undefined;
 const matched=paid?.verifiedProviderCharge||state?.status==='paid';
 const billed=due&&(bill.occurrenceAmounts?.[due]??state?.payments.find(row=>row.providerBase!=null)?.providerBase??
   (matched?paid?.charged:undefined));
 return {group:!['weekly','biweekly','monthly'].includes(bill.frequency||'monthly')?'Non-monthly':'Fixed',
   ...(paid&&{postedShare:paid}),...(bill.kind==='variable'&&due&&{utility:{due,expected,billed,
     paid:paid?.charged??(state.settled||undefined), outstanding:matched?0:state.status==='asserted'?undefined:state.remaining,
     awaitingMatch:!matched&&state.status==='asserted', partial:!matched&&state.status==='partial'}})};
}
module.exports={ledger,billDetails,workspace,upsert,setting,validMonth,next,transactionPlanGroup};
