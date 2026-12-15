// Keep the tools visible while the ledger scrolls; all controls retain their IDs/listeners.
const transactionHeaderTools=document.createElement('div');transactionHeaderTools.id='transactionFilterTools';transactionHeaderTools.className='pulse-dashboard-ui tw:flex tw:min-w-0 tw:flex-wrap tw:items-center tw:gap-2 hidden';const ownerSwitcher=$('ownerSwitcher');const searchField=$('searchBox').closest('.search-field');const transactionToolbar=searchField.closest('.simple-toolbar');const transactionDateHost=document.createElement('span');
transactionDateHost.className='pulse-dashboard-ui';
const transactionFacetsHost=document.createElement('span');
transactionFacetsHost.className='pulse-dashboard-ui';
transactionHeaderTools.append(searchField,transactionDateHost,transactionFacetsHost);
transactionToolbar.prepend(transactionHeaderTools);
let transactionDates,transactionFacets;
async function renderTransactionDateFilter(active){
 if(!active){transactionDates?.clear();transactionFacets?.clear();return;}
 try{
  const module=await loadTransactionLedger();
  const {mountTransactionDates,mountTransactionFacets}=module;
  bindLedgerFilters(module);
  if(transactionHeaderTools.classList.contains('hidden'))return;
  transactionDates||=mountTransactionDates(transactionDateHost,({from,to})=>{
   transactionChartRange=null;
   transactionInsightEndKey='';
   $('txFrom').value=from;
   $('txTo').value=to;
   loadTransactions();
  });
  transactionDates.render({from:$('txFrom').value,to:$('txTo').value});
  transactionFacets||=mountTransactionFacets(transactionFacetsHost,{
   current(){
    const facets=structuredClone(txFacets);
    for(const [key,id] of [['categories','fCategory'],['accounts','fAccount'],['owners','fPerson']]){
     if(key==='categories'&&transactionInsightContext)continue;
     const value=$(id).value;
     if(value)facets[key]=[...new Set([...(facets[key]||[]),value])];
    }
    return {facets,extra:{min:$('txMinAmount').value,max:$('txMaxAmount').value,review:$('txReview').value,status:$('txStatus').value}};
   },
   options:()=>api('/api/transaction-options'),
   apply({facets,extra}){
    txFacets=facets;
    if(!transactionInsightContext)$('fCategory').value='';
    $('fAccount').value='';
    $('fPerson').value='';
    $('txMinAmount').value=extra.min;
    $('txMaxAmount').value=extra.max;
    $('txReview').value=extra.review;
    $('txStatus').value=extra.status;
    loadTransactions();
   },
   saved:{
    async list(){return (await api('/api/saved-views')).views;},
    async save(name){
     await post('/api/saved-views',{name,filters:Object.fromEntries(transactionFilterParams())});
     return (await api('/api/saved-views')).views;
    },
    async remove(id){
     await del('/api/saved-views/'+encodeURIComponent(id));
     return (await api('/api/saved-views')).views;
    },
    apply:filters=>applySavedTransactionFilters(filters),
   }

  });
  transactionFacets.render($('txFilterCount').textContent);
 }catch(error){$('transactionMsg').textContent=error.message;}
}$('searchBox').placeholder='Search transactions';
const ledgerCard=$('txTable').closest('.card'),summary=document.querySelector('.transaction-statistics');summary.classList.remove('card');ledgerCard.prepend(summary);
function updateTransactionHeader(){const signed=document.body.classList.contains('signed-in'),active=signed&&!$('view-transactions').classList.contains('hidden');transactionHeaderTools.classList.toggle('hidden',!active);void renderTransactionDateFilter(active);}
new MutationObserver(updateTransactionHeader).observe($('view-transactions'),{attributes:true,attributeFilter:['class']});new MutationObserver(updateTransactionHeader).observe(document.body,{attributes:true,attributeFilter:['class']});new MutationObserver(updateTransactionHeader).observe($('activeTxFilters'),{childList:true});updateTransactionHeader();

const transactionReviewButton=document.createElement('button');
transactionReviewButton.id='showReviewTransactions';
transactionReviewButton.textContent='Needs review';
transactionReviewButton.setAttribute('aria-pressed','false');
transactionToolbar.append(transactionReviewButton);
transactionReviewButton.onclick=()=>{$('txReview').value=$('txReview').value==='needs-review'?'':'needs-review';loadTransactions();};
$('applyTxFilters').onclick=()=>{$('applyTxFilters').closest('details').open=false;};
$('txReview').closest('details').classList.add('hidden');
