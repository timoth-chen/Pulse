let reportingModule, reportingRevision=0, updateReporting;
async function loadReportView(view){
 if(view==='forecast'){renderForecast();return;}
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
function renderForecast(){const start=Number($('forecastStart').value),monthly=Number($('forecastMonthly').value),rate=Number($('forecastRate').value),years=Number($('forecastYears').value);if(![start,monthly,rate,years].every(Number.isFinite)||start<0||monthly<0||rate<0||rate>50){$('forecastChart').textContent='Enter nonnegative amounts and growth between 0 and 50%.';return;}let value=start;const points=[start];for(let m=1;m<=years*12;m++){value=value*(1+rate/1200)+monthly;if(m%12===0)points.push(value);}const max=Math.max(1,...points),path=points.map((v,i)=>`${i?'L':'M'}${20+i/years*760},${220-v/max*190}`).join(' ');$('forecastChart').innerHTML=`<h3>${money(value)} after ${years} years</h3><p class="muted">Contributions ${money(start+monthly*12*years)} · Scenario growth ${money(value-start-monthly*12*years)}. Contributions added at the end of each month.</p><svg class="scenario-chart" viewBox="0 0 800 250" role="img" aria-label="Savings scenario over ${years} years"><path d="${path}" fill="none" stroke="#74b9e9" stroke-width="3"/>${points.map((v,i)=>`<circle cx="${20+i/years*760}" cy="${220-v/max*190}" r="4" fill="#ed7da8"><title>Year ${i}: ${money(v)}</title></circle>`).join('')}</svg>`;}
['forecastStart','forecastMonthly','forecastRate','forecastYears'].forEach(id=>$(id).oninput=renderForecast);
