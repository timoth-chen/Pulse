let payrollSchedule=null,payrollInsightModule,updatePayrollInsights;
function renderPayrollInsights(revision){
 const render=data=>{if(revision===payrollRevision)updatePayrollInsights(data);};
 if(updatePayrollInsights){render({schedules:payrollSchedule?.schedules||[],statements:payrollRecords});return;}
 payrollInsightModule||=import('/dashboard-assets/payroll.js').then(({mountPayrollInsights})=>updatePayrollInsights=mountPayrollInsights($('payrollInsights'),$('payrollChart'))).catch(()=>{payrollInsightModule=undefined;});
 void payrollInsightModule.then(()=>{if(updatePayrollInsights)render({schedules:payrollSchedule?.schedules||[],statements:payrollRecords});});
}
let payrollRecords=[],payrollRevision=0,payrollSelected='',payrollOwnerKey=null;
const payFields={gross:'Gross earnings',net:'Net pay',deductionsTotal:'Total deductions',reimbursements:'Non-taxable reimbursements',tax:'Income tax (combined)',federalTax:'Federal income tax',provincialTax:'Provincial income tax',cpp:'CPP',cpp2:'CPP2',ei:'Employment insurance',pension:'Employee pension',ressop:'RESSOP savings contribution',rrsp:'Employee RRSP',benefits:'Employee benefits deduction',union:'Union dues',lottery:'Payday lottery',other:'Other deductions',employerPension:'Employer pension / RRSP',employerBenefits:'Total employer-paid benefits',pensionableEarnings:'Pensionable earnings'};
let payrollLists,updatePayrollOverview,closeManualPayroll;
async function loadPayroll(){
 const revision=++payrollRevision,scope=ownerScopeVersion,profile=signedInUser?.id;
 const key=JSON.stringify([profile,selectedOwner]);
 const current=()=>revision===payrollRevision&&scope===ownerScopeVersion&&profile===signedInUser?.id;
 if(payrollOwnerKey!==key){
  payrollOwnerKey=key;
  updatePayrollInsights?.();
  payrollLists?.();
  payrollRecords=[];payrollSchedule=null;payrollSelected='';
  updatePayrollOverview?.();
  $('payrollEmployer').value='';
 }
 try{
  const employer=$('payrollEmployer').value;
  const [data,schedule,{loadStatementLists,loadPayrollOverview}]=await Promise.all([
   api('/api/payroll?'+new URLSearchParams({year:$('payrollYear').value,employer})),
   api('/api/payroll/schedule?date='+localToday()+'&employer='+encodeURIComponent(employer)),
   import('/dashboard-assets/payroll.js'),
  ]);
  if(!current())return;
  payrollRecords=data.records;
  payrollSchedule=schedule;
  $('payrollYear').innerHTML=[...new Set([data.year,...data.years])].sort().reverse().map(year=>`<option ${year===data.year?'selected':''}>${esc(year)}</option>`).join('');
  $('payrollEmployer').innerHTML='<option value="">All employers</option>'+data.employers.map(name=>`<option ${name===employer?'selected':''}>${esc(name)}</option>`).join('');
  if(!payrollRecords.some(record=>record.id===payrollSelected))payrollSelected=payrollRecords[0]?.id||'';
  const {mountPayrollOverview}=await loadPayrollOverview();
  if(!current())return;
  updatePayrollOverview||=mountPayrollOverview($('payrollOverview'));
  const overview=()=>renderPayrollOverview(data,current);
  overview();
  renderPayrollInsights(revision);
  const [drafts,{mountPayrollLists}]=await Promise.all([api('/api/payroll/imports'),loadStatementLists()]);
  if(!current())return;
  payrollLists||=mountPayrollLists($('payrollHistory'),$('payrollDrafts'));
  payrollLists({
   scope:key,statements:data.records,drafts:drafts.items,
   select(id){
    if(!current())return;
    payrollSelected=id;
    overview();
   },
   async review(id){
    if(!current())return;
    const {stage}=await api('/api/payroll/imports/'+encodeURIComponent(id));
    if(current())await openPayrollReview(stage);
   },
   async discard(id){
    if(!current())return;
    await del('/api/payroll/imports/'+encodeURIComponent(id));
    if(current())await loadPayroll();
   },
  });
 }catch(error){if(current())$('payrollMessage').textContent=error.message;}
}
function renderPayrollOverview(data,current){
 updatePayrollOverview({
  records:payrollRecords,selected:payrollSelected,summary:data.summary,contributions:data.contributions||[],
  schedules:payrollSchedule?.schedules||[],fields:payFields,
  select(id){if(current()){payrollSelected=id;renderPayrollOverview(data,current);}},
  edit:record=>{if(current())void openPayrollReview({record,editing:true});},
  match:record=>{if(current())void openPayrollMatches(record);},
  source(record){
   if(!current()||!record.source)return;
   const scope=new URLSearchParams({scopeOwner:selectedOwner});
   const page=record.source.page?'#page='+encodeURIComponent(record.source.page):'';
   return {...record.source,url:'/api/payroll/'+encodeURIComponent(record.id)+'/source?'+scope+page};
  },
  cpp(record){if(current())useStatementInCpp(record);},
  async remove(record){
   if(!current())throw Error('The owner view changed. Reopen this statement.');
   await del('/api/payroll/'+encodeURIComponent(record.id)+'?'+new URLSearchParams({scopeOwner:selectedOwner}));
   if(current())void loadPayroll();
  },
 });
}
function useStatementInCpp(record){
 if(!record.payDate.startsWith('2026')){$('payrollMessage').textContent='The CPP calculator currently supports 2026 statements.';return;}
 goView('tools');
 document.querySelector('[data-financial-tool=cpp]').click();
 const form=$('cppToolForm').elements;
 form.gross.value=record.current.gross;
 for(const [input,key] of [['cpp','cpp'],['cpp2','cpp2'],['ei','ei'],['earnings','pensionableEarnings']])form[input].value=record.ytd[key]??'';
 if([12,26,52].includes(record.frequency))form.frequency.value=record.frequency;
 form.nextDate.value='';
 updateFinancialTools();
 $('toolsOwnerNote').textContent='Pay-stub figures copied. Enter the next pay date, confirm regular gross and frequency, and fill any missing pensionable earnings.';
}
function payrollDialog(title){const d=document.createElement('dialog');d.className='payroll-dialog';d.innerHTML=`<div class="payroll-modal-heading"><h2>${esc(title)}</h2><button class="icon-button" aria-label="Close payroll dialog">×</button></div><div class="payroll-dialog-body"></div>`;document.body.append(d);d.querySelector('button').onclick=()=>d.close();d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();return d;}
let closePayrollStatement,payrollStatementRequest=0;
async function openPayrollReview(stage){
 const request=++payrollStatementRequest,scope=ownerScopeVersion,profile=signedInUser?.id,view=activePulseView;
 const current=()=>request===payrollStatementRequest&&scope===ownerScopeVersion&&profile===signedInUser?.id&&view===activePulseView;
 const editing=stage.editing===true,record=editing?stage.record:stage.draft,source=editing?record.source:stage.source;
 const endpoint=editing?'/api/payroll/'+encodeURIComponent(record.id):'/api/payroll/imports/'+encodeURIComponent(stage.id);
 const owner=record.person||activeOwnerName()||signedInUser.name;
 const sourceUrl=endpoint+'/source'+(editing?'?scopeOwner='+encodeURIComponent(selectedOwner):'')+
  (source?.page?'#page='+encodeURIComponent(source.page):'');
 try{
  const {loadStatementEditor}=await import('/dashboard-assets/payroll.js');
  const {openPayrollStatementEditor}=await loadStatementEditor();
  if(!current())return;
  closePayrollStatement?.();
  closePayrollStatement=openPayrollStatementEditor({
   record,editing,owner,fields:payFields,extractionError:stage.extractionError,
   owners:scopeOwners.filter(o=>o.value&&!o.value.startsWith('__')),
   source:source?{...source,url:sourceUrl}:undefined,
   async save(body){
    if(!current())throw Error('The owner view changed. Reopen the statement.');
    const saved=await (editing?put(endpoint,body):post(endpoint+'/commit',body));
    document.dispatchEvent(new CustomEvent('pulse-payroll-saved',{detail:{id:saved.record.id}}));
    if(!current())return;
    payrollSelected=saved.record.id;
    const year=saved.record.payDate.slice(0,4);
    if(!Array.from($('payrollYear').options).some(o=>o.value===year))$('payrollYear').add(new Option(year,year));
    $('payrollYear').value=year;
    $('payrollEmployer').value='';
    $('payrollMessage').textContent='Pay statement saved. No bank transaction was added.';
    if(selectedOwner&&selectedOwner!==saved.record.person)void setOwnerScope(saved.record.person);
    else void loadPayroll();
   },
  });
 }catch(error){
  if(current())$(view==='import'?'uploadCenterMessage':'payrollMessage').textContent=error.message;
 }
}
let activePayrollMatch;
function clearPayrollMatch(){
 activePayrollMatch?.();activePayrollMatch=null;
 payrollStatementRequest++;
 closePayrollStatement?.();closePayrollStatement=null;
 closeManualPayroll?.();closeManualPayroll=null;
 updatePayrollOverview?.();
}
async function openPayrollMatches(record){
 const version=ownerScopeVersion,view=activePulseView;
 const current=()=>version===ownerScopeVersion&&view===activePulseView;
 const url='/api/payroll/'+encodeURIComponent(record.id);
 const scope='?scopeOwner='+encodeURIComponent(selectedOwner);
 try{
   const {loadDepositMatch}=await import('/dashboard-assets/payroll.js');
   const {mountPayrollDepositMatch}=await loadDepositMatch();
   if(!current())return;
   activePayrollMatch?.();
   activePayrollMatch=mountPayrollDepositMatch({
    payDate:record.payDate,net:record.current.net,linked:record.transactionId,
    async load(){return (await api(url+'/matches'+scope)).matches;},
    async save(transactionId){
      if(!current())throw Error('The owner view changed. Reopen the statement.');
      await put(url+'/link'+scope,{transactionId});
      document.dispatchEvent(new Event('pulse:financial-records-changed'));
      if(current())await loadPayroll();
    },
   });
 }catch(error){if(current())$('payrollMessage').textContent=error.message;}
}
$('payrollYear').onchange=$('payrollEmployer').onchange=loadPayroll;$('uploadPayroll').onclick=()=>$('payrollFile').click();$('payrollFile').onchange=async event=>{const file=event.target.files[0];if(!file)return;if(file.size>8*1024*1024){$('payrollMessage').textContent='Choose a PDF, PNG or JPEG up to 8 MB.';event.target.value='';return;}const button=$('uploadPayroll');button.disabled=true;$('payrollMessage').textContent='Reading locally… first use on this Mac can take 1–2 minutes to prepare the reader.';try{const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);});const result=await post('/api/payroll/imports',{data,name:file.name});$('payrollMessage').textContent='Review the extracted figures before saving.';openPayrollReview(result.stage);}catch(error){$('payrollMessage').textContent=error.message;}finally{button.disabled=false;event.target.value='';}};
$('manualPayroll').onclick=async()=>{
 const scope=ownerScopeVersion,profile=signedInUser?.id,view=activePulseView;
 const owner=view==='import'&&uploadSelection().kind==='payroll'?uploadSelection().owner:activeOwnerName()||signedInUser.name;
 const current=()=>scope===ownerScopeVersion&&profile===signedInUser?.id&&view===activePulseView;
 try{
  const {loadManualPayroll}=await import('/dashboard-assets/payroll.js');
  const {openManualPayroll}=await loadManualPayroll();
  if(!current())return;
  closeManualPayroll?.();
  closeManualPayroll=openManualPayroll({
   async prepare(text){
    if(!current())throw Error('The owner view changed. Reopen the statement.');
    const result=await post('/api/payroll/imports',{text,manual:true,owner});
    return ()=>{if(current())void openPayrollReview(result.stage);};
   },
  });
 }catch(error){if(current())$('payrollMessage').textContent=error.message;}
};
