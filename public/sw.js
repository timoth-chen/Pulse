const CACHE='household-finance-v242';
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(['/','/styles.css','/pulse-design.css','/assets/ledger-contours.svg','/app.js','/profile-arrival.js','/router.js','/owner-scope.js','/accounts.js','/account-detail.js','/vehicle-value.js','/payoff.js','/transactions.js','/transaction-tools.js','/reports.js','/sankey-model.js','/report-sankey-model.js','/financial-tools-model.js','/financial-tools.js','/payroll.js','/upload-center.js','/import-flow-model.js','/import-wizard.js','/expense-capture.js','/forecast-shell.js','/tools-navigation.js','/transaction-rule-dialog.js','/cash-flow.js','/transaction-inline.js','/transaction-search.js','/category-search-model.js','/transaction-pickers.js','/transaction-insight.js','/insight-chart-model.js','/transaction-scroll.js','/transaction-filters.js','/transaction-cleanup.js','/application-shell.js','/form-fields.js','/tax-documents.js','/cash-calendar.js','/header-page-controls.js','/transaction-header.js','/list-controls.js','/category-editor.js','/planning.js','/budget-progress-model.js','/budget-expense-sections.js','/budget-workspace.js','/investment-total-model.js','/investment-chart-model.js','/investment-allocation-model.js','/investment-visualization.js','/investments.js','/investment-history.js','/other-investments.js','/ibkr-flex.js','/financial-analysis.js','/bills-shell.js','/cushion.js','/transaction-extras.js','/chatgpt-import-review.js','/import-inline.js','/transaction-import-ui.js','/import-owner.js','/transaction-presentation.js','/money-movements.js','/navigation.js','/layout-model.js','/personal-layout.js','/dashboard-shell.js','/dashboard-assets/dashboard.js','/dashboard-assets/shell.js','/dashboard-assets/dashboard.css','/dashboard-assets/forecast.js','/dashboard-assets/bills.js','/dashboard-assets/transaction-summary.js','/dashboard-assets/transaction-ledger.js','/dashboard-assets/expense-entry.js','/dashboard-assets/import-review.js','/sign-in.js','/balance-import.js','/manifest.webmanifest','/assets/pulse-logo-light.svg','/assets/pulse-logo-dark.svg','/assets/pulse-icon.svg'])));self.skipWaiting();});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('household-finance-')&&k!==CACHE).map(k=>caches.delete(k))))));
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/'))return;
 event.respondWith((async()=>{
  try{
   const response=await fetch(request);
   if(response.ok&&url.pathname.startsWith('/dashboard-assets/')){
    const cache=await caches.open(CACHE);
    await cache.put(request,response.clone());
   }
   return response;
  }catch{
   return await caches.match(request,{ignoreSearch:true})||(request.mode==='navigate'?await caches.match('/'):Response.error());
  }
 })());
});
