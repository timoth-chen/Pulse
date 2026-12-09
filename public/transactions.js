let transactionOffset=0,transactionMerchantFilter='',transactionSplitDraft=null;
let transactionRows=[],transactionRequest=0,transactionSelection=new Set(),editingTransaction=null,transactionLoading=false,transactionNextOffset=0,transactionTotal=0,transactionAutoLimit=2000,transactionScrollError=false;
let transactionSummaryModule,transactionSummaryView,transactionLedgerModule,transactionLedgerView,unmountTransactionEditor;
function loadTransactionLedger(){
 transactionLedgerModule||=import('/dashboard-assets/transaction-ledger.js').catch(error=>{
  transactionLedgerModule=null;
  throw error;
 });
 return transactionLedgerModule;
}
function clearTransactionWorkspace(){
 ++transactionRequest;
 if(typeof activeTransactionSearch==='function')activeTransactionSearch();
 $('transactionAnnotationTooltip')?.remove();
 transactionRows=[];
 transactionSelection.clear();
 transactionOffset=transactionNextOffset=transactionTotal=0;
 transactionLoading=transactionScrollError=false;
 editingTransaction=transactionSplitDraft=null;
 ++transactionDetailRevision;
 transactionSummaryView?.clear();
 transactionLedgerView?.clear();
 $('txTable').setAttribute('aria-busy','false');
 $('transactionMsg').textContent='';
 const title=document.querySelector('.list-controls-title');
 if(title)title.textContent='Transactions';
 updateTransactionBulk();
 if(typeof updateTransactionScroll==='function')updateTransactionScroll();
}
const txDateLabel=date=>new Date(date+'T12:00:00Z').toLocaleDateString('en-CA',{month:'long',day:'numeric',year:'numeric',timeZone:'UTC'});
function transactionFilterParams(){return new URLSearchParams({q:$('searchBox').value,merchant:transactionMerchantFilter,category:$('fCategory').value,categoryGroup:typeof transactionInsightContext!=='undefined'&&transactionInsightContext?.kind==='category-group'?transactionInsightContext.name:'',person:$('fPerson').value,account:$('fAccount').value,minAmount:$('txMinAmount').value,maxAmount:$('txMaxAmount').value,sort:$('txSort').value,from:$('txFrom').value,to:$('txTo').value,review:$('txReview').value,status:$('txStatus').value,includePending:String($('summaryIncludePending').checked),offset:String(transactionOffset),limit:'200',chartFrom:typeof transactionChartRange==='undefined'?'':transactionChartRange?.from||'',chartTo:typeof transactionChartRange==='undefined'?'':transactionChartRange?.to||'',facets:JSON.stringify(typeof txFacets==='undefined'?{}:txFacets)});}
async function loadTransactionWorkspace(append=false){
 if(append&&transactionLoading)return;if(!append){transactionOffset=0;transactionNextOffset=0;transactionAutoLimit=2000;}else transactionOffset=transactionNextOffset;
 const request=++transactionRequest,scope=ownerScopeVersion;
 const current=()=>request===transactionRequest&&scope===ownerScopeVersion;
 $('txTable').setAttribute('aria-busy','true');transactionLoading=true;transactionScrollError=false;
 const params=transactionFilterParams();
 try{
  const d=await api('/api/transactions?'+params);if(!current())return;const scrollBeforeRender=window.scrollY;transactionRows=append?[...transactionRows,...d.transactions.filter(t=>!transactionRows.some(old=>old.id===t.id))]:d.transactions;transactionNextOffset=d.offset+d.transactions.length;transactionTotal=d.total;document.querySelector('.list-controls-title').textContent=d.total.toLocaleString()+' transactions';transactionCategories=d.categoryCatalog||transactionCategories;if(!append)transactionSelection.clear();updateTransactionBulk();await fillTxFilters(d);if(!current())return;
  const {mountTransactionLedger}=await loadTransactionLedger();
  if(!current())return;
  transactionLedgerView||=mountTransactionLedger($('txTable'));
  transactionLedgerView.render({
   rows:transactionRows.map(t=>({
    ...t,
    name:t.displayName||t.merchant||'Unknown',
    owner:t.personResolved||'Account owner',
    accountLabel:t.relatedAccounts?.length?t.relatedAccounts.map(a=>shortAccountName(a.name)).join(' → '):shortAccountName(t.account),
    flagged:needsTransactionReview(t),
    merchantBrand:merchantBrand(t),
    annotations:transactionAnnotationData(t),
   })),
   categories:transactionCategories,
   selected:[...transactionSelection],
   groupDates:$('txSort').value.startsWith('date'),
   onImport:()=>openUploadCenter('transactions'),
  });
  if(transactionRows.length){
   document.querySelectorAll('[data-review-transaction]').forEach(b=>b.onclick=async event=>{event.stopPropagation();const t=transactionRows.find(t=>t.id===b.dataset.reviewTransaction);if(!t||t.scopePartial||b.disabled)return;const flagged=needsTransactionReview(t);b.disabled=true;try{await put('/api/transactions/'+t.id,{reviewRequired:!flagged,reviewed:flagged});await refreshTransactionAfterEdit();}catch(error){$('transactionMsg').textContent=error.message;b.disabled=false;}});
   document.querySelectorAll('[data-open-transaction]').forEach(b=>b.onclick=()=>openTransactionDetail(transactionRows.find(t=>t.id===b.dataset.openTransaction)));
   document.querySelectorAll('[data-transaction-row]').forEach(row=>row.onclick=e=>{if(!e.target.closest('button,input,select'))openTransactionDetail(transactionRows.find(t=>t.id===row.dataset.transactionRow));});
   document.querySelectorAll('[data-select-transaction]').forEach(c=>c.onchange=()=>{if(c.checked)transactionSelection.add(c.dataset.selectTransaction);else transactionSelection.delete(c.dataset.selectTransaction);updateTransactionBulk();});
   $('selectAllTransactions').onchange=()=>{const checked=$('selectAllTransactions').checked;document.querySelectorAll('[data-select-transaction]:not(:disabled)').forEach(c=>{c.checked=checked;if(checked)transactionSelection.add(c.dataset.selectTransaction);else transactionSelection.delete(c.dataset.selectTransaction);});updateTransactionBulk();};
  }
  $('transactionMsg').textContent=d.total?`${transactionRows.length.toLocaleString()} of ${d.total.toLocaleString()} transactions loaded`:'0 transactions';
  if(typeof bindInlineTransactions==='function')bindInlineTransactions();
  if(typeof bindTransactionEntities==='function')bindTransactionEntities();
  if(!append&&typeof loadTransactionInsight==='function')loadTransactionInsight();
  if(typeof renderActiveTransactionFilters==='function')renderActiveTransactionFilters();
  updateTransactionBulk();window.scrollTo({top:scrollBeforeRender,behavior:'instant'});
  loadTransfers();
  transactionSummaryModule||=import('/dashboard-assets/transaction-summary.js').catch(error=>{
   transactionSummaryModule=null;
   throw error;
  });
  const {mountTransactionSummary}=await transactionSummaryModule;
  if(!current())return;
  transactionSummaryView||=mountTransactionSummary($('transactionStats'));
  transactionSummaryView.render({...d.summary,total:d.total});
 }catch(e){if(current()){$('transactionMsg').textContent=e.message;transactionScrollError=!!append;}}finally{if(current()){transactionLoading=false;$('txTable').setAttribute('aria-busy','false');if(typeof updateTransactionScroll==='function')updateTransactionScroll();}}
}
function updateTransactionBulk(){
 if(typeof syncTransactionControls==='function')syncTransactionControls();
 $('transactionBulk').classList.toggle('hidden',!transactionSelection.size);$('selectedTxCount').textContent=transactionSelection.size+' selected';
 const all=$('selectAllTransactions');if(all){const editable=transactionRows.filter(t=>!t.scopePartial).length;all.checked=editable>0&&transactionSelection.size===editable;all.indeterminate=transactionSelection.size>0&&transactionSelection.size<editable;}
}
function openNewTransaction(defaults={}){
 for(const id of ['txMerchant','txCategory','txAmount','txAccount','txNotes'])$(id).value='';$('txDate').value=new Date().toLocaleDateString('en-CA');$('txPerson').value=defaults.person??activeOwnerName();$('txAccount').value=defaults.account||'';$('txMsg').textContent='';$('newTxDialog').showModal();$('txMerchant').focus();
}
$('closeNewTx').onclick=()=>$('newTxDialog').close();
let transactionCategories=[],transactionDetailRevision=0;
function categoryOptions(selected,query=''){const groups=new Map();for(const c of transactionCategories.filter(c=>!query||PulseCategorySearch.matches(c,query))){if(!groups.has(c.group))groups.set(c.group,[]);groups.get(c.group).push(c);}if(selected&&!transactionCategories.some(c=>c.name===selected)){groups.set('Other',[...(groups.get('Other')||[]),{name:selected}]);}return (query&&!transactionCategories.some(c=>c.name===selected&&PulseCategorySearch.matches(c,query))?`<option value="${esc(selected)}" selected hidden>${esc(selected)}</option>`:'')+[...groups].map(([g,items])=>`<optgroup label="${esc(g)}">${items.map(c=>`<option value="${esc(c.name)}" ${c.name===selected?'selected':''}>${esc(c.icon||'')} ${esc(c.name)}</option>`).join('')}</optgroup>`).join('');}
function personOptions(selected,empty=true){return (empty?'<option value="">Use account owner</option>':'')+scopeOwners.map(o=>{const value=o.value==='__joint__'?'Household / Joint':o.value;return `<option value="${esc(value)}" ${value===selected?'selected':''}>${esc(o.label)}</option>`;}).join('');}
async function openTransactionDetail(t){
 if(!t)return;
 const detailRevision=++transactionDetailRevision,version=ownerScopeVersion;
 let mountTransactionEditor;
 try{({mountTransactionEditor}=await loadTransactionLedger());}
 catch(error){if(detailRevision===transactionDetailRevision)$('transactionMsg').textContent=error.message;return;}
 if(detailRevision!==transactionDetailRevision||version!==ownerScopeVersion)return;
 transactionSplitDraft=null;
 unmountTransactionEditor?.();
 editingTransaction=t;const partial=!!t.scopePartial,split=!!t.splits?.length,locked=partial||!!t.transferLinkId||!!t.repaymentOriginal||!!t.sharedClaimId,disabled=partial?'disabled':'',bankAmount=t.bankAmount??t.amount,name=t.displayName||t.merchant,original=t.bankOriginalStatement||t.originalStatement||t.originalName||t.merchant,flagged=needsTransactionReview(t),accounts=t.relatedAccounts?.length?t.relatedAccounts.map(a=>esc(shortAccountName(a.name))).join(' → '):esc(shortAccountName(t.account));
 $('transactionDetail').innerHTML=`<div class="drawer-topbar clean-drawer-topbar"><button id="createTransactionRule" class="text-action" ${disabled}>Create rule</button><button id="flagTransaction" class="icon-button" aria-label="${flagged?'Resolve review flag':'Flag for review'}" title="${flagged?'Resolve review flag':'Flag for review'}" ${disabled}>⚑</button><button id="markTxReviewed" class="review-pill ${flagged?'':'hidden'}" ${disabled}>✓ Resolve review</button><button id="drawerActionsToggle" class="icon-button" aria-label="Transaction actions">⋯</button><button class="icon-button" id="closeTransaction" aria-label="Close transaction">×</button></div><div class="merchant-overview">${merchantIcon(t,true)}<div><label class="sr-only" for="editTxAmount">Amount</label><input id="editTxAmount" class="editable-amount" inputmode="decimal" value="${esc(money(bankAmount))}" ${locked?'readonly':''}/><input id="editTxAccount" type="hidden" value="${esc(t.account||'')}"/><span class="related-account-label">${accounts}</span></div></div><label class="sr-only" for="editTxMerchant">Display name</label><input id="editTxMerchant" class="editable-merchant" value="${esc(name)}" aria-label="Display name" ${partial?'readonly':''}/><button id="viewMerchantTransactions" class="text-action">View transactions from this merchant</button><div class="original-statement"><span>Original statement</span><div><span>${esc(original)}</span><button id="copyOriginalStatement" class="icon-button small-icon" aria-label="Copy original statement">⧉</button></div></div>${partial?`<p class="chart-caption">${t.scopeReimbursement?'Paid for someone else; tracked under Shared spending.':'Selected portion: '+money(t.amount)+'. Choose Everyone and clear category filters to edit the full purchase.'}</p>`:''}${t.hidden?'<p class="chart-caption">Excluded from totals. Use Actions to include it again.</p>':''}<div id="transactionEditorFields"></div>${split?`<div class="split-summary">${t.splits.map(p=>`<div><span>${categoryBadge(p.category)}</span><strong>${money(Math.abs(p.amount))}</strong></div>`).join('')}</div>`:''}<button id="saveTransaction" class="primary" ${disabled}>Save changes</button><div id="inlineSplitPanel" class="hidden"></div><div id="moneyMovementPanel" class="hidden"></div><section class="drawer-attachments"><label>Attachments</label><div id="existingAttachments" class="hidden"></div><button id="attachTransactionFile" class="attachment-dropzone" ${disabled}>＋ Add receipt or file</button></section><input id="transactionAttachmentFile" type="file" class="sr-only" accept="image/jpeg,image/png,image/webp,application/pdf"/><details id="transactionActionMenu" class="transaction-action-menu clean-action-menu"><summary class="sr-only">Actions</summary><div class="transaction-detail-actions"><button id="matchTransfer" class="${locked||split?'hidden':''}" ${locked?'disabled':''}><span>Transfer between my accounts<small>Find an equal incoming or outgoing entry</small></span></button>${t.transferLinkId?'<button id="unlinkTransfer">Remove transfer link</button>':''}<button id="sharePurchase" class="${locked||t.amount>=0||t.isTransfer?'hidden':''}" ${locked||t.amount>=0||t.isTransfer?'disabled':''}><span>Track a shared purchase<small>Assign the portion someone owes you</small></span></button><button id="openSharedSpending" class="${t.amount<=0&&!t.sharedClaimId&&!t.repaymentOriginal?'hidden':''}"><span>Manage repayments<small>Link incoming payments to money owed</small></span></button><button id="menuCreateRule" ${disabled}>Create rule</button><button id="drawerRecurring" ${disabled}>Create recurring payment</button><button id="copyTransactionId">Copy transaction ID</button>${t.hidden?'<button id="restoreTransactionVisibility">Include in totals</button>':''}<button id="deleteTransaction" class="danger" ${locked?'disabled title="Remove the transfer or repayment link before deleting"':disabled}>Delete transaction</button></div></details><div id="txDeleteConfirm" class="hidden"><p>Delete this transaction?</p><button id="confirmDeleteTransaction" class="danger">Delete transaction</button><button id="keepTransaction">Keep it</button></div>`;
 unmountTransactionEditor=mountTransactionEditor($('transactionEditorFields'),{
  transaction:t,partial,locked,owners:scopeOwners,categories:transactionCategories,
 });
 const saveButton=$('saveTransaction');saveButton.setAttribute('form','transactionEditForm');$('inlineSplitPanel').after(saveButton);
 $('transactionDialog').showModal();$('closeTransaction').onclick=()=>$('transactionDialog').close();let dirty=false;$('transactionEditForm').oninput=()=>dirty=true;
 const showMsg=message=>{const splitMessage=$('inlineSplitMsg');if(transactionSplitDraft&&splitMessage)splitMessage.textContent=message;else $('editTxMsg').textContent=message;};
 if(!split)bindDrawerCategoryPicker($('editTxCategory'));
 if(locked){const hint=document.createElement('p');hint.className='chart-caption';hint.textContent='This allocation belongs to a linked transfer or shared purchase. Manage the link before changing its category.';$('editTxCategory').after(hint);}
 bindTransactionTagPicker($('editTxTags'));

 // Drawer fields are a draft until Save, avoiding blur/save races and partial updates.
 $('editTxAmount').onfocus=()=>{if(!locked)$('editTxAmount').value=String(parseTransactionAmount($('editTxAmount').value));};
 $('editTxAmount').onblur=()=>{if(locked)return;const value=parseTransactionAmount($('editTxAmount').value);if(!Number.isFinite(value)){showMsg('Enter a valid amount.');return;}$('editTxAmount').value=money(value);};
 const splitOpen=()=>openInlineSplit(t);$('inlineSplitShortcut').onclick=splitOpen;
 $('drawerActionsToggle').onclick=()=>$('transactionActionMenu').open=!$('transactionActionMenu').open;
 $('copyOriginalStatement').onclick=async()=>{try{await navigator.clipboard.writeText(original);showMsg('Original statement copied.');}catch{showMsg('Select the statement text to copy it.');}};
 $('viewMerchantTransactions').onclick=()=>{$('transactionDialog').close();for(const id of ['fCategory','fPerson','fAccount','txMinAmount','txMaxAmount','txFrom','txTo','txReview','txStatus'])$(id).value='';$('searchBox').value=t.merchant;transactionMerchantFilter=t.merchant;loadTransactions();};
 $('drawerRecurring').onclick=()=>{$('transactionDialog').close();goView('bills');editBill({name,category:t.category,amount:Math.abs(t.amount),frequency:'monthly',person:t.person,nextDueDate:'',payFromAccountId:t.accountId||''});};
 const review=async()=>{try{await put('/api/transactions/'+t.id,{reviewRequired:!flagged,reviewed:flagged});const d=await api('/api/transactions/'+t.id);openTransactionDetail(d.transaction);loadTransactions();}catch(e){showMsg(e.message);}};$('flagTransaction').onclick=review;$('markTxReviewed').onclick=review;
 $('copyTransactionId').onclick=async()=>{try{await navigator.clipboard.writeText(t.id);showMsg('Transaction ID copied.');}catch{showMsg('Transaction ID: '+t.id);}$('transactionActionMenu').open=false;};
 $('transactionEditForm').onsubmit=async e=>{e.preventDefault();if(partial)return;const button=$('saveTransaction');button.disabled=true;try{$('editTxTags').tagPicker?.commitDraft();const values={displayName:$('editTxMerchant').value.trim(),tags:$('editTxTags').value,notes:$('editTxNotes').value,mcc:$('editTxMcc').value,goalId:$('editTxGoal').value};if(!locked){values.amount=parseTransactionAmount($('editTxAmount').value);values.date=$('editTxDate').value;if(!split||transactionSplitDraft?.removed){values.category=$('editTxCategory').value;values.person=$('editTxPerson').value;}}if(transactionSplitDraft){values.splits=transactionSplitDraft.read();}await put('/api/transactions/'+t.id,values);dirty=false;$('transactionDialog').close();await refreshTransactionAfterEdit();suggestTransactionRule(t,values);}catch(e){showMsg(e.message);}finally{button.disabled=false;}};

 $('menuCreateRule').onclick=()=>$('createTransactionRule').click();
 $('createTransactionRule').onclick=()=>{$('transactionDialog').close();editRule({name,match:t.alreadySeparated?{merchantName:t.merchant}:{merchant:t.originalStatement||t.merchant},set:{category:t.category}});};
 $('deleteTransaction').onclick=()=>{$('transactionActionMenu').open=false;$('txDeleteConfirm').classList.remove('hidden');};$('keepTransaction').onclick=()=>$('txDeleteConfirm').classList.add('hidden');$('confirmDeleteTransaction').onclick=async()=>{try{await del('/api/transactions/'+t.id);$('transactionDialog').close();refreshTransactionAfterEdit();}catch(e){showMsg(e.message);}};
 if($('restoreTransactionVisibility'))$('restoreTransactionVisibility').onclick=async()=>{await put('/api/transactions/'+t.id,{hidden:false});const d=await api('/api/transactions/'+t.id);openTransactionDetail(d.transaction);loadTransactions();};
 $('attachTransactionFile').onclick=()=>openUploadCenter('receipt',{transactionId:t.id,account:t.account,owner:t.person});const loadFiles=async()=>{const d=await api('/api/transactions/'+t.id+'/attachments');if(editingTransaction?.id!==t.id||!$('existingAttachments'))return;$('existingAttachments').classList.toggle('hidden',!d.attachments.length);$('existingAttachments').innerHTML=d.attachments.map(a=>`<a class="attachment-link" href="/api/attachments/${a.id}?scopeOwner=${encodeURIComponent(selectedOwner)}" target="_blank" rel="noopener">${esc(a.name)} ↓</a>`).join('');};if(!partial)loadFiles().catch(()=>{});
 $('transactionAttachmentFile').onchange=async e=>{try{const file=e.target.files[0];if(!file)return;if(file.size>5*1024*1024)throw Error('Choose a file up to 5 MB.');const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.onerror=reject;r.readAsDataURL(file);});await post('/api/transactions/'+t.id+'/attachments',{name:file.name,data});await loadFiles();showMsg('File attached.');}catch(e){showMsg(e.message);}};
 $('matchTransfer').onclick=()=>{$('transactionActionMenu').open=false;openTransferLinker(t);};$('sharePurchase').onclick=()=>{$('transactionActionMenu').open=false;openSharedPurchaseForm(t);};$('openSharedSpending').onclick=()=>{$('transactionDialog').close();transactionToolTab='shared';renderToolTabs();};if($('unlinkTransfer'))$('unlinkTransfer').onclick=async()=>{try{await del('/api/transfer-links/'+t.transferLinkId);const d=await api('/api/transactions/'+t.id);openTransactionDetail(d.transaction);refreshTransactionAfterEdit();}catch(e){showMsg(e.message);}};
 if(split&&!locked){const panel=$('inlineSplitPanel');$('editTxCategory').after(panel);$('transactionDetail').querySelector('.split-summary')?.classList.add('hidden');openInlineSplit(t,false);}
 Promise.all([api('/api/categories'),api('/api/buckets'),api('/api/transactions?merchant='+encodeURIComponent(t.merchant)+'&limit=1'),api('/api/transaction-tags')]).then(([categories,goals,merchant,tagCatalog])=>{if(detailRevision!==transactionDetailRevision||editingTransaction?.id!==t.id||!$('transactionDialog').open)return;transactionCategories=categories.categories;if(!split)$('editTxCategory').innerHTML=categoryOptions($('editTxCategory').value||t.category,document.querySelector('.drawer-category-search')?.value||'');$('editTxGoal').innerHTML='<option value="">No goal</option>'+(t.goalId&&!goals.items.some(g=>g.id===t.goalId)?`<option value="${esc(t.goalId)}" selected>Linked goal</option>`:'')+goals.items.map(g=>`<option value="${g.id}" ${g.id===t.goalId?'selected':''}>${esc(g.name)}</option>`).join('');$('viewMerchantTransactions').textContent='View '+merchant.total+' transaction'+(merchant.total===1?'':'s');bindTransactionTagPicker($('editTxTags'),tagCatalog.tags||[]);refreshDrawerCategoryPickers();}).catch(e=>showMsg(e.message));
}

function openInlineSplit(t,scroll=true){
 const host=$('inlineSplitPanel');if(transactionSplitDraft&&!transactionSplitDraft.removed&&!host.classList.contains('hidden')){if(scroll)host.scrollIntoView({block:'nearest'});return;}host.classList.remove('hidden');
 const sign=t.amount<0?-1:1;let parts=t.splits?.length?t.splits.map(p=>({...p,amount:p.amount*sign})):[{category:$('editTxCategory').value||t.category,person:t.person||'',amount:Math.abs(t.amount)},{category:'Uncategorized',person:t.person||'',amount:0}],remaining=0,removedPart=null;
 const state={removed:false,read:()=>{collect();if(state.removed)return [];return parts.map(p=>({...p,amount:Math.round(p.amount*100)*sign/100}));}};transactionSplitDraft=state;
 const total=()=>Math.abs(parseTransactionAmount($('editTxAmount').value));
 const collect=()=>{if(state.removed)return;parts=parts.map((p,i)=>({...p,category:host.querySelector(`[data-part-category="${i}"]`).value,person:host.querySelector(`[data-part-person="${i}"]`).value,amount:Number(host.querySelector(`[data-part-amount="${i}"]`).value),note:host.querySelector(`[data-part-note="${i}"]`).value}));remaining=Math.round((total()-parts.reduce((n,p)=>n+p.amount,0))*100)/100;$('inlineSplitRemaining').textContent=remaining===0?'Parts match the total':money(remaining)+' left to allocate';};
 const render=()=>{host.innerHTML=`<section class="inline-split"><h3>Split transaction</h3><p class="muted">Enter an amount for each category. Use Uncategorized for anything you’re unsure about.</p><div id="inlineSplitRows">${parts.map((p,i)=>`<div class="split-part"><div class="split-category-field"><span>Category</span><select data-part-category="${i}" aria-label="Category for split part ${i+1}">${categoryOptions(p.category)}</select></div><label>Owner<select data-part-person="${i}">${personOptions(p.person)}</select></label><label>Amount<input data-part-amount="${i}" type="number" step=".01" value="${p.amount}"/></label><label>Note<input data-part-note="${i}" value="${esc(p.note||'')}"/></label><details class="split-part-menu"><summary aria-label="Options for split ${i+1}" title="Split options">⋯</summary><button data-remove-part="${i}" class="text-action" type="button">Remove this part</button></details></div>`).join('')}</div><div class="split-remainder"><span id="inlineSplitRemaining" role="status"></span><button id="copyInlineSplitRemaining" type="button">Copy remainder</button></div><div class="row"><button id="addInlinePart" type="button">Add part</button><button id="cancelInlineSplit" type="button" class="ghost">Discard split changes</button>${t.splits?.length?'<button id="removeInlineSplit" type="button" class="text-action">Remove split</button>':''}</div><details><summary>Chexy 1.75% fee preset</summary><label>Base category<select id="feeBaseCategory">${categoryOptions(t.category)}</select></label><button id="previewFeeSplit" type="button" ${t.alreadySeparated?'disabled':''}>Use base + fee</button></details><div class="split-undo" role="status">${removedPart?'<span>Part removed.</span><button id="undoInlinePart" type="button" class="text-action">Undo</button>':''}</div><p id="inlineSplitMsg" role="status"></p></section>`;
 host.querySelectorAll('input,select').forEach(el=>{el.setAttribute('form','transactionEditForm');el.addEventListener('input',collect);el.addEventListener('change',collect);});
 host.querySelectorAll('[data-part-category]').forEach(select=>bindDrawerCategoryPicker(select));
 host.querySelectorAll('[data-remove-part]').forEach(b=>b.onclick=()=>{collect();const index=Number(b.dataset.removePart);removedPart={index,part:parts[index]};parts.splice(index,1);render();});
 if($('undoInlinePart'))$('undoInlinePart').onclick=()=>{collect();parts.splice(removedPart.index,0,removedPart.part);removedPart=null;render();};
 $('copyInlineSplitRemaining').onclick=async()=>{collect();try{await navigator.clipboard.writeText(remaining.toFixed(2));$('inlineSplitMsg').textContent='Remainder copied';}catch{$('inlineSplitMsg').textContent='Copy: '+remaining.toFixed(2);}};
 $('addInlinePart').onclick=()=>{collect();parts.push({category:'Uncategorized',person:t.person||'',amount:0});render();};
 $('cancelInlineSplit').onclick=()=>{transactionSplitDraft=null;host.classList.add('hidden');};
 if($('removeInlineSplit'))$('removeInlineSplit').onclick=()=>{state.removed=true;$('editTxCategory').disabled=false;$('editTxCategory').innerHTML=categoryOptions(t.category);bindDrawerCategoryPicker($('editTxCategory'));$('editTxCategory').categoryPicker?.refresh();$('editTxPerson').disabled=false;host.innerHTML='<p class="muted">Split will be removed when you save the transaction.</p>';};
 $('previewFeeSplit').onclick=()=>{const cents=Math.round(total()*100),base=Math.round(cents/1.0175);parts=[{category:$('feeBaseCategory').value,person:t.person||'',amount:base/100},{category:'Financial Fees',person:t.person||'',amount:(cents-base)/100}];render();};collect();};
 render();if(scroll)host.scrollIntoView({block:'nearest'});
}
$('clearSelectedTx').onclick=()=>{transactionSelection.clear();document.querySelectorAll('[data-select-transaction]').forEach(c=>c.checked=false);updateTransactionBulk();};
$('reviewSelectedTx').onclick=async()=>{const button=$('reviewSelectedTx');button.disabled=true;try{await post('/api/transactions/review?scopeOwner='+encodeURIComponent(selectedOwner),{ids:[...transactionSelection],reviewed:true});await loadTransactions();}catch(e){$('transactionMsg').textContent=e.message;}finally{button.disabled=false;}};
['txFrom','txTo','txReview','txStatus'].forEach(id=>$(id).onchange=loadTransactions);
$('resetTxFilters').onclick=()=>{if(typeof transactionInsightContext!=='undefined'&&transactionInsightContext){clearTransactionInsight();history.pushState({},'','/transactions');}transactionMerchantFilter='';transactionChartRange=null;$('savedTxView').value='';if(typeof txFacets!=='undefined')txFacets={};for(const id of ['searchBox','fCategory','fPerson','fAccount','txMinAmount','txMaxAmount','txFrom','txTo','txReview','txStatus'])$(id).value='';$('txSort').value='date-desc';loadTransactions();};

$('searchBox').oninput=()=>{transactionMerchantFilter='';loadTransactions();};
