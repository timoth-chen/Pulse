function importChangeLabel(value){if(typeof value==='boolean')return value?'Yes':'No';if(value===0)return '0';return Array.isArray(value)?value.length?value.map((p,i)=>`${i+1}. ${p.category} · ${money(p.amount)}${p.person?' · '+p.person:''}${p.note?' · '+p.note:''}`).join(' | '):'Not split':String(value||'Empty');}
let transactionToolTab='all',activeImport=null;
const downloadJson=(name,value)=>downloadBlob(name,JSON.stringify(value,null,2),'application/json');
function downloadBlob(name,value,type){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([value],{type}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function renderToolTabs(){
 document.querySelectorAll('.transaction-manage[open]').forEach(d=>d.open=false);const manage=document.querySelector('.transaction-manage>summary');if(manage)manage.textContent=transactionToolTab==='transfers'?'Manage · Transfers':transactionToolTab==='shared'?'Manage · Money owed':'Manage';
 if(typeof recordTransactionTab==='function')recordTransactionTab(transactionToolTab);
 document.querySelectorAll('[data-tx-tab]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.txTab===transactionToolTab)));
 $('transactionTools').classList.toggle('hidden',transactionToolTab==='all');$('transactionListWorkspace').classList.toggle('hidden',transactionToolTab!=='all');
 if(transactionToolTab==='shared')loadSharedSpending();else if(transactionToolTab==='transfers')loadMovementTransfers();else if(transactionToolTab==='categories')loadCategoryManager();else if(transactionToolTab==='rules')loadRules();else if(transactionToolTab!=='all')loadPurchaseDetails();
}
document.querySelectorAll('[data-tx-tab]').forEach(b=>b.onclick=()=>{if(b.dataset.txTab==='all'&&typeof clearTransactionInsight==='function'){clearTransactionInsight();$('resetTxFilters').click();}transactionToolTab=b.dataset.txTab;renderToolTabs();});
async function loadRules(){try{const {rules}=await api('/api/transaction-rules');$('transactionTools').innerHTML=`<h3>Transaction rules</h3><p class="muted">Household rules run in the order shown on future CSV imports. Merchant matches the original statement when available; other text conditions match exactly. Later rules can override earlier actions. Existing purchases stay unchanged.</p><div id="ruleList">${rules.map(r=>`<div class="item"><strong>${esc(r.name)}</strong><p>${esc(JSON.stringify(r.match))} → ${esc(JSON.stringify(r.set))}</p><button data-toggle-rule="${r.id}">${r.enabled?'Pause':'Enable'}</button> <button data-edit-rule="${r.id}">Edit</button> <button data-preview-rule="${r.id}">Preview on saved transactions</button> <button data-delete-rule="${r.id}">Delete</button></div>`).join('')||'<p>No rules yet.</p>'}</div><button id="newRule">Create rule</button><div id="ruleEditor"></div><p id="ruleMsg" role="status"></p>`;
 document.querySelectorAll('[data-preview-rule]').forEach(b=>b.onclick=()=>previewExistingRule(b.dataset.previewRule));
 $('newRule').onclick=()=>editRule();document.querySelectorAll('[data-edit-rule]').forEach(b=>b.onclick=()=>editRule(rules.find(r=>r.id===b.dataset.editRule)));
 document.querySelectorAll('[data-toggle-rule]').forEach(b=>b.onclick=async()=>{try{const r=rules.find(r=>r.id===b.dataset.toggleRule);await put('/api/transaction-rules/'+r.id,{...r,enabled:!r.enabled});loadRules();}catch(e){$('ruleMsg').textContent=e.message;}});
 document.querySelectorAll('[data-delete-rule]').forEach(b=>b.onclick=async()=>{try{await del('/api/transaction-rules/'+b.dataset.deleteRule);loadRules();}catch(e){$('ruleMsg').textContent=e.message;}});
 }catch(e){$('transactionTools').textContent=e.message;}}
function editRule(rule={}){openTransactionRuleDialog(rule);}
async function loadPurchaseDetails(){try{const d=await api('/api/transactions?purchaseKind='+transactionToolTab);const rows=d.transactions;$('transactionTools').innerHTML=`<h3>${transactionToolTab==='receipt'?'Receipts':'Retail orders'}</h3><p class="muted">Attach itemized purchase notes and a receipt or order reference from a transaction’s detail panel. This is manual entry; automatic email, store syncing and image scanning are not connected.</p>${rows.length?rows.map(t=>`<button class="purchase-item" data-purchase-id="${t.id}"><strong>${esc(t.merchant)}</strong><span>${esc(t.date)} · ${money(t.amount)}</span><small>${esc(t.purchaseDetails?.reference||'Attached file')}</small><p>${esc(t.purchaseDetails?.items||'')}</p></button>`).join(''):'<p>No linked purchases in this owner view yet.</p>'}`;document.querySelectorAll('[data-purchase-id]').forEach(b=>b.onclick=()=>openTransactionDetail(rows.find(t=>t.id===b.dataset.purchaseId)));}catch(e){$('transactionTools').textContent=e.message;}}
$('downloadTxCsv').onclick=async()=>{try{const params=transactionFilterParams();params.set('format','csv');const d=await api('/api/transactions?'+params);downloadBlob('pulse-transactions.csv',d.csv,'text/csv');}catch(e){$('transactionMsg').textContent=e.message;}};
$('fileInput').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{$('importMsg').textContent='Preparing preview…';const d=await post('/api/transaction-imports',{csvText:await f.text(),filename:f.name});activeImport=d.stage;renderImport();$('importMsg').textContent='Preview ready. Nothing has been added to transactions.';loadTransactionImports();}catch(e){$('importMsg').textContent=e.message;}};
async function loadTransactionImports(){try{const d=await api('/api/transaction-imports');$('transactionImportHistory').innerHTML=d.imports.map(s=>`<button data-open-import="${s.id}">${esc(s.filename)} · ${s.rowCount} rows · ${s.status}</button>`).join('')||'<p>No transaction imports.</p>';document.querySelectorAll('[data-open-import]').forEach(b=>b.onclick=async()=>{const d=await api('/api/transaction-imports/'+b.dataset.openImport);activeImport=d.stage;renderImport();});}catch(e){$('importMsg').textContent=e.message;}}
$('refreshTransactionImports').onclick=loadTransactionImports;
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
function renderImport(){importReviewView?.unmount();unmountImportDuplicates?.();unmountImportDuplicates=null;const s=activeImport;$('transactionImportReview').innerHTML=`<h3>${esc(s.filename)} · ${s.status}</h3><p>${s.rows.filter(r=>r.isExistingUpdate&&r.update&&Object.keys(r.update.changes).length).length} existing updates · ${s.rows.filter(r=>r.isExistingUpdate&&r.update&&!Object.keys(r.update.changes).length).length} unchanged · ${s.rows.length} rows · ${s.rows.filter(r=>r.include&&!r.error).length} selected · ${s.rows.filter(r=>r.duplicate).length} duplicate rows · ${s.rows.filter(r=>r.error).length} invalid rows · ${s.rows.filter(r=>r.excluded).length} excluded rows</p>${s.status==='staged'?'':`<p>Saved ${s.result?.merchantRulesSaved||0} merchant rules · Matched ${s.result?.matchedExisting||0} saved transactions · Saved ${s.result?.investmentActivities||0} investment activities · Updated ${s.result?.updated||0} existing transactions · ${s.result?.unchanged||0} unchanged · Imported ${s.result?.imported||0} new transactions · ${s.result?.validated||0} captured expenses bank-confirmed.</p>`}<div id="importDuplicateReview"></div><div id="pendingProposals"></div><div id="importReviewPreview" class="import-preview-scroll pulse-dashboard-ui"></div><p id="stageMsg" role="status"></p>`;
 const {count,readRows,changes}=importStageFlow.projectImportDraft(s);
 const viewport=$('importReviewPreview'),version=ownerScopeVersion,profile=signedInUser?.id;
 importReviewView=importReviewMount(viewport,$('pendingProposals'),{key:JSON.stringify([profile,version,s.id]),count,readRows},changes,{
  choices:async()=>{const d=await api(uploadScopeUrl('/api/transaction-options'));return {categories:d.categories,merchants:d.merchants};},
  async update(rowId,patch){
   if(!viewport.isConnected||uploadWizardStep!==4||version!==ownerScopeVersion||signedInUser?.id!==profile)throw Error('The import view changed. Reopen the draft to continue.');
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

}

async function previewExistingRule(ruleId){await showRuleExistingPreview(ruleId);}
