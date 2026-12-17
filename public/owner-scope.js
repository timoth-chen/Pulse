/* One viewing filter for the whole household; profile authentication is independent. */
let selectedOwner='',ownerScopeVersion=0,scopeOwners=[],signedInUser=null,defaultOwnerView='me';
const activeOwnerName=()=>selectedOwner==='__joint__'?'Joint':selectedOwner==='__unassigned__'?'':selectedOwner;
const ownerScopeLabel=()=>scopeOwners.find(o=>o.value===selectedOwner)?.label||'Everyone';
async function initOwnerScope(){
 const previous=activeOwnerName();++ownerScopeVersion;
 const [d,preferences]=await Promise.all([api('/api/owners'),api('/api/preferences')]);scopeOwners=d.items.filter(o=>o.value!=='__unassigned__');
 if(typeof applyPersonalLayout==='function')applyPersonalLayout(preferences.layout, preferences);
 defaultOwnerView=preferences.defaultView;selectedOwner=defaultOwnerView==='everyone'?'':signedInUser?.name||'';
 $('defaultEveryone').checked=defaultOwnerView==='everyone';
 if(selectedOwner&&!scopeOwners.some(o=>o.value===selectedOwner)){selectedOwner='';try{localStorage.removeItem('pulse-owner');}catch{}}
 renderOwnerSwitcher();
 for(const id of ['txPerson','lPerson','hPerson','aPerson','bkPerson'])if($(id)&&(!$(id).value||$(id).value===previous))$(id).value=activeOwnerName();
}
function renderOwnerSwitcher(){
 renderApplicationShell();
 $('scopeStatus').textContent=selectedOwner?`Viewing ${ownerScopeLabel()} across Pulse`:'Viewing everyone across Pulse';
 $('scopeStatus').dataset.owner=selectedOwner;
 $('scopedExport').href='/api/export'+(selectedOwner?'?scopeOwner='+encodeURIComponent(selectedOwner):'');
 $('settingsExport').href=$('scopedExport').href;
}
function showScopeFeedback(message, {error=false}={}){
 const app=$('appView'),feedback=$('scopeFeedback'),masked=Boolean(message);
 app.classList.toggle('scope-loading',masked);
 app.setAttribute('aria-busy',String(masked&&!error));
 app.querySelectorAll(':scope > [id^="view-"], :scope > nav').forEach(node=>{node.inert=masked;});
 $('quickExpense').inert=masked;
 $('dashboardHeaderActions').inert=masked;
 $('dashboardReportingAction').inert=masked;
 feedback.hidden=!masked;
 feedback.querySelector('p').textContent=message;
 $('retryOwnerScope').hidden=!error;
 if(masked)$('scopeStatus').textContent=message;
}

async function setOwnerScope(owner,{retry=false}={}){
 if(owner===selectedOwner&&!retry)return;
 const version=++ownerScopeVersion,previous=activeOwnerName();
 if(typeof closeTransactionRuleNotice==='function')closeTransactionRuleNotice();
 const label=scopeOwners.find(item=>item.value===owner)?.label||'Everyone';
 showScopeFeedback(`Loading ${label}…`);
 closeTransactionDetail();
 document.querySelectorAll('dialog[open]').forEach(dialog=>{if(dialog.open)dialog.close();});

 selectedOwner=owner;
 accountsCache=[];
 clearFundsScope();
 clearBillsWorkspace();
 if(typeof clearAccountsWorkspace==='function')clearAccountsWorkspace();
 if(typeof clearBudgetWorkspace==='function')clearBudgetWorkspace();
 if(typeof clearInvestmentWorkspace==='function')clearInvestmentWorkspace();
 if(typeof clearPayrollMatch==='function')clearPayrollMatch();
 clearUploadHistory();
 if(typeof clearImportReview==='function')clearImportReview();
 clearTransactionWorkspace();
 if(typeof resetPlanningEditors==='function')resetPlanningEditors();
 renderOwnerSwitcher();
 $('scopeStatus').textContent=`Loading ${label}…`;
 renderModernDashboard({immediate:true});

 for(const id of ['fPerson','fAccount','fCategory','accountsSpecific','reportAccount','reportCategory'])if($(id))$(id).value='';
 for(const id of ['txPerson','lPerson','hPerson','aPerson','bkPerson'])if($(id)&&(!$(id).value||$(id).value===previous))$(id).value=activeOwnerName();
 try{
  await refreshAccounts();
  if(version!==ownerScopeVersion)return;
  if(!$('view-account-detail').classList.contains('hidden'))goView('accounts');
  if(typeof renderToolTabs==='function'&&transactionToolTab!=='all')renderToolTabs();
  const view=activePulseView;
  if(['cashflow','reports','forecast','tools','payroll'].includes(view))await loadReportView(view);
  if(version!==ownerScopeVersion)return;
  await Promise.all([loadDashboard(),loadCoverage(),reloadScopeView(view)]);
  if(version!==ownerScopeVersion)return;
  showScopeFeedback('');
  $('scopeStatus').textContent=`Viewing ${label} across Pulse`;
 }catch(error){
  if(version===ownerScopeVersion)showScopeFeedback(`Could not load ${label}. ${error.message}`,{error:true});
 }
}
document.getElementById('retryOwnerScope').onclick=()=>{
 const controls=$('ownerSwitcher');
 const active=[...controls.querySelectorAll('[aria-pressed=true],#activeProfile')].find(button=>button.getClientRects().length);
 active?.focus({preventScroll:true});
 return setOwnerScope(selectedOwner,{retry:true});
};
function reloadScopeView(view){
 return ({dashboard:()=>Promise.resolve(),funds:()=>Promise.resolve(),calendar:()=>loadCashCalendar(),accounts:loadAccountsLoans,transactions:loadTransactions,budgets:loadBudgets,goals:loadPlanningGoals,bills:loadBills,investments:()=>typeof loadInvestments==='function'?loadInvestments():Promise.resolve(),payoff:loadPayoff,import:()=>Promise.all([loadBalanceImports(),loadImportOptions()]),settings:()=>Promise.resolve()}[view]||(()=>Promise.resolve()))();
}

document.getElementById('defaultEveryone').onchange=async()=>{
 const toggle=$('defaultEveryone'),previous=defaultOwnerView;toggle.disabled=true;
 try{const saved=await put('/api/preferences',{defaultView:toggle.checked?'everyone':'me'});defaultOwnerView=saved.defaultView;await setOwnerScope(defaultOwnerView==='everyone'?'':signedInUser.name);$('preferenceMsg').textContent='Default view saved for your profile.';}
 catch(e){toggle.checked=previous==='everyone';$('preferenceMsg').textContent=e.message;}finally{toggle.disabled=false;}
};

async function refreshOwnerChoices(){
 const [owners,me]=await Promise.all([api('/api/owners'),api('/api/me')]);scopeOwners=owners.items.filter(o=>o.value!=='__unassigned__');
 $('logoutBtn').classList.toggle('hidden',me.householdUsers.length<2);$('settingsProfile').classList.toggle('hidden',me.householdUsers.length<2);renderOwnerSwitcher();
}
