const pagePaths={dashboard:'/dashboard',accounts:'/accounts',transactions:'/transactions',cashflow:'/cash-flow',reports:'/reports',payroll:'/payroll',tools:'/tools',forecast:'/forecast',funds:'/funds-check',calendar:'/calendar',budgets:'/budget',goals:'/savings',bills:'/recurring',payoff:'/payoff',investments:'/investments',import:'/import',settings:'/settings'};
let restoringPage=false,pageRouteVersion=0;
function recordPagePath(view,replace=false){if(restoringPage||!pagePaths[view])return;const path=pagePaths[view];if(location.pathname!==path)history[replace?'replaceState':'pushState']({},'',path);}
function recordAccountPath(key){if(restoringPage)return;const [kind,id]=key.split(':');const path=kind==='loan'?'/accounts/loans/'+encodeURIComponent(id):'/accounts/'+encodeURIComponent(id);if(location.pathname!==path)history.pushState({},'',path);}
function recordTransactionTab(tab){if(restoringPage||$('view-transactions').classList.contains('hidden'))return;const suffix={all:'',receipt:'/receipts',retail:'/retail-orders',rules:'/rules',categories:'/categories',shared:'/shared',transfers:'/transfers'}[tab];const path='/transactions'+(suffix||'');if(location.pathname!==path)history.pushState({},'',path);}
async function openCurrentPath(){
 const version=++pageRouteVersion;if(document.readyState!=='complete')await new Promise(resolve=>window.addEventListener('load',resolve,{once:true}));if(version!==pageRouteVersion)return;
 restoringPage=true;
 try{
  if(isTransactionDetailOpen())closeTransactionDetail();
  const path=location.pathname.replace(/\/$/,'')||'/';
  if(path==='/goals')history.replaceState({},'','/savings');
  const page=path==='/goals'?'goals':Object.keys(pagePaths).find(k=>pagePaths[k]===path);
  if(path==='/transactions'||/^\/transactions\/(?:(?:categories|groups|merchants)\/.+|[^/]+)$/.test(path)){
   const scope=ownerScopeVersion,search=location.search;
   const current=()=>version===pageRouteVersion&&scope===ownerScopeVersion;
   try{
    const {openLedgerRoute}=await loadTransactionLedger();
    await openLedgerRoute(path,search,{
     current,resetInsight:clearTransactionInsight,
     enter(tab){goView('transactions');transactionToolTab=tab;renderToolTabs();},
     loadLedger:loadTransactions,
     read:async id=>(await api('/api/transactions/'+encodeURIComponent(id))).transaction,
     show:openTransactionDetail,
     entity:(kind,name,filters)=>openTransactionEntity(kind,name,'',true,filters),
     error:message=>{$('transactionMsg').textContent=message;},
    });
   }catch(error){if(current())$('transactionMsg').textContent=error.message;}
   return;
  }
  if(page){goView(page);return;}
  const account=path.match(/^\/accounts\/(?:loans\/)?([^/]+)$/);
  if(account){goView('accounts');await openAccountDetail((path.startsWith('/accounts/loans/')?'loan:':'account:')+decodeURIComponent(account[1]));return;}
  goView('dashboard');history.replaceState({},'','/dashboard');
 }finally{if(version===pageRouteVersion)restoringPage=false;}
}
window.addEventListener('popstate',()=>{if(document.body.classList.contains('signed-in'))openCurrentPath();});
