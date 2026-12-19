/* Parent caps contain subcategory allocations. Historical amounts are versioned. */
let budgetWorkspace=null,budgetRenderVersion=0,budgetShowEmpty=false;
let budgetModule,budgetSummary,budgetYear,budgetMonthView,budgetCategoryRows,quickBudgetAllocation,closeAdvancedBudget,closeBudgetReview,budgetReviewRequest=0,budgetActions;
function loadBudgetModule(){
 return budgetModule||=import('/dashboard-assets/budget.js').catch(error=>{budgetModule=null;throw error;});
}
function clearBudgetWorkspace(){
 budgetRenderVersion++;
 budgetReviewRequest++;closeBudgetReview?.();closeBudgetReview=null;
 closeAdvancedBudget?.();closeAdvancedBudget=null;
 quickBudgetAllocation?.close();quickBudgetAllocation=null;
 budgetWorkspace=null;
 budgetSummary?.(null);
 budgetYear?.(null);
 budgetCategoryRows?.(null);
 renderBudgetActions(false);
}
function chooseBudgetMonth(month){
 const input=$('budgetMonth');
 if(input.value===month)return;
 clearBudgetWorkspace();
 input.value=month;
 void loadBudgets();
}

const budgetRoot=document.createElement('div');budgetRoot.className='budget-workspace';budgetRoot.innerHTML='<div class="budget-workspace-toolbar"><div id="budgetMonthSlot" class="pulse-dashboard-ui tw:flex tw:flex-wrap tw:items-center tw:gap-2"></div><div id="budgetActions" class="pulse-dashboard-ui tw:flex tw:flex-wrap tw:items-center tw:gap-2"></div></div><p id="budgetWorkspaceStatus" role="status"></p><div id="budgetWorkspaceSummary" class="pulse-dashboard-ui tw:mb-3"></div><div id="budgetWorkspaceTable" class="pulse-dashboard-ui tw:mb-3"></div><details id="budgetYearReview" class="card"><summary>Year review · planned versus actual</summary><div id="budgetYearTable" class="pulse-dashboard-ui"></div></details><button id="budgetShowEmpty" class="text-action">Show categories with no plan or activity</button><p class="muted">Projected money left is a monthly planning estimate, not your bank balance. Cash Outlook tests card due dates and daily cash. Missing imports can understate actual spending.</p>';$('view-budgets').prepend(budgetRoot);$('budgetMonth').value=localToday().slice(0,7);
const budgetScope=()=>selectedOwner?'?scopeOwner='+encodeURIComponent(selectedOwner):'';
function budgetActualClass(actual,available,type='expense'){
 if(type==='income')return actual>0?'amount-pos':actual<0?'amount-neg':'';
 if(actual<0)return 'amount-pos';
 return available>0&&Math.round(actual*100)>Math.round(available*100)?'amount-neg':'';
}
function budgetSections(families=budgetWorkspace.families){const sections=PulseBudgetExpenseSections.sections(combinedBudgetFamilies(families)),flex=sections.find(s=>s.kind==='Flexible');if(budgetWorkspace?.flexPoolSummary)Object.assign(flex,budgetWorkspace.flexPoolSummary);return sections;}
function budgetPoolFor(person){if(!person&&!activeOwnerName()&&budgetWorkspace.flexPoolSummary)return budgetWorkspace.flexPoolSummary;return budgetWorkspace.flexPools?.find(p=>!p.person)||budgetWorkspace.flexPools?.find(p=>p.person===person);}

function budgetPlanRow(row,f,parent=false){
 const category=parent?f.group:row.category,actual=parent?f.actual:row.actual||0,planned=parent?f.planned:row.planned||0;
 const available=parent?f.available:row.available??planned;
 const income=f.type==='income',remaining=income?(parent?f.remaining:row.remaining??Math.max(0,available-actual)):available-actual;
 const kind=parent?(f.parent?.group||(f.kind==='Mixed'?'Flexible':f.kind)):(row.group||f.parent?.group||'Flexible');
 const entry={category,planSection:f.planSection,targetType:parent?'parent':'category',budgetType:f.type,
  person:f.person,amount:planned,group:kind,rollover:parent?f.parent?.rollover:row.rollover,ids:parent?f.parent?.ids||[]:row.ids||[],sharedCap:row.sharedCap};
 if(isBudgetRowHidden(entry))return null;
 const pooled=!income&&kind==='Flexible'&&!!budgetPoolFor(f.person)&&planned===0;
 return {category,key:encodeURIComponent(JSON.stringify(entry)),parent,income,kind,planned,actual,remaining,pooled,
  usesParent:!parent&&!!row.unplanned&&!!(f.parent||f.capMeta),
  actualTone:budgetActualClass(actual,pooled?0:available,f.type),progress:PulseBudgetProgress.describe(actual,available,f.type),
  estimate:row.estimated?(row.estimateLabel||'Estimate from scheduled bills or payroll'):undefined,
  reviewCredit:parent||income||actual>=0?undefined:uniqueSharedBill(category),
  funding:parent?[]:budgetFundingNote(category,f.person,kind),shares:parent?[]:budgetShareControls(category,f.person,kind)};
}

const collapsedBudgetFamilies=new Set();
function renderBudgetWorkspace(d){
 quickBudgetAllocation?.close();quickBudgetAllocation=null;
 budgetWorkspace=d;
 const month=$('budgetMonth').value;
 const families=combinedBudgetFamilies(d.families);
 if(budgetShowEmpty){
  const person=activeOwnerName()||'';
  for(const c of d.catalog.filter(c=>c.type!=='transfer')){
   if(!families.some(f=>f.group===c.group&&f.type===c.type&&f.person===person))
    families.push({key:JSON.stringify([c.group,c.type,person]),group:c.group,type:c.type,person,children:[],actual:0,planned:0,available:0,kind:'Flexible',unallocated:0});
  }
 }
 const modelFamily=f=>{
  const children=f.children||[],active=children.filter(c=>c.planned||c.actual||!c.unplanned)
   .sort((a,b)=>budgetKindRank(a.group)-budgetKindRank(b.group)||a.category.localeCompare(b.category));
  const original=f.capMeta?d.families.find(row=>row.key===f.originalKey):f;
  const parent=original?.parent?budgetPlanRow(original.parent,original,true):null;
  const empty=f.hideEmpty?[]:d.catalog.filter(c=>c.group===f.group&&c.type===f.type&&!active.some(r=>r.category===c.name)&&!f.allCategories?.includes(c.name));
  const key=JSON.stringify([selectedOwner,f.key]);
  const unused=parent?original.unallocated-(original.children||[]).filter(child=>child.unplanned).reduce((sum,child)=>sum+Number(child.actual||0),0):0;
  const context=parent&&original.unallocated?[money(original.unallocated)+' planned for other '+f.group.toLowerCase()+' · '+money(unused)+' remaining']:[];
  return {key,title:f.group+' group',name:f.group,person:f.person,planned:f.planned,actual:f.actual,
   transactions:encodeURIComponent(JSON.stringify({category:f.group,targetType:'parent',person:f.person,budgetType:f.type,...(f.planSection?{categories:children.map(c=>c.category),planSection:f.planSection}:{})})),
   open:!!(f.planned||f.actual)&&!collapsedBudgetFamilies.has(key),rows:[parent,...active.map(c=>budgetPlanRow(c,f))].filter(Boolean),context,
   empty:empty.map(c=>budgetPlanRow({category:c.name,planned:0,actual:0,group:f.planSection||f.parent?.group||'Flexible'},f)).filter(Boolean)};
 };
 const hidden=hiddenBudgetRows();
 const sections=budgetSections(families).map(section=>({...section,
  open:expenseSectionOpen(section.kind),progress:PulseBudgetProgress.describe(section.actual,section.available,'expense'),
  canRestore:hidden.some(row=>row.budgetType==='expense'&&row.group===section.kind),
  pool:section.kind==='Flexible'?budgetPoolRow():undefined,
  families:sortBudgetFamilies(section.families,d.order).map(modelFamily),
 }));
 const scope=ownerScopeVersion,owner=selectedOwner,view=activePulseView;
 const checkScope=()=>{if(scope!==ownerScopeVersion||month!==$('budgetMonth').value||view!==activePulseView)throw Error('The budget month or owner view changed. Reopen the plan to continue.');};
 const refresh=async()=>{document.dispatchEvent(new Event('pulse:financial-records-changed'));if(scope===ownerScopeVersion&&month===$('budgetMonth').value&&view===activePulseView)await loadBudgets();};
 budgetCategoryRows({
  key:JSON.stringify([signedInUser?.id,owner,month]),catalogue:d.catalog,sections,
  income:sortBudgetFamilies(families.filter(f=>f.type==='income'),d.order).map(modelFamily),
  canRestoreIncome:hidden.some(row=>row.budgetType==='income'),onRestore:restoreBudgetRows,
  onFamily:(key,open)=>open?collapsedBudgetFamilies.delete(key):collapsedBudgetFamilies.add(key),
  onSection:(kind,open)=>{
   try{const key=budgetExpenseSectionKey();localStorage.setItem(key,JSON.stringify({...JSON.parse(localStorage.getItem(key)||'{}'),[kind]:open}));}catch{}
  },
  onTransactions:key=>openBudgetTransactions(JSON.parse(decodeURIComponent(key))),
  onAdd:(kind,host)=>addBudgetInline(host,kind),actions:budgetRowActions,onReviewCredit:openBudgetRepayments,
  onAllowance:()=>editBudgetAllocation({targetType:'pool',category:'Flexible',budgetType:'expense',group:'Flexible',amount:0}),
  fields(row){return budgetPlanEntries(row).map(entry=>({label:entry.householdAmount?'Household planned amount':(entry.person?entry.person+' ':'')+'planned amount',value:Number(entry.amount??0),entry}));},
  async save(_row,fields,values){
   checkScope();
   const allocations=fields.flatMap(({entry,value},index)=>value===values[index]?[]:[{...entry,amount:values[index],month,apply:'month'}]);
   if(allocations.length){await post('/api/budget-workspace/allocate-inline'+budgetScope(),{allocations});await refresh();}
  },
  async saveShare(share,values){
   checkScope();
   const budgetShares=Object.fromEntries(share.people.map(({name},index)=>[name,values[index]]));
   await put('/api/budget-workspace/shared-bills/'+encodeURIComponent(share.id)+'/shares'+budgetScope(),{budgetShares,previous:share.previous});
   await refresh();
  },
 });
 budgetSummary({data:d});
}
function renderBudgetActions(loaded){
 budgetActions?.({
  source:openBudgetSources,reorder:reorderBudgetGroups,
  categories:()=>{goView('transactions');transactionToolTab='categories';renderToolTabs();},
  allocate:()=>addBudgetInline($('budgetWorkspaceTable')),
  past:$('budgetMonth').value<localToday().slice(0,7),loaded,
 });
}
async function loadBudgetWorkspace(){
 const version=++budgetRenderVersion,scope=ownerScopeVersion,month=$('budgetMonth').value;
 const current=()=>version===budgetRenderVersion&&scope===ownerScopeVersion&&month===$('budgetMonth').value;
 try{
  const module=await loadBudgetModule();
  if(!current())return;
  budgetSummary||=module.mountBudgetSummary($('budgetWorkspaceSummary'));
  budgetMonthView||=module.mountBudgetMonth($('budgetMonthSlot'));
  budgetActions||=module.mountBudgetActions($('budgetActions'));
  budgetCategoryRows||=module.mountBudgetCategoryRows($('budgetWorkspaceTable'));
  budgetMonthView(month,chooseBudgetMonth);
  renderBudgetActions(false);
  $('budgetWorkspaceStatus').textContent='Loading budget…';
  const query=new URLSearchParams({month,date:localToday()});
  const data=await module.readBudget(signedInUser?.id||'',selectedOwner,'/api/budget-workspace?'+query,api);
  if(!current())return;
  $('budgetWorkspaceStatus').textContent='';
  renderBudgetWorkspace(data);
  renderBudgetActions(true);
  if($('budgetYearReview').open)void loadBudgetYear();
 }catch(error){if(current())$('budgetWorkspaceStatus').textContent=error.message;}
}
$('budgetMonth').onchange=loadBudgets;$('budgetShowEmpty').onclick=()=>{budgetShowEmpty=!budgetShowEmpty;$('budgetShowEmpty').textContent=budgetShowEmpty?'Hide empty categories':'Show categories with no plan or activity';if(budgetWorkspace)renderBudgetWorkspace(budgetWorkspace);};
async function editBudgetAllocation(row){
 const scope=ownerScopeVersion,month=$('budgetMonth').value,view=activePulseView;
 const current=()=>scope===ownerScopeVersion&&month===$('budgetMonth').value&&view===activePulseView;
 try{
  const {mountAdvancedAllocation}=await loadBudgetModule();
  if(!current())return;
  closeAdvancedBudget?.();
  closeAdvancedBudget=mountAdvancedAllocation({
   row:{...row,person:row.person??(selectedOwner==='__joint__'?'Household / Joint':activeOwnerName()||'')},
   month,catalog:budgetWorkspace.catalog.filter(c=>c.type!=='transfer'),
   owners:[{value:'',label:'Everyone'},{value:'Household / Joint',label:'Joint account spending'},...scopeOwners.filter(o=>o.value&&!o.value.startsWith('__'))],
   related:budgetWorkspace.sharedBills.filter(bill=>bill.category===row.category),
   async editBill(id){const {bill}=await api('/api/budget-workspace/shared-bills/'+encodeURIComponent(id));if(current())await billsLifecycle.edit(bill);},
   async save(entry){
    if(!current())throw Error('The budget month or owner view changed. Reopen the allocation.');
    await post('/api/budget-workspace/allocate'+budgetScope(),{...entry,ids:row.ids||[],month});
    document.dispatchEvent(new Event('pulse:financial-records-changed'));
    if(current())await loadBudgets();
   },
   remove:row.ids?.length?()=>confirmBudgetAllocationRemoval(row):undefined,
  });
 }catch(error){if(current())$('budgetWorkspaceStatus').textContent=error.message;}
}
async function loadBudgetYear(){
 const scope=ownerScopeVersion,year=$('budgetMonth').value.slice(0,4);
 const current=()=>scope===ownerScopeVersion&&year===$('budgetMonth').value.slice(0,4);
 try{
  const module=await loadBudgetModule();
  if(!current())return;
  budgetYear||=module.mountBudgetYear($('budgetYearTable'));
  const {months}=await module.readBudget(signedInUser?.id||'',selectedOwner,'/api/budget-workspace/history?year='+year,api);
  if(current())budgetYear({months,navigate:chooseBudgetMonth});
 }catch(error){if(current())budgetYear?.({error:error.message});}
}
$('budgetYearReview').ontoggle=()=>{if($('budgetYearReview').open)loadBudgetYear();};
async function withBudgetReview(open){
 const request=++budgetReviewRequest,month=$('budgetMonth').value,scope=ownerScopeVersion,profile=signedInUser?.id,owner=selectedOwner,view=activePulseView;
 const current=()=>request===budgetReviewRequest&&month===$('budgetMonth').value&&scope===ownerScopeVersion&&profile===signedInUser?.id&&view===activePulseView;
 const check=()=>{if(!current())throw Error('The budget month or owner view changed. Reopen the review.');};
 const url=(path,params={})=>path+'?'+new URLSearchParams({...params,scopeOwner:owner});
 const read=async(path,params,signal)=>{check();const result=await api(url(path,params),{signal});check();return result;};
 const save=async(path,values,method=post)=>{
  check();await method(url(path),values);
  if(current())void loadBudgets();
 };
 try{
  const {loadBudgetReviews}=await loadBudgetModule();
  const reviews=await loadBudgetReviews();
  if(!current())return;
  closeBudgetReview?.();
  closeBudgetReview=open(reviews,{month,read,save,check});
 }catch(error){if(current())$('budgetWorkspaceStatus').textContent=error.message;}
}
function openBudgetSources(){
 return withBudgetReview((review,{month,read,save})=>review.openSourceReview({
  month,
  read:(employer,signal)=>read('/api/budget-workspace/sources',{month,employer,date:localToday()},signal),
  save:items=>save('/api/budget-workspace/sources',{month,items}),
 }));
}
if(!$('view-budgets').classList.contains('hidden')&&signedInUser)loadBudgets();

function budgetKindRank(kind){return ({Fixed:0,Mixed:1,Flexible:2,'Non-monthly':3})[kind]??2;}
function sortBudgetFamilies(families,order=budgetWorkspace?.order||[]){return [...families].sort((a,b)=>budgetKindRank(a.parent?.group||a.kind)-budgetKindRank(b.parent?.group||b.kind)||(order.includes(a.key)?order.indexOf(a.key):order.includes(a.originalKey)?order.indexOf(a.originalKey):10000)-(order.includes(b.key)?order.indexOf(b.key):order.includes(b.originalKey)?order.indexOf(b.originalKey):10000)||a.group.localeCompare(b.group)||a.person.localeCompare(b.person));}
function openBudgetTransactions(row){
 return withBudgetReview((review,{month,read,check})=>review.openBudgetLedger({
  category:row.category,person:row.person||'',month,
  read:(signal)=>read('/api/budget-workspace/transactions',{
   month,category:row.category,level:row.targetType,person:row.person||'',planSection:row.planSection||'',
   ...(Array.isArray(row.categories)?{categories:JSON.stringify(row.categories)}:{}),
  },signal),
  async prepareOpen(id){
   const result=await read('/api/transactions/'+encodeURIComponent(id));
   return ()=>{
    try{check();}catch{return;}
    goView('transactions');
    void openTransactionDetail(result.transaction);
   };
  },
 }));
}
function reorderBudgetGroups(){
 if(!budgetWorkspace)return;
 const families=[...sortBudgetFamilies(budgetWorkspace.families.filter(row=>row.type==='income')),
  ...PulseBudgetExpenseSections.sections(budgetWorkspace.families).flatMap(section=>sortBudgetFamilies(section.families))];
 const rows=families.map(row=>({
  key:row.key,name:row.group,person:row.person,kind:row.parent?.group||row.kind,
  section:row.type+':'+budgetKindRank(row.parent?.group||row.kind),
 }));
 return withBudgetReview((review,{save})=>review.openOrderReview({rows,save:order=>save('/api/budget-workspace/order',{order},put)}));
}

document.addEventListener('pulse-bill-saved',()=>{if(!$('view-budgets').classList.contains('hidden'))loadBudgets();});

function budgetExpenseSectionKey(){return 'pulse-budget-sections:'+(signedInUser?.id||'local')+':'+(selectedOwner||'everyone');}
function expenseSectionOpen(kind){try{const saved=JSON.parse(localStorage.getItem(budgetExpenseSectionKey())||'{}');if(typeof saved[kind]==='boolean')return saved[kind];}catch{}return false;}
function budgetPoolRow(){
 const pool=budgetWorkspace.flexPoolSummary;
 if(!pool)return undefined;
 const {planned,actual,remaining}=pool;
 const row={category:'Flexible allowance',key:encodeURIComponent(JSON.stringify({category:'Flexible',targetType:'pool',budgetType:'expense',person:activeOwnerName()||'',group:'Flexible'})),
  parent:false,income:false,kind:'Flexible',planned,actual,remaining,actualTone:budgetActualClass(actual,pool.available),pooled:false,usesParent:false,
  progress:PulseBudgetProgress.describe(actual,pool.available,'expense'),funding:[],shares:[]};
 const reserved=Math.max(0,pool.available-pool.allocated);
 return {row,reserved,spent:pool.unallocatedSpent,remaining:reserved-pool.unallocatedSpent};
}

function bindBudgetCategorySearch(select){
 if(select.dataset.sharedCategorySelect)return;
 select.dataset.sharedCategorySelect='true';
 void loadCategoryGlyphs().then(({mountLegacyCategorySelect})=>{
   if(!select.isConnected){delete select.dataset.sharedCategorySelect;return;}
   mountLegacyCategorySelect(select,()=>select.categoryCatalog||budgetWorkspace?.catalog||transactionCategories);
 }).catch(()=>{delete select.dataset.sharedCategorySelect;});
}
// Everyone combines household categories. Individual views retain recorded ownership.
function combinedBudgetFamilies(families){if(activeOwnerName())return families;const map=new Map(),other=[];for(const f of families){if(f.parent){other.push(f);continue;}const key=f.type+'\0'+f.group;if(!map.has(key))map.set(key,{...f,key:'combined\0'+key,person:'',children:[],actual:0,planned:0,available:0,carry:0,remaining:0,unallocated:0});const out=map.get(key);for(const field of ['actual','planned','available','carry','remaining','unallocated'])out[field]=Math.round((out[field]+Number(f[field]||0))*100)/100;for(const c of f.children){let child=out.children.find(r=>r.category===c.category&&r.group===c.group);if(!child){child={...c,person:'',ids:[],planned:0,actual:0,available:0,carry:0,remaining:0};out.children.push(child);}for(const field of ['actual','planned','available','carry','remaining'])child[field]=Math.round((child[field]+Number(c[field]||0))*100)/100;child.ids.push(...(c.ids||[]));child.unplanned=child.unplanned&&c.unplanned;}}return [...map.values(),...other];}

function openBudgetRepayments(billId){
 return withBudgetReview((review,{read,save})=>review.openContributionReview({
  read:signal=>read('/api/budget-workspace/repayments/'+encodeURIComponent(billId),{},signal),
  save:link=>save('/api/budget-workspace/repayment',{billId,...link}),
 }));
}

function sharedCapEditRow(row){
 const cap=row.sharedCap;
 return cap?{...row,person:cap.person,amount:cap.amount,rollover:cap.rollover,ids:[cap.id],householdAmount:true}:row;
}

function budgetPlanEntries({key}){
 const row=JSON.parse(decodeURIComponent(key));
 if(row.sharedCap)return [sharedCapEditRow(row)];
 if(row.targetType==='pool'){
   const entry=person=>{
     const pool=budgetWorkspace.flexPools?.find(item=>item.person===person);
     return {...row,person,amount:pool?.planned??0,ids:pool?.ids||[]};
   };
   const combined=budgetWorkspace.flexPools?.some(item=>!item.person);
   const people=scopeOwners.filter(owner=>owner.value&&!owner.value.startsWith('__')).map(owner=>entry(owner.value));
   return !selectedOwner&&!combined&&people.length?people:[entry(selectedOwner==='__joint__'?'Household / Joint':activeOwnerName()||'')];
 }
 if(selectedOwner||row.person||row.targetType!=='category')return [row];
 const entries=budgetWorkspace.families.flatMap(f=>
    f.children.filter(c=>c.category===row.category&&c.group===row.group&&(!c.unplanned||c.actual))
      .map(c=>({...row,person:f.person,amount:c.planned,ids:c.ids||[],unplanned:c.unplanned})));
 const planned=entries.filter(entry=>!entry.unplanned);
 const eligible=planned.length?planned:entries;
 const owners=eligible.filter((entry,index)=>eligible.findIndex(other=>other.person===entry.person)===index);
 return owners.length?owners:[row];
}

function uniqueSharedBill(category){
 const matches=budgetWorkspace.sharedBills.filter(bill=>bill.shared&&bill.category===category);
 return matches.length===1?matches[0].id:undefined;
}

function budgetBillsForRow(category,person,kind){
 return (budgetWorkspace.sharedBills||[]).filter(bill=>{
   if(bill.category!==category)return false;
   const fixedOverride=bill.group==='Flexible'&&budgetWorkspace.families.some(family=>
     (!person||family.person===person||!family.person)&&
     family.children.some(child=>child.category===category&&child.group==='Fixed'&&(child.ids?.length||child.sharedCap)));
   return kind===(fixedOverride?'Fixed':bill.group);
 });
}

function budgetFundingNote(category,person,kind){
 return budgetBillsForRow(category,person,kind).filter(bill=>bill.funding).map(({name,funding})=>
   name+' · '+money(funding.paid)+' contributed · '+money(funding.charged)+' charged'+(funding.overpaid?' · '+money(funding.overpaid)+' unapplied':''));
}
function budgetShareControls(category,person,kind){
 return budgetBillsForRow(category,person,kind).filter(bill=>bill.shared).map(b=>{
   const shares=Object.entries(b.shares);
   const names=[...new Set([...Object.keys(b.shares),...scopeOwners.filter(o=>o.value&&!o.value.startsWith('__')).map(o=>o.value)])];
   const people=names.map(name=>({name,value:b.shares[name]??0}));
   const rates=person&&b.shares[person]!=null?b.shares[person]+'%':shares.map(([,percent])=>percent+'%').join(' / ');
   const card=budgetWorkspace.cardShares?.[b.id];
   const evidence=card?'Your card share '+money(card.own)+(card.unreimbursed?' · '+money(card.unreimbursed)+' awaiting repayment':''):'';
   return {id:b.id,label:'Edit split for '+b.name+': '+rates,description:b.name+' · '+shares.map(([name,percent])=>name+' '+percent+'%').join(', '),rate:rates,amount:b.amount,people,previous:b.shares,evidence};
 });
}

function budgetRowActions({key}){
 const row=JSON.parse(decodeURIComponent(key));
 const actions=[];
 const add=(label,run,danger=false)=>actions.push({label,run,danger});
 add('Set budget limit or rollover',()=>editBudgetAllocation(sharedCapEditRow(row)));
 const bills=budgetBillsForRow(row.category,row.person,row.group);
 for(const bill of bills){
   const suffix=bills.length>1?' · '+bill.name:'';
   const people=scopeOwners.filter(owner=>owner.value&&!owner.value.startsWith('__'));
   if(people.length>=2)add((bill.shared?'Stop sharing bill':'Share bill equally')+suffix,async()=>{
     const cents=Math.floor(10000/people.length),remainder=10000-cents*people.length;
     const budgetShares=bill.shared?{}:Object.fromEntries(people.map((owner,index)=>[owner.value,(cents+(index<remainder?1:0))/100]));
     try{await put('/api/bills/'+encodeURIComponent(bill.id)+budgetScope(),{budgetShares});await loadBudgets();}
     catch(error){$('budgetWorkspaceStatus').textContent=error.message;}
   });
   if(bill.shared)add('Manage shared contributions'+suffix,()=>openBudgetRepayments(bill.id));
   add('Edit bill'+suffix,async()=>{
     try{const {bill:record}=await api('/api/budget-workspace/shared-bills/'+encodeURIComponent(bill.id));await billsLifecycle.edit(record);}
     catch(error){$('budgetWorkspaceStatus').textContent=error.message;}
   });
 }
 add('Hide row',()=>{
   saveHiddenBudgetRows([...hiddenBudgetRows(),{category:row.category,person:row.person,budgetType:row.budgetType,group:row.group}]);
   if(budgetWorkspace)renderBudgetWorkspace(budgetWorkspace);
   $('budgetWorkspaceStatus').textContent='Row hidden. Amounts still count in totals.';
 });
 if(row.ids?.length||row.sharedCap&&(!selectedOwner||row.sharedCap.person===activeOwnerName()))add('Remove allocation',()=>confirmBudgetAllocationRemoval(sharedCapEditRow(row)),true);
 return actions;
}

function confirmBudgetAllocationRemoval(row){
 return withBudgetReview((review,{month,save})=>review.openAllocationRemoval({
  category:row.category,month,
  remove:()=>save('/api/budget-workspace/remove',{ids:row.ids,month,confirm:true}),
 }));
}

function budgetHiddenRowsKey(){
 return 'pulse-budget-hidden:'+JSON.stringify([signedInUser?.id,selectedOwner,$('budgetMonth').value]);
}
function hiddenBudgetRows(){
 try{return JSON.parse(localStorage.getItem(budgetHiddenRowsKey())||'[]');}catch{return [];}
}
function saveHiddenBudgetRows(rows){localStorage.setItem(budgetHiddenRowsKey(),JSON.stringify(rows));}
function isBudgetRowHidden(row){
 return hiddenBudgetRows().some(saved=>saved.category===row.category&&saved.person===row.person&&saved.budgetType===row.budgetType&&saved.group===row.group);
}
function restoreBudgetRows(type,group){
 saveHiddenBudgetRows(hiddenBudgetRows().filter(row=>row.budgetType!==type||(group&&row.group!==group)));
 if(budgetWorkspace)renderBudgetWorkspace(budgetWorkspace);
}

async function addBudgetInline(host,section){
 if(!budgetWorkspace)return;
 if(quickBudgetAllocation?.host.isConnected&&quickBudgetAllocation.host.parentElement===host){
  quickBudgetAllocation.focus();
  return;
 }
 const scope=ownerScopeVersion,month=$('budgetMonth').value,data=budgetWorkspace;
 const current=()=>scope===ownerScopeVersion&&month===$('budgetMonth').value&&data===budgetWorkspace;
 try{
  const {mountQuickAllocation}=await loadBudgetModule();
  if(!current()||!host.isConnected)return;
  quickBudgetAllocation?.close();
  quickBudgetAllocation=mountQuickAllocation(host,{
   catalog:data.catalog.filter(category=>section?category.type==='expense':category.type!=='transfer'),
   async save(entry,amount){
    if(!current())throw Error('The budget month or profile changed. Reopen the allocation.');
    await post('/api/budget-workspace/allocate'+budgetScope(),{
     ...entry,month,apply:'month',person:selectedOwner==='__joint__'?'Household / Joint':activeOwnerName()||'',
     group:section||'Flexible',amount,
    });
    if(current())await loadBudgets();
   },
  });
  quickBudgetAllocation.focus();
 }catch(error){if(current())$('budgetWorkspaceStatus').textContent=error.message;}
}

const nativeCategoryControls='select[name="category"],select[name="replacement"],#feeBaseCategory,#fCategory';
const categoryValueFields='#blCategory,#bulkTxCategory,input[name="splitBase"],input[name="splitFee"]';

function bindCategoryValueField(field){
 if(field.categoryValuePicker)return;
 const select=document.createElement('select');
 select.setAttribute('aria-label','Category');
 field.before(select);
 field.classList.add('sr-only');field.tabIndex=-1;field.setAttribute('aria-hidden','true');
 bindBudgetCategorySearch(select);
 const refresh=(catalog=[])=>{
   const current=field.value;
   if(catalog.length)select.categoryCatalog=catalog;
   select.replaceChildren(new Option(current||'Choose category',current));
   for(const category of catalog)if(category.name!==current)select.add(new Option(category.name,category.name));
   select.value=current;
 };
 field.categoryValuePicker={refresh};
 select.onchange=()=>{
   field.value=select.value;field.dispatchEvent(new Event('input',{bubbles:true}));field.dispatchEvent(new Event('change',{bubbles:true}));
 };
 field.addEventListener('change',()=>refresh(select.categoryCatalog));
 select.addEventListener('pulse-category-open',async()=>{
   try{refresh((await api('/api/categories')).categories);}catch{ /* Keep the current choice available. */ }
 });
 refresh();
}
function enhanceNativeCategoryControls(root){
 if(root.nodeType!==Node.ELEMENT_NODE)return;
 if(root.matches(nativeCategoryControls))bindBudgetCategorySearch(root);
 if(root.matches(categoryValueFields))bindCategoryValueField(root);
 root.querySelectorAll(nativeCategoryControls).forEach(bindBudgetCategorySearch);
 root.querySelectorAll(categoryValueFields).forEach(bindCategoryValueField);
}
enhanceNativeCategoryControls(document.body);
new MutationObserver(records=>{
 for(const record of records){
   if(record.type==='attributes'&&record.target.open){
     record.target.querySelectorAll(categoryValueFields).forEach(field=>field.categoryValuePicker?.refresh());
   }
   for(const node of record.addedNodes)enhanceNativeCategoryControls(node);
 }
}).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open']});
