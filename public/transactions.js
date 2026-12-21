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
 ruleLifecycle?.clear();
 transactionToolsLifecycle?.clear();
 $('newTxDialog').close();
 closeTransactionDetail();
}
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
    listVisible:()=>!$('view-transactions').classList.contains('hidden')&&transactionToolsLifecycle.selected==='all',
    get:api,put,post,remove:del,
    hasInsight:()=>Boolean(entityLifecycle?.context),
    setFacets:facets=>{txFacets=facets;},
    accounts:()=>accountsCache,
    catalog:()=>transactionCategories,
    setCatalog:catalog=>{transactionCategories=catalog;},
    openDetail:openTransactionDetail,
    openImport:()=>openUploadCenter('transactions'),
    refreshAfterEdit:refreshTransactionAfterEdit,
    suggestRule:ruleLifecycle.suggest,
    prepareInsight:params=>entityLifecycle.prepare(params),
    filters:{
     readContext:()=>({facets:txFacets,merchant:transactionMerchantFilter,range:entityLifecycle.range,
      categoryGroup:entityLifecycle.context?.kind==='category-group'?entityLifecycle.context.name:''}),
     applySavedContext({merchant,range,facets}){transactionMerchantFilter=merchant;entityLifecycle.setRange(range?{...range,key:''}:null);txFacets=facets;},
     closeInsight(){entityLifecycle.clear();if(!isRestoringPage())history.replaceState({},'','/transactions');},
     clearMerchant(){transactionMerchantFilter='';},
     clearRange(){entityLifecycle?.setRange(null);},
     clearFacet(key,value){txFacets[key]=txFacets[key].filter(item=>item!==value);},
     clearCategoryInsight(){if(entityLifecycle.context?.kind==='category'){entityLifecycle.clear();history.pushState({},'','/transactions');}},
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
   owners:()=>scopeOwners,catalog:()=>transactionCategories,
   setCatalog:catalog=>{transactionCategories=catalog;},
   suggestRule:ruleLifecycle.suggest,refreshTransactionAfterEdit,
   openEntity:entityLifecycle.open,
   editBill:bill=>{goView('bills'); return billsLifecycle.edit(bill);},
   editRule:ruleLifecycle.edit,
   viewMerchant(name){
    for(const id of ['fCategory','fPerson','fAccount','txMinAmount','txMaxAmount','txFrom','txTo','txReview','txStatus'])$(id).value='';
    $('searchBox').value=name;transactionMerchantFilter=name;loadTransactions();
   },
   openRepayments(){pulseRouter.navigateLedgerTool('shared');},
  });
  await transactionDetail.open(transaction);
 }catch(error){if(current())$('transactionMsg').textContent=error.message;}
}
$('resetTxFilters').onclick=()=>{if(entityLifecycle?.context){entityLifecycle.clear();history.pushState({},'','/transactions');}transactionMerchantFilter='';entityLifecycle?.setRange(null);if(typeof txFacets!=='undefined')txFacets={};for(const id of ['searchBox','fCategory','fPerson','fAccount','txMinAmount','txMaxAmount','txFrom','txTo','txReview','txStatus'])$(id).value='';$('txSort').value='date-desc';loadTransactions();};
