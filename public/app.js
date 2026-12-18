const $ = id => document.getElementById(id);
const localToday=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Toronto"}).format(new Date());
const pulseCurrency = new Intl.NumberFormat('en-CA',{style:'currency',currency:'CAD',signDisplay:'negative'});
const money = n => pulseCurrency.format(Number(n)||0);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

let accountsCache=[];

async function api(url, opts={}) {
  const original=url,version=ownerScopeVersion;
  const scoped=url.startsWith('/api/')&&!/^\/api\/(me|owners|profiles|preferences)(?:[/?]|$)/.test(url)&&((!opts.method||opts.method==='GET')||(url.startsWith('/api/funds-check')||/^\/api\/loans\/[^/]+\/preview$/.test(url)));
  if(scoped){const parsed=new URL(url,location.origin);if(parsed.searchParams.has('importOwner'))parsed.searchParams.set('scopeOwner',parsed.searchParams.get('importOwner')==='__everyone__'?'':parsed.searchParams.get('importOwner'));else if(selectedOwner)parsed.searchParams.set('scopeOwner',selectedOwner);url=parsed.pathname+parsed.search;}
  if(selectedOwner&&((opts.method==='PUT'||opts.method==='DELETE')&&/^\/api\/transactions\/[^/?]+(?:\/splits)?(?:\?|$)/.test(url)||opts.method==='POST'&&/^\/api\/transactions\/review(?:\?|$)/.test(url)||opts.method&&opts.method!=='GET'&&/^\/api\/(?:reimbursements|transfer-links)(?:[/?]|$)/.test(url))){
    const parsed=new URL(url,location.origin);
    if(!parsed.searchParams.has('scopeOwner'))parsed.searchParams.set('scopeOwner',selectedOwner);
    url=parsed.pathname+parsed.search;
  }
  const r=await fetch(url,{headers:{'Content-Type':'application/json'},...opts});
  const d=await r.json().catch(()=>({}));
  if(scoped&&version!==ownerScopeVersion)return api(original,opts);
  if(!r.ok)throw new Error(d.error||(r.status===404&&!r.headers.get('content-type')?.includes('application/json')?'This feature needs the updated Pulse server. Restart Pulse and reload.':'Request failed ('+r.status+').'));
  if(opts.method&&opts.method!=='GET'&&/^(?:\/api\/(?:transactions(?:[/?]|$)|expenses(?:[/?]|$)|budget-workspace\/repayment(?:[/?]|$)|bills(?:[/?]|$)|reimbursements(?:[/?]|$)|transfer-links(?:[/?]|$)|transfers(?:[/?]|$)|accounts(?:[/?]|$))|\/api\/(?:transaction-imports|balance-imports)\/[^/?]+\/commit(?:\?|$))/.test(original)){
   document.dispatchEvent(new Event('pulse:financial-records-changed'));
  }
  return d;
}
const post=(u,b)=>api(u,{method:'POST',body:JSON.stringify(b||{})});
const put=(u,b)=>api(u,{method:'PUT',body:JSON.stringify(b||{})});
const del=u=>api(u,{method:'DELETE'});

// ---------- sign-in: profile picker with optional household password setup ----------
function showAuth(){
  if(typeof clearTransactionWorkspace==='function')clearTransactionWorkspace();
  if(typeof clearInvestmentWorkspace==='function')clearInvestmentWorkspace();
  if(typeof clearPayrollMatch==='function')clearPayrollMatch();
  document.body.classList.remove('signed-in'); $('authView').classList.remove('hidden'); $('appView').classList.add('hidden'); $('userBar').classList.add('hidden'); $('ownerSwitcher').classList.add('hidden');
  void initApplicationShell().catch(error=>{$('authMsg').textContent=error.message;});
  loadProfiles();
}
async function loadProfiles(){
  try {
    const d = await api('/api/profiles');
    const authStatus=await api('/api/auth/status');
    if(d.profiles.length===1&&!authStatus.enabled&&!window.pulseInviteToken){
      const selected=await post('/api/profiles/select',{userId:d.profiles[0].id});
      await completeSignIn(selected);
      return;
    }
    await renderSignInEntry(d.profiles,authStatus.enabled);
  } catch (e) { $('authMsg').textContent = e.message; }
}
async function showApp(user, household){
  if(window.pulseInviteToken){showAuth();return;}
  document.body.classList.add('signed-in'); $('authView').classList.add('hidden'); $('appView').classList.remove('hidden'); $('userBar').classList.remove('hidden');
  signedInUser=user;
  $('who').textContent = user.name;
  $('signedInInitial').textContent=user.name.trim().charAt(0).toUpperCase();
  $('ownerSwitcher').classList.remove('hidden');
  $('logoutBtn').classList.toggle('hidden',!household||household.length<2);
  await initApplicationShell();
  await initOwnerScope();
  await refreshAccounts();if(typeof resetPlanningEditors==='function')resetPlanningEditors();await openCurrentPath();loadCoverage();
}
$('logoutBtn').onclick=async()=>{ await post('/api/logout'); location.reload(); };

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
// Classic route and shell adapters are loaded by the remaining scripts in index.html.
const startup = new AbortController();
window.addEventListener('pagehide', () => startup.abort(), { once: true });
document.addEventListener('DOMContentLoaded', async () => {
  try {
    const me = await api('/api/me', { signal: startup.signal });
    if (!startup.signal.aborted) await showApp(me.user, me.householdUsers);
  } catch {
    if (!startup.signal.aborted) showAuth();
  }
}, { once: true });

$('addActivity').onclick=()=>{goView('transactions');openNewTransaction();};
