function updateTransactionScroll(){
 const state=ledgerWorkspace?.state,remaining=state?.nextOffset<state?.total,capped=state?.rows.length>=state?.limit;
 $('continueTransactionScroll').classList.toggle('hidden',!remaining||!capped||state.appendFailed);
 $('retryTransactionScroll').classList.toggle('hidden',!state?.appendFailed);
 $('transactionScrollStatus').textContent=state?.loading?'Loading transactions…':state?.appendFailed?'Could not load the next batch.':!remaining?(state?.rows.length?'All matching transactions loaded.':''):capped?`${state.rows.length.toLocaleString()} loaded. Continue loading or narrow the dates to keep this view responsive.`:'Scroll to load more';
}
async function loadMoreTransactions(){
 const state=ledgerWorkspace?.state;
 if(!state||state.loading||state.appendFailed||state.nextOffset>=state.total||state.rows.length>=state.limit||$('view-transactions').classList.contains('hidden')||transactionToolTab!=='all'||document.querySelector('.pulse-transaction-cell-editor[data-open], .pulse-choice-popup[data-open]'))return;
 await loadTransactionWorkspace(true);
}
$('continueTransactionScroll').onclick=()=>{if(ledgerWorkspace){ledgerWorkspace.state.limit+=2000;loadMoreTransactions();}};
$('retryTransactionScroll').onclick=()=>{if(ledgerWorkspace){ledgerWorkspace.state.appendFailed=false;loadMoreTransactions();}};
const transactionScrollObserver=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))loadMoreTransactions();},{rootMargin:'600px'});transactionScrollObserver.observe($('transactionScrollSentinel'));
let transactionScrollFrame=0;
function checkTransactionScrollPosition(){transactionScrollFrame=0;const r=$('transactionScrollSentinel').getBoundingClientRect();if(r.top<innerHeight+600&&r.bottom>0)loadMoreTransactions();}
window.addEventListener('scroll',()=>{if(!transactionScrollFrame)transactionScrollFrame=requestAnimationFrame(checkTransactionScrollPosition);},{passive:true});
const updateTransactionScrollStatus=updateTransactionScroll;
updateTransactionScroll=function(){updateTransactionScrollStatus();if(!ledgerWorkspace?.state.loading&&!transactionScrollFrame)transactionScrollFrame=requestAnimationFrame(checkTransactionScrollPosition);};
