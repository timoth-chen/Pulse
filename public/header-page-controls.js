// Move the existing controls, preserving their state and event handlers.
const pageHeaderLeft=document.createElement('div');pageHeaderLeft.className='header-page-local';
const pageHeaderRight=document.createElement('div');pageHeaderRight.className='header-page-tools hidden';
compactHeaderContext.append(pageHeaderLeft);compactTopbar.insertBefore(pageHeaderRight,$('ownerSwitcher'));
const pageHeaderEntries=[];
function headerControl(view,selector,side='left'){
 const node=document.querySelector(selector);if(!node)return;
 const home=document.createComment('Page control home');node.before(home);
 pageHeaderEntries.push({view,node,home,target:side==='left'?pageHeaderLeft:pageHeaderRight});
}
headerControl('budgets','#budgetMonthSlot');
headerControl('budgets','#budgetActions','right');
headerControl('payroll','.payroll-toolbar>.toolbar-actions:first-child');
headerControl('investments','.investment-toolbar','right');
headerControl('accounts','#downloadAccounts','right');
headerControl('tools','.financial-tool-nav');
headerControl('payoff','#loanHeaderActions','right');
function updatePageHeaderControls(){
 const signed=document.body.classList.contains('signed-in');
 for(const entry of pageHeaderEntries){
  const active=signed&&$('view-'+entry.view)&&!$('view-'+entry.view).classList.contains('hidden');
  if(active){if(entry.node.parentNode!==entry.target)entry.target.append(entry.node);}
  else if(entry.node.parentNode===entry.target){entry.node.querySelectorAll('details[open]').forEach(d=>d.open=false);if(entry.node.matches('details'))entry.node.open=false;entry.home.after(entry.node);}
 }
 pageHeaderLeft.classList.toggle('hidden',!pageHeaderLeft.children.length);
 pageHeaderRight.classList.toggle('hidden',!pageHeaderRight.children.length);
}
const pageHeaderObserver=new MutationObserver(updatePageHeaderControls);
for(const view of document.querySelectorAll('[id^="view-"]'))pageHeaderObserver.observe(view,{attributes:true,attributeFilter:['class']});
pageHeaderObserver.observe(document.body,{attributes:true,attributeFilter:['class']});
updatePageHeaderControls();

// At app-sized widths, secondary actions live in one menu instead of wrapping the header.
const headerActionsMenu=document.createElement('details');headerActionsMenu.className='header-actions-menu hidden';headerActionsMenu.innerHTML='<summary aria-label="Page actions" title="Page actions"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></svg></summary><div class="header-actions-content"></div>';compactTopbar.insertBefore(headerActionsMenu,$('ownerSwitcher'));
function updateHeaderActionsLayout(){
 if(pageHeaderRight.parentNode!==compactTopbar)compactTopbar.insertBefore(pageHeaderRight,headerActionsMenu);
 headerActionsMenu.classList.add('hidden');
 if(!pageHeaderRight.children.length){headerActionsMenu.open=false;return;}
 compactTopbar.classList.add('measuring-page-actions');
 const compact=compactTopbar.scrollWidth>compactTopbar.clientWidth+1;
 compactTopbar.classList.remove('measuring-page-actions');
 if(compact||window.matchMedia('(max-width: 1200px)').matches){
  headerActionsMenu.classList.remove('hidden');
  headerActionsMenu.querySelector('.header-actions-content').append(pageHeaderRight);
 }else headerActionsMenu.open=false;
}
const updatePageHeaderBeforeOverflow=updatePageHeaderControls;updatePageHeaderControls=function(){updatePageHeaderBeforeOverflow();updateHeaderActionsLayout();};
window.addEventListener('resize',updateHeaderActionsLayout);new MutationObserver(updateHeaderActionsLayout).observe(pageHeaderRight,{childList:true});document.addEventListener('pointerdown',e=>{if(headerActionsMenu.open&&!headerActionsMenu.contains(e.target))headerActionsMenu.open=false;});document.addEventListener('keydown',e=>{if(e.key==='Escape')headerActionsMenu.open=false;});updateHeaderActionsLayout();

const calendarOverviewShortcut=document.createElement('button');
calendarOverviewShortcut.id='calendarOverviewShortcut';
calendarOverviewShortcut.textContent='Dashboard';
calendarOverviewShortcut.onclick=()=>goView('dashboard');
$('view-calendar').prepend(calendarOverviewShortcut);
headerControl('calendar','#cashCalendarNavigation');
headerControl('calendar','#calendarOverviewShortcut','right');
headerControl('calendar','#addCalendarTransfer','right');
headerControl('calendar','#exportCashCalendar','right');
updatePageHeaderControls();
