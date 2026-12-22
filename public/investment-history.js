async function enhanceInvestmentDetail(account,key,request){const [data,presentation]=await Promise.all([api('/api/investments/portfolio'+investmentScope()),loadInvestmentPortfolioModule().then(module=>module.loadInvestmentPresentation())]);if(activeAccountKey!==key||request!==detailRequest)return;clearDetailBody();$('accountDetailContent').innerHTML=renderCleanInvestmentAccount(data,account,true);bindCleanInvestmentAccounts($('accountDetailContent'),data,presentation);}
function investmentAccountChartRowsFromData(data,accountId){return data.snapshots.filter(r=>r.kind==='account'&&r.accountId===accountId);}

let closePriceHistory,priceHistoryRevision=0;
async function openInvestmentHistorySetup(account){
 const request=++priceHistoryRevision,profile=signedInUser?.id,owner=selectedOwner,scope=ownerScopeVersion,view=activePulseView,key=activeAccountKey;
 const current=()=>request===priceHistoryRevision&&profile===signedInUser?.id&&scope===ownerScopeVersion&&view===activePulseView&&key===activeAccountKey;
 const checked=()=>{if(!current())throw Error('The investment view changed. Reopen price history.');};
 const path='/api/investments/accounts/'+encodeURIComponent(account.id)+'/history/';
 const url=target=>path+target+'?'+new URLSearchParams({scopeOwner:owner});
 try{
  const {openPriceHistory}=await (await loadInvestmentPortfolioModule()).loadPriceHistory();
  if(!current())return;
  closePriceHistory?.();
  closePriceHistory=openPriceHistory({
   account,scope:JSON.stringify([profile,owner]),
   closed(){if(request===priceHistoryRevision)priceHistoryRevision++;},
   async read(signal){checked();const info=await api(url('setup'),{signal});checked();return info;},
   async send(action,body){checked();const result=await post(url(action),body);checked();return result;},
   async refresh(message){
    checked();
    document.dispatchEvent(new Event('pulse:financial-records-changed'));
    if(view==='investments'){await pulse.loadInvestments({fresh:true});if(current())$('invMarketStatus').textContent=message;}
    else await refreshOpenAccountDetail();
   },
  });
 }catch(error){if(current()){const status=view==='investments'?$('invMarketStatus'):$('detailMsg');if(status)status.textContent=error.message;}}
}

const investmentEvidenceRoots=new WeakMap();
function disposeInvestmentEvidence(root){
 disposeInvestmentVisuals(root);
 for(const section of root?.querySelectorAll('[data-clean-investment]')||[]){
  investmentEvidenceRoots.get(section)?.dispose();
  investmentEvidenceRoots.delete(section);
 }
}
function renderCleanInvestmentAccount(data,account,detail=true){
 const run=data.rebuiltHistory.find(row=>row.accountId===account.id), chartKey='clean-account-'+account.id;
 if(!investmentChartSettings.has(chartKey))investmentChartSettings.set(chartKey,{range:'all',type:'line'});
 const rows=run?run.points.map(point=>({...point,compareFunding:true})):investmentAccountChartRowsFromData(data,account.id);
 return `<section class="pulse-dashboard-ui tw:grid tw:min-w-0 tw:gap-4 ${detail?'':'pulse-panel'}" data-clean-investment="${esc(account.id)}" data-investment-detail="${detail}"><div data-evidence-actions></div><div data-evidence-summary></div><div class="tw:min-w-0">${investmentVisualHost(account.id,investmentChart(rows,chartKey,'Account value'))}</div><div data-evidence-holdings></div></section>`;
}
function bindCleanInvestmentAccounts(root,data,presentation){
 bindInvestmentVisualizations(root,data,presentation);
 bindInvestmentCharts(root,presentation.investmentHistoryModel);
 root.querySelectorAll('[data-investment-account-group]').forEach(group=>{
  if(!group.querySelector('[data-clean-content]')||group.dataset.lazyBound)return;
  group.dataset.lazyBound='true';
  const show=()=>{
   const placeholder=group.querySelector('[data-clean-content]');
   if(!group.open||!placeholder||placeholder.children.length)return;
   const account=data.accounts.find(row=>row.id===group.dataset.investmentAccountGroup);
   placeholder.innerHTML=renderCleanInvestmentAccount(data,account,false);
   bindCleanInvestmentAccounts(group,data,presentation);
  };
  group.addEventListener('toggle',show);
  if(group.open)requestAnimationFrame(show);
 });
 root.querySelectorAll('[data-clean-investment]').forEach(section=>{
  if(section.dataset.cleanBound)return;
  section.dataset.cleanBound='true';
  const account=data.accounts.find(row=>row.id===section.dataset.cleanInvestment),scope=ownerScopeVersion,profile=signedInUser?.id,owner=selectedOwner;
  const current=()=>section.isConnected&&scope===ownerScopeVersion&&profile===signedInUser?.id&&(activePulseView==='investments'||activeAccountKey==='account:'+account.id);
  const detail=section.dataset.investmentDetail==='true',panel=section.querySelector('[data-inv-chart]');
  void loadInvestmentPortfolioModule().then(module=>module.loadAccountEvidence()).then(({mountAccountEvidence})=>{
   if(!current())return;
   const result=mountAccountEvidence(section.querySelector('[data-evidence-actions]'),section.querySelector('[data-evidence-summary]'),section.querySelector('[data-evidence-holdings]'),{
    account,detail,
    open:()=>{if(current())void openAccountDetail('account:'+account.id);},
    importRecords:()=>{if(current())openUploadCenter('transactions',{account:account.name,owner:account.person||'',accountOnly:true});},
    cash:()=>{if(current())void editInvestmentCash(account);},
    add:trigger=>{if(current())void editInvestmentPosition({accountId:account.id},data.accounts,undefined,trigger);},
    prices:()=>{if(current())void openInvestmentHistorySetup(account);},
    reconcile:()=>{if(current())void openInvestmentReconstruction(account,data);},
    editAccount:()=>{if(current())void pulse.accountsWorkspace.edit(account);},
   },{
    scope:JSON.stringify([profile,owner]),account,
    holdings:data.holdings.filter(row=>row.accountId===account.id),
    activity:data.activities.filter(row=>row.accountId===account.id).sort((a,b)=>b.date.localeCompare(a.date)||String(b.raw?.effective_time||'').localeCompare(String(a.raw?.effective_time||''))),
    run:data.rebuiltHistory.find(row=>row.accountId===account.id),
    selectWindow:presentation.investmentHistoryModel.range,
    edit:(id,trigger)=>{
     const holding=data.holdings.find(row=>row.id===id&&row.accountId===account.id);
     if(current()&&holding)void editInvestmentPosition(holding,data.accounts,undefined,trigger);
    },
   });
   const update=()=>result.range(investmentChartSettings.get(panel.dataset.invChart).range);
   panel.addEventListener('pulse-investment-range',update);
   investmentEvidenceRoots.set(section,{dispose(){panel.removeEventListener('pulse-investment-range',update);result.dispose();}});
   update();
  }).catch(error=>{if(current())section.querySelector('[data-evidence-holdings]').textContent=error.message;});
 });
}

const visualRoots=new WeakMap();
function investmentVisualHost(key,chartKey){return `<div data-investment-visual="${esc(key)}" data-investment-chart-key="${esc(chartKey)}"></div>`;}
function disposeInvestmentVisuals(root){
 for(const host of root?.querySelectorAll('[data-investment-visual]')||[]){
  visualRoots.get(host)?.();
  visualRoots.delete(host);
 }
}
function bindInvestmentVisualizations(root,data,presentation){
 const model=presentation.investmentPortfolioModel;
 for(const host of root.querySelectorAll('[data-investment-visual]')){
  if(visualRoots.has(host))continue;
  const key=host.dataset.investmentVisual,account=key==='portfolio'?null:data.accounts.find(row=>row.id===key);
  visualRoots.set(host,presentation.mountInvestmentVisual(host,{
   keyName:key,name:account?.name||'Portfolio',chartKey:host.dataset.investmentChartKey,
   groups:model.groups.map(([value,label])=>({value,label})),
   renderAllocation(target,group){
    const chart=document.createElement('pulse-investment-history');
    chart.className='tw:block tw:min-w-0 tw:w-full';
    const allocation=model.allocation(account?data:model.included(data),{accountId:account?.id,group});
    target.replaceChildren(chart);
    const label=model.groups.find(([value])=>value===group)[1];
    void loadInvestmentCharts().then(({mountInvestmentAllocation})=>mountInvestmentAllocation(chart,{model:allocation,label,sector:group==='sector'}))
     .catch(()=>{if(chart.isConnected)chart.textContent='Investment allocation could not be loaded.';});
   },
  }));
 }
}
