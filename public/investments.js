let investmentData=null,investmentVersion=0,investmentShownScope='',investmentPortfolioModule,updateOtherAssets,closeInvestmentSettings;
let investmentSettingsRequest=0;
const investmentOpenGroups=new Map();
const loadedInvestmentCharts=new WeakSet();
let investmentPresentation,disposeInvestmentGroups,disposeInvestmentTotals;
function loadInvestmentPortfolioModule(){
 return investmentPortfolioModule||=import('/dashboard-assets/investments-data.js').catch(error=>{investmentPortfolioModule=null;throw error;});
}
document.addEventListener('pulse:financial-records-changed',()=>{
 if(investmentPortfolioModule)void investmentPortfolioModule.then(module=>module.invalidateInvestmentPortfolios()).catch(()=>{});
});
const investmentRoot=document.createElement('div');investmentRoot.innerHTML=`<div class="investment-toolbar"><button id="invAddPosition" class="primary">Add holding</button><button id="invUpload">Import investments</button><button id="invSettings" class="icon-button" aria-label="Investment settings" title="Investment settings"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m9 3-.7 2.2-2 .9-2.1-.5-2 3.4 1.5 1.7v2.6L2.2 15l2 3.4 2.1-.5 2 .9L9 21h4l.7-2.2 2-.9 2.1.5 2-3.4-1.5-1.7v-2.6L19.8 9l-2-3.4-2.1.5-2-.9L13 3Z"/><circle cx="11" cy="12" r="3"/></svg></button></div><p id="invMarketStatus" role="status"></p><div id="invOverview"></div><section class="card"><div class="row"><h3>Investments · CAD</h3></div><div id="invAccountHistory"></div></section><div id="invPositions"></div><div id="invOtherInvestments" class="pulse-dashboard-ui"></div>`;$('view-investments').prepend(investmentRoot);
const investmentScope=()=>selectedOwner?'?scopeOwner='+encodeURIComponent(selectedOwner):'';
const investmentChartSettings=new Map(),investmentChartRows=new Map();
let investmentHistoryModule;
function loadInvestmentCharts(){
 return investmentHistoryModule||=import('/dashboard-assets/investments.js').catch(error=>{investmentHistoryModule=null;throw error;});
}
function investmentChart(rows,key='portfolio',label='Value history'){
 investmentChartRows.set(key,{label,rows});
 if(!investmentChartSettings.has(key))investmentChartSettings.set(key,{range:'180',type:'area'});
 return key;
}
function bindInvestmentCharts(root=investmentRoot){
 const hosts=[...root.querySelectorAll('pulse-investment-history[data-inv-chart]')].filter(host=>!loadedInvestmentCharts.has(host));
 if(!hosts.length)return;
 const inputs=hosts.map(host=>{
  const key=host.dataset.invChart;
  return {host,data:{...investmentChartRows.get(key),config:investmentChartSettings.get(key),ranges:PulseInvestmentChart.ranges,
   range:PulseInvestmentChart.range,summary:PulseInvestmentChart.summary,performance:PulseInvestmentChart.performance}};
 });
 void loadInvestmentCharts().then(({mountInvestmentHistory})=>{
  for(const {host,data} of inputs)if(host.isConnected&&!loadedInvestmentCharts.has(host)){
   loadedInvestmentCharts.add(host);mountInvestmentHistory(host,data);
  }
 }).catch(()=>{for(const {host} of inputs)if(host.isConnected)host.textContent='Investment chart could not be loaded.';});
}
function investmentPortfolioRows(){const d=PulseInvestmentTotals.included(investmentData);return PulseInvestmentChart.portfolio(d.accounts,d.snapshots,d.rebuiltHistory||[]);}
function renderInvestmentAccountHistory(){
 disposeInvestmentVisuals($('invAccountHistory'));
 $('invAccountHistory').innerHTML=investmentVisualHost('portfolio',investmentChart(investmentPortfolioRows(),'portfolio','Portfolio value'));
}
function clearInvestmentWorkspace(){
 investmentVersion++;
 investmentShownScope='';investmentData=null;investmentChartRows.clear();
 closeInvestmentCash?.();closeInvestmentCash=null;
 cancelInvestmentHolding();
 closeInvestmentImport?.();closeInvestmentImport=null;
 closeReconstruction?.();closeReconstruction=null;
 disposeInvestmentEvidence($('invPositions'));
 disposeInvestmentVisuals($('invAccountHistory'));
 disposeInvestmentGroups?.();disposeInvestmentGroups=null;
 disposeInvestmentTotals?.();disposeInvestmentTotals=null;
 for(const id of ['invOverview','invAccountHistory','invPositions'])$(id).replaceChildren();
 updateOtherAssets?.(null);
 closeInvestmentSettings?.();
 closePriceHistory?.();
 investmentSettingsRequest++;
}
function writeInvestmentOverview(data){
 const included=PulseInvestmentTotals.included(data);
 const cash=included.summaries.filter(summary=>summary.cash);
 const holdings=included.holdings.filter(holding=>Number.isFinite(holding.currentValue));
 const values=[
  ['Portfolio · CAD',money(included.accounts.reduce((sum,account)=>sum+Number(account.balance||0),0))],
  ['Recorded cash',cash.length?money(cash.reduce((sum,summary)=>sum+summary.cash.valueCAD,0)):'Not entered'],
  ['Priced holdings',holdings.length?money(holdings.reduce((sum,holding)=>sum+holding.currentValue,0)):'Not entered'],
 ];
 disposeInvestmentTotals?.();
 disposeInvestmentTotals=investmentPresentation.mountInvestmentTotals($('invOverview'),values.map(([label,value])=>({label,value})));
 const observation=included.accounts.map(account=>account.balanceAsOf).filter(Boolean).sort().at(-1);
 $('invOverview').nextElementSibling.querySelector('h3').textContent=observation?'Recorded portfolio · latest observation '+new Date(observation+'T12:00:00Z').toLocaleDateString('en-CA',{month:'long',day:'numeric',year:'numeric',timeZone:'UTC'}):'Recorded portfolio · CAD';
}

async function loadInvestments({fresh=false}={}){
 const version=++investmentVersion,scopeVersion=ownerScopeVersion,profile=signedInUser?.id||'',owner=selectedOwner||'';
 const scope=JSON.stringify([profile,owner]);
 const current=()=>version===investmentVersion&&scopeVersion===ownerScopeVersion&&signedInUser?.id===profile;
 if(investmentShownScope!==scope){
  investmentShownScope=scope;investmentData=null;investmentChartRows.clear();
  disposeInvestmentEvidence($('invPositions'));
 disposeInvestmentVisuals($('invAccountHistory'));
 disposeInvestmentGroups?.();disposeInvestmentGroups=null;
 disposeInvestmentTotals?.();disposeInvestmentTotals=null;
 for(const id of ['invOverview','invAccountHistory','invPositions'])$(id).replaceChildren();
  updateOtherAssets?.(null);
 closeInvestmentSettings?.();
 closePriceHistory?.();
 investmentSettingsRequest++;
 }
 const status=$('invMarketStatus');
 let presentationReady;
 if(!investmentData)status.textContent='Loading recorded portfolio…';
 function show(data){
  if(!current()||data===investmentData)return;
  investmentData=data;
  void presentationReady.then(presentation=>{
   if(scopeVersion!==ownerScopeVersion||signedInUser?.id!==profile||data!==investmentData)return;
   investmentPresentation=presentation;
   writeInvestmentOverview(data);
   // Let the recorded totals paint before configuring history and account details.
   requestAnimationFrame(()=>requestAnimationFrame(()=>{
   if(scopeVersion!==ownerScopeVersion||signedInUser?.id!==profile||data!==investmentData)return;
   if(!investmentPresentation)return;
   const accounts=[...data.accounts].sort((a,b)=>Number(b.balance||0)-Number(a.balance||0)||a.name.localeCompare(b.name));
   renderInvestmentAccountHistory();
   const openGroups=investmentOpenGroups.get(scope)||new Set(accounts.filter(a=>Math.abs(Number(a.balance)||0)>=.005).slice(0,1).map(a=>a.id));
   investmentOpenGroups.set(scope,openGroups);
   disposeInvestmentEvidence($('invPositions'));
   disposeInvestmentGroups?.();
   $('invPositions').replaceChildren();
   disposeInvestmentGroups=investmentPresentation.mountInvestmentGroups($('invPositions'),{
    accounts,openGroups,
    toggle(id,open){if(open)openGroups.add(id);else openGroups.delete(id);},
    async visibility(account){
     const available=()=>scopeVersion===ownerScopeVersion&&profile===signedInUser?.id&&activePulseView==='investments'&&data===investmentData;
     if(!available())throw Error('The owner view changed. Reopen Investments.');
     await put('/api/accounts/'+encodeURIComponent(account.id)+'?'+new URLSearchParams({scopeOwner:owner}),{includeInOverview:account.includeInOverview===false});
     if(available()){await loadInvestments({fresh:true});void loadDashboard();}
    },
    error:message=>{if(scopeVersion===ownerScopeVersion&&profile===signedInUser?.id)status.textContent=message;},
   });
   bindCleanInvestmentAccounts(investmentRoot,data);
   if(data.otherInvestments?.length||updateOtherAssets)void renderInvestmentAssets(data);
   }));
  }).catch(error=>{if(current()){investmentData=null;status.textContent=error.message;}});
 }
 try{
  const module=await loadInvestmentPortfolioModule();
  if(!current())return;
  void module.loadAccountEvidence().catch(()=>{});
  presentationReady=investmentPresentation?Promise.resolve(investmentPresentation):module.loadInvestmentPresentation();
  void presentationReady.catch(()=>{});
  const cached=module.cachedInvestmentPortfolio(profile,owner);
  if(cached&&!fresh){show(cached);status.textContent='';}
  const data=await module.readInvestmentPortfolio({profile,owner,fresh,fetch:async()=>{
   const result=await api('/api/investments/portfolio');
   if(scopeVersion!==ownerScopeVersion||signedInUser?.id!==profile)throw Error('The owner view changed.');
   return result;
  }});
  if(current()){show(data);status.textContent='';}
 }catch(error){
  if(current())status.textContent=investmentData?'Showing the last recorded portfolio. '+error.message:error.message;
 }
}

async function openHoldingFromAccount(accountId){
 const scope=ownerScopeVersion, view=activePulseView;
 const current=()=>scope===ownerScopeVersion&&view===activePulseView;
 try{
  const data=await api('/api/investments/portfolio');
  if(!current())return;
  if(!data.accounts.some(account=>account.id===accountId))throw Error('Investment account unavailable in this owner view.');
  await editInvestmentPosition({accountId},data.accounts,$('detailMsg'));
 }catch(error){if(current()&&$('detailMsg'))$('detailMsg').textContent=error.message;}
}

let closeInvestmentCash;
async function editInvestmentCash(account){
 const scope=ownerScopeVersion,view=activePulseView;
 const current=()=>scope===ownerScopeVersion&&view===activePulseView;
 try{
  const {loadCashEditor}=await loadInvestmentPortfolioModule();
  const {openInvestmentCashEditor}=await loadCashEditor();
  if(!current())return;
  closeInvestmentCash?.();
  closeInvestmentCash=openInvestmentCashEditor({
   account,
   async save(values){
    if(!current())throw Error('The owner view changed. Reopen the account.');
    await post('/api/investments/accounts/'+encodeURIComponent(account.id)+'/cash'+investmentScope(),values);
    if(current()){
     await loadInvestments({fresh:true});
     if(typeof refreshOpenAccountDetail==='function')await refreshOpenAccountDetail();
    }
   },
  });
 }catch(error){if(current())$('invMarketStatus').textContent=error.message;}
}
let closeInvestmentHolding, investmentHoldingRequest=0;
function cancelInvestmentHolding(){
 investmentHoldingRequest++;
 closeInvestmentHolding?.();
 closeInvestmentHolding=null;
}
async function editInvestmentPosition(holding={},accounts=investmentData?.accounts,status=$('invMarketStatus'),trigger=document.activeElement){
 if(!accounts?.length){
  if(status)status.textContent='Create an investment account and assign its owner in Accounts first.';
  return;
 }
 cancelInvestmentHolding();
 const request=investmentHoldingRequest,scope=ownerScopeVersion,view=activePulseView,path=location.pathname;
 const current=()=>request===investmentHoldingRequest&&scope===ownerScopeVersion&&view===activePulseView&&location.pathname===path;
 try{
  const {loadHoldingEditor}=await loadInvestmentPortfolioModule();
  const {openInvestmentHoldingEditor}=await loadHoldingEditor();
  if(!current())return;
  closeInvestmentHolding=openInvestmentHoldingEditor({
   holding,accounts,trigger,owner:activeOwnerName()||signedInUser.name,
   owners:scopeOwners.filter(o=>o.value&&!o.value.startsWith('__')).map(o=>o.value),
   async save(values){
    if(!current())throw Error('The owner view changed. Reopen the holding.');
    await post('/api/investments/positions'+investmentScope(),values);
    document.dispatchEvent(new Event('pulse:financial-records-changed'));
    if(!current())return;
    if(view==='investments')void loadInvestments({fresh:true});
    else if(typeof refreshOpenAccountDetail==='function')void refreshOpenAccountDetail();
   },
  });
 }catch(error){if(current()&&status)status.textContent=error.message;}
}

$('invAddPosition').onclick=event=>editInvestmentPosition(undefined,undefined,undefined,event.currentTarget);$('invUpload').onclick=()=>openUploadCenter('investments');
let closeInvestmentImport,investmentImportRequest=0;
async function openInvestmentImport(stage,scopedUrl=url=>url+investmentScope()){
 const request=++investmentImportRequest,scope=ownerScopeVersion,path=location.pathname,person=uploadPersonValue();
 const current=()=>request===investmentImportRequest&&scope===ownerScopeVersion&&path===location.pathname&&person===uploadPersonValue();
 const endpoint='/api/investments/imports/'+encodeURIComponent(stage.id);
 const sourceUrl=scopedUrl(endpoint+'/source'),commitUrl=scopedUrl(endpoint+'/commit');
 try{
  const {loadImportReview}=await loadInvestmentPortfolioModule();
  const {openInvestmentImportReview}=await loadImportReview();
  if(!current())return;
  closeInvestmentImport?.();
  closeInvestmentImport=openInvestmentImportReview({
   stage,sourceUrl,
   async save(review){
    if(!current())throw Error('The import view changed. Reopen the investment review.');
    await post(commitUrl,review);
    document.dispatchEvent(new Event('pulse:financial-records-changed'));
    if(!current())return;
    completeUploadDestination('investments','Investment data saved. No trades or cash transactions were created.');
    void loadUnifiedImportHistory();
    if(!$('view-investments').classList.contains('hidden'))void loadInvestments({fresh:true});
   },
  });
 }catch(error){if(current())$('uploadCenterMessage').textContent=error.message;}
}

if(!$('view-investments').classList.contains('hidden')&&signedInUser)loadInvestments();


let closeReconstruction,reconstructionRequest=0;
async function openInvestmentReconstruction(account){
 const summary=investmentData?.summaries.find(entry=>entry.accountId===account.id);
 if(!summary?.review?.rows?.length){
  openUploadCenter('transactions',{accountId:account.id,account:account.name,owner:account.owners?.length===1?account.owners[0]:account.person});
  return;
 }
 const request=++reconstructionRequest,scope=ownerScopeVersion,path=location.pathname;
 const current=()=>request===reconstructionRequest&&scope===ownerScopeVersion&&path===location.pathname;
 const endpoint='/api/investments/accounts/'+encodeURIComponent(account.id)+'/reconstruction';
 const scoped=investmentScope();
 try{
  const {loadReconstruction}=await loadInvestmentPortfolioModule();
  const {openReconstruction}=await loadReconstruction();
  if(!current())return;
  closeReconstruction?.();
  closeReconstruction=openReconstruction({
   account,
   async preview(input,signal){
    if(!current())throw Error('The investment view changed. Reopen the reconciliation.');
    const data=await api(endpoint+'/preview'+scoped,{method:'POST',body:JSON.stringify(input),signal});
    if(!current())throw Error('The investment view changed. Reopen the reconciliation.');
    return data.preview;
   },
   async apply(input){
    if(!current())throw Error('The investment view changed. Reopen the reconciliation.');
    const response=await post(endpoint+'/apply'+scoped,input);
    document.dispatchEvent(new Event('pulse:financial-records-changed'));
    if(!current())return;
    $('invMarketStatus').textContent='Applied '+response.applied+' activities to '+account.name+'. Holdings and cash saved.';
    if(activePulseView==='investments')void loadInvestments({fresh:true});
    else void refreshOpenAccountDetail();
   },
  });
 }catch(error){if(current())$('invMarketStatus').textContent=error.message;}
}

async function renderInvestmentAssets(data){
 const owner=selectedOwner,profile=signedInUser?.id,version=ownerScopeVersion;
 const current=()=>version===ownerScopeVersion&&profile===signedInUser?.id&&activePulseView==='investments';
 const url=id=>'/api/other-investments/'+encodeURIComponent(id);
 const scoped=path=>path+'?'+new URLSearchParams({scopeOwner:owner});
 const commit=async(change)=>{
  if(!current())throw Error('The investment view changed. Reopen this record.');
  await change();
  document.dispatchEvent(new Event('pulse:financial-records-changed'));
  if(current()){await loadInvestments({fresh:true});void loadDashboard();}
 };
 try{
  const {mountOtherAssets}=await (await loadInvestmentPortfolioModule()).loadOtherAssets();
  if(!current()||data!==investmentData)return;
  updateOtherAssets||=mountOtherAssets($('invOtherInvestments'));
  updateOtherAssets({
   scope:JSON.stringify([profile,owner]),items:data.otherInvestments||[],
   save:(id,body)=>commit(()=>put(scoped(url(id)),body)),
   spot:id=>commit(()=>post(scoped(url(id)+'/spot'),{})),
   payroll:person=>openUploadCenter('payroll',{owner:person}),
  });
 }catch(error){if(current())$('invMarketStatus').textContent=error.message;}
}
$('invSettings').onclick=async()=>{
 const request=++investmentSettingsRequest,profile=signedInUser?.id,owner=selectedOwner,version=ownerScopeVersion;
 const current=()=>request===investmentSettingsRequest&&profile===signedInUser?.id&&version===ownerScopeVersion&&activePulseView==='investments';
 const check=()=>{if(!current())throw Error('The investment view changed. Reopen settings.');};
 const endpoint='/api/ibkr/connections';
 const scoped=url=>url+'?'+new URLSearchParams({scopeOwner:owner});
 try{
  const {openMarketSettings}=await (await loadInvestmentPortfolioModule()).loadMarketSettings();
  if(!current())return;
  closeInvestmentSettings?.();
  const data=investmentData;
  closeInvestmentSettings=openMarketSettings({
   scope:JSON.stringify([profile,owner]),configured:!!data?.quoteKeyConfigured,
   accounts:(data?.accounts||[]).filter(a=>a.brokerAccountId&&(/IBKR/i.test(a.institution||'')||/IBKR/i.test(a.name))),
   async read(signal){check();const result=await api(scoped(endpoint),{signal});check();return result;},
   async save(id,body){check();return post(scoped(endpoint+'/'+encodeURIComponent(id)),body);},
   async remove(id){check();await del(scoped(endpoint+'/'+encodeURIComponent(id)));},
   async sync(id){
    check();
    const {result}=await post(scoped(endpoint+'/'+encodeURIComponent(id)+'/sync'),{});
    document.dispatchEvent(new Event('pulse:financial-records-changed'));
    if(current()){await loadInvestments({fresh:true});void loadDashboard();}
    return 'IBKR updated through '+shortAccountDate(result.date)+'. '+result.holdings+' holdings · '+money(result.valueCAD)+' CAD.';
   },
   async quotes(){
    check();
    const result=await post('/api/investments/refresh');
    if(current())await loadInvestments({fresh:true});
    return result.messages?.join(' ')||'Dated prices and exchange rate refreshed.';
   },
  });
 }catch(error){if(current())$('invMarketStatus').textContent=error.message;}
};
new MutationObserver(()=>{
 if(activePulseView!=='investments'){
  investmentSettingsRequest++;
  closeInvestmentSettings?.();
  if(activePulseView!=='accounts')closePriceHistory?.();
 }
}).observe(document.body,{attributes:true,attributeFilter:['data-active-view']});
