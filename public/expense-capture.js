let expenseEntryModule;
async function openExpenseCapture(){
 const version=ownerScopeVersion,scope=selectedOwner;
 const dialog=payrollDialog('Log expense');
 dialog.classList.add('expense-capture-dialog');
 const body=dialog.querySelector('.payroll-dialog-body');
 body.textContent='Loading payment accounts…';
 try{
  expenseEntryModule||=import('/dashboard-assets/expense-entry.js').catch(error=>{
   expenseEntryModule=null;
   throw error;
  });
  const [{items},{categories},{mountExpenseEntry}]=await Promise.all([api('/api/accounts'),api('/api/transaction-options'),expenseEntryModule]);
  if(!dialog.open||version!==ownerScopeVersion)return;
  const accounts=items.filter(a=>!a.archived&&['credit','checking','cash','savings','other'].includes(a.type));
  const person=activeOwnerName()||signedInUser.name;
  const memoryKey='pulse-expense-account:'+person;
  let preferredAccount='';
  try{preferredAccount=localStorage.getItem(memoryKey)||'';}catch{}
  body.replaceChildren();
  const dispose=mountExpenseEntry(body,{
   accounts,categories:categories.filter(c=>c.type==='expense'&&c.name!=='Uncategorized'),
   preferredAccount:accounts.some(account=>account.name===preferredAccount)?preferredAccount:'',
   openTransactionForm:()=>{dialog.close();goView('transactions');openNewTransaction();},
   async save({receipt,...values}){
    const payload={...values,person};
    if(receipt){
     if(receipt.size>5*1024*1024)throw Error('Choose a receipt up to 5 MB.');
     payload.receipt={name:receipt.name,data:await uploadBase64(receipt)};
    }
    if(!dialog.open||version!==ownerScopeVersion)throw Error('Reopen expense entry in the selected owner view.');
    const result=await post('/api/expenses?'+new URLSearchParams({scopeOwner:scope}),payload);
    if(version!==ownerScopeVersion)return;
    try{localStorage.setItem(memoryKey,values.account);}catch{}
    dialog.close();
    const toast=document.createElement('div');
    toast.className='capture-toast';
    toast.setAttribute('role','status');
    toast.textContent='Expense saved · '+money(Math.abs(result.transaction.amount));
    document.body.append(toast);
    setTimeout(()=>toast.remove(),5000);
    const refreshes=[loadDashboard(),loadTransactions()];
    if(!$('view-budgets').classList.contains('hidden'))refreshes.push(loadBudgets());
    await Promise.allSettled(refreshes);
   },
  });
  dialog.addEventListener('close',dispose,{once:true});
 }catch(error){if(dialog.open)body.textContent=error.message;}
}
const quickExpense=document.createElement('button');
quickExpense.id='quickExpense';
quickExpense.className='quick-expense';
quickExpense.innerHTML='<span aria-hidden="true">＋</span><span>Expense</span>';
quickExpense.setAttribute('aria-label','Log an expense');
document.body.append(quickExpense);
quickExpense.onclick=openExpenseCapture;
$('addActivity').onclick=openExpenseCapture;
