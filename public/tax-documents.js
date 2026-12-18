let taxDocumentsModule,closeTaxDocuments,taxDocumentRevision=0;
function clearTaxDocuments(){
 taxDocumentRevision++;
 closeTaxDocuments?.();
 closeTaxDocuments=null;
}
async function openTaxDocuments(){
 const revision=++taxDocumentRevision,scope=ownerScopeVersion,profile=signedInUser?.id,owner=selectedOwner,view=activePulseView;
 const current=()=>revision===taxDocumentRevision&&scope===ownerScopeVersion&&profile===signedInUser?.id&&view===activePulseView;
 const path='/api/tax-documents';
 const url=(endpoint,fields={})=>endpoint+'?'+new URLSearchParams({...fields,scopeOwner:owner});
 const checked=()=>{if(!current())throw Error('The owner view changed. Reopen Tax documents.');};
 try{
  taxDocumentsModule||=import('/dashboard-assets/tax-documents.js').catch(error=>{taxDocumentsModule=null;throw error;});
  const [{openTaxDocumentReview},me]=await Promise.all([taxDocumentsModule,api('/api/me')]);
  if(!current())return;
  closeTaxDocuments?.();
  closeTaxDocuments=openTaxDocumentReview({
   scope:[profile,owner],owner:activeOwnerName()||signedInUser.name,
   owners:me.householdUsers.filter(user=>!owner||user.name===owner).map(user=>({value:user.name,label:user.name})),
   async read(year,signal){checked();const data=await api(url(path,{year}),{signal});checked();return data;},
   async upload(body){checked();await post(url(path),body);},
   link:item=>url(path+'/'+encodeURIComponent(item.year)+'/'+encodeURIComponent(item.id)),
  });
 }catch(error){if(current())$('reportingError').textContent=error.message;}
}
new MutationObserver(clearTaxDocuments).observe(document.body,{attributes:true,attributeFilter:['data-active-view']});
