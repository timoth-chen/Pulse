let expenseEntryModule,closeExpenseDialog,expenseRevision=0;
function clearExpenseCapture(){
 expenseRevision++;
 closeExpenseDialog?.();
 closeExpenseDialog=null;
}
async function openExpenseCapture(){
 clearExpenseCapture();
 const revision=expenseRevision,version=ownerScopeVersion,scope=selectedOwner,profile=signedInUser?.id;
 const person=activeOwnerName()||signedInUser.name;
 const current=()=>revision===expenseRevision&&version===ownerScopeVersion&&profile===signedInUser?.id;
 const check=()=>{if(!current())throw Error('Reopen expense entry in the selected owner view.');};
 try{
  expenseEntryModule||=import('/dashboard-assets/expense-entry.js').catch(error=>{expenseEntryModule=null;throw error;});
  const {openExpenseDialog}=await expenseEntryModule;
  if(!current())return;
  const memoryKey='pulse-expense-account:'+person;
  closeExpenseDialog=openExpenseDialog({
   async read(signal){
    const [{items},{categories}]=await Promise.all([api('/api/accounts',{signal}),api('/api/transaction-options',{signal})]);
    check();
    const accounts=items.filter(a=>!a.archived&&['credit','checking','cash','savings','other'].includes(a.type));
    let preferredAccount='';
    try{preferredAccount=localStorage.getItem(memoryKey)||'';}catch{}
    return {accounts,categories:categories.filter(c=>c.type==='expense'||c.name==='Uncategorized'),preferredAccount:accounts.some(account=>account.name===preferredAccount)?preferredAccount:''};
   },
   openTransactionForm:()=>{if(current()){goView('transactions');openNewTransaction();}},
   async save({receipt,...values}){
    const payload={...values,person};
    if(receipt){
     if(receipt.size>5*1024*1024)throw Error('Choose a receipt up to 5 MB.');
     payload.receipt={name:receipt.name,data:await uploadBase64(receipt)};
    }
    check();
    const result=await post('/api/expenses?'+new URLSearchParams({scopeOwner:scope}),payload);
    if(!current())return;
    try{localStorage.setItem(memoryKey,values.account);}catch{}
    expenseFeedback('Expense saved · '+money(Math.abs(result.transaction.amount)));
    const refreshes=[loadDashboard(),loadTransactions()];
    if(!$('view-budgets').classList.contains('hidden'))refreshes.push(loadBudgets());
    void Promise.allSettled(refreshes);
   },
  });
 }catch(error){if(current())expenseFeedback(error.message);}
}
function expenseFeedback(message){
 const toast=document.createElement('div');
 toast.className='pulse-dashboard-ui tw:fixed tw:bottom-7 tw:left-1/2 tw:z-200 tw:max-w-[85vw] tw:-translate-x-1/2 tw:rounded-xl tw:border tw:border-line tw:bg-panel tw:px-5 tw:py-3 tw:text-sm tw:text-ink tw:shadow-lg';
 toast.setAttribute('role','status');
 toast.textContent=message;
 document.body.append(toast);
 setTimeout(()=>toast.remove(),5000);
}
const quickExpense=document.createElement('button');
quickExpense.id='quickExpense';
quickExpense.className='quick-expense';
quickExpense.innerHTML='<span aria-hidden="true">＋</span><span>Expense</span>';
quickExpense.setAttribute('aria-label','Log an expense');
document.body.append(quickExpense);
quickExpense.onclick=openExpenseCapture;
$('addActivity').onclick=openExpenseCapture;
