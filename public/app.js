const $ = id => document.getElementById(id);
const localToday=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Toronto"}).format(new Date());
const pulseCurrency = new Intl.NumberFormat('en-CA',{style:'currency',currency:'CAD',signDisplay:'negative'});
const money = n => pulseCurrency.format(Number(n)||0);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

let accountsCache=[];

const sessionRuntime=import('/dashboard-assets/session.js');
let browserSession;
const activeOwnerName=()=>browserSession?.activeOwnerName()??'';
const ownerScopeLabel=()=>browserSession?.ownerScopeLabel()??'Everyone';
const setOwnerScope=(owner,options)=>ownerLifecycle.change(owner,options);
const refreshOwnerChoices=()=>ownerLifecycle.refreshChoices();
for(const [name,key] of Object.entries({selectedOwner:'owner',ownerScopeVersion:'version',scopeOwners:'owners',signedInUser:'profile',defaultOwnerView:'defaultView'})){
  Object.defineProperty(window,name,{get:()=>browserSession?.ownerScope[key]});
}
async function api(url, opts={}) {
  const original=url;
  const d=await (await sessionRuntime).request(url,opts);
  if(opts.method&&opts.method!=='GET'&&/^(?:\/api\/(?:transactions(?:[/?]|$)|expenses(?:[/?]|$)|budget-workspace\/repayment(?:[/?]|$)|bills(?:[/?]|$)|reimbursements(?:[/?]|$)|transfer-links(?:[/?]|$)|transfers(?:[/?]|$)|accounts(?:[/?]|$))|\/api\/(?:transaction-imports|balance-imports)\/[^/?]+\/commit(?:\?|$))/.test(original)){
   document.dispatchEvent(new Event('pulse:financial-records-changed'));
  }
  return d;
}
const post=(u,b)=>api(u,{method:'POST',body:JSON.stringify(b||{})});
const put=(u,b)=>api(u,{method:'PUT',body:JSON.stringify(b||{})});
const del=u=>api(u,{method:'DELETE'});

async function refreshAccounts(){ const d=await api('/api/accounts'); accountsCache=d.items.filter(a=>!a.archived);
  const opts='<option value="">— none —</option>'+accountsCache.map(a=>`<option value="${a.id}">${esc(a.name)}</option>`).join('');
  ['blAccount','lAccount','aPayFrom'].forEach(i=>{ if($(i)) $(i).innerHTML=opts; });

}

function loadDashboard() {
  return refreshModernDashboard();
}
// Legacy balance, transfer and loan callers can request a refresh of the visible forecast.
function loadCoverage(){ return refreshFundsForecast(); }

// ---------- transactions ----------
function loadTransactions(){return loadTransactionWorkspace();}

// ---------- budgets & buckets ----------
function loadBudgets(){
 if(typeof loadBudgetWorkspace==='function')return loadBudgetWorkspace();
 return new Promise(resolve=>document.addEventListener('DOMContentLoaded',()=>resolve(loadBudgetWorkspace()),{once:true}));
}

// ---------- accounts & loans ----------
async function loadAccountsLoans(){
  await refreshAccounts();await loadAccountsOverview();
  if(typeof refreshOpenAccountDetail==='function')await refreshOpenAccountDetail();
}

// ---------- import ----------

if('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).then(registration=>registration.update()).catch(()=>{});
document.addEventListener('DOMContentLoaded', async () => {
  try {
    browserSession=await sessionRuntime;
    await browserSession.startBrowserSession({
      connectShell:initApplicationShell,
      leaveWorkspaces(){clearTransactionWorkspace();clearInvestmentWorkspace();clearPayrollMatch();},
      async enterWorkspace(){await ownerLifecycle.initialize();await refreshAccounts();await openCurrentPath();loadCoverage();},
    });
  }catch(error){$('authMsg').textContent=error.message;}
},{once:true});

$('addActivity').onclick=()=>{goView('transactions');openNewTransaction();};
