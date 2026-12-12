function loadSharedSpending(){
 const read=()=>api('/api/reimbursements');
 return withTransactionTool('shared',()=>Promise.all([read(),api('/api/categories')]),(module,target,[{claims},{categories}],current)=>{
  const route=id=>'/api/reimbursements/'+encodeURIComponent(id);
  const safe=async action=>{
   if(!current())throw Error('The owner view changed. Open Money owed again.');
   return action();
  };
  return module.mountMoneyOwed(target,{
   claims,user:signedInUser?.name||'',people:scopeOwners.filter(({value})=>value&&!value.startsWith('__')),
   categories:categories.filter(item=>item.type==='expense'),
   actions:{
    refresh:async()=>(await read()).claims,
    record:expense=>safe(()=>post('/api/reimbursements/outside-expense',expense)),
    adjust:(id,adjustment)=>safe(()=>post(route(id)+'/adjustments',adjustment)),
    proposeOffset:(id,proposal)=>safe(()=>post(route(id)+'/offsets',proposal)),
    decideOffset:(id,offset,decision)=>safe(()=>post(route(id)+'/offsets/'+encodeURIComponent(offset),{decision})),
    incoming:async creditor=>{
     const {transactions}=await api('/api/transactions?limit=2000&sort=date-desc');
     return transactions.filter(row=>row.amount>0&&!row.pending&&!row.scopePartial&&(!row.splits?.length||row.repaymentOriginal)&&
      (!row.accountOwners?.length||row.accountOwners.includes(creditor)))
      .map(row=>({value:row.id,label:[row.displayName||row.merchant,row.date,money(row.amount),row.account].join(' · ')}));
    },
    settle:(id,payment)=>safe(()=>post(route(id)+'/settle',payment)),
    unlink:(id,allocation)=>safe(()=>del(route(id)+'/settlements/'+encodeURIComponent(allocation))),
    remove:id=>safe(()=>del(route(id))),
   }
  });
 });
}
function loadMovementTransfers(){
 const transfers=async()=>(await api('/api/transfers')).items.filter(item=>item.kind==='account');
 return withTransactionTool('transfers',()=>Promise.all([api('/api/accounts'),transfers()]),(module,target,[{items:accounts},items],current)=>{
  const change=async request=>{
   if(!current())throw Error('The owner view changed. Open Account transfers again.');
   await request();
   if(!current())return [];
   await refreshAccounts();
   void loadDashboard();
   return transfers();
  };
  const scope='?scopeOwner='+encodeURIComponent(selectedOwner);
  return module.mountTransfers(target,{
   accounts:accounts.filter(account=>!account.archived).map(account=>({value:account.id,label:account.name})),items,
   save:draft=>change(()=>post('/api/transfers'+scope,{kind:'account',...draft})),
   remove:id=>change(()=>del('/api/transfers/'+encodeURIComponent(id)+scope)),
  });
 });
}
