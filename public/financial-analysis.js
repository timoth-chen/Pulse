let financialAnalysisModule,closeFinancialAnalysis,financialAnalysisRevision=0;
const analysisHosts=new Map();
const loadFinancialAnalysis=()=>financialAnalysisModule||=import('/dashboard-assets/financial-analysis.js').catch(error=>{financialAnalysisModule=null;throw error;});
async function openFinancialAnalysis(){
 const request=++financialAnalysisRevision,profile=signedInUser?.id,owner=selectedOwner,scope=ownerScopeVersion,view=activePulseView;
 const current=()=>request===financialAnalysisRevision&&profile===signedInUser?.id&&scope===ownerScopeVersion&&view===activePulseView;
 const endpoint=value=>'/api/financial-analysis?'+new URLSearchParams({scopeOwner:value});
 try{
  const [{openAnalysisSnapshot},me]=await Promise.all([loadFinancialAnalysis(),api('/api/me')]);
  if(!current())return;
  closeFinancialAnalysis?.();
  closeFinancialAnalysis=openAnalysisSnapshot({
   profile,owner,
   owners:me.householdUsers.map(user=>({value:user.name,label:user.name})),
   async read(value,signal){
    if(!current())throw Error('The profile or owner view changed.');
    const response=await fetch(endpoint(value),{signal,headers:{Accept:'application/json'}});
    const result=await response.json();
    if(!response.ok)throw Error(result.error||'Could not prepare this view.');
    if(!current())throw Error('The profile or owner view changed.');
    return result;
   },
   download:value=>endpoint(value)+'&download=1',
  });
 }catch(error){
  if(current())analysisHosts.get(view)?.querySelector('[role=alert]')?.replaceChildren(error.message);
 }
}
function clearFinancialAnalysis(){
 financialAnalysisRevision++;
 closeFinancialAnalysis?.();
 closeFinancialAnalysis=null;
}
async function renderFinancialAnalysisEntry(){
 const view=activePulseView;
 if(!['tools','settings'].includes(view))return;
 const previous=analysisHosts.get(view);
 if(previous&&!previous.dataset.failed)return;
 previous?.remove();
 const host=document.createElement('div'),root=document.createElement('div'),error=document.createElement('p');
 host.className='pulse-dashboard-ui';
 error.setAttribute('role','alert');
 host.append(root,error);
 analysisHosts.set(view,host);
 if(view==='tools')$('view-tools').prepend(host);
 else $('settingsAnalysisHost').append(host);
 try{
  const {mountAnalysisEntry}=await loadFinancialAnalysis();
  mountAnalysisEntry(root,view==='settings',openFinancialAnalysis);
 }catch(failure){error.textContent=failure.message;host.dataset.failed='true';}
}
new MutationObserver(()=>{
 clearFinancialAnalysis();
 void renderFinancialAnalysisEntry();
}).observe(document.body,{attributes:true,attributeFilter:['data-active-view']});
