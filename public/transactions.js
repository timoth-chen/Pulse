let transactionMerchantFilter='',txFacets={};
let transactionLedgerModule,transactionLedgerHost,transactionHostLoading;
function loadTransactionLedger(){
 transactionLedgerModule||=import('/dashboard-assets/transaction-ledger.js').catch(error=>{
  transactionLedgerModule=null;
  throw error;
 });
 return transactionLedgerModule;
}
function clearTransactionWorkspace(){
 transactionLedgerHost?.clear();
 if(typeof closeExistingRulePreview==='function')closeExistingRulePreview();
 if(typeof activeTransactionSearch==='function')activeTransactionSearch();
 $('transactionAnnotationTooltip')?.remove();
 $('newTxDialog').close();
 closeTransactionDetail();
}
const txDateLabel=date=>new Date(date+'T12:00:00Z').toLocaleDateString('en-CA',{month:'long',day:'numeric',year:'numeric',timeZone:'UTC'});
const ledgerRows=()=>transactionLedgerHost?.rows()||[];
function transactionFilterParams(){return transactionLedgerHost?.params()||new URLSearchParams();}
function renderActiveTransactionFilters(){transactionLedgerHost?.renderFilterChips();}
async function loadTransactionWorkspace(){
 const scope=ownerScopeVersion;
 try{
  transactionHostLoading||=import('/dashboard-assets/transaction-host.js').then(({connectTransactionLedger})=>{
   transactionLedgerHost=connectTransactionLedger({
    scopeVersion:()=>ownerScopeVersion,
    profile:()=>signedInUser?.id||'',
    owner:()=>selectedOwner,
    owners:()=>scopeOwners,
    listVisible:()=>!$('view-transactions').classList.contains('hidden')&&transactionToolTab==='all',
    get:api,put,post,remove:del,
    hasInsight:()=>Boolean(transactionInsightContext),
    setFacets:facets=>{txFacets=facets;},
    accounts:()=>accountsCache,
    catalog:()=>transactionCategories,
    setCatalog:catalog=>{transactionCategories=catalog;},
    describe:row=>({flagged:needsTransactionReview(row),merchantBrand:merchantBrand(row),annotations:transactionAnnotationData(row)}),
    openDetail:openTransactionDetail,
    openImport:()=>openUploadCenter('transactions'),
    refreshAfterEdit:refreshTransactionAfterEdit,
    suggestRule:suggestTransactionRule,
    refreshInsight:()=>loadTransactionInsight(),
    filters:{
     readContext:()=>({facets:txFacets,merchant:transactionMerchantFilter,range:transactionChartRange,
      categoryGroup:transactionInsightContext?.kind==='category-group'?transactionInsightContext.name:''}),
     applySavedContext({merchant,range,facets}){transactionMerchantFilter=merchant;transactionChartRange=range?{...range,key:''}:null;txFacets=facets;},
     closeInsight(){clearTransactionInsight();if(!isRestoringPage())history.replaceState({},'','/transactions');},
     clearMerchant(){transactionMerchantFilter='';},
     clearRange(){transactionChartRange=null;},
     clearFacet(key,value){txFacets[key]=txFacets[key].filter(item=>item!==value);},
     clearCategoryInsight(){if(transactionInsightContext?.kind==='category'){clearTransactionInsight();history.pushState({},'','/transactions');}},
     refresh:()=>loadTransactions(),
     reset:()=>$('resetTxFilters').click(),
    },
   });
   return transactionLedgerHost;
  }).catch(error=>{transactionHostLoading=null;throw error;});
  const host=await transactionHostLoading;
  if(scope===ownerScopeVersion)await host.load();
 }catch(error){if(scope===ownerScopeVersion)$('transactionMsg').textContent=error.message;}
}
let openDirectTransaction;
async function openNewTransaction(defaults={}){
 const scope=ownerScopeVersion;
 try{
  const [{connectDirectTransactionEntry},catalog]=await Promise.all([
   loadTransactionLedger().then(module=>module.loadTransactionDetails()),
   api('/api/categories'),
  ]);
  if(scope!==ownerScopeVersion)return;
  openDirectTransaction||=connectDirectTransactionEntry($('newTxDialog'),entry=>post('/api/transactions'+(selectedOwner?'?scopeOwner='+encodeURIComponent(selectedOwner):''),entry),async()=>{
   await refreshAccounts();
   await refreshTransactionAfterEdit();
  });
  openDirectTransaction({today:localToday(),account:defaults.account||'',person:defaults.person??activeOwnerName(),
   accounts:accountsCache,categories:catalog.categories,current:()=>scope===ownerScopeVersion});
 }catch(error){$('transactionMsg').textContent=error.message;}
}
let transactionCategories=[],detailOpenRequest=0,transactionDetail;
const isTransactionDetailOpen=()=>transactionDetail?.isOpen()??false;
const closeTransactionDetail=()=>{detailOpenRequest++;transactionDetail?.close();};
function categoryOptions(selected,query=''){const groups=new Map();for(const c of transactionCategories.filter(c=>!query||PulseCategorySearch.matches(c,query))){if(!groups.has(c.group))groups.set(c.group,[]);groups.get(c.group).push(c);}if(selected&&!transactionCategories.some(c=>c.name===selected)){groups.set('Other',[...(groups.get('Other')||[]),{name:selected}]);}return (query&&!transactionCategories.some(c=>c.name===selected&&PulseCategorySearch.matches(c,query))?`<option value="${esc(selected)}" selected hidden>${esc(selected)}</option>`:'')+[...groups].map(([g,items])=>`<optgroup label="${esc(g)}">${items.map(c=>`<option value="${esc(c.name)}" ${c.name===selected?'selected':''}>${esc(c.resolvedEmoji||'')} ${esc(c.name)}</option>`).join('')}</optgroup>`).join('');}
function personOptions(selected,empty=true){return (empty?'<option value="">Use account owner</option>':'')+scopeOwners.map(o=>{const value=o.value==='__joint__'?'Household / Joint':o.value;return `<option value="${esc(value)}" ${value===selected?'selected':''}>${esc(o.label)}</option>`;}).join('');}
async function openTransactionDetail(transaction){
 if(!transaction)return;
 const request=++detailOpenRequest,scope=ownerScopeVersion,view=activePulseView;
 const current=()=>request===detailOpenRequest&&scope===ownerScopeVersion&&view===activePulseView;
 try{
  const {connectTransactionSheetHost}=await (await loadTransactionLedger()).loadTransactionDetails();
  if(!current())return;
  transactionDetail||=connectTransactionSheetHost({
   read:api,send:post,change:put,remove:del,
   scopeVersion:()=>ownerScopeVersion,view:()=>activePulseView,owner:()=>selectedOwner,restoring:isRestoringPage,
   owners:()=>scopeOwners,flagged:needsTransactionReview,catalog:()=>transactionCategories,
   setCatalog:catalog=>{transactionCategories=catalog;},
   suggestRule:suggestTransactionRule,refreshTransactionAfterEdit,
   openEntity:openTransactionEntity,
   editBill:bill=>{goView('bills');editBill(bill);},
   editRule,
   viewMerchant(name){
    for(const id of ['fCategory','fPerson','fAccount','txMinAmount','txMaxAmount','txFrom','txTo','txReview','txStatus'])$(id).value='';
    $('searchBox').value=name;transactionMerchantFilter=name;loadTransactions();
   },
   openRepayments(){transactionToolTab='shared';renderToolTabs();},
   parseAmount:parseTransactionAmount,
  });
  await transactionDetail.open(transaction);
 }catch(error){if(current())$('transactionMsg').textContent=error.message;}
}
$('resetTxFilters').onclick=()=>{if(typeof transactionInsightContext!=='undefined'&&transactionInsightContext){clearTransactionInsight();history.pushState({},'','/transactions');}transactionMerchantFilter='';transactionChartRange=null;if(typeof txFacets!=='undefined')txFacets={};for(const id of ['searchBox','fCategory','fPerson','fAccount','txMinAmount','txMaxAmount','txFrom','txTo','txReview','txStatus'])$(id).value='';$('txSort').value='date-desc';loadTransactions();};
