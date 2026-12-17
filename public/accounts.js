/* Account workspace. Manual balances are recorded by the server, not inferred from expenses. */
let accountsOverviewData, accountEditorId = null, summaryInPercent = false, accountRequest = 0;
let accountsAttribution,accountsModule,accountsList;
function loadAccountsModule(){
 return accountsModule||=import('/dashboard-assets/accounts.js').catch(error=>{accountsModule=null;throw error;});
}
function clearAccountsWorkspace(){
 accountRequest++;
 balanceEditorRequest++;
 closeObservedBalance?.();closeObservedBalance=null;
 disposeAccountBalanceView($('accountsChart'));
 disposeAccountBalanceView($('accountsHistoryPanel'));
 accountsOverviewData=null;
 accountsList?.clear();
 closeDetailContext();
}
async function readAccountWorkspace(url){
 const {readAccounts}=await loadAccountsModule();
 return readAccounts({profile:signedInUser?.id||'',owner:selectedOwner,url,get:api});
}
const accountTypeNames = { checking:'Chequing', savings:'Savings', cash:'Cash', investment:'Investment', credit:'Credit card', other:'Other asset', loan:'Loan' };
const accountGroupColors={cash:'#2eae82',investments:'#3e9df5',other:'#e2b15b',credit:'#f05b6c',loans:'#ce3d55'};
const financialSeriesColor=(id,side)=>side==='liabilities'?(id==='loans'?'#ce3d55':'#f05b6c'):(id==='credit'||id==='loans'?'#2eae82':accountGroupColors[id]);
async function loadAccountsOverview() {
  const request = ++accountRequest,scope=ownerScopeVersion;
  const params = new URLSearchParams({ period:$('accountsRange').value,frequency:$('accountsFrequency').value,group:$('accountsGroup').value,account:$('accountsSpecific').value,minAmount:$('accountsMinAmount').value,maxAmount:$('accountsMaxAmount').value,q:$('accountsSearch').value });
  try {
    const data = await readAccountWorkspace('/api/accounts-overview?' + params);
    if (request !== accountRequest||scope!==ownerScopeVersion) return;
    accountsOverviewData = data;
    const selected=$('accountsSpecific').value;
    $('accountsSpecific').innerHTML='<option value="">All accounts</option>'+data.accountOptions.map(a=>`<option value="${esc(a.value)}">${esc(a.label)}</option>`).join('');
    $('accountsSpecific').value=selected;
    $('accountsNetWorth').textContent = money(data.netWorth);
    $('accountsChange').textContent = data.change === null ? 'No earlier balance available for this period.' : `${data.change>=0?'+':'−'}${money(Math.abs(data.change))}${data.changePercent!==null?` (${data.changePercent>0?'+':''}${data.changePercent}%)`:''} since ${shortAccountDate(data.history[0].date)}`;
    $('accountFilterCount').textContent=[params.get('account'),params.get('group'),params.get('minAmount'),params.get('maxAmount')].filter(Boolean).length||'';
    renderBalanceHistory(data.history,'accountsHistoryPanel');
    if(data.attribution)void renderAccountsAttribution(data.attribution,request);
    renderAccountsChart();
    renderAccountGroups(); renderAccountsSummary();
    $('accountsMsg').textContent = '';
  } catch(e) { if(request === accountRequest) $('accountsMsg').textContent = e.message; }
}
async function renderAccountsAttribution(result,request) {
  try {
    if(!accountsAttribution){
      const module=await import('/dashboard-assets/dashboard.js');
      if(request!==accountRequest)return;
      const host=document.createElement('div');
      $('accountsHistoryPanel').after(host);
      accountsAttribution=module.mountWorthAttribution(host);
    }
    if(request===accountRequest)accountsAttribution(result);
  } catch(error) { if(request===accountRequest)$('accountsMsg').textContent=error.message; }
}
function shortAccountDate(date) { return new Date(date+'T12:00:00Z').toLocaleDateString('en-CA',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}); }
let accountBalanceViews;
const accountGraphVersions=new WeakMap();
async function renderNetWorthChart(points,hostId='accountsChart',label=hostId==='accountsChart'?'Net worth':'Balance'){
 const host=$(hostId),version=(accountGraphVersions.get(host)||0)+1;
 accountGraphVersions.set(host,version);
 try{
  accountBalanceViews||=await (await loadAccountsModule()).loadBalanceViews();
  if(!host.isConnected||version!==accountGraphVersions.get(host))return;
  accountBalanceViews.renderBalanceChart(host,{points,label});
 }catch(error){if(host.isConnected&&version===accountGraphVersions.get(host))host.textContent=error.message;}
}
function disposeAccountBalanceView(host){
 if(!host)return;
 accountGraphVersions.set(host,(accountGraphVersions.get(host)||0)+1);
 accountBalanceViews?.disposeBalanceView(host);
}
async function renderBalanceHistory(points,hostId,label='Net worth'){
 const host=$(hostId),version=(accountGraphVersions.get(host)||0)+1;
 accountGraphVersions.set(host,version);
 try{
  accountBalanceViews||=await (await loadAccountsModule()).loadBalanceViews();
  if(host.isConnected&&version===accountGraphVersions.get(host))accountBalanceViews.renderAccountHistory(host,{points,label});
 }catch(error){if(host.isConnected&&version===accountGraphVersions.get(host))host.textContent=error.message;}
}
async function renderAccountGroups() {
  if(!accountsOverviewData)return;
  const scope=ownerScopeVersion,request=accountRequest;
  try{
    const {mountAccountsOverview}=await loadAccountsModule();
    if(scope!==ownerScopeVersion||request!==accountRequest)return;
    const host=$('accountList');
    host.classList.add('pulse-dashboard-ui');
    accountsList||=mountAccountsOverview(host);
    $('accountsEmpty').classList.add('hidden');
    accountsList.render({
      scope:JSON.stringify([signedInUser?.id,selectedOwner]),
      groups:accountsOverviewData.groups,search:$('accountsSearch').value,sort:$('accountsSort').value,
      open:openAccountDetail,
      async show(key,include){
        if(scope!==ownerScopeVersion)return;
        try{await setOverviewVisibility(key,include);if(scope===ownerScopeVersion){await loadAccountsOverview();loadDashboard();}}
        catch(error){if(scope===ownerScopeVersion)$('accountsMsg').textContent=error.message;}
      },
    });
  }catch(error){if(scope===ownerScopeVersion)$('accountsMsg').textContent=error.message;}
}
function overviewEye(shown){return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>${shown?'':'<path d="m3 3 18 18"/>'}</svg>`;}
async function setOverviewVisibility(key,include){const [kind,id]=key.split(':');await put('/api/'+(kind==='loan'?'loans':'accounts')+'/'+id,{includeInOverview:include});}

function renderAccountsSummary() {
  const d=accountsOverviewData;if(!d)return;
  const display=(value,total)=>summaryInPercent?`${total?(value/total*100).toFixed(1):'0.0'}%`:money(value);
  const section=(label,total,list)=>`<section class="summary-section"><div class="summary-heading"><strong>${label}</strong><strong>${money(total)}</strong></div><div class="summary-stack" aria-hidden="true">${list.map(g=>`<span style="flex:${g.total};background:${financialSeriesColor(g.id,label==='Liabilities'?'liabilities':'assets')}"></span>`).join('')}</div>${list.map(g=>`<div class="summary-breakdown" data-financial-group="${g.id}" data-financial-side="${label==='Liabilities'?'liabilities':'assets'}"><span><i style="background:${financialSeriesColor(g.id,label==='Liabilities'?'liabilities':'assets')}"></i>${esc(g.label)}</span><strong>${display(g.total,total)}</strong></div>`).join('')||'<p class="muted">Nothing recorded yet.</p>'}</section>`;
  $('accountsSummary').innerHTML=section('Assets',d.totalAssets,d.assets)+section('Liabilities',d.totalLiabilities,d.liabilities)+`<div class="summary-heading summary-net"><strong>Net worth</strong><strong>${money(d.netWorth)}</strong></div>`;
  $('summaryTotals').setAttribute('aria-pressed',String(!summaryInPercent));$('summaryPercent').setAttribute('aria-pressed',String(summaryInPercent));
}
let balanceEditorRequest=0,closeObservedBalance;
async function editObservedBalance(account){
 const request=++balanceEditorRequest,scope=ownerScopeVersion,profile=signedInUser?.id,path=location.pathname;
 const current=()=>request===balanceEditorRequest&&scope===ownerScopeVersion&&profile===signedInUser?.id&&path===location.pathname;
 try{
  const {loadObservedBalance}=await loadAccountsModule();
  const {openObservedBalance}=await loadObservedBalance();
  if(!current())return;
  closeObservedBalance?.();
  closeObservedBalance=openObservedBalance({
   account,
   async save(values){
    if(!current())throw Error('The owner view changed. Reopen the balance editor.');
    const endpoint='/api/accounts/'+encodeURIComponent(account.id)+'?'+new URLSearchParams({scopeOwner:selectedOwner});
    await put(endpoint,values);
    if(!current())return;
    void refreshAccounts().then(async()=>{
     if(!current())return;
     if(activePulseView==='accounts')await loadAccountsLoans();
     await refreshOpenAccountDetail();
     if(current())loadDashboard();
    }).catch(error=>{if(current())$('accountsMsg').textContent=error.message;});
   },
  });
 }catch(error){if(current())$('accountsMsg').textContent=error.message;}
}
function openAccountEditor(a,{updateBalance=false}={}) {
  if(updateBalance)return editObservedBalance(a);
  accountEditorId=a?.id||null;$('accountForm').reset();$('accountFormMsg').textContent='';$('accountDeleteConfirm').classList.add('hidden');
  $('accountDialogTitle').textContent=a?'Edit account':'Add an account';$('deleteAccountBtn').classList.toggle('hidden',!a);
  const fields={aName:'name',aType:'type',aInst:'institution',aBalance:'balance',aMin:'minimumPayment',aPayFrom:'payFromAccountId',aBalanceDate:'balanceAsOf',aStatementClose:'statementCloseDate',aStatementIssue:'statementIssueDate',aPaymentDue:'paymentDueDate',aStatementBalance:'statementBalance',aLimitType:'creditLimitType',aLimitAmount:'creditLimit'};
  for(const [id,key] of Object.entries(fields)) $(id).value=a?.[key]??(id==='aType'?'checking':id==='aPerson'?activeOwnerName():'');
  $('aLimitType').value=a?.creditLimitType||(a?.creditLimit>0?'fixed':'unknown');updateCardLimitField();$('aSourceName').value=a?.sourceName||a?.nameHistory?.[0]?.from||a?.nameAliases?.[0]||a?.name||'';renderAccountOwners(a);updateCreditFields();$('creditAccountOptions').open=!!(a?.payFromAccountId||a?.statementCloseDate||a?.paymentDueDate);
  $('accountDialog').showModal();
}
$('accountForm').onsubmit=async e=>{
  e.preventDefault();const button=$('addAccountBtn');button.disabled=true;
  try {
    const values={displayName:$('aName').value.trim(),name:$('aName').value.trim(),type:$('aType').value,owners:[...document.querySelectorAll('[data-account-owner]:checked')].map(c=>c.value),institution:$('aInst').value.trim(),balance:Number($('aBalance').value),balanceAsOf:$('aBalanceDate').value,...($('aType').value==='credit'?{creditLimitType:$('aLimitType').value,creditLimit:$('aLimitType').value==='fixed'?Number($('aLimitAmount').value):null,minimumPayment:Number($('aMin').value||0),payFromAccountId:$('aPayFrom').value,balanceAsOf:$('aBalanceDate').value,statementCloseDate:$('aStatementClose').value,statementIssueDate:$('aStatementIssue').value,paymentDueDate:$('aPaymentDue').value,statementBalanceAsOf:$('aStatementBalance').value===''?'':($('aStatementBalance').value===String(accountsCache.find(a=>a.id===accountEditorId)?.statementBalance??'')?accountsCache.find(a=>a.id===accountEditorId)?.statementBalanceAsOf||localToday():localToday()),statementBalance:$('aStatementBalance').value===''?null:Number($('aStatementBalance').value)}:{minimumPayment:0,payFromAccountId:''})};
    const version=ownerScopeVersion;
    const accountPath='/api/accounts/'+encodeURIComponent(accountEditorId);
    if(accountEditorId)await put(accountPath,values);else await post('/api/accounts',values);
    if(version!==ownerScopeVersion)return;
    $('accountDialog').close();await refreshOwnerChoices();await refreshAccounts();if(activeAccountKey==='account:'+accountEditorId&&!accountsCache.some(a=>a.id===accountEditorId))goView('accounts');await loadAccountsLoans();await refreshOpenAccountDetail();loadDashboard();
  }catch(e){$('accountFormMsg').textContent=e.message;}finally{button.disabled=false;}
};
$('closeAccount').onclick=()=>$('accountDialog').close();$('newAccountBtn').onclick=()=>openAccountEditor();
$('deleteAccountBtn').onclick=()=>$('accountDeleteConfirm').classList.remove('hidden');
$('cancelDeleteAccount').onclick=()=>$('accountDeleteConfirm').classList.add('hidden');
$('confirmDeleteAccount').onclick=async()=>{
  const button=$('confirmDeleteAccount');button.disabled=true;
  try{await del('/api/accounts/'+accountEditorId);$('accountDialog').close();await refreshOwnerChoices();await refreshAccounts();if(activeAccountKey==='account:'+accountEditorId&&!accountsCache.some(a=>a.id===accountEditorId))goView('accounts');await loadAccountsLoans();loadDashboard();}
  catch(e){$('accountFormMsg').textContent=e.message;}finally{button.disabled=false;}
};
['accountsSpecific','accountsGroup','accountsRange','accountsFrequency','accountsMinAmount','accountsMaxAmount'].forEach(id=>$(id).onchange=loadAccountsOverview);
let accountSearchTimer;$('accountsSearch').oninput=()=>{clearTimeout(accountSearchTimer);accountSearchTimer=setTimeout(loadAccountsOverview,180);};$('accountsSort').onchange=renderAccountGroups;
$('summaryTotals').onclick=()=>{summaryInPercent=false;renderAccountsSummary();};$('summaryPercent').onclick=()=>{summaryInPercent=true;renderAccountsSummary();};
$('downloadAccounts').onclick=()=>{
  if(!accountsOverviewData)return;
  // Prefix spreadsheet formula markers in text columns; quoting alone doesn't neutralize formulas.
  const text=v=>{v=String(v??'');if(/^[\s]*[=+@-]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"';};
  const rows=[['Name','Type','Institution','Owner','Balance (CAD)','Balance recorded at'].map(text).join(',')];
  for(const g of accountsOverviewData.groups)for(const a of g.items)rows.push([text(a.name),text(accountTypeNames[a.type]),text(a.institution),text(accountOwnerLabel(a)),a.balance.toFixed(2),text(a.balanceRecordedAt)].join(','));
  const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.join('\r\n')],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download='pulse-accounts.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};

function renderAccountsChart() {
 const data=accountsOverviewData;
 if(!data)return;
 const ratio=data.totalAssets>0?`${(data.totalLiabilities/data.totalAssets*100).toFixed(1)}%`:'—';
 $('accountsChartMetrics').innerHTML=`<div><span>Total assets</span><strong>${money(data.totalAssets)}</strong></div><div><span>Total liabilities</span><strong>${money(data.totalLiabilities)}</strong></div><div><span>Debt / assets</span><strong>${ratio}</strong></div>`;
 const mode=$('accountsChartMode').value;
 $('accountsFrequency').classList.toggle('hidden',mode!=='breakdown');
 $('accountsRange').disabled=mode==='allocation';
 $('accountsChartHelp').textContent=mode==='allocation'?'Select an account type to filter the list.':'';
 if(mode==='performance')return renderNetWorthChart(data.history);
 void renderAccountComposition(data,mode);
}
$('accountsChartMode').onchange=renderAccountsChart;
async function renderAccountComposition(data,mode){
 const host=$('accountsChart'),version=(accountGraphVersions.get(host)||0)+1;
 accountGraphVersions.set(host,version);
 const filter=group=>{$('accountsGroup').value=group;void loadAccountsOverview();};
 try{
  accountBalanceViews||=await (await loadAccountsModule()).loadBalanceViews();
  if(!host.isConnected||version!==accountGraphVersions.get(host))return;
  if(mode==='breakdown')accountBalanceViews.renderAccountBreakdown(host,{points:data.breakdown||[],frequency:data.frequency,filter});
  else accountBalanceViews.renderAccountAllocation(host,{data,filter});
 }catch(error){if(host.isConnected&&version===accountGraphVersions.get(host))host.textContent=error.message;}
}

$('resetAccountFilters').onclick=()=>{for(const id of ['accountsSearch','accountsSpecific','accountsGroup','accountsMinAmount','accountsMaxAmount'])$(id).value='';$('accountsSort').value='balance';loadAccountsOverview();};

function setAccountsChartTab(history){
 $('accountsOverviewTab').setAttribute('aria-selected',String(!history));$('accountsHistoryTab').setAttribute('aria-selected',String(history));
 $('accountsPlotPanel').classList.toggle('hidden',history);$('accountsHistoryPanel').classList.toggle('hidden',!history);$('accountsChartControls').classList.toggle('hidden',history);
 if(!history&&accountsOverviewData)renderAccountsChart();
}
$('accountsOverviewTab').onclick=()=>setAccountsChartTab(false);$('accountsHistoryTab').onclick=()=>setAccountsChartTab(true);

function accountOwnerBadges(account){
 const owners=account.owners?.length?account.owners:[account.person].filter(Boolean);
 const profiles=[...new Set(owners.map(name=>/^qifan(?: luo)?$/i.test(name.trim())?'Rebekah':name))];
 return profiles.map(name=>`<span class="account-owner-badge" data-profile="${esc(name.toLowerCase())}"><span class="account-owner-circle" aria-hidden="true">${esc(name.charAt(0).toUpperCase())}</span>${esc(name)}</span>`).join('');
}
function accountOwnerLabel(a){return a.owners?.length?a.owners.join(', '):a.person||'Owner not set';}
function renderAccountOwners(a){
 const names=scopeOwners.filter(o=>!o.value.startsWith('__')).map(o=>o.value),selected=a?.owners?.length?a.owners:(a?.person&&names.includes(a.person)?[a.person]:a?.person==='Household / Joint'?names:a?[]:names.includes(activeOwnerName())?[activeOwnerName()]:[]);
 $('accountOwnerOptions').innerHTML=names.map(name=>`<label><input type="checkbox" data-account-owner value="${esc(name)}" ${selected.includes(name)?'checked':''}/><span>${esc(name)}</span></label>`).join('')||'<p>No named owners yet.</p>';
 const update=()=>{const owners=[...document.querySelectorAll('[data-account-owner]:checked')].map(c=>c.value);$('accountOwnerCaption').textContent=owners.length?owners.join(', '):'Choose owners';};document.querySelectorAll('[data-account-owner]').forEach(c=>c.onchange=update);update();$('accountOwnerPicker').open=false;
}
function updateCreditFields(){const credit=$('aType').value==='credit';document.querySelectorAll('[data-credit-field]').forEach(el=>el.classList.toggle('hidden',!credit));$('aMin').disabled=!credit;$('aPayFrom').disabled=!credit;
 const selected=$('aPayFrom').value;$('aPayFrom').innerHTML='<option value="">Not set</option>'+accountsCache.filter(a=>['checking','savings','cash'].includes(a.type)&&a.id!==accountEditorId).map(a=>`<option value="${a.id}">${esc(a.name)}</option>`).join('');$('aPayFrom').value=selected;
 $('accountBalanceLabel').firstChild.textContent=credit?'Amount owed':'Balance';updateCardLimitField();
}
$('aType').onchange=updateCreditFields;

$('aName').addEventListener('input',()=>{if(!accountEditorId)$('aSourceName').value=$('aName').value;});
const creditAccountOptions=document.createElement('details');creditAccountOptions.id='creditAccountOptions';creditAccountOptions.dataset.creditField='';creditAccountOptions.innerHTML='<summary>Statement & payment details</summary><div class="formgrid"></div>';const creditGrid=creditAccountOptions.querySelector('.formgrid');for(const id of ['aLimitType','aLimitAmount','aMin','aPayFrom','aStatementClose','aStatementIssue','aPaymentDue','aStatementBalance'])creditGrid.append($(id).closest('label'));creditAccountOptions.append(document.querySelector('#accountForm p[data-credit-field]'));$('accountFormMsg').before(creditAccountOptions);

function updateCardLimitField(){const fixed=$('aType').value==='credit'&&$('aLimitType').value==='fixed';$('aLimitAmountLabel').classList.toggle('hidden',!fixed);$('aLimitAmount').required=fixed;$('aLimitAmount').disabled=!fixed;}
$('aLimitType').onchange=updateCardLimitField;
