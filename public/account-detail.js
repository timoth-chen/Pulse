let activeAccountKey=null,accountDetailData=null,detailRequest=0,detailActiveTab='overview',accountActivity,disposeDetailLoan,disposeAssetFacts,disposeCardCycles,disposeVehicleValue,disposeCardRewards,closeHistoricalEditor;
function closeDetailContext(){detailRequest++;disposeAssetFacts?.();disposeAssetFacts=null;closeHistoricalEditor?.();closeHistoricalEditor=null;disposeCardRewards?.();disposeCardRewards=null;closePriceHistory?.();disposeInvestmentEvidence($('accountDetailContent'));disposeVehicleValue?.();disposeVehicleValue=null;disposeDetailLoan?.();disposeDetailLoan=null;disposeCardCycles?.();disposeCardCycles=null;disposeAccountBalanceView($('detailBalanceChart'));disposeAccountBalanceView($('detailHistoryPanel'));accountActivity?.dispose();accountActivity=null;document.querySelector('.account-header-controls')?.remove();activeAccountKey=null;detailActiveTab='overview';}
async function openAccountDetail(key){
 disposeAssetFacts?.();disposeAssetFacts=null;
 closeHistoricalEditor?.();closeHistoricalEditor=null;
 disposeCardRewards?.();disposeCardRewards=null;
 closePriceHistory?.();
 disposeInvestmentEvidence($('accountDetailContent'));
 disposeAccountBalanceView($('detailBalanceChart'));disposeAccountBalanceView($('detailHistoryPanel'));
 accountActivity?.dispose();accountActivity=null;
 document.querySelector('.account-header-controls')?.remove();
 recordAccountPath(key);activeAccountKey=key;detailActiveTab='overview';
 document.querySelectorAll('#appView > div[id^="view-"]').forEach(el=>el.classList.toggle('hidden',el.id!=='view-account-detail'));
 document.querySelector('.page-heading').classList.add('hidden');
 activePulseView = 'accounts';renderApplicationShell();
 $('accountDetailContent').innerHTML='<p class="muted">Loading account…</p>';
 window.scrollTo({top:0,behavior:'instant'});await loadAccountDetail(key);
}
async function refreshOpenAccountDetail(){if(activeAccountKey&&!$('view-account-detail').classList.contains('hidden'))await loadAccountDetail(activeAccountKey);}
async function loadAccountDetail(key,period){
 const request=++detailRequest,scope=ownerScopeVersion;
 const [kind,id]=key.split(':');period=period||$('detailPeriod')?.value||'6m';
 try{
  const d=await readAccountWorkspace(`/api/account-detail/${kind}/${id}?period=${encodeURIComponent(period)}`);if(request!==detailRequest||key!==activeAccountKey||scope!==ownerScopeVersion)return;
  accountDetailData=d;const options=await readAccountWorkspace('/api/transaction-options');if(request!==detailRequest||key!==activeAccountKey||scope!==ownerScopeVersion)return;transactionCategories=options.categories;const a=d.record,debt=kind==='loan'||a.type==='credit',delta=d.history.length>1?Math.round((d.history.at(-1).value-d.history[0].value)*100)/100:null,percent=delta!==null&&d.history[0].value?Math.abs(delta/d.history[0].value*100):null,favorable=delta!==null&&(debt?delta<=0:delta>=0);
  $('accountDetailName').textContent=a.name;
  const date=d.lastRecordedAt?shortAccountDate(d.lastRecordedAt.slice(0,10)):'Not yet recorded';
  disposeAccountBalanceView($('detailBalanceChart'));disposeAccountBalanceView($('detailHistoryPanel'));
  accountActivity?.dispose();accountActivity=null;
  disposeDetailLoan?.();disposeDetailLoan=null;
  disposeAssetFacts?.();disposeAssetFacts=null;
  disposeCardCycles?.();disposeCardCycles=null;
  disposeCardRewards?.();disposeCardRewards=null;
  disposeVehicleValue?.();disposeVehicleValue=null;
  disposeInvestmentEvidence($('accountDetailContent'));
  $('accountDetailContent').innerHTML=`<div class="card detail-balance"><div class="worth-heading"><div><div class="eyebrow">${debt?'AMOUNT OWED':'CURRENT BALANCE'}</div><strong class="wealth-number">${money(a.balance)}</strong><div class="detail-balance-change">${delta!==null?`<span class="${favorable?'delta-positive':'delta-negative'}">${delta>0?'+':delta<0?'−':''}${money(Math.abs(delta))}${percent!==null?' ('+percent.toFixed(1)+'%)':''}</span><span>${esc(({'1m':'1 month','3m':'3 months','6m':'6 months',ytd:'Year to date','1y':'1 year',all:'All time'})[period])} change</span>`:''}</div><p class="chart-caption">CAD · ${a.transactionBalanceAnchor?'Calculated from posted transactions':'Recorded '+esc(date)}</p></div><div class="chart-controls"><details class="filter-popover account-import-menu"><summary aria-label="Import into this account"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/></svg>Import</summary><div class="filter-fields"><button data-account-import="transactions">Import transactions</button><button data-account-import="balances">Import balance history</button>${a.type==='investment'?'<button data-account-import="investments">Import holdings / statement</button>':''}</div></details><div id="accountActivityFilters" class="pulse-dashboard-ui"></div><button id="editDetailAccount">Edit ${kind==='loan'?'loan':'account'}</button></div></div><div class="tw:flex tw:flex-wrap tw:items-center tw:gap-2"><div class="chart-tabs" role="tablist" aria-label="Account overview or history"><button id="detailOverviewTab" role="tab" aria-controls="detailOverviewPanel" aria-selected="true">Overview</button><button id="detailHistoryTab" role="tab" aria-controls="detailHistoryPanel" aria-selected="false">History</button></div><div class="tw:ms-auto"><label class="sr-only" for="detailPeriod">Account chart period</label><select id="detailPeriod">${[['1m','1 month'],['3m','3 months'],['6m','6 months'],['ytd','Year to date'],['1y','1 year'],['all','All time']].map(([v,label])=>`<option value="${v}" ${period===v?'selected':''}>${label}</option>`).join('')}</select></div></div><div id="detailOverviewPanel" role="tabpanel" aria-labelledby="detailOverviewTab"><div id="detailBalanceChart" class="account-chart-host"></div></div><div id="detailHistoryPanel" class="hidden history-panel" role="tabpanel" aria-labelledby="detailHistoryTab"></div>${a.type==='credit'?'<div id="detailCardCycles" class="pulse-dashboard-ui"></div>':''}</div><div class="detail-columns"><div>${a.type==='investment'?`<section class="card"><div class="widget-head"><h3>Holdings</h3><button id="detailAddHolding">+ Add holding</button></div>${d.holdings.length?d.holdings.map(h=>`<div class="activity-row"><span class="details"><strong>${esc(h.name)}</strong><small>${esc(h.symbol||h.assetType||'Holding')}</small></span><strong>${money(h.currentValue)}</strong></div>`).join(''):'<div class="detail-empty"><strong>No holdings added yet</strong><p class="muted">The balance CSV contains account totals. Add individual holdings to see the investments inside this account.</p></div>'}</section>`:''}<section class="card account-transaction-card"><div class="widget-head"><h3>Transactions</h3><div class="account-activity-actions"><button id="detailAddTransaction">+ Add transaction</button></div></div><div id="detailTransactionTable" class="detail-transaction-scroll"></div><p id="detailTransactionMessage" class="chart-caption" role="status"></p><p id="accountActivityNotice" class="pulse-dashboard-ui tw:text-sm tw:text-positive tw:empty:hidden" role="status"></p></section></div><aside class="account-detail-aside"><section class="card account-filter-summary hidden" id="detailFilteredSummary"></section>${a.type==='credit'?'<div id="detailCreditDetails" class="pulse-dashboard-ui"></div><div id="detailCardRewards" class="pulse-dashboard-ui"></div>':''}<section class="card"><h3>Summary</h3><dl class="account-metadata"><dt>Institution</dt><dd>${esc(a.institution||a.lender||'Not set')}</dd><dt>Type</dt><dd>${esc(accountTypeNames[a.type]||(kind==='loan'?'Loan':'Account'))}</dd><dt>Owner</dt><dd>${esc(accountOwnerLabel(a))}</dd><dt>Data source</dt><dd>Manual / CSV</dd>${d.uploads?.length?`<dt>Latest upload</dt><dd>${esc(d.uploads[0].filename)}<small>${esc(d.uploads[0].kind)} · ${esc(new Date(d.uploads[0].uploadedAt).toLocaleString('en-CA'))}${d.uploads[0].through?' · Records through '+esc(d.uploads[0].through):''}</small></dd>`:'<dt>Latest upload</dt><dd>No uploaded file for this account</dd>'}</dl><label class="overview-setting"><input id="detailOverviewToggle" type="checkbox" ${a.includeInOverview!==false?'checked':''}/>Include in overview charts</label><p class="chart-caption">Hiding affects the overview totals and charts. The account and its history stay available here.</p></section>${kind==='loan'?`<section class="card"><h3>Payoff plan</h3><p class="wealth-number">${a.maturityDate?shortAccountDate(a.maturityDate):d.payoff.monthsToPayoff?d.payoff.monthsToPayoff+' months':'—'}</p><p class="muted">${esc(a.maturityDate?'Contract maturity':d.payoff.payoffDate?'Estimated '+shortAccountDate(d.payoff.payoffDate):d.payoff.estimateReason)}</p><button id="detailPayoffPlan">Manage in Payoff</button></section>`:''}<section class="card"><h3>Notes</h3><label class="sr-only" for="detailNotes">Account notes</label><textarea id="detailNotes" placeholder="What would you like to remember about this account?">${esc(a.note||'')}</textarea><button id="saveDetailNotes">Save notes</button><p id="detailMsg" role="status"></p></section></aside></div>`;
  const controls=$('accountDetailContent').querySelector('.detail-balance .chart-controls');
  document.querySelector('.account-header-controls')?.remove();
  controls.classList.add('account-header-controls');
  $('ownerSwitcher').before(controls);
  document.querySelectorAll('[data-account-import]').forEach(b=>b.onclick=()=>openUploadCenter(b.dataset.accountImport,{account:a.name,owner:a.person||'',accountOnly:true}));
  if(a.type==='other'&&kind==='account'&&a.assetDetails?.kind!=='property')void mountScopedVehicleValue(a,key,request,scope);
  if(d.assetPosition||d.financedAsset||a.reportingShares&&Object.keys(a.reportingShares).length||a.renewalDate||a.amortizationMonths||a.mortgageTermMonths){
   const host=document.createElement('div');host.className='pulse-dashboard-ui tw:my-3';$('detailOverviewPanel').prepend(host);
   const {loadAssetFacts}=await loadAccountsModule();const {mountAssetFacts}=await loadAssetFacts();
   if(request!==detailRequest||scope!==ownerScopeVersion||!host.isConnected)return;disposeAssetFacts=mountAssetFacts(host,d,openAccountDetail);
  }
  await renderAccountTransactions();
  if(request!==detailRequest||scope!==ownerScopeVersion)return;
  if(a.type==='credit')void mountScopedCardRewards(a,d,key,request,scope);
  renderBalanceHistory(d.history,'detailHistoryPanel',debt?'Amount owed':'Balance',{
   observations:d.observations||[],
   editObservation:observation=>openHistoricalObservation(a,key,observation),
  });
  const setTab=history=>{detailActiveTab=history?'history':'overview';$('detailOverviewTab').setAttribute('aria-selected',String(!history));$('detailHistoryTab').setAttribute('aria-selected',String(history));$('detailOverviewPanel').classList.toggle('hidden',history);$('detailHistoryPanel').classList.toggle('hidden',!history);if(!history&&a.type!=='investment')renderNetWorthChart(d.history,'detailBalanceChart',debt?'Amount owed':'Balance');};
  $('detailOverviewTab').onclick=()=>setTab(false);$('detailHistoryTab').onclick=()=>setTab(true);setTab(detailActiveTab==='history');
  $('detailPeriod').onchange=()=>loadAccountDetail(key,$('detailPeriod').value);
  if(a.type==='credit')void mountScopedCardCycles(a,d,request,scope);
  $('editDetailAccount').onclick=()=>kind==='loan'?openLoanEditor(a):openAccountEditor(a);
  $('detailOverviewToggle').onchange=async()=>{const box=$('detailOverviewToggle');box.disabled=true;try{await setOverviewVisibility(key,box.checked);loadDashboard();}catch(e){box.checked=!box.checked;$('detailMsg').textContent=e.message;}finally{box.disabled=false;}};
  $('saveDetailNotes').onclick=async()=>{try{await put(`/api/${kind==='loan'?'loans':'accounts'}/${id}`,{note:$('detailNotes').value});$('detailMsg').textContent='Notes saved.';}catch(e){$('detailMsg').textContent=e.message;}};
  $('detailAddTransaction').onclick=()=>{openNewTransaction({account:a.name,person:a.person||''});};
  if($('detailImportTransactions'))$('detailImportTransactions').onclick=()=>openUploadCenter('transactions',{account:a.name,owner:a.person||'',accountOnly:true});
  if($('detailAddHolding'))$('detailAddHolding').onclick=()=>openHoldingFromAccount(a.id);
  if(a.type==='investment'&&typeof enhanceInvestmentDetail==='function'){
   await enhanceInvestmentDetail(a,key,request);
   if(request===detailRequest&&scope===ownerScopeVersion&&$('detailBalanceChart')&&!$('detailBalanceChart').dataset.investmentEnhanced&&detailActiveTab!=='history')renderNetWorthChart(d.history,'detailBalanceChart','Balance');
  }
  if($('detailPayoffPlan')){
   $('detailPayoffPlan').onclick=()=>{goView('payoff');openLoanEditor(a);};
   const host=document.createElement('div');
   host.className='pulse-dashboard-ui tw:mt-3';
   $('detailPayoffPlan').before(host);
   const {renderLoanHistory}=await loadLoansModule();
   if(request===detailRequest&&scope===ownerScopeVersion&&host.isConnected)disposeDetailLoan=renderLoanHistory(host,d.payoff);
  }
 }catch(e){if(request===detailRequest)$('accountDetailContent').innerHTML=`<div class="card"><p>${esc(e.message)}</p></div>`;}
}
$('backToAccounts').onclick=()=>goView('accounts');

function accountTransactionVisible(){return !!activeAccountKey&&!$('view-account-detail').classList.contains('hidden');}
async function refreshTransactionAfterEdit(){
 const fields=['searchBox','fCategory','fPerson','fAccount','txSort','txMinAmount','txMaxAmount','txFrom','txTo','txReview','txStatus'];
 const snapshot=Object.fromEntries(fields.map(id=>[id,$(id).value]));
 const facets=typeof txFacets==='undefined'?null:structuredClone(txFacets),merchant=transactionMerchantFilter;
 const accountKey=accountTransactionVisible()?activeAccountKey:null;
 if(accountKey){await refreshAccounts();await refreshOpenAccountDetail();}else{await loadTransactions();if(['receipt','retail'].includes(transactionToolsLifecycle.selected)&&activePulseView==='transactions')await transactionToolsLifecycle.refresh();loadDashboard();return;}
 if(!accountTransactionVisible()||activeAccountKey!==accountKey)return;
 // Rebuilding options and account panels must not reset the user's ledger workspace.
 for(const [id,value]of Object.entries(snapshot)){const el=$(id);if(el.tagName==='SELECT'&&value&&![...el.options].some(o=>o.value===value))el.add(new Option(value,value));el.value=value;}
 if(facets!==null)txFacets=facets;transactionMerchantFilter=merchant;
 if(typeof renderActiveTransactionFilters==='function')renderActiveTransactionFilters();
 loadDashboard();
}
async function renderAccountTransactions(){
 const host=$('detailTransactionTable'),data=accountDetailData,key=activeAccountKey,scope=ownerScopeVersion;
 if(!host||!data)return;
 const current=()=>scope===ownerScopeVersion&&key===activeAccountKey&&host.isConnected&&accountDetailData===data;
 try{
  const {mountAccountActivity}=await loadAccountsModule();
  if(!current())return;
  host.classList.add('transaction-table-wrap','pulse-dashboard-ui');
  accountActivity||=mountAccountActivity(host,$('detailTransactionMessage'),$('detailFilteredSummary'),$('accountActivityFilters'));
  accountActivity.render({
   key:JSON.stringify([signedInUser?.id,key,selectedOwner]),rows:data.transactions,owner:data.record.person,
   describe:row=>({merchantBrand:merchantBrand(row),annotations:transactionAnnotationData(row)}),
   open:async id=>{const {transaction}=await api('/api/transactions/'+encodeURIComponent(id));if(current())await openTransactionDetail(transaction);},
   onImport:()=>openUploadCenter('transactions',{account:data.record.name,owner:data.record.person||'',accountOnly:true}),
   edits:{
    profile:signedInUser?.id||'',scope:selectedOwner,owners:scopeOwners,categories:transactionCategories,
    async readOptions(){
     const [options,{items}]=await Promise.all([readAccountWorkspace('/api/transaction-options'),readAccountWorkspace('/api/accounts')]);
     if(!current())throw Error('The account view changed. Reopen the transaction.');
     return {...options,accounts:items.filter(account=>!account.archived)};
    },
    async save(id,field,value){
     if(!current())throw Error('The account view changed. Reopen the transaction.');
     await put('/api/transactions/'+encodeURIComponent(id),{[field]:value});
     if(!current())return;
     await refreshTransactionAfterEdit();
     if(scope===ownerScopeVersion&&key===activeAccountKey&&$('accountActivityNotice'))$('accountActivityNotice').textContent='Transaction updated.';
     if(field==='category'||field==='displayName'){
      const row=data.transactions.find(item=>item.id===id);
      if(row)void ruleLifecycle.suggest(row,{[field]:value});
     }
    },
   },
  });
 }catch(error){if(current())$('detailTransactionMessage').textContent=error.message;}
}
// Explicit save/delete handlers refresh the account; closing without saving makes no request.

async function mountScopedVehicleValue(account,key,request,scope){
 const profile=signedInUser?.id,owner=selectedOwner;
 const current=()=>request===detailRequest&&scope===ownerScopeVersion&&profile===signedInUser?.id&&activeAccountKey===key;
 const check=()=>{if(!current())throw Error('The account view changed. Reopen this vehicle.');};
 const path='/api/accounts/'+encodeURIComponent(account.id)+'/vehicle';
 const scoped=url=>url+'?'+new URLSearchParams({scopeOwner:owner});
 try{
  const {loadVehicleValue}=await loadAccountsModule();
  const {mountVehicleValue}=await loadVehicleValue();
  const holder=$('accountDetailContent').querySelector('.detail-columns>div');
  if(!current()||!holder)return;
  const host=document.createElement('div');
  host.className='pulse-dashboard-ui';
  holder.prepend(host);
  disposeVehicleValue=mountVehicleValue(host,{
   account:account.id,scope:[profile,owner],
   initialOpen:!!account.vehicle||/hyundai|toyota|honda|mazda|ford|chevrolet|volkswagen|tesla|vehicle|\bcar\b|elantra/i.test(account.name),
   async read(signal){check();const data=await api(scoped(path),{signal});check();return data;},
   async save(body){check();return put(scoped(path),body);},
   async estimate(){check();return post(scoped(path+'/estimate'),{consent:true});},
   async apply(id){
    check();
    await post(scoped(path+'/apply'),{estimateId:id});
    document.dispatchEvent(new Event('pulse:financial-records-changed'));
    if(current())void refreshAccounts().then(()=>{if(current())return refreshOpenAccountDetail();}).catch(error=>{if(current()&&$('detailMsg'))$('detailMsg').textContent=error.message;});
   },
   record:()=>openAccountEditor(account,{updateBalance:true}),
  });
 }catch(error){if(current()&&$('detailMsg'))$('detailMsg').textContent=error.message;}
}

async function mountScopedCardCycles(card,data,request,scope){
 try{
  const {loadCardCycles}=await loadAccountsModule();
  const {mountCardCycles}=await loadCardCycles();
  if(request!==detailRequest||scope!==ownerScopeVersion||activeAccountKey!=='account:'+card.id)return;
  const cycles=$('detailCardCycles'),details=$('detailCreditDetails');
  if(!cycles||!details)return;
  disposeCardCycles=mountCardCycles(cycles,details,{
   card,statement:data.statement,transactions:data.transactions,
   funding:accountsCache.find(item=>item.id===card.payFromAccountId)?.name,
   edit:()=>openAccountEditor(card,{statement:true}),
  });
 }catch(error){if(request===detailRequest&&$('detailMsg'))$('detailMsg').textContent=error.message;}
}


async function mountScopedCardRewards(account,data,key,request,scope){
 const host=$('detailCardRewards'),profile=signedInUser?.id,owner=selectedOwner;
 const current=()=>request===detailRequest&&scope===ownerScopeVersion&&profile===signedInUser?.id&&key===activeAccountKey&&host.isConnected;
 const endpoint='/api/accounts/'+encodeURIComponent(account.id);
 const scoped=path=>path+'?'+new URLSearchParams({scopeOwner:owner});
 const checked=()=>{if(!current())throw Error('Reopen this account in the selected owner view.');};
 try{
  const {loadCardRewards}=await loadAccountsModule();
  const {mountCardRewards}=await loadCardRewards();
  if(!current())return;
  disposeCardRewards=mountCardRewards(host,{
   account,transactions:data.transactions,
   async saveReward(values){checked();const result=await post(scoped(endpoint+'/reward-history'),values);return result.entry;},
   async saveOffer(welcomeOffer){checked();await put(scoped(endpoint),{welcomeOffer});},
  });
 }catch(error){if(current())host.textContent=error.message;}
}

async function openHistoricalObservation(account,key,observation){
 const scope=ownerScopeVersion,profile=signedInUser?.id,owner=selectedOwner;
 const current=()=>scope===ownerScopeVersion&&profile===signedInUser?.id&&key===activeAccountKey;
 try{
  const {loadObservedBalance}=await loadAccountsModule();
  const {openObservedBalance}=await loadObservedBalance();
  if(!current())return;
  closeHistoricalEditor?.();
  closeHistoricalEditor=openObservedBalance({
   account,historical:observation,
   async save(values){
    if(!current())throw Error('Reopen this account in the selected owner view.');
    const [kind,id]=key.split(':');
    await put('/api/account-detail/'+kind+'/'+encodeURIComponent(id)+'/observation?'+new URLSearchParams({scopeOwner:owner}),{
     ...values,id:observation.id,at:observation.at,expectedBalanceCents:observation.balanceCents,revision:observation.revision,
    });
    if(!current())return;
    document.dispatchEvent(new Event('pulse:financial-records-changed'));
    void refreshAccounts().then(async()=>{
     if(current()){await refreshOpenAccountDetail();void loadDashboard();}
    }).catch(error=>{if(current())$('detailMsg').textContent=error.message;});
   },
  });
 }catch(error){if(current())$('detailMsg').textContent=error.message;}
}
