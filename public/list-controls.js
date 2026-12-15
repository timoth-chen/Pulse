// Shared chrome: preserve the existing handlers while moving controls into their header homes.

const accountHeaderTools=document.createElement('div');accountHeaderTools.id='accountHeaderTools';accountHeaderTools.className='transaction-header-tools hidden';$('accountsFilterPanel').querySelector('.filter-fields').prepend($('accountsSearch').closest('.search-field'));ownerSwitcher.after(accountHeaderTools);accountHeaderTools.append($('accountsSort'),$('accountsFilterPanel'),$('newAccountBtn'));
$('newAccountBtn').querySelector('svg')?.remove();
$('newAccountBtn').innerHTML='<span aria-hidden="true">+</span><span class="account-add-label">Add account</span>';
$('newAccountBtn').setAttribute('aria-label','Add account');
for(const option of $('accountsSort').options)option.textContent=option.textContent.replace(' ↓',' (high to low)').replace(' ↑',' (low to high)');
const previousHeaderUpdate=updateTransactionHeader;updateTransactionHeader=function(){previousHeaderUpdate();const active=document.body.classList.contains('signed-in')&&!$('view-accounts').classList.contains('hidden');accountHeaderTools.classList.toggle('hidden',!active);if(!active)$('accountsFilterPanel').open=false;};
new MutationObserver(updateTransactionHeader).observe($('view-accounts'),{attributes:true,attributeFilter:['class']});new MutationObserver(updateTransactionHeader).observe($('view-account-detail'),{attributes:true,attributeFilter:['class']});updateTransactionHeader();
function positionAccountHeaderFilters(){const details=$('accountsFilterPanel');if(!details.open)return;const panel=details.querySelector('.filter-fields'),r=details.querySelector('summary').getBoundingClientRect(),top=document.querySelector('header').getBoundingClientRect().bottom+8,width=Math.min(350,innerWidth-24);Object.assign(panel.style,{position:'fixed',top:top+'px',left:Math.max(12,Math.min(r.right-width,innerWidth-width-12))+'px',right:'auto',width:width+'px',maxHeight:Math.max(180,innerHeight-top-16)+'px',overflowY:'auto',marginTop:'0'});}
$('accountsFilterPanel').addEventListener('toggle',positionAccountHeaderFilters);$('accountsFilterPanel').querySelector('summary').addEventListener('click',()=>requestAnimationFrame(positionAccountHeaderFilters));window.addEventListener('resize',positionAccountHeaderFilters);
const listControls=transactionToolbar;listControls.id='transactionListControls';listControls.classList.add('sticky-list-controls');listControls.querySelector('.toolbar-actions').classList.add('hidden');const controlLabel=document.createElement('strong');controlLabel.className='list-controls-title';controlLabel.textContent='Transactions';listControls.prepend(controlLabel);const listActions=document.createElement('div');listActions.className='list-controls-actions';const columnsHost=document.createElement('div');columnsHost.id='transactionColumns';columnsHost.className='pulse-dashboard-ui';listControls.append(listActions);listActions.append(transactionReviewButton,$('txSort'),columnsHost);listControls.append($('transactionBulk'));
const headerHeightObserver=new ResizeObserver(()=>{document.documentElement.style.setProperty('--app-header-height',Math.ceil(document.querySelector('header').getBoundingClientRect().height)+'px');$('searchBox').placeholder=innerWidth<=700?'Search…':'Search transactions';$('accountsSearch').placeholder=innerWidth<=700?'Search…':'Search accounts';});headerHeightObserver.observe(document.querySelector('header'));
new MutationObserver(updateTransactionHeader).observe(document.body,{attributes:true,attributeFilter:['class']});

const transactionSummary=document.querySelector('.transaction-statistics');
listControls.before(transactionSummary);
transactionSummary.open=true;
transactionSummary.querySelector('summary').textContent='Transaction summary';
