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
function renderImport(){importReviewView?.unmount();unmountImportDuplicates?.();unmountImportDuplicates=null;const s=activeImport,pending=s.rows.flatMap(r=>r.proposals.filter(p=>p.status==='pending').map(p=>({r,p})));$('transactionImportReview').innerHTML=`<h3>${esc(s.filename)} · ${s.status}</h3><p>${s.rows.filter(r=>r.isExistingUpdate&&r.update&&Object.keys(r.update.changes).length).length} existing updates · ${s.rows.filter(r=>r.isExistingUpdate&&r.update&&!Object.keys(r.update.changes).length).length} unchanged · ${s.rows.length} rows · ${s.rows.filter(r=>r.include&&!r.error).length} selected · ${s.rows.filter(r=>r.duplicate).length} duplicate rows · ${s.rows.filter(r=>r.error).length} invalid rows · ${s.rows.filter(r=>r.excluded).length} excluded rows</p>${s.status==='staged'?`<div class="toolbar-actions"><button id="exportAiPackage">Export AI review package</button><label class="button-file">Load AI suggestions<input id="aiSuggestions" type="file" accept=".json,application/json"/></label><button id="commitTransactions" class="primary" ${pending.length?'disabled':''}>Import selected transactions</button></div><p class="muted">AI is optional. Export includes financial data; choose where to share it. Amounts, dates and accounts cannot be changed by suggestions. Accept or reject every suggestion before saving.</p>`:`<p>Saved ${s.result?.merchantRulesSaved||0} merchant rules · Matched ${s.result?.matchedExisting||0} saved transactions · Saved ${s.result?.investmentActivities||0} investment activities · Updated ${s.result?.updated||0} existing transactions · ${s.result?.unchanged||0} unchanged · Imported ${s.result?.imported||0} new transactions · ${s.result?.validated||0} captured expenses bank-confirmed.</p>`}<div id="importDuplicateReview"></div><div id="pendingProposals"></div><div id="importReviewPreview" class="import-preview-scroll pulse-dashboard-ui"></div>${s.rows.length>500?'<p>Preview shows the first 500 rows. Submission includes all selected valid rows.</p>':''}<p id="stageMsg" role="status"></p>`;
 const fields={mcc:'MCC (suggested, unverified)',merchant:'Merchant name',category:'Category',person:'Owner',tags:'Tags',notes:'Notes',splits:'Split',include:'Include'};
 const rows=s.rows.slice(0,500).map(r=>{
  const t=r.transaction;
  return {id:r.id,include:r.include,
   locked:s.status!=='staged'||!!(r.error||r.duplicate||r.existingReviewRequired||r.captureReviewRequired&&r.captureDecision!=='separate'),
   editable:r.duplicate||r.pulseBlocked||['match','skip'].includes(r.existingDecision)||r.captureDecision==='match'?[]:[
    'merchant',
    ...(!r.isExistingUpdate?['date']:[]),
    ...(!t.splits?.length?['category']:[]),
    ...(!r.isExistingUpdate&&!t.splits?.length&&!r.providerSource?.nonCash?['amount']:[])
   ],
   rawAmount:Number.isFinite(t.amount)?t.amount:null,
   merchant:t.merchant,date:t.date,category:t.category,account:t.account,owner:t.person||'Owner not supplied',
   original:r.original?.originalStatement||r.original?.merchant,
   amount:r.providerSource?.nonCash?'Non-cash':Number.isFinite(t.amount)?money(t.amount):'Unreadable',
   status:r.error|| (r.existingReviewRequired?(r.existingDecision?({match:'Keep saved transaction',new:'Add separate transaction',skip:'Leave out of import'})[r.existingDecision]:'Review existing match'):r.providerSource?.investment?'Investment activity · separate from spending':r.isExistingUpdate?(Object.keys(r.update?.changes||{}).length?'Existing transaction · review changes':'Existing transaction · unchanged'):r.excluded?'Excluded account':r.duplicate?'Duplicate':r.possibleMatches?.length?'Possible existing match · review':r.recognized?'Recognized history':r.matchedRules.length?'Rule applied':'Ready')
  };
 });
 const changes=pending.map(({r,p})=>({
  id:p.id,rowId:r.id,merchant:r.transaction.merchant,date:r.transaction.date,account:r.transaction.account,amount:r.transaction.amount,reason:p.reason,
  changes:Object.entries(p.changes).map(([field,value])=>({field:fields[field]||field,
   before:importChangeLabel((p.before||r.update?.before||r.transaction)[field]),after:importChangeLabel(value)})),
 }));
 const viewport=$('importReviewPreview'),version=ownerScopeVersion,profile=signedInUser?.id;
 importReviewView=importReviewMount(viewport,$('pendingProposals'),rows,changes,{
  categories:async()=>(await api('/api/transaction-options')).categories.map(category=>category.name),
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
 const action=async(fn)=>{try{await fn();}catch(e){$('stageMsg').textContent=e.message;}};
 if(s.status!=='staged')return;
 $('exportAiPackage').onclick=()=>action(async()=>downloadJson('pulse-ai-review.json',await api(`/api/transaction-imports/${s.id}/ai-package`)));
 $('aiSuggestions').onchange=e=>action(async()=>{const file=e.target.files[0];if(!file)return;const payload=JSON.parse(await file.text());const d=await post(`/api/transaction-imports/${s.id}/proposals`,payload);activeImport=d.stage;renderImport();});
 $('commitTransactions').onclick=()=>action(async()=>{$('commitTransactions').disabled=true;try{const d=await post(`/api/transaction-imports/${s.id}/commit`);activeImport=d.stage;renderImport();await refreshAccounts();loadDashboard();loadTransactionImports();}finally{if($('commitTransactions'))$('commitTransactions').disabled=false;}});
}

async function previewExistingRule(ruleId){await showRuleExistingPreview(ruleId);}
