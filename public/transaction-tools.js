let transactionToolTab='all',activeImport=null;
const downloadJson=(name,value)=>downloadBlob(name,JSON.stringify(value,null,2),'application/json');
function downloadBlob(name,value,type){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([value],{type}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
let transactionToolRequest=0, stopTransactionTool, renderTransactionManage;
async function withTransactionTool(tab, load, mount) {
 const scope=ownerScopeVersion,request=++transactionToolRequest,target=$('transactionTools');
 stopTransactionTool?.();stopTransactionTool=null;
 target.textContent='Loading…';
 const current=()=>scope===ownerScopeVersion&&request===transactionToolRequest&&transactionToolTab===tab;
 try{
  const [module,result]=await Promise.all([loadTransactionLedger().then(m=>m.loadTransactionTools()),load()]);
  if(!current())return;
  target.replaceChildren();
  stopTransactionTool=mount(module,target,result,current);
 }catch(error){if(current())target.textContent=error.message;}
}
function openTransactionTool(tab){
 if(tab!==transactionToolTab)ruleLifecycle.clear();
 if(tab==='all'&&entityLifecycle){entityLifecycle.clear();$('resetTxFilters').click();}
 transactionToolTab=tab;
 renderToolTabs();
}
function renderToolTabs(initialCategory){
 transactionToolRequest++;
 stopTransactionTool?.();stopTransactionTool=null;
 if(typeof recordTransactionTab==='function')recordTransactionTab(transactionToolTab);
 document.querySelectorAll('[data-tx-tab]').forEach(b=>b.setAttribute('aria-current',b.dataset.txTab===transactionToolTab?'page':'false'));
 if(transactionToolTab!=='all')transactionLedgerHost?.hideFilters();
 $('transactionTools').classList.toggle('hidden',transactionToolTab==='all');$('transactionListWorkspace').classList.toggle('hidden',transactionToolTab!=='all');
 void loadTransactionLedger().then(module=>module.loadTransactionTools()).then(module=>{
  renderTransactionManage ||= module.mountManage($('transactionManage'));
  renderTransactionManage(transactionToolTab,openTransactionTool);
 }).catch(error=>{$('transactionMsg').textContent=error.message;});
 if(transactionToolTab==='shared')return loadSharedSpending();if(transactionToolTab==='transfers')return loadMovementTransfers();if(transactionToolTab==='categories')return loadCategoryManager(initialCategory);if(transactionToolTab==='rules')return loadRules();if(transactionToolTab!=='all')return loadPurchaseDetails();
}
document.querySelectorAll('[data-tx-tab]').forEach(button=>button.onclick=()=>openTransactionTool(button.dataset.txTab));
function loadRules(){
 return withTransactionTool('rules',()=>api('/api/transaction-rules'),(module,target,{rules})=>module.mountRules(target,rules,{
  edit:editRule,
  preview:ruleLifecycle.preview,
  toggle:rule=>put('/api/transaction-rules/'+encodeURIComponent(rule.id),{...rule,enabled:!rule.enabled}),
  remove:rule=>del('/api/transaction-rules/'+encodeURIComponent(rule)),
 }));
}
function editRule(rule={}){return ruleLifecycle.edit(rule);}
function loadPurchaseDetails(){
 const tab=transactionToolTab;
 const read=offset=>api('/api/transactions?'+new URLSearchParams({purchaseKind:tab,limit:'50',offset:String(offset)}));
 return withTransactionTool(tab,()=>read(0),(module,target,result,current)=>module.mountPurchases(target,tab,result,{
  async read(offset){if(!current())throw Error('The owner view changed. Reopen purchases.');const data=await read(offset);if(!current())throw Error('The owner view changed. Reopen purchases.');return data;},
  open:record=>{if(current())openTransactionDetail(record);},
 }));
}

$('downloadTxCsv').onclick=async()=>{try{const params=transactionFilterParams();params.set('format','csv');const d=await api('/api/transactions?'+params);downloadBlob('pulse-transactions.csv',d.csv,'text/csv');}catch(e){$('transactionMsg').textContent=e.message;}};
let importReviewMount,importReviewView,importDuplicateMount,unmountImportDuplicates;
function showImportRowUpdate(ids,message){
 const updated=new Set(Array.isArray(ids)?ids:[ids]);
 for(const row of $('transactionImportReview').querySelectorAll('[data-import-line]')){
  if(!updated.has(row.dataset.importLine))continue;
  row.classList.add('import-row-updated');
  setTimeout(()=>row.classList.remove('import-row-updated'),1400);
 }
 const feedback=$('importDraftFeedback')||$('stageMsg');
 if(feedback)feedback.textContent=message;
}
function renderImport(){importReviewView?.unmount();clearImportReviewFeatures();const s=activeImport;$('transactionImportReview').innerHTML=`<h3>${esc(s.filename)} · ${s.status}</h3><p>${s.rows.filter(r=>r.isExistingUpdate&&r.update&&Object.keys(r.update.changes).length).length} existing updates · ${s.rows.filter(r=>r.isExistingUpdate&&r.update&&!Object.keys(r.update.changes).length).length} unchanged · ${s.rows.length} rows · ${s.rows.filter(r=>r.include&&!r.error).length} selected · ${s.rows.filter(r=>r.duplicate).length} duplicate rows · ${s.rows.filter(r=>r.error).length} invalid rows · ${s.rows.filter(r=>r.excluded).length} excluded rows</p>${s.status==='staged'?'':`<p>Saved ${s.result?.merchantRulesSaved||0} merchant rules · Matched ${s.result?.matchedExisting||0} saved transactions · Saved ${s.result?.investmentActivities||0} investment activities · Updated ${s.result?.updated||0} existing transactions · ${s.result?.unchanged||0} unchanged · Imported ${s.result?.imported||0} new transactions · ${s.result?.validated||0} captured expenses bank-confirmed.</p>`}<div id="importDuplicateReview"></div><div id="pendingProposals"></div><div id="importReviewPreview" class="import-preview-scroll pulse-dashboard-ui"></div><p id="stageMsg" role="status"></p>`;
 const {count,readRows,changes}=importStageFlow.projectImportDraft(s);
 const viewport=$('importReviewPreview'),version=ownerScopeVersion,profile=signedInUser?.id,person=uploadPersonValue();
 importReviewView=importReviewMount(viewport,$('pendingProposals'),{key:JSON.stringify([profile,version,person,s.id]),count,readRows},changes,{
  async choices(){
   if(version!==ownerScopeVersion||profile!==signedInUser?.id||person!==uploadPersonValue())throw Error('The import view changed.');
   const d=await api(uploadScopeUrl('/api/transaction-options'));
   if(version!==ownerScopeVersion||profile!==signedInUser?.id||person!==uploadPersonValue())throw Error('The import view changed.');
   if(!Array.isArray(d.categories)||!Array.isArray(d.merchants))throw Error('Could not load categories and merchants. Retry to load the choices.');
   return {categories:d.categories,merchants:d.merchants};
  },
  async update(rowId,patch){
   if(!viewport.isConnected||importWizard?.state.step!==4||version!==ownerScopeVersion||signedInUser?.id!==profile)throw Error('The import view changed. Reopen the draft to continue.');
   const {scrollTop,scrollLeft}=viewport;
   const result=await put(`/api/transaction-imports/${s.id}/rows/${rowId}`,patch);
   if(!viewport.isConnected||version!==ownerScopeVersion||signedInUser?.id!==profile||activeImport?.id!==s.id)return;
   activeImport=result.stage;
   renderImport();
   const updated=$('importReviewPreview');
   updated.scrollTop=scrollTop;
   updated.scrollLeft=scrollLeft;
   if(patch.fields){
    const field=Object.keys(patch.fields)[0];
    updated.querySelector(`[data-edit-row="${CSS.escape(rowId)}"][data-edit-field="${field}"]`)?.focus({preventScroll:true});
    showImportRowUpdate(rowId,'Draft row updated. Nothing has been submitted.');
   }else if(patch.proposalId){
    showImportRowUpdate(rowId,patch.decision==='accept'?'Suggestion accepted. Draft row updated.':'Suggestion rejected. Draft value kept.');
   }
  }
 });
 importReviewView.render(false);
 if(s.status==='staged'){
  renderImportSourceReview(s);
  renderImportDuplicateReview(s);
 }

}
