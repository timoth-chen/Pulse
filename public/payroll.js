let payrollSchedule=null,payrollInsightModule,updatePayrollInsights;
function renderPayrollInsights(revision){
 const render=data=>{if(revision===payrollRevision)updatePayrollInsights(data);};
 if(updatePayrollInsights){render({schedules:payrollSchedule?.schedules||[],statements:payrollRecords});return;}
 payrollInsightModule||=import('/dashboard-assets/payroll.js').then(({mountPayrollInsights})=>updatePayrollInsights=mountPayrollInsights($('payrollInsights'),$('payrollChart'))).catch(()=>{payrollInsightModule=undefined;});
 void payrollInsightModule.then(()=>{if(updatePayrollInsights)render({schedules:payrollSchedule?.schedules||[],statements:payrollRecords});});
}
let payrollRecords=[],payrollRevision=0,payrollSelected='',payrollOwnerKey=null;
const payFields={gross:'Gross earnings',net:'Net pay',deductionsTotal:'Total deductions',reimbursements:'Non-taxable reimbursements',tax:'Income tax (combined)',federalTax:'Federal income tax',provincialTax:'Provincial income tax',cpp:'CPP',cpp2:'CPP2',ei:'Employment insurance',pension:'Employee pension',rrsp:'Employee RRSP',benefits:'Employee benefits deduction',union:'Union dues',lottery:'Payday lottery',other:'Other deductions',employerPension:'Employer pension / RRSP',employerBenefits:'Total employer-paid benefits',pensionableEarnings:'Pensionable earnings'};
const payMoney=v=>v===null||v===undefined?'—':money(v);
async function loadPayroll(){
 const revision=++payrollRevision,scope=ownerScopeVersion,profile=signedInUser?.id;
 const key=JSON.stringify([profile,selectedOwner]);
 const current=()=>revision===payrollRevision&&scope===ownerScopeVersion&&profile===signedInUser?.id;
 if(payrollOwnerKey!==key){
  payrollOwnerKey=key;
  updatePayrollInsights?.();
  payrollLists?.();
  payrollRecords=[];payrollSchedule=null;payrollSelected='';
  $('payrollOverview').replaceChildren();
  $('payrollEmployer').value='';
 }
 try{
  const employer=$('payrollEmployer').value;
  const [data,schedule,{loadStatementLists}]=await Promise.all([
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
  renderPayrollOverview(data.summary);
  renderPayrollInsights(revision);
  const [drafts,{mountPayrollLists}]=await Promise.all([api('/api/payroll/imports'),loadStatementLists()]);
  if(!current())return;
  payrollLists||=mountPayrollLists($('payrollHistory'),$('payrollDrafts'));
  payrollLists({
   scope:key,statements:data.records,drafts:drafts.items,
   select(id){
    if(!current())return;
    payrollSelected=id;
    renderPayrollOverview(data.summary);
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
function renderPayrollOverview(summary){if(!payrollRecords.length){$('payrollOverview').innerHTML='<section class="payroll-empty card"><h3>Understand every payday.</h3><p>See what you earned, where deductions went, and what reached your account.</p><div class="payroll-steps"><span>1 · Upload PDF or photo</span><span>2 · Check extracted figures</span><span>3 · Understand your pay</span></div><p class="muted">PDF text is read directly. Scans/photos use local OCR. AI is not required. Start with your latest statement, including year-to-date totals.</p></section>';return;}
 const r=payrollRecords.find(r=>r.id===payrollSelected)||payrollRecords[0],c=r.current,den=c.gross+(c.reimbursements||0),tax=c.tax??((c.federalTax||0)+(c.provincialTax||0)),parts=[['Take-home pay',c.net,'var(--finance-income)'],['Income tax',tax,'var(--finance-expense)'],['CPP / CPP2 / EI',(c.cpp||0)+(c.cpp2||0)+(c.ei||0),'var(--finance-card)'],['Pension / RRSP',(c.pension||0)+(c.rrsp||0),'var(--finance-investment)'],['Insurance, benefits & lottery',(c.benefits||0)+(c.union||0)+(c.other||0)+(c.lottery||0),'var(--finance-transfer)'],['Unclassified deductions',r.reconciliation.unclassified,'var(--finance-missing)']].filter(([,amount])=>amount>0);
 $('payrollOverview').innerHTML=`<div class="report-totals"><div><strong>${money(summary.gross)}</strong><span>Gross · uploaded statements</span></div><div><strong>${money(summary.net)}</strong><span>Take-home · uploaded statements</span></div><div><strong>${money(summary.deductions)}</strong><span>Deductions · uploaded statements</span></div><div><strong>${summary.ytd.gross.value===null?'—':money(summary.ytd.gross.value)}</strong><span>Gross YTD · latest per employer${summary.ytd.gross.partial?' · incomplete':''}</span></div></div><section class="card"><div class="payroll-statement-heading"><div><h3>Where did my pay go?</h3><p class="muted">${esc(r.person)} · ${esc(r.employer)} · ${esc(txDateLabel(r.payDate))}</p></div><select id="selectedPayStatement" aria-label="Pay statement">${payrollRecords.map(p=>`<option value="${p.id}" ${p.id===r.id?'selected':''}>${esc(txDateLabel(p.payDate))} · ${esc(p.employer)} · ${esc(p.person)}</option>`).join('')}</select></div><div class="payroll-gross-net"><div><span>Gross earnings</span><strong>${money(c.gross)}</strong></div><span aria-hidden="true">−</span><div><span>Deductions</span><strong>${money(r.reconciliation.deductions)}</strong></div><span aria-hidden="true">${c.reimbursements?'+ reimbursements =':'='}</span><div><span>Take-home</span><strong>${money(c.net)}</strong></div></div>${c.reimbursements?`<p class="muted">Includes ${money(c.reimbursements)} in reimbursements added to take-home.</p>`:''}<div class="payroll-allocation" aria-label="Pay allocation">${parts.map(([label,amount,color])=>`<i style="width:${den?amount/den*100:0}%;background:${color}" title="${esc(label)}: ${money(amount)}"></i>`).join('')}</div><div class="payroll-breakdown">${parts.map(([label,amount,color])=>`<div><span><i style="background:${color}"></i>${esc(label)}</span><strong>${money(amount)} <small>${den?(amount/den*100).toFixed(1):'0'}%</small></strong></div>`).join('')}</div>${r.reconciliation.unclassified>.02?'<p class="payroll-warning">Some deductions are not classified yet. Edit the statement to fill in the missing details.</p>':''}${c.employerPension!==null?`<p class="muted">Employer pension / RRSP: ${money(c.employerPension)}. This does not reduce your take-home.</p>`:''}<div class="toolbar-actions"><button id="editSelectedPayroll">Edit statement</button>${r.source?'<button id="viewSelectedPaySource">View original</button>':''}<button id="matchSelectedPay">${r.transactionId?'View deposit link':'Match bank deposit'}</button><button id="usePayrollForCpp">Use in CPP tracker</button><details class="payroll-more"><summary>More</summary><button id="deleteSelectedPayroll" class="danger">Delete pay statement</button></details></div><details class="payroll-ytd"><summary>Year-to-date on this statement · ${esc(txDateLabel(r.payDate))}</summary><p class="muted">These are cumulative employer totals, not added to previous statements. Blank means unknown.</p><div class="payroll-ytd-grid">${Object.entries(payFields).filter(([key])=>r.ytd[key]!==null&&r.ytd[key]!==undefined).map(([key,label])=>`<div><span>${label}</span><strong>${money(r.ytd[key])}</strong></div>`).join('')||'<p>No YTD figures entered.</p>'}</div></details><details class="payroll-explainer"><summary>What do these deductions mean?</summary><dl><dt>Income tax</dt><dd>Tax withheld from your pay; your tax return determines the final amount.</dd><dt>CPP and CPP2</dt><dd>Separate pension contribution components. Each has its own annual limit.</dd><dt>EI</dt><dd>Employment Insurance premiums withheld from your pay.</dd><dt>Employee pension / RRSP</dt><dd>Your contribution through payroll. Employer contributions are shown separately.</dd><dt>Year-to-date</dt><dd>Cumulative amounts reported by this employer as of this statement. We use the latest, rather than adding them repeatedly.</dd></dl></details></section>${renderPaySchedule(r)}${renderPayrollLineItems(r)}`;
 $('selectedPayStatement').onchange=e=>{payrollSelected=e.target.value;renderPayrollOverview(summary);};$('editSelectedPayroll').onclick=()=>openPayrollReview({record:r,editing:true});if($('viewSelectedPaySource'))$('viewSelectedPaySource').onclick=()=>openPaySource(r);$('matchSelectedPay').onclick=()=>openPayrollMatches(r);$('deleteSelectedPayroll').onclick=()=>confirmPayrollDelete(r);$('usePayrollForCpp').onclick=()=>{if(!r.payDate.startsWith('2026')){$('payrollMessage').textContent='The CPP calculator currently supports 2026 statements.';return;}goView('tools');document.querySelector('[data-financial-tool=cpp]').click();const form=$('cppToolForm').elements;form.gross.value=r.current.gross;for(const [input,key]of [['cpp','cpp'],['cpp2','cpp2'],['ei','ei'],['earnings','pensionableEarnings']])form[input].value=r.ytd[key]??'';if([12,26,52].includes(r.frequency))form.frequency.value=r.frequency;form.nextDate.value='';updateFinancialTools();$('toolsOwnerNote').textContent='Pay-stub figures copied. Enter the next pay date, confirm regular gross and frequency, and fill any missing pensionable earnings. No bank transaction was created.';};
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
async function openPaySource(r){const d=payrollDialog('Original pay statement'),body=d.querySelector('.payroll-dialog-body'),url='/api/payroll/'+r.id+'/source?scopeOwner='+encodeURIComponent(selectedOwner)+(r.source.page?'#page='+r.source.page:'');body.innerHTML=r.source.mime==='application/pdf'?`<iframe class="payroll-original" title="Original pay statement" src="${url}"></iframe>`:`<img class="payroll-original" alt="Original pay statement" src="${url}"/>`;}
let activePayrollMatch;
function clearPayrollMatch(){
 activePayrollMatch?.();activePayrollMatch=null;
 payrollStatementRequest++;
 closePayrollStatement?.();closePayrollStatement=null;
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
   clearPayrollMatch();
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
function confirmPayrollDelete(r){const d=payrollDialog('Delete pay statement?'),body=d.querySelector('.payroll-dialog-body');body.innerHTML=`<p>Delete this statement from ${esc(r.employer)} on ${esc(txDateLabel(r.payDate))} and its stored original document? Your bank transaction stays unchanged.</p><p role="status"></p><div class="dialog-actions"><button data-keep>Keep statement</button><button data-remove class="danger">Delete statement</button></div>`;body.querySelector('[data-keep]').onclick=()=>d.close();body.querySelector('[data-remove]').onclick=async()=>{try{await del('/api/payroll/'+r.id);d.close();loadPayroll();}catch(error){body.querySelector('[role=status]').textContent=error.message;}};}
$('payrollYear').onchange=$('payrollEmployer').onchange=loadPayroll;$('uploadPayroll').onclick=()=>$('payrollFile').click();$('payrollFile').onchange=async event=>{const file=event.target.files[0];if(!file)return;if(file.size>8*1024*1024){$('payrollMessage').textContent='Choose a PDF, PNG or JPEG up to 8 MB.';event.target.value='';return;}const button=$('uploadPayroll');button.disabled=true;$('payrollMessage').textContent='Reading locally… first use on this Mac can take 1–2 minutes to prepare the reader.';try{const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);});const result=await post('/api/payroll/imports',{data,name:file.name});$('payrollMessage').textContent='Review the extracted figures before saving.';openPayrollReview(result.stage);}catch(error){$('payrollMessage').textContent=error.message;}finally{button.disabled=false;event.target.value='';}};
$('manualPayroll').onclick=()=>{const d=payrollDialog('Add pay statement'),body=d.querySelector('.payroll-dialog-body');body.innerHTML='<p>Paste text from your pay stub to identify fields locally, or continue with a blank form.</p><label>Pay-stub text<textarea id="manualPayrollText" rows="8" maxlength="200000" placeholder="Employer: …\nPay date: 2026-11-06\nCurrent    YTD\nGross pay  3000.00  60000.00\nNet pay    2300.00  46000.00"></textarea></label><p role="status"></p><div class="dialog-actions"><button id="prepareManualPayroll" class="primary">Review fields</button></div>';body.querySelector('button').onclick=async()=>{try{const result=await post('/api/payroll/imports',{text:body.querySelector('textarea').value,manual:true,owner:!$('view-import').classList.contains('hidden')&&uploadSelection().kind==='payroll'?uploadSelection().owner:activeOwnerName()||signedInUser.name});d.close();openPayrollReview(result.stage);}catch(error){body.querySelector('[role=status]').textContent=error.message;}};};

function renderPayrollLineItems(record){
 const table=rows=>`<div class="payroll-table-scroll tw:max-w-full tw:overflow-x-auto"><table><thead><tr><th>Deduction</th><th>This pay</th><th>Year to date</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(r.label)}</td><td>${money(r.current)}</td><td>${money(r.ytd)}</td></tr>`).join('')}</tbody></table></div>`;
 const deductions=record.deductionDetails||[],employer=record.employerBenefitDetails||[];
 return (deductions.length?`<section class="card"><h3>HOOPP, insurance & lottery</h3>${table(deductions)}</section>`:'')+(employer.length?`<details class="card"><summary>Employer contributions · not deducted from pay</summary>${table(employer)}</details>`:'');
}

function renderPaySchedule(record){
 const plan=payrollSchedule?.schedules?.find(p=>p.owner===record.person&&p.employer===record.employer),hourly=plan?.hourlyRate??record.hourlyRate;
 const rate=hourly===null||hourly===undefined?'Not recorded':new Intl.NumberFormat('en-CA',{style:'currency',currency:'CAD',minimumFractionDigits:2,maximumFractionDigits:3}).format(hourly)+' / hour';
 if(!plan?.amount)return `<section class="card"><h3>Hourly rate</h3><strong>${rate}</strong>${plan?.warning?`<p class="muted">${esc(plan.warning)}</p>`:''}</section>`;
 const dates=plan.dates.slice(0,6);return `<section class="card payroll-income-schedule"><div class="widget-head"><h3>Pay schedule</h3><strong>${rate}</strong></div><p><strong>${money(plan.amount)}</strong> ${plan.frequency==='biweekly'?'every two weeks':plan.frequency==='weekly'?'weekly':'monthly'} · latest verified take-home pay</p><div class="pay-schedule-dates">${dates.map(date=>`<div><span>${esc(txDateLabel(date))}</span><strong>${money(plan.amount)}</strong><small>Estimated${plan.nonBusinessDates?.includes(date)?' · non-business day; timing may change':''}</small></div>`).join('')}</div><p class="chart-caption">Uses official paydays. Deposits may arrive earlier. Updates with new pay stubs; estimates do not add bank transactions.</p>${plan.warning?`<p class="muted">${esc(plan.warning)}</p>`:''}</section>`;
}
function isPayrollWeekday(date){const day=new Date(date+'T12:00:00Z').getUTCDay();return day!==0&&day!==6;}
