let pagePaths={},pulseRoutes,restoringPage=false,pageRouteVersion=0;
function configurePulseRoutes(routes){pulseRoutes=routes;pagePaths=routes.pagePaths;}
function recordPagePath(view,replace=false){if(restoringPage||!pagePaths[view])return;const path=pagePaths[view];if(location.pathname!==path)history[replace?'replaceState':'pushState']({},'',path);}
function recordAccountPath(key){if(restoringPage||!pulseRoutes)return;const path=pulseRoutes.accountPath(key);if(location.pathname!==path)history.pushState({},'',path);}
function recordTransactionTab(tab){if(restoringPage||!pulseRoutes||$('view-transactions').classList.contains('hidden'))return;const path=pulseRoutes.transactionPath(tab);if(location.pathname!==path)history.pushState({},'',path);}
async function openCurrentPath(){
 const version=++pageRouteVersion;if(document.readyState!=='complete')await new Promise(resolve=>window.addEventListener('load',resolve,{once:true}));if(version!==pageRouteVersion)return;
 restoringPage=true;
 try{
  if(isTransactionDetailOpen())closeTransactionDetail();
  const route=pulseRoutes.resolveRoute(location.pathname);
  if(route.kind==='ledger'){
   const path=route.path;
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
  if(route.kind==='account'){goView('accounts');await openAccountDetail(route.key);return;}
  if(route.canonical)history.replaceState({},'',route.canonical);
  goView(route.id);
 }finally{if(version===pageRouteVersion)restoringPage=false;}
}
window.addEventListener('popstate',()=>{if(document.body.classList.contains('signed-in'))openCurrentPath();});
