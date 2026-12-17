let insightModule,renderEntityInsight;
let transactionInsightContext=null,transactionInsightRevision=0,transactionInsightPeriod='monthly',transactionChartRange=null;
function bindTransactionEntities(){document.querySelectorAll('[data-entity-kind]').forEach(b=>b.onclick=e=>{e.stopPropagation();openTransactionEntity(b.dataset.entityKind,b.dataset.entityName,b.dataset.entityId);});}
function clearTransactionInsight(){const ownedCategory=transactionInsightContext?.kind==='category'&&$('fCategory').value===transactionInsightContext.name;transactionInsightContext=null;transactionChartRange=null;transactionInsightRevision++;renderEntityInsight?.(null);$('view-transactions').classList.remove('has-entity-insight');$('transactionInsight').classList.add('hidden');transactionMerchantFilter='';if(ownedCategory)$('fCategory').value='';}
async function openTransactionEntity(kind,name,id,restore=false,dates=null){if(kind==='account'){if(!id){$('transactionMsg').textContent='This account is not available in the selected owner view.';return;}goView('accounts');await openAccountDetail('account:'+id);return;}const previousRestore=restoringPage;
 if(!restore)clearTransactionInsight();
 restoringPage=true;
 try{
 goView('transactions');
 transactionInsightContext={kind,name};transactionChartRange=null;
 if(dates){$('txFrom').value=dates.from||'';$('txTo').value=dates.to||'';}
 transactionMerchantFilter=kind==='merchant'?name:'';$('searchBox').value='';for(const key of ['fCategory','fAccount','fPerson'])$(key).value='';if(dates?.account&&[...$('fAccount').options].some(row=>row.value===dates.account))$('fAccount').value=dates.account;txFacets={};if(kind==='category'){$('fCategory').innerHTML+=`<option value="${esc(name)}">${esc(name)}</option>`;$('fCategory').value=name;}transactionToolTab='all';renderToolTabs();
 }finally{restoringPage=previousRestore;}
 if(!restore)history.pushState({},'','/transactions/'+(kind==='category-group'?'groups':kind==='category'?'categories':'merchants')+'/'+encodeURIComponent(name)+(dates?'?'+new URLSearchParams(dates):''));await loadTransactions();window.scrollTo({top:0,behavior:'instant'});}
async function loadTransactionInsight(){
 const panel=$('transactionInsight'),context=transactionInsightContext,revision=++transactionInsightRevision,scope=ownerScopeVersion,profile=signedInUser?.id;
 if(!context||activePulseView!=='transactions'){panel.classList.add('hidden');return;}
 panel.classList.remove('hidden');
 $('view-transactions').classList.add('has-entity-insight');
 const current=()=>revision===transactionInsightRevision&&context===transactionInsightContext&&scope===ownerScopeVersion&&profile===signedInUser?.id&&activePulseView==='transactions';
 const params=transactionFilterParams();
 params.delete('chartFrom');
 params.delete('chartTo');
 params.set('period',transactionInsightPeriod);
 try{
  insightModule||=import('/dashboard-assets/entity-insight.js').catch(error=>{insightModule=null;throw error;});
  const [{mountEntityInsight},data]=await Promise.all([insightModule,api('/api/transaction-insight?'+params)]);
  if(!current())return;
  renderEntityInsight||=mountEntityInsight($('entityInsightRoot'));
  $('entityInsightStatus').textContent='';
  renderEntityInsight({
   identity:JSON.stringify([profile,selectedOwner,context.kind,context.name]),
   kind:context.kind,name:context.name,category:context.kind==='category'?transactionCategories.find(row=>row.name===context.name):context.kind==='category-group'?(()=>{const child=transactionCategories.find(row=>row.group===context.name);return child?{name:context.name,identityColor:child.groupColor,resolvedEmoji:child.groupEmoji}:undefined;})():undefined,grain:transactionInsightPeriod,range:transactionChartRange,timeline:data.timeline,
   filter(range){if(!current())return;transactionChartRange=range;void loadTransactions();},
   change(grain){if(!current())return;transactionInsightPeriod=grain;transactionChartRange=null;void loadTransactions();},
   back(){if(!current())return;clearTransactionInsight();history.pushState({},'','/transactions');void loadTransactions();},
   async edit(){if(!current())return;clearTransactionInsight();transactionToolTab='categories';renderToolTabs();await loadCategoryManager();document.querySelector('[data-category-edit="'+CSS.escape(context.name)+'"]')?.click();},
  });
 }catch(error){
  if(!current())return;
  $('entityInsightStatus').textContent=error.message;
 }
}
