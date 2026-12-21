/* Account workspace. Manual balances are recorded by the server, not inferred from expenses. */
let accountsOverviewData, summaryInPercent = false, accountRequest = 0;
let accountsAttribution,accountsModule,accountsList;
function loadAccountsModule(){
 return accountsModule||=import('/dashboard-assets/accounts.js').catch(error=>{accountsModule=null;throw error;});
}
function clearAccountsWorkspace(){
 accountRequest++;
 balanceEditorRequest++;
 closeObservedBalance?.();closeObservedBalance=null;
 accountEditorRequest++;
 closeAccountEditor?.();closeAccountEditor=null;
 resetLoanWorkspace();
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
const accountGroupColors={cash:'var(--finance-income)',investments:'var(--finance-investment)',other:'var(--finance-yield)',credit:'var(--finance-card-charge)',loans:'var(--dash-negative)'};
const financialSeriesColor=(id,side)=>side==='liabilities'?(id==='loans'?'var(--dash-negative)':'var(--finance-card-charge)'):(id==='credit'||id==='loans'?'var(--finance-income)':accountGroupColors[id]);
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
 const host=$(hostId);if(!host)return;
 const version=(accountGraphVersions.get(host)||0)+1;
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
async function renderBalanceHistory(points,hostId,label='Net worth',options={}){
 const host=$(hostId);if(!host)return;
 const version=(accountGraphVersions.get(host)||0)+1;
 accountGraphVersions.set(host,version);
 try{
  accountBalanceViews||=await (await loadAccountsModule()).loadBalanceViews();
  if(host.isConnected&&version===accountGraphVersions.get(host))accountBalanceViews.renderAccountHistory(host,{points,label,...options});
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
let accountEditorRequest=0,closeAccountEditor;
async function openAccountEditor(account,{updateBalance=false,statement=false}={}){
 if(updateBalance)return editObservedBalance(account);
 const request=++accountEditorRequest,scope=ownerScopeVersion,profile=signedInUser?.id,path=location.pathname;
 const current=()=>request===accountEditorRequest&&scope===ownerScopeVersion&&profile===signedInUser?.id&&path===location.pathname;
 const ownerChoices=scopeOwners.filter(choice=>choice.value&&!choice.value.startsWith('__'));
 const names=ownerChoices.map(choice=>choice.value);
 const initialOwners=account?.owners?.length?account.owners.filter(name=>names.includes(name))
  :account?.person==='Household / Joint'?names
  :names.includes(account?.person||(!account&&activeOwnerName()))?[account?.person||activeOwnerName()]:[];
 try{
  const {loadAccountEditor}=await loadAccountsModule();
  const {openAccountForm}=await loadAccountEditor();
  if(!current())return;
  closeAccountEditor?.();
  const fundingAccounts=[{value:'',label:'Not set'},...accountsCache.filter(item=>
   ['checking','savings','cash'].includes(item.type)&&item.id!==account?.id
  ).map(item=>({value:item.id,label:item.name}))];
  if(account?.payFromAccountId&&!fundingAccounts.some(choice=>choice.value===account.payFromAccountId)){
   fundingAccounts.push({value:account.payFromAccountId,label:'Current payment account'});
  }
  const refresh=async removed=>{
   if(!current())return;
   await refreshOwnerChoices();
   if(!current())return;
   await refreshAccounts();
   if(!current())return;
   if(removed&&activeAccountKey==='account:'+account.id){goView('accounts');return;}
   await loadAccountsLoans();
   await refreshOpenAccountDetail();
   if(current())loadDashboard();
  };
  const endpoint=account?'/api/accounts/'+encodeURIComponent(account.id)+'?'+new URLSearchParams({scopeOwner:selectedOwner}):'/api/accounts';
  const check=()=>{if(!current())throw Error('The owner view changed. Reopen the account.');};
  const refreshInBackground=removed=>void refresh(removed).catch(error=>{if(current())$('accountsMsg').textContent=error.message;});
  closeAccountEditor=openAccountForm({
   account,initialOwners,ownerChoices,fundingAccounts,statement,
   async save(values){
    check();
    await (account?put(endpoint,values):post(endpoint,values));
    refreshInBackground(false);
   },
   remove:account?async()=>{
    check();
    await del(endpoint);
    refreshInBackground(true);
   }:null,
  });
 }catch(error){if(current())$('accountsMsg').textContent=error.message;}
}
$('newAccountBtn').onclick=()=>openAccountEditor();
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

let loansModule,renderLoans,loanLoadRequest=0,loanEditorRequest=0,closeLoanEditor;
function loadLoansModule(){
 return loansModule||=import('/dashboard-assets/loans.js').catch(error=>{loansModule=null;throw error;});
}
function resetLoanWorkspace(){
 loanLoadRequest++;
 loanEditorRequest++;
 renderLoans?.();
 closeLoanEditor?.();closeLoanEditor=null;
}
async function loadPayoff(){
 const request=++loanLoadRequest,scope=ownerScopeVersion,profile=signedInUser?.id,owner=selectedOwner;
 const current=()=>request===loanLoadRequest&&scope===ownerScopeVersion&&profile===signedInUser?.id&&activePulseView==='payoff';
 const scoped=url=>url+'?'+new URLSearchParams({scopeOwner:owner});
 const check=()=>{if(!current())throw Error('The owner view changed. Reopen the payoff plan.');};
 try{
  const {mountLoanWorkspace,invalidateLoans}=await loadLoansModule();
  if(!current())return;
  renderLoans||=mountLoanWorkspace($('payoffWorkspace'),$('loanHeaderActions'));
  $('payoffMsg').textContent='';
  renderLoans({
   scope:[profile,owner],
   async read(signal){
    check();
    const result=await api(scoped('/api/loans-overview'),{signal});
    check();
    if(!Array.isArray(result.loans))throw Error('Could not read the recorded loans.');
    return result;
   },
   async preview(id,terms,signal){
    check();
    const result=await api(scoped('/api/loans/'+encodeURIComponent(id)+'/preview'),{method:'POST',body:JSON.stringify(terms),signal});
    check();
    if(!Array.isArray(result.schedule))throw Error('Could not read the payoff estimate.');
    return result;
   },
   async update(id,terms){
    check();
    await put(scoped('/api/loans/'+encodeURIComponent(id)),terms);
    invalidateLoans(profile);
    document.dispatchEvent(new Event('pulse:financial-records-changed'));
    if(current()){void loadCoverage();void refreshOpenAccountDetail();}
   },
   edit:loan=>{if(current())void openLoanEditor(loan);},
   details:id=>{if(current())void openAccountDetail('loan:'+id);},
   accountName:id=>accountsCache.find(account=>account.id===id)?.name||(id?'Funding account outside this view':'Not set'),
  });
 }catch(error){if(current())$('payoffMsg').textContent=error.message;}
}
async function openLoanEditor(loan){
 const request=++loanEditorRequest,scope=ownerScopeVersion,profile=signedInUser?.id,path=location.pathname;
 const current=()=>request===loanEditorRequest&&scope===ownerScopeVersion&&profile===signedInUser?.id&&path===location.pathname;
 const message=()=>$('detailMsg')||$('payoffMsg');
 try{
  const [{loadLoanEditor,invalidateLoans},{items}]=await Promise.all([loadLoansModule(),api('/api/accounts')]);
  const {openLoanForm}=await loadLoanEditor();
  if(!current())return;
  closeLoanEditor?.();
  const accounts=[{value:'',label:'Not set'},...items.filter(account=>!account.archived).map(account=>({value:account.id,label:account.name}))];
  if(loan?.payFromAccountId&&!accounts.some(choice=>choice.value===loan.payFromAccountId))accounts.push({value:loan.payFromAccountId,label:'Current payment account'});
  const owners=[{value:'',label:'Unassigned'},...scopeOwners.filter(choice=>choice.value&&!choice.value.startsWith('__')),
   {value:'Household / Joint',label:'Joint household'}];
  if(loan?.person&&!owners.some(choice=>choice.value===loan.person))owners.push({value:loan.person,label:loan.person});
  const endpoint=loan?'/api/loans/'+encodeURIComponent(loan.id)+'?'+new URLSearchParams({scopeOwner:selectedOwner}):'/api/loans';
  const after=removed=>{
   invalidateLoans(profile);
   document.dispatchEvent(new Event('pulse:financial-records-changed'));
   if(!current())return;
   if(removed&&activeAccountKey==='loan:'+loan.id){goView('payoff');return;}
   void refreshOpenAccountDetail();
   if(activePulseView==='accounts')void loadAccountsLoans();
   void loadCoverage();
  };
  const check=()=>{if(!current())throw Error('The owner view changed. Reopen the loan.');};
  closeLoanEditor=openLoanForm({
   loan,owner:activeOwnerName(),accounts,owners,assets:items.filter(account=>account.type==='other'&&!account.archived).map(account=>({value:account.id,label:account.name})),
   async save(values){check();await (loan?put(endpoint,values):post(endpoint,values));after(false);},
   remove:loan?async()=>{check();await del(endpoint);after(true);}:null,
  });
 }catch(error){if(current())message().textContent=error.message;}
}
