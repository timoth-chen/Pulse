let reportingModule, reportingRevision=0, updateReporting;
async function loadReportView(view){
 if(view==='forecast')return loadSavingsForecast();
 if(view==='tools'){renderFinancialTools();return;}
 if(view==='payroll')return loadPayroll();
 const revision=++reportingRevision,profile=signedInUser?.id,owner=selectedOwner;
 if(!profile)return;
 const current=()=>revision===reportingRevision&&profile===signedInUser?.id&&owner===selectedOwner&&activePulseView===view;
 const host=$('reportingWorkspace');
 $('view-'+view).append(host);
 const check=()=>{if(!current())throw Error('The owner view changed. Reopen the report.');};
 try{
  reportingModule||=import('/dashboard-assets/reporting.js').catch(error=>{reportingModule=null;throw error;});
  const {mountReporting}=await reportingModule;
  if(!current())return;
  updateReporting||=mountReporting($('reportingRoot'));
  updateReporting({
   view,scope:[profile,owner],taxDocuments:openTaxDocuments,
   async read(path,params,signal){check();const data=await api(path+'?'+new URLSearchParams({...params,scopeOwner:owner}),{signal});check();return data;},
   async save(body){check();return post('/api/report-views',body);},
   async transaction(id){
    try{
     check();
     const result=await api('/api/transactions/'+encodeURIComponent(id));
     check();
     goView('transactions');
     void openTransactionDetail(result.transaction);
    }catch(error){if(current())$('reportingError').textContent=error.message;}
   },
   entity(kind,name,filters){if(current())void openTransactionEntity(kind==='group'?'category-group':kind,name,null,false,{from:filters.from,to:filters.to,account:filters.account});},
  });
  $('reportingError').textContent='';
 }catch(error){if(current())$('reportingError').textContent=error.message;}
}
function clearReporting(){
 reportingRevision++;
 updateReporting?.(null);
}
