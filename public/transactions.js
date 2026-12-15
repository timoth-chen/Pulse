let transactionMerchantFilter='',transactionSplitDraft=null;
let ledgerWorkspace,transactionWorkspaceVersion=0,transactionSelection=new Set();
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
let txFacets={},ledgerFilters;
function transactionFilterParams(){return ledgerFilters.params();}
function renderActiveTransactionFilters(){ledgerFilters?.render();}
function bindLedgerFilters({connectLedgerFilters}){
 ledgerFilters||=connectLedgerFilters($('activeTxFilters'),$('txFilterCount'),$('showReviewTransactions'),{
  readContext:()=>({facets:txFacets,merchant:transactionMerchantFilter,range:transactionChartRange,
   categoryGroup:transactionInsightContext?.kind==='category-group'?transactionInsightContext.name:''}),
  closeInsight(){clearTransactionInsight();if(!restoringPage)history.replaceState({},'','/transactions');},
  clearMerchant(){transactionMerchantFilter='';},
  clearRange(){transactionChartRange=null;},
  clearFacet(key,value){txFacets[key]=txFacets[key].filter(item=>item!==value);},
  clearCategoryInsight(){if(transactionInsightContext?.kind==='category'){clearTransactionInsight();history.pushState({},'','/transactions');}},
  refresh:()=>loadTransactions(),
  reset:()=>$('resetTxFilters').click(),
 });
}
async function loadTransactionWorkspace(append=false){
 if(append&&ledgerWorkspace?.state.loading)return;
 const scope=ownerScopeVersion,workspaceVersion=transactionWorkspaceVersion;
 const inScope=()=>scope===ownerScopeVersion&&workspaceVersion===transactionWorkspaceVersion;
 let module;
 try{module=await loadTransactionLedger();}catch(error){if(inScope())$('transactionMsg').textContent=error.message;return;}
 if(!inScope())return;
 const {createLedgerWorkspace,mountTransactionLedger,mountTransactionBulk}=module;
 bindLedgerFilters(module);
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
function saveInlineTransaction(scope,id,field,value){
 return ledgerWorkspace.edit(id,field,value,{
  authorized:()=>scope===ownerScopeVersion,
  visible:()=>!$('view-transactions').classList.contains('hidden'),
  filters:transactionFilterParams,
  write:(id,values)=>put('/api/transactions/'+encodeURIComponent(id),values),
  match:filters=>api('/api/transactions?'+filters),
  onRow(removed){
   if(removed)transactionSelection.delete(id);
   renderTransactionLedger(scope);
   updateTransactionBulk();
  },
  onSummary(d,before){
   document.querySelector('.list-controls-title').textContent=d.total.toLocaleString()+' transactions';
   transactionSummaryView?.render({...d.summary,total:d.total});
   $('transactionMsg').textContent=d.transaction?'Transaction updated.':'Transaction updated and removed from this view.';
   updateTransactionScroll();
   if(field==='category'||field==='displayName')void suggestTransactionRule(before,{[field]:value});
  },
  onReadFailure(){$('transactionMsg').textContent='Transaction saved. Refresh the results to verify this view.';},
 });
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
let transactionCategories=[],detailOpenRequest=0,transactionDetail;
const isTransactionDetailOpen=()=>transactionDetail?.isOpen()??false;
const closeTransactionDetail=()=>{detailOpenRequest++;transactionDetail?.close();};
function categoryOptions(selected,query=''){const groups=new Map();for(const c of transactionCategories.filter(c=>!query||PulseCategorySearch.matches(c,query))){if(!groups.has(c.group))groups.set(c.group,[]);groups.get(c.group).push(c);}if(selected&&!transactionCategories.some(c=>c.name===selected)){groups.set('Other',[...(groups.get('Other')||[]),{name:selected}]);}return (query&&!transactionCategories.some(c=>c.name===selected&&PulseCategorySearch.matches(c,query))?`<option value="${esc(selected)}" selected hidden>${esc(selected)}</option>`:'')+[...groups].map(([g,items])=>`<optgroup label="${esc(g)}">${items.map(c=>`<option value="${esc(c.name)}" ${c.name===selected?'selected':''}>${esc(c.icon||'')} ${esc(c.name)}</option>`).join('')}</optgroup>`).join('');}
function personOptions(selected,empty=true){return (empty?'<option value="">Use account owner</option>':'')+scopeOwners.map(o=>{const value=o.value==='__joint__'?'Household / Joint':o.value;return `<option value="${esc(value)}" ${value===selected?'selected':''}>${esc(o.label)}</option>`;}).join('');}
async function openTransactionDetail(t){
 if(!t)return;
 const request=++detailOpenRequest,version=ownerScopeVersion,view=activePulseView;
 const canOpen=()=>request===detailOpenRequest&&version===ownerScopeVersion&&view===activePulseView;
 let components;
 try{components=await (await loadTransactionLedger()).loadTransactionDetails();}
 catch(error){if(canOpen())$('transactionMsg').textContent=error.message;return;}
 if(!canOpen())return;
 const catalogRequest=api('/api/categories');
 let detailCategories=transactionCategories;
 if(t.splits?.length&&!detailCategories.length){
  try{detailCategories=(await catalogRequest).categories;}
  catch(error){if(canOpen())$('transactionMsg').textContent=error.message;return;}
  if(!canOpen())return;
 }
 const {mountTransactionDetailLayout,mountTransactionEditor,mountSplitEditor,mountTransactionAttachments,mountTransactionContribution,mountTransactionSheetActions,mountTransactionRelationship,connectTransactionDetail,transactionDetailRequests}=components;
 transactionDetail||=connectTransactionDetail($('transactionDialog'),()=>ownerScopeVersion,()=>restoringPage);
 const detail=transactionDetail.begin(t.id),detailCurrent=detail.current;
 const requests=transactionDetailRequests(t,selectedOwner,detailCurrent,{read:api,send:post,change:put,remove:del});
 const partial=!!t.scopePartial,split=!!t.splits?.length,locked=partial||!!t.transferLinkId||!!t.repaymentOriginal||!!t.sharedClaimId;
 const name=t.displayName||t.merchant,original=t.bankOriginalStatement||t.originalStatement||t.originalName||t.merchant,flagged=needsTransactionReview(t);
 detail.own('layout',()=>mountTransactionDetailLayout($('transactionDetail'),$('transactionSaveFooter'),{
  name,original,partial,amount:t.amount,account:t.account,hidden:t.hidden,pending:t.pending,
  scopeReimbursement:t.scopeReimbursement,attachable:!partial,
  contribution:!locked&&!split&&t.amount>0&&!t.pending&&!t.hidden&&!t.sharedContribution,
  splits:locked?t.splits:undefined,categories:detailCategories,
 }));

 let dirty=false;
 const markChanged=()=>{dirty=true;};
 const confirmDiscard=()=>!dirty||window.confirm('Discard unsaved transaction changes?');
 detail.show(confirmDiscard);
 let editorProps={
  transaction:t,partial,locked,owners:scopeOwners,categories:transactionCategories,
  markChanged,
  readMerchant:()=>$('editTxMerchant').value.trim(),
  commitTags:()=>$('editTxTags').tagPicker?.commitDraft(),
  readSplit:()=>transactionSplitDraft&&{splits:transactionSplitDraft.read(),splitRevision:transactionSplitDraft.revision()},
  setSaving:saving=>{const button=$('saveTransaction');if(button)button.disabled=partial||saving;},
  async save(values){
   await requests.change(values);
   if(!detailCurrent())return;
   dirty=false;
   closeTransactionDetail();
   await refreshTransactionAfterEdit();
   void suggestTransactionRule(t,values);
  },
 };
 const editor=mountTransactionEditor($('transactionEditorFields'),editorProps);
 detail.own('editor',()=>editor.unmount);
 detail.own('split',()=>()=>{transactionSplitDraft?.unmount?.();transactionSplitDraft=null;});
 const updateEditor=patch=>{editorProps={...editorProps,...patch};editor.render(editorProps);};
 const leave=action=>()=>{if(confirmDiscard()){closeTransactionDetail();action();}};
 $('transactionDetail').oninput=event=>{
  if(['editTxMerchant','editTxMcc','editTxNotes','editTxTags'].includes(event.target.id))markChanged();
 };
 const showMsg=message=>{$('editTxMsg').textContent=message;};
 if(locked&&!partial){const hint=document.createElement('p');hint.className='chart-caption';hint.textContent='Manage the transfer or shared purchase link to change this allocation.';$('editTxCategory').after(hint);}
 bindTransactionTagPicker($('editTxTags'));

 const feePreset=!t.alreadySeparated&&!t.pending&&!locked&&/chexy/i.test([t.merchant,t.displayName,t.originalName,t.originalStatement].join(' '));
 const splitOptions={t,mountSplitEditor,feePreset,detailCurrent,markChanged,onRemove:()=>{markChanged();updateEditor({splitRemoved:true});}};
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
    const initial=await previewTransactionChexy(t,detailCurrent,parseTransactionAmount($('editTxAmount').value),feeRate,$('editTxCategory').value||t.category);
    if(!transactionSplitDraft){markChanged();openTransactionSplit({...splitOptions,initial});}
   }catch(error){if(detailCurrent())showMsg(error.message);}
   finally{preset.disabled=false;}
  };
 }
 $('copyOriginalStatement').onclick=async()=>{try{await navigator.clipboard.writeText(original);showMsg('Original statement copied.');}catch{showMsg('Select the statement text to copy it.');}};
 $('viewMerchantTransactions').onclick=leave(()=>{
  for(const id of ['fCategory','fPerson','fAccount','txMinAmount','txMaxAmount','txFrom','txTo','txReview','txStatus'])$(id).value='';
  $('searchBox').value=name;transactionMerchantFilter=name;loadTransactions();
 });
 const linkAndRefresh=action=>detail.refresh(action,requests.read,openTransactionDetail,refreshTransactionAfterEdit);
 const reloadDetail=async action=>{try{await linkAndRefresh(action);}catch(error){if(detailCurrent())showMsg(error.message);}};
 const relationship=props=>{
  if(!detailCurrent())return;
  const panel=$('moneyMovementPanel');
  panel.classList.remove('hidden');
  detail.own('relationship',()=>mountTransactionRelationship(panel,props));
  panel.scrollIntoView({block:'nearest'});
 };
 const transfer=()=>relationship(requests.transfer(linkAndRefresh));
 const share=async()=>{
  try{relationship(await requests.purchase(linkAndRefresh));}
  catch(error){if(detailCurrent())showMsg(error.message);}
 };
 const more=[
  t.accountId&&{label:'Account details',run:leave(()=>openTransactionEntity('account',t.account,t.accountId))},
  !split&&t.category&&{label:'Category details',run:leave(()=>openTransactionEntity('category',t.category))},
  !partial&&{label:'Create recurring payment',run:leave(()=>{goView('bills');editBill({name,category:t.category,amount:Math.abs(t.amount),frequency:'monthly',person:t.person,nextDueDate:'',payFromAccountId:t.accountId||''});})},
  !locked&&(!split||t.splits?.some(part=>part.settlement&&part.settlement.type!=='unallocated'))&&{label:split?'Verify other household transfer record':'Transfer between my accounts',run:transfer},
  t.transferLinkId&&{label:'Remove transfer link',run:()=>reloadDetail(requests.unlink)},
  !locked&&t.amount<0&&!t.isTransfer&&{label:'Track a shared purchase',run:share},
  (t.amount>0||t.sharedClaimId||t.repaymentOriginal)&&{label:'Manage repayments',run:leave(()=>{transactionToolTab='shared';renderToolTabs();})},
  {label:'Copy transaction ID',run:async()=>{try{await navigator.clipboard.writeText(t.id);showMsg('Transaction ID copied.');}catch{showMsg('Transaction ID: '+t.id);}}},
  t.hidden&&!partial&&{label:'Include in totals',run:()=>reloadDetail(()=>requests.change({hidden:false}))},
  !locked&&{label:'Delete transaction',danger:true,run:()=>{$('txDeleteConfirm').classList.remove('hidden');$('keepTransaction').focus();}},
 ].filter(Boolean);
 detail.own('actions',()=>mountTransactionSheetActions($('transactionSheetActions'),{
  flagged,partial,actions:more,
  onClose:leave(()=>{}),
  onReview:()=>{if(confirmDiscard())reloadDetail(()=>requests.change({reviewRequired:!flagged,reviewed:flagged}));},
 }));

 $('createTransactionRule').onclick=leave(()=>editRule({name,match:t.alreadySeparated?{merchantName:t.merchant}:{merchant:t.originalStatement||t.merchant},set:{category:t.category}}));
 $('keepTransaction').onclick=()=>$('txDeleteConfirm').classList.add('hidden');
 $('confirmDeleteTransaction').onclick=async()=>{
  const button=$('confirmDeleteTransaction');
  button.disabled=true;
  try{await requests.remove();if(detailCurrent()){closeTransactionDetail();await refreshTransactionAfterEdit();}}
  catch(error){if(detailCurrent()){showMsg(error.message);button.disabled=false;}}
 };
 if($('drawerContributionHost'))detail.own('contribution',()=>mountTransactionContribution($('drawerContributionHost'),requests.contribution(refreshTransactionAfterEdit)));
 if(!partial)detail.own('attachments',()=>mountTransactionAttachments($('drawerAttachmentHost'),requests.attachments));
 if(split&&!locked)openTransactionSplit({...splitOptions,scroll:false});
 Promise.all([catalogRequest,api('/api/buckets'),api('/api/transactions?merchant='+encodeURIComponent(name)+'&limit=1'),api('/api/transaction-tags'),api('/api/accounts')])
  .then(([categories,goals,merchant,tagCatalog,accounts])=>{
   if(!detailCurrent())return;
   transactionCategories=categories.categories;
   updateEditor({
    categories:transactionCategories,
    goals:goals.items.map(g=>({value:g.id,label:g.name})),
    accounts:accounts.items.filter(a=>!a.archived).map(a=>({value:a.name,label:a.name,detail:[a.type,a.owners?.join(' & ')||a.person].filter(Boolean).join(' · ')})),
   });
   transactionSplitDraft?.updateCategories?.(transactionCategories);
   $('viewMerchantTransactions').textContent='View '+merchant.total+' transaction'+(merchant.total===1?'':'s');
   bindTransactionTagPicker($('editTxTags'),tagCatalog.tags||[]);
  }).catch(e=>{if(detailCurrent())showMsg(e.message);});
}

async function previewTransactionChexy(t,detailCurrent,total,rate,category){
 if(!detailCurrent())throw Error('Open the current transaction to edit its split.');
 const {splits}=await api(`/api/transactions/${encodeURIComponent(t.id)}/chexy-split-preview?`+
  new URLSearchParams({amount:String(total),rate:String(rate),category}));
 if(!detailCurrent())throw Error('The transaction changed.');
 return splits;
}

function openTransactionSplit({t,mountSplitEditor,feePreset,detailCurrent,markChanged,onRemove,scroll=true,initial}){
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
  preview:(total,rate,category)=>previewTransactionChexy(t,detailCurrent,total,rate,category),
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
