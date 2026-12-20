function loadCategoryManager(initialEdit){
 return withTransactionTool('categories',()=>api('/api/categories'),(module,target,{categories},current)=>{
  transactionCategories=categories;
  if(initialEdit&&!categories.some(category=>category.name===initialEdit))$("transactionMsg").textContent="This category is no longer available.";
  const update=async request=>{
   const {categories}=await request;
   if(current()){
    transactionCategories=categories;
    void loadTransactions();
    void loadDashboard();
   }
   return categories;
  };
  return module.mountCategories(target,categories,{
   save:draft=>update(put('/api/categories',draft)),
   parent:(group,identity)=>update(put('/api/category-groups/color',{group,...identity})),
   moveParent:(from,to)=>update(post('/api/category-groups/move',{from,to,confirm:true})),
   usage:name=>api('/api/categories/usage?name='+encodeURIComponent(name)),
   remove:(name,replacement)=>update(post('/api/categories/delete',{name,replacement,confirm:true})),
  },initialEdit);
 });
}
