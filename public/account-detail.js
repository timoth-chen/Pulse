let activeAccountKey=null,accountDetailData=null,detailRequest=0,detailActiveTab='overview',accountActivity,disposeDetailLoan,disposeAssetFacts,disposeCardCycles,disposeVehicleValue,disposeCardRewards,closeHistoricalEditor,disposeAccountImport;
let disposeDetailFrame,disposeDetailControls;
function clearDetailBody(){
 disposeAssetFacts?.();disposeAssetFacts=null;
 disposeCardRewards?.();disposeCardRewards=null;
 disposeVehicleValue?.();disposeVehicleValue=null;
 disposeDetailLoan?.();disposeDetailLoan=null;
 disposeCardCycles?.();disposeCardCycles=null;
 disposeInvestmentEvidence($('accountDetailContent'));
 pulse.accountsWorkspace.disposeBalance($('detailBalanceChart'));
 pulse.accountsWorkspace.disposeBalance($('detailHistoryPanel'));
 accountActivity?.dispose();accountActivity=null;
 disposeDetailFrame?.();disposeDetailFrame=null;
}
function clearDetailProjection(){
 clearDetailBody();
 disposeAccountImport?.();disposeAccountImport=null;
 disposeDetailControls?.();disposeDetailControls=null;
}
function closeDetailContext(){
 detailRequest++;
 closeHistoricalEditor?.();closeHistoricalEditor=null;
 closePriceHistory?.();
 clearDetailProjection();
 activeAccountKey=null;accountDetailData=null;detailActiveTab='overview';
}
async function openAccountDetail(key){
 closeDetailContext();
 pulse.recordAccountPath(key);activeAccountKey=key;detailActiveTab='overview';
 document.querySelectorAll('#appView > div[id^="view-"]').forEach(el=>el.classList.toggle('hidden',el.id!=='view-account-detail'));
 document.querySelector('.page-heading').classList.add('hidden');
 pulse.renderApplicationShell();
 $('accountDetailContent').innerHTML='<p class="muted">Loading account…</p>';
 window.scrollTo({top:0,behavior:'instant'});await loadAccountDetail(key);
}
async function refreshOpenAccountDetail(){if(activeAccountKey&&!$('view-account-detail').classList.contains('hidden'))await loadAccountDetail(activeAccountKey);}
async function loadAccountDetail(key,period){
 const request=++detailRequest,scope=ownerScopeVersion;
 const [kind,id]=key.split(':');period=period||$('detailPeriod')?.value||'6m';
 try{
  const d=await pulse.accountsWorkspace.scopedRead(`/api/account-detail/${kind}/${id}?period=${encodeURIComponent(period)}`);if(request!==detailRequest||key!==activeAccountKey||scope!==ownerScopeVersion)return;
  const [options,parts]=await Promise.all([pulse.accountsWorkspace.scopedRead('/api/transaction-options'),pulse.accountsWorkspace.parts()]);
  const {mountAccountDetailFrame}=await parts.loadAccountDetailFrame();
  if(request!==detailRequest||key!==activeAccountKey||scope!==ownerScopeVersion)return;
  accountDetailData=d;pulse.transactionLifecycle.setCatalog(options.categories);
  const a=d.record,debt=kind==='loan'||a.type==='credit';
  $('accountDetailName').textContent=a.name;
  clearDetailProjection();
  $('accountDetailContent').replaceChildren();
  const setTab=tab=>{
   detailActiveTab=tab;
   if(tab==='overview'&&a.type!=='investment')pulse.accountsWorkspace.chart($('detailBalanceChart'),{points:d.history,label:debt?'Amount owed':'Balance'});
  };
  const mounted=mountAccountDetailFrame($('accountDetailContent'),$('accountDetailHeaderTools'),{
   data:d,loan:kind==='loan',owner:pulse.accountsWorkspace.ownerLabel(a),accountType:pulse.accountsWorkspace.typeNames[a.type]||(kind==='loan'?'Loan':'Account'),
   tab:detailActiveTab,period,onTab:setTab,onPeriod:period=>loadAccountDetail(key,period),
   onEdit:()=>kind==='loan'?pulse.loansWorkspace.edit(a):pulse.accountsWorkspace.edit(a),
  });
  disposeDetailFrame=mounted.frame;disposeDetailControls=mounted.controls;
  disposeAccountImport=parts.mountAccountImportMenu($('accountImportMenu'),a.type,kind=>openUploadCenter(kind,{account:a.name,owner:a.person||'',accountOnly:true}));
  if(a.type==='other'&&kind==='account'&&a.assetDetails?.kind!=='property')void mountScopedVehicleValue(a,key,request,scope);
  if(d.assetPosition||d.financedAsset||a.reportingShares&&Object.keys(a.reportingShares).length||a.renewalDate||a.amortizationMonths||a.mortgageTermMonths){
   const host=document.createElement('div');host.className='pulse-dashboard-ui tw:my-3';$('detailOverviewPanel').prepend(host);
   const {loadAssetFacts}=await pulse.accountsWorkspace.parts();const {mountAssetFacts}=await loadAssetFacts();
   if(request!==detailRequest||scope!==ownerScopeVersion||!host.isConnected)return;disposeAssetFacts=mountAssetFacts(host,d,openAccountDetail);
  }
  await renderAccountTransactions();
  if(request!==detailRequest||scope!==ownerScopeVersion)return;
  if(a.type==='credit')void mountScopedCardRewards(a,d,key,request,scope);
  pulse.accountsWorkspace.history($('detailHistoryPanel'),{points:d.history,label:debt?'Amount owed':'Balance',
   observations:d.observations||[],
   editObservation:observation=>openHistoricalObservation(a,key,observation),
  });
  setTab(detailActiveTab);
  if(a.type==='credit')void mountScopedCardCycles(a,d,request,scope);
  $('detailOverviewToggle').onchange=async()=>{const box=$('detailOverviewToggle');box.disabled=true;try{await pulse.accountsWorkspace.setVisibility(key,box.checked);loadDashboard();}catch(e){box.checked=!box.checked;$('detailMsg').textContent=e.message;}finally{box.disabled=false;}};
  $('saveDetailNotes').onclick=async()=>{try{await put(`/api/${kind==='loan'?'loans':'accounts'}/${id}`,{note:$('detailNotes').value});$('detailMsg').textContent='Notes saved.';}catch(e){$('detailMsg').textContent=e.message;}};
  $('detailAddTransaction').onclick=()=>{pulse.openNewTransaction({account:a.name,person:a.person||''});};
  if($('detailAddHolding'))$('detailAddHolding').onclick=()=>openHoldingFromAccount(a.id);
  if(a.type==='investment'&&typeof enhanceInvestmentDetail==='function'){
   await enhanceInvestmentDetail(a,key,request);
   if(request===detailRequest&&scope===ownerScopeVersion&&$('detailBalanceChart')&&!$('detailBalanceChart').dataset.investmentEnhanced&&detailActiveTab!=='history')pulse.accountsWorkspace.chart($('detailBalanceChart'),{points:d.history,label:'Balance'});
  }
  if($('detailPayoffPlan')){
   $('detailPayoffPlan').onclick=()=>{goView('payoff');pulse.loansWorkspace.edit(a);};
   const host=$('detailLoanHistory');
   const {renderLoanHistory}=await import('/dashboard-assets/loans.js');
   if(request===detailRequest&&scope===ownerScopeVersion&&host.isConnected)disposeDetailLoan=renderLoanHistory(host,d.payoff);
  }
 }catch(e){if(request===detailRequest){clearDetailProjection();$('accountDetailContent').innerHTML=`<div class="card"><p>${esc(e.message)}</p></div>`;}}
}
$('backToAccounts').onclick=()=>goView('accounts');

function accountTransactionVisible(){return !!activeAccountKey&&!$('view-account-detail').classList.contains('hidden');}
async function refreshTransactionAfterEdit(){
 const restoreFilters=pulse.transactionLifecycle.preserveFilters();
 const accountKey=accountTransactionVisible()?activeAccountKey:null;
 if(accountKey){await refreshAccounts();await refreshOpenAccountDetail();}else{await loadTransactions();if(['receipt','retail'].includes(pulse.transactionToolsLifecycle.selected)&&activePulseView==='transactions')await pulse.transactionToolsLifecycle.refresh();loadDashboard();return;}
 if(!accountTransactionVisible()||activeAccountKey!==accountKey)return;
 // Rebuilding options and account panels must not reset the user's ledger workspace.
 restoreFilters();
 loadDashboard();
}
async function renderAccountTransactions(){
 const host=$('detailTransactionTable'),data=accountDetailData,key=activeAccountKey,scope=ownerScopeVersion;
 if(!host||!data)return;
 const current=()=>scope===ownerScopeVersion&&key===activeAccountKey&&host.isConnected&&accountDetailData===data;
 try{
  const {mountAccountActivity}=await pulse.accountsWorkspace.parts();
  if(!current())return;
  host.classList.add('transaction-table-wrap','pulse-dashboard-ui');
  accountActivity||=mountAccountActivity(host,$('detailTransactionMessage'),$('detailFilteredSummary'),$('accountActivityFilters'));
  accountActivity.render({
   key:JSON.stringify([signedInUser?.id,key,selectedOwner]),rows:data.transactions,owner:data.record.person,
   open:async id=>{const {transaction}=await api('/api/transactions/'+encodeURIComponent(id));if(current())await pulse.openTransactionDetail(transaction);},
   onImport:()=>openUploadCenter('transactions',{account:data.record.name,owner:data.record.person||'',accountOnly:true}),
   edits:{
    profile:signedInUser?.id||'',scope:selectedOwner,owners:scopeOwners,categories:pulse.transactionLifecycle.catalog(),
    async readOptions(){
     const [options,{items}]=await Promise.all([pulse.accountsWorkspace.scopedRead('/api/transaction-options'),pulse.accountsWorkspace.scopedRead('/api/accounts')]);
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
      if(row)void pulse.ruleLifecycle.suggest(row,{[field]:value});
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
  const {loadVehicleValue}=await pulse.accountsWorkspace.parts();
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
   record:()=>pulse.accountsWorkspace.edit(account,{updateBalance:true}),
  });
 }catch(error){if(current()&&$('detailMsg'))$('detailMsg').textContent=error.message;}
}

async function mountScopedCardCycles(card,data,request,scope){
 try{
  const {loadCardCycles}=await pulse.accountsWorkspace.parts();
  const {mountCardCycles}=await loadCardCycles();
  if(request!==detailRequest||scope!==ownerScopeVersion||activeAccountKey!=='account:'+card.id)return;
  const cycles=$('detailCardCycles'),details=$('detailCreditDetails');
  if(!cycles||!details)return;
  disposeCardCycles=mountCardCycles(cycles,details,{
   card,statement:data.statement,transactions:data.transactions,
   funding:accountsCache.find(item=>item.id===card.payFromAccountId)?.name,
   edit:()=>pulse.accountsWorkspace.edit(card,{statement:true}),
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
  const {loadCardRewards}=await pulse.accountsWorkspace.parts();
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
  const {loadObservedBalance}=await pulse.accountsWorkspace.parts();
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
