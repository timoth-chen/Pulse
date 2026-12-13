function loadCategoryManager(){
 return withTransactionTool('categories',()=>api('/api/categories'),(module,target,{categories},current)=>{
  transactionCategories=categories;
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
   usage:name=>api('/api/categories/usage?name='+encodeURIComponent(name)),
   remove:(name,replacement)=>update(post('/api/categories/delete',{name,replacement,confirm:true})),
  });
 });
}
async function confirmCategoryDeletion(name,after=loadCategoryManager,errorTarget=null){try{const usage=await api('/api/categories/usage?name='+encodeURIComponent(name)),source=transactionCategories.find(c=>c.name===name),used=Object.values(usage).some(Boolean),dialog=document.createElement('dialog');dialog.className='category-delete-dialog';dialog.innerHTML=`<form><h3>Delete ${esc(name)}?</h3><p>${usage.transactions} transactions · ${usage.budgets} budgets · ${usage.recurring} recurring payments · ${usage.rules} rules · ${usage.linkedHistory||0} linked history records use this subcategory.</p><p>${used?'Choose another subcategory for these records before deleting. Amounts, accounts and original statements stay unchanged.':'This subcategory is unused. You can choose where future imports with this name should go.'}</p><label>Move records to<select name="replacement" ${used?'required':''}><option value="">${used?'Choose a replacement':'Use the default category'}</option>${transactionCategories.filter(c=>c.name!==name&&c.type===source.type).map(c=>`<option value="${esc(c.name)}">${esc(c.group)} / ${esc(c.name)}</option>`).join('')}</select></label><p role="status"></p><div class="dialog-actions"><button type="button" class="ghost">Cancel</button><button class="danger">Delete subcategory</button></div></form>`;document.body.append(dialog);dialog.querySelector('[type=button]').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();dialog.querySelector('form').onsubmit=async e=>{e.preventDefault();try{await post('/api/categories/delete',{name,replacement:new FormData(e.target).get('replacement'),confirm:true});dialog.close();await after();loadTransactions();loadDashboard();}catch(error){dialog.querySelector('[role=status]').textContent=error.message;}};dialog.showModal();}catch(e){const target=errorTarget||$('categoryMsg');if(target)target.textContent=e.message;}}
