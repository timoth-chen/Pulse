let savingsModule,updateSavings,updateCushion,savingsVersion=0;
function resetPlanningEditors(){
 savingsVersion++;
 updateSavings?.(null);
 updateCushion?.(null);
}
async function loadPlanningGoals(){
 const revision=++savingsVersion,profile=signedInUser?.id,owner=selectedOwner;
 if(!profile)return;
 const current=()=>revision===savingsVersion&&profile===signedInUser?.id&&owner===selectedOwner&&activePulseView==='goals';
 const checked=()=>{if(!current())throw Error('The owner view changed. Reopen Savings.');};
 const url=path=>path+'?'+new URLSearchParams({scopeOwner:owner});
 try{
  savingsModule||=import('/dashboard-assets/savings.js').catch(error=>{savingsModule=null;throw error;});
  const {mountSavings,loadCushion}=await savingsModule;
  if(!current())return;
  updateSavings||=mountSavings($('savingsWorkspace'));
  updateSavings({
   profile,owner,defaultOwner:owner==='__joint__'?'Household / Joint':activeOwnerName()||signedInUser.name,
   owners:scopeOwners.filter(row=>row.value&&row.value!=='__unassigned__').map(row=>({value:row.value==='__joint__'?'Household / Joint':row.value,label:row.label})),
   async read(signal){
    checked();
    const [goals,events,accounts,categories]=await Promise.all([api(url('/api/buckets'),{signal}),api(url('/api/goal-events'),{signal}),api(url('/api/accounts'),{signal}),api('/api/categories',{signal})]);
    checked();
    return {goals:goals.items,events:events.events,accounts:accounts.items,categories:categories.categories.filter(category=>category.type!=='income'&&category.type!=='transfer')};
   },
   async save(mode,id,body){
    checked();
    const path='/api/buckets'+(id?'/'+encodeURIComponent(id):'');
    if(mode==='remove')await del(url(path));
    else if(mode==='spend')await post(url(path+'/spend'),body);
    else if(mode==='move')await post(url(path+'/contribute'),body);
    else if(id)await put(url(path),body);
    else await post(url(path),body);
    document.dispatchEvent(new Event('pulse:financial-records-changed'));
    if(current())void loadDashboard();
   },
   async transaction(id){
    try{checked();const data=await api(url('/api/transactions/'+encodeURIComponent(id)));checked();goView('transactions');void openTransactionDetail(data.transaction);}
    catch(error){if(current())$('savingsStatus').textContent=error.message;}
   },
  });
  const {mountCushion}=await loadCushion();
  if(!current())return;
  updateCushion||=mountCushion($('cushionWorkspace'));
  const at=path=>path+'?'+new URLSearchParams({scopeOwner:owner,date:localToday()});
  updateCushion({
   scope:[profile,owner],
   async read(signal){
    checked();
    const [cushion,payroll,catalog]=await Promise.all([api(at('/api/cushion'),{signal}),api(at('/api/payroll'),{signal}),api('/api/categories',{signal})]);
    checked();
    return {...cushion,employers:payroll.employers,analysis:{...cushion.analysis,categories:cushion.analysis.categories.map(row=>({...row,identity:catalog.categories.find(category=>category.name===row.name)}))}};
   },
   async save(body){checked();await put(at('/api/cushion'),body);},
   async check(){checked();return post(at('/api/cushion/savings-check'),{date:localToday()});},
   async track(){checked();const result=await post(at('/api/cushion/goal'),{date:localToday()});return result.goal;},
   refreshGoals(){
    document.dispatchEvent(new Event('pulse:financial-records-changed'));
    if(current())void loadDashboard();
   },
  });
  $('savingsStatus').textContent='';
 }catch(error){if(current())$('savingsStatus').textContent=error.message;}
}
let savingsForecastModule,updateSavingsForecast;
async function loadSavingsForecast(){
 const version=ownerScopeVersion,profile=signedInUser?.id,owner=selectedOwner;
 const active=()=>activePulseView==='forecast'||(activePulseView==='tools'&&toolsLifecycle?.selected==='forecast');
 const current=()=>version===ownerScopeVersion&&profile===signedInUser?.id&&owner===selectedOwner&&active();
 const checked=()=>{if(!current())throw Error('The owner view changed. Reopen the scenario.');};
 const url=path=>path+'?'+new URLSearchParams({scopeOwner:owner});
 try{
  savingsForecastModule||=import('/dashboard-assets/savings-forecast.js').catch(error=>{savingsForecastModule=null;throw error;});
  const {mountSavingsForecast}=await savingsForecastModule;
  if(!current())return;
  updateSavingsForecast||=mountSavingsForecast($('savingsForecastRoot'));
  updateSavingsForecast({
   scope:[profile,owner],
   async read(signal){
    checked();
    const [accounts,scenarios]=await Promise.all([api(url('/api/accounts'),{signal}),api(url('/api/scenarios'),{signal})]);
    checked();
    return {accounts:accounts.items,scenarios:scenarios.items};
   },
   async save(id,body){
    checked();
    const input={...body,person:activeOwnerName()};
    return id?put(url('/api/scenarios/'+encodeURIComponent(id)),input):post(url('/api/scenarios'),input);
   },
   async remove(id){
    checked();
    await del(url('/api/scenarios/'+encodeURIComponent(id)));
   },
  });
  $('savingsForecastStatus').textContent='';
 }catch(error){if(current())$('savingsForecastStatus').textContent=error.message;}
}
