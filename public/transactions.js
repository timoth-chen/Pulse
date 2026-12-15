let transactionMerchantFilter='',transactionSplitDraft=null;
let ledgerWorkspace,transactionWorkspaceVersion=0,transactionSelection=new Set(),editingTransaction=null;
const ledgerRows=()=>ledgerWorkspace?.state.rows||[];
let transactionSummaryModule,transactionSummaryView,transactionLedgerModule,transactionLedgerView,transactionBulkView,unmountTransactionEditor;
function loadTransactionLedger(){
 transactionLedgerModule||=import('/dashboard-assets/transaction-ledger.js').catch(error=>{
  transactionLedgerModule=null;
  throw error;
 });
 return transactionLedgerModule;
}
function clearTransactionWorkspace(){
 ++transactionWorkspaceVersion;
 ledgerWorkspace?.clear();
 if(typeof closeExistingRulePreview==='function')closeExistingRulePreview();
 if(typeof transactionDates!=='undefined'){transactionDates?.clear();transactionFacets?.clear();}
 if(typeof activeTransactionSearch==='function')activeTransactionSearch();
 $('transactionAnnotationTooltip')?.remove();
 transactionSelection.clear();
 $('newTxDialog').close();
 closeTransactionDetail();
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
function transactionFilterParams(){return new URLSearchParams({q:$('searchBox').value,merchant:transactionMerchantFilter,category:$('fCategory').value,categoryGroup:typeof transactionInsightContext!=='undefined'&&transactionInsightContext?.kind==='category-group'?transactionInsightContext.name:'',person:$('fPerson').value,account:$('fAccount').value,minAmount:$('txMinAmount').value,maxAmount:$('txMaxAmount').value,sort:$('txSort').value,from:$('txFrom').value,to:$('txTo').value,review:$('txReview').value,status:$('txStatus').value,includePending:String($('summaryIncludePending').checked),chartFrom:typeof transactionChartRange==='undefined'?'':transactionChartRange?.from||'',chartTo:typeof transactionChartRange==='undefined'?'':transactionChartRange?.to||'',facets:JSON.stringify(typeof txFacets==='undefined'?{}:txFacets)});}
async function loadTransactionWorkspace(append=false){
 if(append&&ledgerWorkspace?.state.loading)return;
 const scope=ownerScopeVersion,workspaceVersion=transactionWorkspaceVersion;
 const inScope=()=>scope===ownerScopeVersion&&workspaceVersion===transactionWorkspaceVersion;
 let module;
 try{module=await loadTransactionLedger();}catch(error){if(inScope())$('transactionMsg').textContent=error.message;return;}
 if(!inScope())return;
 const {createLedgerWorkspace,mountTransactionLedger,mountTransactionBulk}=module;
 ledgerWorkspace||=createLedgerWorkspace(query=>api('/api/transactions?'+query));
 $('txTable').setAttribute('aria-busy','true');
 await ledgerWorkspace.load(transactionFilterParams(),append,JSON.stringify([signedInUser?.id,scope]),inScope,async (d,current)=>{
  const scrollBeforeRender=window.scrollY;
  document.querySelector('.list-controls-title').textContent=d.total.toLocaleString()+' transactions';
  transactionCategories=d.categoryCatalog||transactionCategories;
  if(!append)transactionSelection.clear();
  updateTransactionBulk();
  await fillTxFilters(d);
  if(!current())return;
  transactionLedgerView||=mountTransactionLedger($('txTable'),$('transactionColumns'));
  transactionBulkView||=mountTransactionBulk($('transactionBulk'),{
   clear:clearTransactionSelection,
   review:ids=>runTransactionBulk('review',ids,{reviewed:true}),
   edit:(ids,changes)=>runTransactionBulk('bulk-edit',ids,{changes})
  });
  renderTransactionLedger(scope);
  $('transactionMsg').textContent=d.total?`${ledgerRows().length.toLocaleString()} of ${d.total.toLocaleString()} transactions loaded`:'0 transactions';
  if(!append&&typeof loadTransactionInsight==='function')loadTransactionInsight();
  if(typeof renderActiveTransactionFilters==='function')renderActiveTransactionFilters();
  updateTransactionBulk();
  window.scrollTo({top:scrollBeforeRender,behavior:'instant'});
  transactionSummaryModule||=import('/dashboard-assets/transaction-summary.js').catch(error=>{
   transactionSummaryModule=null;
   throw error;
  });
  const {mountTransactionSummary}=await transactionSummaryModule;
  if(!current())return;
  transactionSummaryView||=mountTransactionSummary($('transactionStats'));
  transactionSummaryView.render({...d.summary,total:d.total});
 },error=>{$('transactionMsg').textContent=error.message;});
 if(inScope()&&!ledgerWorkspace.state.loading){
  $('txTable').setAttribute('aria-busy','false');
  updateTransactionScroll();
 }
}
let inlineWriteRevision=0;
async function saveInlineTransaction(scope,id,field,value){
 if(scope!==ownerScopeVersion)throw Error('The owner view changed.');
 const before=ledgerRows().find(row=>row.id===id);
 if(!before)throw Error('The transaction is no longer loaded.');
 if((field==='displayName'?before.displayName||before.merchant:before[field]??'')===value)return;
 await put('/api/transactions/'+encodeURIComponent(id),{[field]:value});
 if(scope!==ownerScopeVersion||$('view-transactions').classList.contains('hidden'))return;
 const revision=++inlineWriteRevision;
 const filters=transactionFilterParams(),signature=filters.toString();
 filters.set('matchingId',id);
 const current=()=>scope===ownerScopeVersion&&transactionFilterParams().toString()===signature&&!$('view-transactions').classList.contains('hidden');
 try{
  const d=await api('/api/transactions?'+filters);
  if(!current())return;
  const {changed,removed}=ledgerWorkspace.reconcile(id,d);
  if(changed){
   if(removed)transactionSelection.delete(id);
   renderTransactionLedger(scope);
   updateTransactionBulk();
  }
  if(revision===inlineWriteRevision){
   ledgerWorkspace.state.total=d.total;
   document.querySelector('.list-controls-title').textContent=d.total.toLocaleString()+' transactions';
   transactionSummaryView?.render({...d.summary,total:d.total});
   $('transactionMsg').textContent=d.transaction?'Transaction updated.':'Transaction updated and removed from this view.';
   updateTransactionScroll();
   if(field==='category'||field==='displayName')void suggestTransactionRule(before,{[field]:value});
  }
 }catch{
  if(current())$('transactionMsg').textContent='Transaction saved. Refresh the results to verify this view.';
 }
}
function renderTransactionLedger(scope){
  const accountsById=new Map(accountsCache.map(account=>[account.id,account]));
  const accountsByName=new Map(accountsCache.map(account=>[account.name,account]));
  const categoryTypes=new Map(transactionCategories.map(category=>[category.name,category.type]));
  transactionLedgerView.render({
   rows:ledgerRows().map(t=>({
    ...t,
    name:t.displayName||t.merchant||'Unknown',
    owner:t.personResolved||'Account owner',
    accountLabel:t.account||'No account',
    accountType:(accountsById.get(t.accountId)||accountsByName.get(t.account))?.type,
    categoryType:categoryTypes.get(t.category),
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
    profile:signedInUser?.id||'',scope:selectedOwner,owners:scopeOwners,categories:transactionCategories,
    readOptions:async()=>{
     const [options,accounts]=await Promise.all([api('/api/transaction-options'),api('/api/accounts')]);
     if(scope!==ownerScopeVersion)throw Error('The owner view changed.');
     return {...options,accounts:accounts.items.filter(account=>!account.archived)};
    },
    save:(id,field,value)=>saveInlineTransaction(scope,id,field,value),
   },
   onOpen:id=>openTransactionDetail(ledgerRows().find(row=>row.id===id)),
   onSelection:ids=>{transactionSelection=new Set(ids);updateTransactionBulk();},
   onReview:async(id,flagged)=>{
    if(scope!==ownerScopeVersion)throw Error('The owner view changed. Reopen the transaction.');
    await put('/api/transactions/'+id,{reviewRequired:!flagged,reviewed:flagged});
    if(scope===ownerScopeVersion)await refreshTransactionAfterEdit();
   },
  });

 if(typeof bindTransactionEntities==='function')bindTransactionEntities();
}
function updateTransactionBulk(){
 $('transactionBulk').classList.toggle('hidden',!transactionSelection.size);transactionBulkView?.render([...transactionSelection]);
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
let transactionCategories=[],transactionDetailRevision=0,transactionSheet,recordTransactionDetail,unmountTransactionAttachments,unmountTransactionContribution,unmountTransactionSheetActions,unmountTransactionRelationship;
const isTransactionDetailOpen=()=>$('transactionDialog').hasAttribute('open');
const closeTransactionDetail=()=>transactionSheet?.close();
function categoryOptions(selected,query=''){const groups=new Map();for(const c of transactionCategories.filter(c=>!query||PulseCategorySearch.matches(c,query))){if(!groups.has(c.group))groups.set(c.group,[]);groups.get(c.group).push(c);}if(selected&&!transactionCategories.some(c=>c.name===selected)){groups.set('Other',[...(groups.get('Other')||[]),{name:selected}]);}return (query&&!transactionCategories.some(c=>c.name===selected&&PulseCategorySearch.matches(c,query))?`<option value="${esc(selected)}" selected hidden>${esc(selected)}</option>`:'')+[...groups].map(([g,items])=>`<optgroup label="${esc(g)}">${items.map(c=>`<option value="${esc(c.name)}" ${c.name===selected?'selected':''}>${esc(c.icon||'')} ${esc(c.name)}</option>`).join('')}</optgroup>`).join('');}
function personOptions(selected,empty=true){return (empty?'<option value="">Use account owner</option>':'')+scopeOwners.map(o=>{const value=o.value==='__joint__'?'Household / Joint':o.value;return `<option value="${esc(value)}" ${value===selected?'selected':''}>${esc(o.label)}</option>`;}).join('');}
async function openTransactionDetail(t){
 if(!t)return;
 const detailRevision=++transactionDetailRevision,version=ownerScopeVersion;
 let mountTransactionEditor,mountSplitEditor,mountTransactionSheet,mountTransactionAttachments,mountTransactionContribution,mountTransactionSheetActions,mountTransactionRelationship,connectTransactionNavigation;
 try{({mountTransactionEditor,mountSplitEditor,mountTransactionSheet,mountTransactionAttachments,mountTransactionContribution,mountTransactionSheetActions,mountTransactionRelationship,connectTransactionNavigation}=await (await loadTransactionLedger()).loadTransactionDetails());}
 catch(error){if(detailRevision===transactionDetailRevision)$('transactionMsg').textContent=error.message;return;}
 if(detailRevision!==transactionDetailRevision||version!==ownerScopeVersion)return;
 transactionSplitDraft?.unmount?.();
 transactionSplitDraft=null;
 unmountTransactionEditor?.();
 unmountTransactionAttachments?.();
 unmountTransactionContribution?.();
 unmountTransactionSheetActions?.();
 unmountTransactionRelationship?.();
 editingTransaction=t;
 const partial=!!t.scopePartial,split=!!t.splits?.length,locked=partial||!!t.transferLinkId||!!t.repaymentOriginal||!!t.sharedClaimId,disabled=partial?'disabled':'';
 const name=t.displayName||t.merchant,original=t.bankOriginalStatement||t.originalStatement||t.originalName||t.merchant,flagged=needsTransactionReview(t);
 $('transactionDetail').innerHTML=`<section class="tw:grid tw:gap-1 tw:pb-4">
   <div id="transactionSheetActions"></div>
   <label class="sr-only" for="editTxMerchant">Display name</label>
   <input id="editTxMerchant" class="editable-merchant" value="${esc(name)}" ${partial?'readonly':''}/>
   <div class="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-x-3">
     <span class="tw:text-sm tw:text-subtle">${esc(t.account||'No account')}${t.pending?' · Pending':''}${t.hidden?' · Excluded':''}</span>
   </div>
   <div class="tw:flex tw:flex-wrap tw:gap-3">
     <button id="createTransactionRule" class="text-action" ${disabled}>Create rule</button>
     <button id="viewMerchantTransactions" class="text-action">View merchant transactions</button>
   </div>
 </section>
 ${partial?`<p class="chart-caption">${t.scopeReimbursement?'Paid for someone else; tracked under Shared spending.':'Selected portion: '+money(t.amount)+'. Choose Everyone and clear category filters to edit the full purchase.'}</p>`:''}
 <div id="transactionEditorFields"></div>
 ${split?`<div class="split-summary">${t.splits.map(p=>`<div><span>${categoryBadge(p.category)}</span><strong>${money(Math.abs(p.amount))}</strong></div>`).join('')}</div>`:''}
 <div id="inlineSplitPanel" class="hidden"></div><div id="moneyMovementPanel" class="hidden"></div>
 ${partial?'':'<div id="drawerAttachmentHost"></div>'}
 ${!locked&&!split&&t.amount>0&&!t.pending&&!t.hidden&&!t.sharedContribution?'<div id="drawerContributionHost"></div>':''}
 <details class="tw:mt-3 tw:text-sm">
   <summary class="tw:cursor-pointer tw:py-2">Original statement</summary>
   <p class="tw:wrap-anywhere">${esc(original)}</p>
   <button id="copyOriginalStatement" type="button" class="text-action">Copy original statement</button>
 </details>
 <button id="saveTransaction" class="primary" ${disabled}>Save changes</button>
 <div id="txDeleteConfirm" class="hidden"><p>Delete this transaction?</p><button id="confirmDeleteTransaction" class="danger">Delete transaction</button><button id="keepTransaction">Keep it</button></div>`;

 let dirty=false;
 const markChanged=()=>{dirty=true;};
 const confirmDiscard=()=>!dirty||window.confirm('Discard unsaved transaction changes?');
 recordTransactionDetail||=connectTransactionNavigation($('transactionDialog'),()=>restoringPage);
 recordTransactionDetail(t.id,isTransactionDetailOpen());
 transactionSheet||=mountTransactionSheet($('transactionDialog'));
 transactionSheet.show(confirmDiscard);
 let editorProps={
  transaction:t,partial,locked,owners:scopeOwners,categories:transactionCategories,
  markChanged,
  readMerchant:()=>$('editTxMerchant').value.trim(),
  commitTags:()=>$('editTxTags').tagPicker?.commitDraft(),
  readSplit:()=>transactionSplitDraft&&{splits:transactionSplitDraft.read(),splitRevision:transactionSplitDraft.revision()},
  setSaving:saving=>{const button=$('saveTransaction');if(button)button.disabled=partial||saving;},
  async save(values){
   if(!detailCurrent())throw Error('Open the transaction again before saving.');
   await put('/api/transactions/'+encodeURIComponent(t.id),values);
   if(!detailCurrent())return;
   dirty=false;
   closeTransactionDetail();
   await refreshTransactionAfterEdit();
   void suggestTransactionRule(t,values);
  },
 };
 const editor=mountTransactionEditor($('transactionEditorFields'),editorProps);
 unmountTransactionEditor=editor.unmount;
 const updateEditor=patch=>{editorProps={...editorProps,...patch};editor.render(editorProps);};
 const saveButton=$('saveTransaction');saveButton.setAttribute('form','transactionEditForm');
 $('transactionSaveFooter').replaceChildren(saveButton);
 const leave=action=>()=>{if(confirmDiscard()){closeTransactionDetail();action();}};
 $('transactionDetail').oninput=event=>{
  if(['editTxMerchant','editTxMcc','editTxNotes','editTxTags'].includes(event.target.id))markChanged();
 };
 const showMsg=message=>{$('editTxMsg').textContent=message;};
 if(locked&&!partial){const hint=document.createElement('p');hint.className='chart-caption';hint.textContent='Manage the transfer or shared purchase link to change this allocation.';$('editTxCategory').after(hint);}
 bindTransactionTagPicker($('editTxTags'));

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
   }catch(error){if(detailRevision===transactionDetailRevision&&isTransactionDetailOpen())showMsg(error.message);}
   finally{preset.disabled=false;}
  };
 }
 $('copyOriginalStatement').onclick=async()=>{try{await navigator.clipboard.writeText(original);showMsg('Original statement copied.');}catch{showMsg('Select the statement text to copy it.');}};
 $('viewMerchantTransactions').onclick=leave(()=>{
  for(const id of ['fCategory','fPerson','fAccount','txMinAmount','txMaxAmount','txFrom','txTo','txReview','txStatus'])$(id).value='';
  $('searchBox').value=name;transactionMerchantFilter=name;loadTransactions();
 });
 const reloadDetail=async action=>{try{await action();const d=await api('/api/transactions/'+t.id);if(detailRevision===transactionDetailRevision&&version===ownerScopeVersion&&isTransactionDetailOpen())openTransactionDetail(d.transaction);loadTransactions();}catch(e){showMsg(e.message);}};
 const scopeQuery='?scopeOwner='+encodeURIComponent(selectedOwner);
 const detailCurrent=()=>detailRevision===transactionDetailRevision&&version===ownerScopeVersion&&isTransactionDetailOpen();
 const linkAndRefresh=async action=>{
  if(!detailCurrent())throw Error('The transaction view changed. Open it again.');
  await action();
  if(detailCurrent()){
   const {transaction}=await api('/api/transactions/'+encodeURIComponent(t.id));
   if(detailCurrent())await openTransactionDetail(transaction);
   await refreshTransactionAfterEdit();
  }
 };
 const relationship=props=>{
  if(!detailCurrent())return;
  const panel=$('moneyMovementPanel');
  panel.classList.remove('hidden');
  unmountTransactionRelationship?.();
  unmountTransactionRelationship=mountTransactionRelationship(panel,props);
  panel.scrollIntoView({block:'nearest'});
 };
 const transfer=()=>relationship({
  kind:'transfer',classified:t.isTransfer,
  load:async()=>(await api('/api/transactions/'+encodeURIComponent(t.id)+'/transfer-candidates')).candidates,
  link:other=>linkAndRefresh(()=>post('/api/transfer-links'+scopeQuery,{fromTransactionId:t.amount<0?t.id:other,toTransactionId:t.amount>0?t.id:other})),
  classify:()=>linkAndRefresh(()=>put('/api/transactions/'+encodeURIComponent(t.id),{manualTransfer:!t.isTransfer,category:t.isTransfer?(t.amount>0?'Other Income':'Uncategorized'):'Transfer'})),
 });
 const share=async()=>{
  try{
   const {profiles}=await api('/api/profiles');
   const people=profiles.map(p=>p.name),owners=t.accountOwners?.length?t.accountOwners:[t.personResolved||t.person];
   relationship({
    kind:'purchase',total:Math.abs(t.amount),people,creditors:people.filter(name=>owners.includes(name)),
    track:(creditor,debtor,amount)=>linkAndRefresh(()=>post('/api/reimbursements'+scopeQuery,{transactionId:t.id,creditor,debtor,amount})),
   });
  }catch(error){if(detailCurrent())showMsg(error.message);}
 };
 const more=[
  t.accountId&&{label:'Account details',run:leave(()=>openTransactionEntity('account',t.account,t.accountId))},
  !split&&t.category&&{label:'Category details',run:leave(()=>openTransactionEntity('category',t.category))},
  !partial&&{label:'Create recurring payment',run:leave(()=>{goView('bills');editBill({name,category:t.category,amount:Math.abs(t.amount),frequency:'monthly',person:t.person,nextDueDate:'',payFromAccountId:t.accountId||''});})},
  !locked&&(!split||t.splits?.some(part=>part.settlement&&part.settlement.type!=='unallocated'))&&{label:split?'Verify other household transfer record':'Transfer between my accounts',run:transfer},
  t.transferLinkId&&{label:'Remove transfer link',run:()=>reloadDetail(()=>del('/api/transfer-links/'+t.transferLinkId))},
  !locked&&t.amount<0&&!t.isTransfer&&{label:'Track a shared purchase',run:share},
  (t.amount>0||t.sharedClaimId||t.repaymentOriginal)&&{label:'Manage repayments',run:leave(()=>{transactionToolTab='shared';renderToolTabs();})},
  {label:'Copy transaction ID',run:async()=>{try{await navigator.clipboard.writeText(t.id);showMsg('Transaction ID copied.');}catch{showMsg('Transaction ID: '+t.id);}}},
  t.hidden&&!partial&&{label:'Include in totals',run:()=>reloadDetail(()=>put('/api/transactions/'+t.id,{hidden:false}))},
  !locked&&{label:'Delete transaction',danger:true,run:()=>{$('txDeleteConfirm').classList.remove('hidden');$('keepTransaction').focus();}},
 ].filter(Boolean);
 unmountTransactionSheetActions=mountTransactionSheetActions($('transactionSheetActions'),{
  flagged,partial,actions:more,
  onClose:leave(()=>{}),
  onReview:()=>{if(confirmDiscard())reloadDetail(()=>put('/api/transactions/'+t.id,{reviewRequired:!flagged,reviewed:flagged}));},
 });

 $('createTransactionRule').onclick=leave(()=>editRule({name,match:t.alreadySeparated?{merchantName:t.merchant}:{merchant:t.originalStatement||t.merchant},set:{category:t.category}}));
 $('keepTransaction').onclick=()=>$('txDeleteConfirm').classList.add('hidden');
 $('confirmDeleteTransaction').onclick=async()=>{try{await del('/api/transactions/'+t.id);closeTransactionDetail();refreshTransactionAfterEdit();}catch(e){showMsg(e.message);}};
 if($('drawerContributionHost')){
  const scope=encodeURIComponent(selectedOwner);
  const current=()=>detailRevision===transactionDetailRevision&&version===ownerScopeVersion&&isTransactionDetailOpen();
  const receiver=t.personResolved||t.person;
  unmountTransactionContribution=mountTransactionContribution($('drawerContributionHost'),{
   amount:t.amount,postingMonth:t.date.slice(0,7),
   async load(){
    const {sharedBills}=await api('/api/budget-workspace?month='+encodeURIComponent(t.date.slice(0,7)));
    if(!current())throw Error('Open the transaction again to link a contribution.');
    return sharedBills.filter(b=>b.shared&&b.category===t.category)
     .map(b=>({id:b.id,name:b.name,people:Object.keys(b.shares||{}).filter(name=>b.shares[name]>0&&name!==receiver)}))
     .filter(b=>b.people.length);
   },
   async save(link){
    if(!current())throw Error('Open the transaction again to link a contribution.');
    await post('/api/budget-workspace/repayment?scopeOwner='+scope,{...link,transactionId:t.id});
    if(current())await refreshTransactionAfterEdit();
   }
  });
 }
 if(!partial){
  const scope=encodeURIComponent(selectedOwner),id=encodeURIComponent(t.id);
  const attachmentUrl='/api/transactions/'+id+'/attachments?scopeOwner='+scope;
  unmountTransactionAttachments=mountTransactionAttachments($('drawerAttachmentHost'),{
   list:async()=>(await api(attachmentUrl)).attachments,
   async add(file,data){
    if(detailRevision!==transactionDetailRevision||version!==ownerScopeVersion||!isTransactionDetailOpen())throw Error('Open the transaction again before attaching the file.');
    return (await post(attachmentUrl,{name:file.name,data})).attachment;
   },
   download:id=>'/api/attachments/'+encodeURIComponent(id)+'?scopeOwner='+scope
  });
 }
 if(split&&!locked){$('transactionDetail').querySelector('.split-summary')?.classList.add('hidden');openTransactionSplit({...splitOptions,scroll:false});}
 Promise.all([api('/api/categories'),api('/api/buckets'),api('/api/transactions?merchant='+encodeURIComponent(name)+'&limit=1'),api('/api/transaction-tags'),api('/api/accounts')])
  .then(([categories,goals,merchant,tagCatalog,accounts])=>{
   if(detailRevision!==transactionDetailRevision||editingTransaction?.id!==t.id||!isTransactionDetailOpen())return;
   transactionCategories=categories.categories;
   updateEditor({
    categories:transactionCategories,
    goals:goals.items.map(g=>({value:g.id,label:g.name})),
    accounts:accounts.items.filter(a=>!a.archived).map(a=>({value:a.name,label:a.name,detail:[a.type,a.owners?.join(' & ')||a.person].filter(Boolean).join(' · ')})),
   });
   transactionSplitDraft?.updateCategories?.(transactionCategories);
   $('viewMerchantTransactions').textContent='View '+merchant.total+' transaction'+(merchant.total===1?'':'s');
   bindTransactionTagPicker($('editTxTags'),tagCatalog.tags||[]);
  }).catch(e=>{if(detailRevision===transactionDetailRevision&&isTransactionDetailOpen())showMsg(e.message);});
}

async function previewTransactionChexy(t,detailRevision,total,rate,category){
 if(detailRevision!==transactionDetailRevision||!isTransactionDetailOpen())throw Error('Open the current transaction to edit its split.');
 const {splits}=await api(`/api/transactions/${encodeURIComponent(t.id)}/chexy-split-preview?`+
  new URLSearchParams({amount:String(total),rate:String(rate),category}));
 if(detailRevision!==transactionDetailRevision||!isTransactionDetailOpen())throw Error('The transaction changed.');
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
  categories:transactionCategories,owners:scopeOwners,feePreset,date:t.date,revision:t.splitRevision,
  loadSettlements:()=>api('/api/transactions/'+encodeURIComponent(t.id)+'/settlement-options'),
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
   transactionSplitDraft={removed:true,read:()=>[],revision:editor.revision};
   onRemove();
   host.textContent='Split will be removed when you save.';
  }
 },amount());
 const input=$('editTxAmount');
 const recalculate=()=>editor.render(amount());
 input.addEventListener('input',recalculate);
 const state={
  removed:false,read:()=>editor.read(amount()),revision:editor.revision,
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
$('resetTxFilters').onclick=()=>{if(typeof transactionInsightContext!=='undefined'&&transactionInsightContext){clearTransactionInsight();history.pushState({},'','/transactions');}transactionMerchantFilter='';transactionChartRange=null;if(typeof txFacets!=='undefined')txFacets={};for(const id of ['searchBox','fCategory','fPerson','fAccount','txMinAmount','txMaxAmount','txFrom','txTo','txReview','txStatus'])$(id).value='';$('txSort').value='date-desc';loadTransactions();};

$('searchBox').oninput=()=>{transactionMerchantFilter='';loadTransactions();};
