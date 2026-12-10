let transactionOffset=0,transactionMerchantFilter='',transactionSplitDraft=null;
let transactionRows=[],transactionRequest=0,transactionSelection=new Set(),editingTransaction=null,transactionLoading=false,transactionNextOffset=0,transactionTotal=0,transactionAutoLimit=2000,transactionScrollError=false;
let transactionSummaryModule,transactionSummaryView,transactionLedgerModule,transactionLedgerView,transactionBulkView,unmountTransactionEditor;
function loadTransactionLedger(){
 transactionLedgerModule||=import('/dashboard-assets/transaction-ledger.js').catch(error=>{
  transactionLedgerModule=null;
  throw error;
 });
 return transactionLedgerModule;
}
function clearTransactionWorkspace(){
 ++transactionRequest;
 if(typeof closeExistingRulePreview==='function')closeExistingRulePreview();
 if(typeof transactionDates!=='undefined'){transactionDates?.clear();transactionFacets?.clear();}
 if(typeof activeTransactionSearch==='function')activeTransactionSearch();
 $('transactionAnnotationTooltip')?.remove();
 transactionRows=[];
 transactionSelection.clear();
 transactionOffset=transactionNextOffset=transactionTotal=0;
 transactionLoading=transactionScrollError=false;
 transactionSplitDraft?.unmount?.();
 editingTransaction=transactionSplitDraft=null;
 ++transactionDetailRevision;
 transactionSummaryView?.clear();
 transactionLedgerView?.clear();
 transactionBulkView?.clear();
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
  const {mountTransactionLedger,mountTransactionBulk}=await loadTransactionLedger();
  if(!current())return;
  transactionLedgerView||=mountTransactionLedger($('txTable'));
  transactionBulkView||=mountTransactionBulk($('transactionBulk'),{
   clear:clearTransactionSelection,
   review:ids=>runTransactionBulk('review',ids,{reviewed:true}),
   edit:(ids,changes)=>runTransactionBulk('bulk-edit',ids,{changes})
  });
  transactionLedgerView.render({
   rows:transactionRows.map(t=>({
    ...t,
    name:t.displayName||t.merchant||'Unknown',
    owner:t.personResolved||'Account owner',
    accountLabel:t.relatedAccounts?.length?t.relatedAccounts.map(a=>shortAccountName(a.name)).join(' → '):shortAccountName(t.account),
    flagged:needsTransactionReview(t),
    locked:!!(t.transferLinkId||t.repaymentOriginal||t.sharedClaimId),
    merchantBrand:merchantBrand(t),
    annotations:transactionAnnotationData(t),
   })),
   categories:transactionCategories,
   selected:[...transactionSelection],
   groupDates:$('txSort').value.startsWith('date'),
   onImport:()=>openUploadCenter('transactions'),
   edits:{
    profile:signedInUser?.id||'',scope:selectedOwner,owners:scopeOwners,
    readOptions:async()=>{
     const [options,accounts]=await Promise.all([api('/api/transaction-options'),api('/api/accounts')]);
     if(scope!==ownerScopeVersion)throw Error('The owner view changed.');
     return {...options,accounts:accounts.items.filter(account=>!account.archived)};
    },
    async save(id,field,value){
     if(scope!==ownerScopeVersion)throw Error('The owner view changed.');
     const before=transactionRows.find(row=>row.id===id);
     if(!before)throw Error('The transaction is no longer loaded.');
     if((field==='displayName'?before.displayName||before.merchant:before[field]??'')===value)return;
     await put('/api/transactions/'+encodeURIComponent(id),{[field]:value});
     if(scope!==ownerScopeVersion)return;
     await refreshTransactionAfterEdit();
     suggestTransactionRule(before,{[field]:value});
    },
    async createCategory(name,group,type){
     if(scope!==ownerScopeVersion)throw Error('The owner view changed.');
     const result=await put('/api/categories',{name,group,type,create:true});
     transactionCategories=result.categories;
    }
   },
   onOpen:id=>openTransactionDetail(transactionRows.find(row=>row.id===id)),
   onSelection:ids=>{transactionSelection=new Set(ids);updateTransactionBulk();},
   onReview:async(id,flagged)=>{
    if(scope!==ownerScopeVersion)throw Error('The owner view changed. Reopen the transaction.');
    await put('/api/transactions/'+id,{reviewRequired:!flagged,reviewed:flagged});
    if(scope===ownerScopeVersion)await refreshTransactionAfterEdit();
   },
  });
  if(transactionRows.length){
   document.querySelectorAll('[data-transaction-row]').forEach(row=>row.onclick=e=>{if(!e.target.closest('button,input,select'))openTransactionDetail(transactionRows.find(t=>t.id===row.dataset.transactionRow));});
  }
  $('transactionMsg').textContent=d.total?`${transactionRows.length.toLocaleString()} of ${d.total.toLocaleString()} transactions loaded`:'0 transactions';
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
 $('transactionBulk').classList.toggle('hidden',!transactionSelection.size);transactionBulkView?.render([...transactionSelection]);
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
 let mountTransactionEditor,mountSplitEditor;
 try{({mountTransactionEditor,mountSplitEditor}=await loadTransactionLedger());}
 catch(error){if(detailRevision===transactionDetailRevision)$('transactionMsg').textContent=error.message;return;}
 if(detailRevision!==transactionDetailRevision||version!==ownerScopeVersion)return;
 transactionSplitDraft?.unmount?.();
 transactionSplitDraft=null;
 unmountTransactionEditor?.();
 editingTransaction=t;const partial=!!t.scopePartial,split=!!t.splits?.length,locked=partial||!!t.transferLinkId||!!t.repaymentOriginal||!!t.sharedClaimId,disabled=partial?'disabled':'',bankAmount=t.bankAmount??t.amount,name=t.displayName||t.merchant,original=t.bankOriginalStatement||t.originalStatement||t.originalName||t.merchant,flagged=needsTransactionReview(t),accounts=t.relatedAccounts?.length?t.relatedAccounts.map(a=>esc(shortAccountName(a.name))).join(' → '):esc(shortAccountName(t.account));
 $('transactionDetail').innerHTML=`<div class="drawer-topbar clean-drawer-topbar"><button id="createTransactionRule" class="text-action" ${disabled}>Create rule</button><button id="flagTransaction" class="icon-button" aria-label="${flagged?'Resolve review flag':'Flag for review'}" title="${flagged?'Resolve review flag':'Flag for review'}" ${disabled}>⚑</button><button id="markTxReviewed" class="review-pill ${flagged?'':'hidden'}" ${disabled}>✓ Resolve review</button><button id="drawerActionsToggle" class="icon-button" aria-label="More transaction actions">More</button><button class="icon-button" id="closeTransaction" aria-label="Close transaction">×</button></div><div class="merchant-overview"><div><label class="sr-only" for="editTxAmount">Amount</label><input id="editTxAmount" class="editable-amount" inputmode="decimal" value="${esc(money(bankAmount))}" ${locked?'readonly':''}/><input id="editTxAccount" type="hidden" value="${esc(t.account||'')}"/><span class="related-account-label">${accounts}</span></div></div><label class="sr-only" for="editTxMerchant">Display name</label><input id="editTxMerchant" class="editable-merchant" value="${esc(name)}" aria-label="Display name" ${partial?'readonly':''}/><button id="viewMerchantTransactions" class="text-action">View transactions from this merchant</button><details class="transaction-original"><summary>Original statement</summary><p>${esc(original)}</p><button id="copyOriginalStatement" type="button" class="text-action">Copy original statement</button></details>${partial?`<p class="chart-caption">${t.scopeReimbursement?'Paid for someone else; tracked under Shared spending.':'Selected portion: '+money(t.amount)+'. Choose Everyone and clear category filters to edit the full purchase.'}</p>`:''}${t.hidden?'<p class="chart-caption">Excluded from totals. Use Actions to include it again.</p>':''}<div id="transactionEditorFields"></div>${split?`<div class="split-summary">${t.splits.map(p=>`<div><span>${categoryBadge(p.category)}</span><strong>${money(Math.abs(p.amount))}</strong></div>`).join('')}</div>`:''}<button id="saveTransaction" class="primary" ${disabled}>Save changes</button><div id="inlineSplitPanel" class="hidden"></div><div id="moneyMovementPanel" class="hidden"></div><section class="drawer-attachments"><label>Attachments</label><div id="existingAttachments" class="hidden"></div><button id="attachTransactionFile" class="attachment-dropzone" ${disabled}>＋ Add receipt or file</button></section><input id="transactionAttachmentFile" type="file" class="sr-only" accept="image/jpeg,image/png,image/webp,application/pdf"/><details id="transactionActionMenu" class="transaction-action-menu clean-action-menu"><summary class="sr-only">Actions</summary><div class="transaction-detail-actions"><button id="matchTransfer" class="${locked||split?'hidden':''}" ${locked?'disabled':''}><span>Transfer between my accounts<small>Find an equal incoming or outgoing entry</small></span></button>${t.transferLinkId?'<button id="unlinkTransfer">Remove transfer link</button>':''}<button id="sharePurchase" class="${locked||t.amount>=0||t.isTransfer?'hidden':''}" ${locked||t.amount>=0||t.isTransfer?'disabled':''}><span>Track a shared purchase<small>Assign the portion someone owes you</small></span></button><button id="openSharedSpending" class="${t.amount<=0&&!t.sharedClaimId&&!t.repaymentOriginal?'hidden':''}"><span>Manage repayments<small>Link incoming payments to money owed</small></span></button><button id="menuCreateRule" ${disabled}>Create rule</button><button id="drawerRecurring" ${disabled}>Create recurring payment</button><button id="copyTransactionId">Copy transaction ID</button>${t.hidden?'<button id="restoreTransactionVisibility">Include in totals</button>':''}<button id="deleteTransaction" class="danger" ${locked?'disabled title="Remove the transfer or repayment link before deleting"':disabled}>Delete transaction</button></div></details><div id="txDeleteConfirm" class="hidden"><p>Delete this transaction?</p><button id="confirmDeleteTransaction" class="danger">Delete transaction</button><button id="keepTransaction">Keep it</button></div>`;
 const dialog=$('transactionDialog');
 let dirty=false;
 const markChanged=()=>{dirty=true;};
 let editorProps={
  transaction:t,partial,locked,owners:scopeOwners,categories:transactionCategories,
  markChanged,
 };
 const editor=mountTransactionEditor($('transactionEditorFields'),editorProps);
 unmountTransactionEditor=editor.unmount;
 const updateEditor=patch=>{editorProps={...editorProps,...patch};editor.render(editorProps);};
 const saveButton=$('saveTransaction');saveButton.setAttribute('form','transactionEditForm');
 $('transactionSaveFooter').replaceChildren(saveButton);
 dialog.showModal();
 const confirmDiscard=()=>!dirty||window.confirm('Discard unsaved transaction changes?');
 $('closeTransaction').onclick=()=>{if(confirmDiscard())dialog.close();};
 dialog.oncancel=event=>{if(!confirmDiscard())event.preventDefault();};
 $('transactionDetail').oninput=event=>{
  if(['editTxAmount','editTxMerchant','editTxMcc','editTxPerson','editTxNotes','editTxTags','editTxGoal'].includes(event.target.id))markChanged();
 };
 const showMsg=message=>{$('editTxMsg').textContent=message;};
 if(locked&&!partial){const hint=document.createElement('p');hint.className='chart-caption';hint.textContent='Manage the transfer or shared purchase link to change this allocation.';$('editTxCategory').after(hint);}
 bindTransactionTagPicker($('editTxTags'));

 // Drawer fields are a draft until Save, avoiding blur/save races and partial updates.
 $('editTxAmount').onfocus=()=>{if(!locked)$('editTxAmount').value=String(parseTransactionAmount($('editTxAmount').value));};
 $('editTxAmount').onblur=()=>{if(locked)return;const value=parseTransactionAmount($('editTxAmount').value);if(!Number.isFinite(value)){showMsg('Enter a valid amount.');return;}$('editTxAmount').value=money(value);};
 const feePreset=!t.alreadySeparated&&!t.pending&&!locked&&/chexy/i.test([t.merchant,t.displayName,t.originalName,t.originalStatement].join(' '));
 const splitOptions={t,mountSplitEditor,feePreset,detailRevision,markChanged,onRemove:()=>{markChanged();updateEditor({splitRemoved:true});}};
 const splitOpen=()=>{if(transactionSplitDraft?.removed)updateEditor({splitRemoved:false});openTransactionSplit(splitOptions);};
 $('inlineSplitShortcut').onclick=splitOpen;
 if(feePreset&&!split){
  const feeRate=t.chexyFeePercent??1.75;
  const preset=document.createElement('button');
  preset.type='button';preset.className='text-action';preset.dataset.chexyQuick='';preset.textContent=`Apply Chexy preset (${feeRate}%)`;
  $('inlineSplitShortcut').after(preset);
  preset.onclick=async()=>{
   if(transactionSplitDraft){splitOpen();return;}
   preset.disabled=true;
   try{
    const initial=await previewTransactionChexy(t,detailRevision,parseTransactionAmount($('editTxAmount').value),feeRate,$('editTxCategory').value||t.category);
    if(!transactionSplitDraft){markChanged();openTransactionSplit({...splitOptions,initial});}
   }catch(error){if(detailRevision===transactionDetailRevision&&$('transactionDialog').open)showMsg(error.message);}
   finally{preset.disabled=false;}
  };
 }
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
 if(split&&!locked){$('transactionDetail').querySelector('.split-summary')?.classList.add('hidden');openTransactionSplit({...splitOptions,scroll:false});}
 Promise.all([api('/api/categories'),api('/api/buckets'),api('/api/transactions?merchant='+encodeURIComponent(t.merchant)+'&limit=1'),api('/api/transaction-tags')]).then(([categories,goals,merchant,tagCatalog])=>{if(detailRevision!==transactionDetailRevision||editingTransaction?.id!==t.id||!$('transactionDialog').open)return;transactionCategories=categories.categories;updateEditor({categories:transactionCategories});transactionSplitDraft?.updateCategories?.(transactionCategories);$('editTxGoal').innerHTML='<option value="">No goal</option>'+(t.goalId&&!goals.items.some(g=>g.id===t.goalId)?`<option value="${esc(t.goalId)}" selected>Linked goal</option>`:'')+goals.items.map(g=>`<option value="${g.id}" ${g.id===t.goalId?'selected':''}>${esc(g.name)}</option>`).join('');$('viewMerchantTransactions').textContent='View '+merchant.total+' transaction'+(merchant.total===1?'':'s');bindTransactionTagPicker($('editTxTags'),tagCatalog.tags||[]);refreshDrawerCategoryPickers();}).catch(e=>{if(detailRevision===transactionDetailRevision&&$('transactionDialog').open)showMsg(e.message);});
}

async function previewTransactionChexy(t,detailRevision,total,rate,category){
 if(detailRevision!==transactionDetailRevision||!$('transactionDialog').open)throw Error('Open the current transaction to edit its split.');
 const {splits}=await api(`/api/transactions/${encodeURIComponent(t.id)}/chexy-split-preview?`+
  new URLSearchParams({amount:String(total),rate:String(rate),category}));
 if(detailRevision!==transactionDetailRevision||!$('transactionDialog').open)throw Error('The transaction changed.');
 return splits;
}

function openTransactionSplit({t,mountSplitEditor,feePreset,detailRevision,markChanged,onRemove,scroll=true,initial}){
 const host=$('inlineSplitPanel');
 if(transactionSplitDraft&&!transactionSplitDraft.removed&&!host.classList.contains('hidden')){
  if(scroll)host.scrollIntoView({block:'nearest'});
  return;
 }
 host.classList.remove('hidden');
 const quickPreset=document.querySelector('[data-chexy-quick]');
 if(quickPreset)quickPreset.hidden=true;
 const amount=() => parseTransactionAmount($('editTxAmount').value);
 const editor=mountSplitEditor(host,{
  original:t.splits||[],initial,category:$('editTxCategory').value||t.category,person:t.person||'',
  categories:transactionCategories,owners:scopeOwners,feePreset,
  markChanged,
  suggestedRate:t.chexyFeePercent??(feePreset?1.75:undefined),
  preview:(total,rate,category)=>previewTransactionChexy(t,detailRevision,total,rate,category),
  discard:()=>{
   state.unmount();
   transactionSplitDraft=null;
   host.classList.add('hidden');
   if(quickPreset)quickPreset.hidden=false;
   $('inlineSplitShortcut').focus();
  },
  remove:()=>{
   state.unmount();
   transactionSplitDraft={removed:true,read:()=>[]};
   onRemove();
   host.textContent='Split will be removed when you save.';
  }
 },amount());
 const input=$('editTxAmount');
 const recalculate=()=>editor.render(amount());
 input.addEventListener('input',recalculate);
 const state={
  removed:false,read:()=>editor.read(amount()),
  updateCategories:next=>editor.updateCategories(next,amount()),
  unmount:()=>{input.removeEventListener('input',recalculate);editor.unmount();}
 };
 transactionSplitDraft=state;
 if(scroll)host.scrollIntoView({block:'nearest'});
}
function clearTransactionSelection(){
 transactionSelection.clear();
 transactionLedgerView?.clearSelection();
 updateTransactionBulk();
}
async function runTransactionBulk(action,ids,payload){
 if(!ids.length||ids.some(id=>!transactionSelection.has(id)))throw Error('The selection changed. Select the transactions again.');
 const scope=ownerScopeVersion;
 await post('/api/transactions/'+action+'?scopeOwner='+encodeURIComponent(selectedOwner),{...payload,ids});
 if(scope===ownerScopeVersion)await refreshTransactionAfterEdit();
}
['txFrom','txTo','txReview','txStatus'].forEach(id=>$(id).onchange=loadTransactions);
$('resetTxFilters').onclick=()=>{if(typeof transactionInsightContext!=='undefined'&&transactionInsightContext){clearTransactionInsight();history.pushState({},'','/transactions');}transactionMerchantFilter='';transactionChartRange=null;$('savedTxView').value='';if(typeof txFacets!=='undefined')txFacets={};for(const id of ['searchBox','fCategory','fPerson','fAccount','txMinAmount','txMaxAmount','txFrom','txTo','txReview','txStatus'])$(id).value='';$('txSort').value='date-desc';loadTransactions();};

$('searchBox').oninput=()=>{transactionMerchantFilter='';loadTransactions();};
