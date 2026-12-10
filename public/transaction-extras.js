$('txStatus').onchange=loadTransactions;
let savedTransactionViews=[],loadedSavedViewScope='',savedViewRequest;
const savedViewScope=()=>JSON.stringify([signedInUser?.id,ownerScopeVersion]);
async function loadSavedTransactionViews(){
 const scope=savedViewScope(),d=await api('/api/saved-views');
 if(scope!==savedViewScope())return;
 savedTransactionViews=d.views;
 loadedSavedViewScope=scope;
 const selected=$('savedTxView').value;
 $('savedTxView').innerHTML='<option value="">Views</option>'+d.views.map(v=>`<option value="${esc(v.id)}">${esc(v.name)}</option>`).join('');
 $('savedTxView').value=selected;
}
$('savedTxView').onchange=async()=>{const view=savedTransactionViews.find(v=>v.id===$('savedTxView').value);if(!view)return;transactionMerchantFilter=view.filters.merchant||'';transactionChartRange=view.filters.chartFrom&&view.filters.chartTo?{from:view.filters.chartFrom,to:view.filters.chartTo,key:''}:null;try{txFacets=JSON.parse(view.filters.facets||'{}');}catch{txFacets={};}const mapping={q:'searchBox',category:'fCategory',person:'fPerson',account:'fAccount',minAmount:'txMinAmount',maxAmount:'txMaxAmount',sort:'txSort',from:'txFrom',to:'txTo',review:'txReview',status:'txStatus'};for(const [k,input]of Object.entries(mapping))$(input).value=view.filters[k]||'';if(!$('txSort').value)$('txSort').value='date-desc';await loadTransactions();};
$('saveTxView').onclick=()=>{const dialog=document.createElement('dialog');dialog.innerHTML='<form><h3>Save this transaction view</h3><label>Name<input name="name" required maxlength="80"/></label><p role="status"></p><button class="primary">Save view</button><button type="button">Cancel</button></form>';document.body.append(dialog);dialog.querySelector('[type=button]').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();dialog.querySelector('form').onsubmit=async e=>{e.preventDefault();try{const filters=Object.fromEntries(transactionFilterParams());delete filters.offset;delete filters.limit;const d=await post('/api/saved-views',{name:new FormData(e.target).get('name'),filters});await loadSavedTransactionViews();$('savedTxView').value=d.view.id;dialog.close();}catch(e){dialog.querySelector('[role=status]').textContent=e.message;}};dialog.showModal();};
$('deleteTxView').onclick=async()=>{if(!$('savedTxView').value)return;try{await del('/api/saved-views/'+$('savedTxView').value);await loadSavedTransactionViews();}catch(e){$('transactionMsg').textContent=e.message;}};
const extrasLoadWorkspace=loadTransactionWorkspace;
loadTransactionWorkspace=async function(...args){
 await extrasLoadWorkspace(...args);
 const scope=savedViewScope();
 if(args[0]||$('view-transactions').classList.contains('hidden')||loadedSavedViewScope===scope||savedViewRequest?.scope===scope)return;
 const request={scope};
 savedViewRequest=request;
 try{await loadSavedTransactionViews();}
 catch(error){if(scope===savedViewScope()&&!$('view-transactions').classList.contains('hidden'))$('transactionMsg').textContent=error.message;}
 finally{if(savedViewRequest===request)savedViewRequest=null;}
};
$('summaryIncludePending').onchange=loadTransactions;
