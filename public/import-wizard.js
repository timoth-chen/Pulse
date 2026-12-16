$('uploadReceiptContext').after($('uploadCsvOptions'));
let importWizard;
let importReviewLoading,importStageFlow,renderImportProgress,renderImportCleanup,renderImportActions,renderImportFileSelection;
function loadImportWorkspace(){
 return importReviewLoading||=import('/dashboard-assets/import-review.js').then(module=>{
  importStageFlow=module;
  importWizard||=module.createImportWizard();
  renderImportActions||=module.mountImportActions($('uploadActions'),$('uploadCenterMessage'));
  renderImportFileSelection||=module.mountImportFileSelection($('uploadFileSelection'),$('unifiedUploadFile'),message=>{$('uploadCenterMessage').textContent=message;});
  return module;
 }).catch(error=>{importReviewLoading=null;throw error;});
}

function renderUploadWizard(){
 if(!importWizard)return;
 $('view-import').dataset.uploadStep=importWizard.state.step;const kind=$('uploadKind').value,csv=kind==='transactions',file=$('unifiedUploadFile').files[0];
 const transaction=['transactions','screenshot'].includes(kind);
 if(renderImportProgress){
  const counts=transaction&&activeImport?importStageFlow.counts(activeImport):null;
  const issue=importWizard.state.issue||(importWizard.state.step===3&&counts?.unresolved||importWizard.state.step===4&&counts?.pending?'attention':undefined);
  renderImportProgress({transaction,step:importWizard.state.step,busy:importWizard.state.busy,hasFile:!!file,draftValid:importWizard.state.valid,issue,navigate:step=>{
   if(step===2&&importWizard.state.step===1)return advanceUpload();
   navigateImportStage(step);
  }});
 }
 $('uploadDestination').textContent=importWizard.state.target?'Importing into: '+importWizard.state.target:'Import to your accounts';
 renderImportFileSelection();
 $('uploadPerson').disabled=importWizard.state.busy;$('uploadOwnerLabel').classList.toggle('hidden',$('uploadKind').value!=='payroll'||uploadPersonValue()!=='__everyone__');
 $('uploadKind').disabled=!!importWizard.state.target||importWizard.state.busy;
 $('bankImportAccount').disabled=!!importWizard.state.target||importWizard.state.busy;
 $('unifiedUploadFile').disabled=importWizard.state.busy;
 $('uploadCsvOptions').open=csv&&importWizard.state.step===2;
 $('uploadCsvOptions').classList.toggle('hidden',!csv||importWizard.state.step!==2);
 $('transactionImportReview').classList.toggle('hidden',importWizard.state.step<3);
 $('uploadTransactionsPanel').classList.toggle('hidden',!['transactions','screenshot'].includes(kind)||importWizard.state.step<3);
 $('uploadBalancesPanel').classList.toggle('hidden',kind!=='balances'||importWizard.state.step<3);
 $('previewCsvImport').classList.toggle('hidden',importWizard.state.step<3);
 $('view-import').setAttribute('aria-busy',String(importWizard.state.busy));
 const choosing=importWizard.state.step<=2;document.querySelector('.upload-context-grid').classList.toggle('hidden',!choosing);$('uploadFileZone').classList.toggle('hidden',importWizard.state.step!==1);$('uploadKindHelp').classList.toggle('hidden',!choosing);$('uploadHostStatus').classList.toggle('hidden',!choosing);
 syncImportDestination();renderImportContext();$('uploadOwnerLabel').classList.toggle('hidden',$('uploadKind').value!=='payroll'||uploadPersonValue()!=='__everyone__');$('providerCsvMapping')?.classList.toggle('hidden',importWizard.state.step!==2||!inspectedBankFile);renderCleanupStage();syncImportFooter();
}
const wizardUpdateKind=updateUploadKind;updateUploadKind=function(){wizardUpdateKind();renderUploadWizard();};
const wizardOpenUpload=openUploadCenter;
openUploadCenter=async function(kind='transactions',context={}){
 const scope=ownerScopeVersion;
 try{await loadImportWorkspace();}catch(error){$('uploadCenterMessage').textContent=error.message;return;}
 if(scope!==ownerScopeVersion)return;
 if(context.owner&&Array.from($('uploadPerson').options).some(option=>option.value===context.owner))$('uploadPerson').value=context.owner;
 clearImportReview();
 importWizard.reset(context.accountOnly?context.account||'':'');
 inspectedBankFile=null;
 wizardOpenUpload(kind,context);
 renderUploadWizard();
};
const wizardKindChange=$('uploadKind').onchange;$('uploadKind').onchange=()=>{importWizard?.reset();wizardKindChange();renderUploadWizard();};
const wizardFileChange=$('unifiedUploadFile').onchange;$('unifiedUploadFile').onchange=()=>{++inspectionRevision;csvImportFile=null;csvImportText='';importMappingView?.render(null);importWizard?.reset(importWizard.state.target);inspectedBankFile=null;$('uploadContextFields')?.classList.add('hidden');if($('changeUploadContext')){$('changeUploadContext').textContent='Change';$('changeUploadContext').setAttribute('aria-expanded','false');}wizardFileChange();$('uploadCenterMessage').textContent='Ready to continue.';renderUploadWizard();};
function advanceUpload(){
 const input=$('unifiedUploadFile'),file=input.files[0],kind=$('uploadKind').value;
 const scope=ownerScopeVersion,profile=signedInUser?.id,owner=uploadPersonValue();
 const announce=message=>{$('uploadCenterMessage').textContent=message;};
 return importStageFlow.advanceImportWizard(importWizard,{
  transaction:['transactions','screenshot'].includes(kind),hasFile:!!file,
  current:()=>scope===ownerScopeVersion&&profile===signedInUser?.id&&owner===uploadPersonValue()&&activePulseView==='import'&&file===input.files[0],
  announce,render:renderUploadWizard,navigate:navigateImportStage,prepare:prepareSelectedUpload,
  validate(step){
   if(step<=2&&!owner){announce('Choose who this upload is for.');$('uploadPerson').focus();return false;}
   if(step!==2||importWizard.state.valid)return true;
   if(inspectedBankFile?.kind==='investment'){
    const mappings=[...document.querySelectorAll('[data-provider-account]')],missing=mappings.find(el=>!el.value);
    if(missing){announce('Choose a destination for each of the '+mappings.length+' investment accounts.');missing.focus();return false;}
    if(new Set(mappings.map(el=>el.value)).size!==mappings.length){announce('Choose a different Pulse account for each source account.');return false;}
   }
   const account=$('bankImportAccount');
   if(account.required&&!account.value){announce('Choose the account this file belongs to before continuing.');account.reportValidity();account.focus();return false;}
   return true;
  },
  async inspect(current){
   const {inspectSelectedUpload}=await importStageFlow.loadUploadRouting();
   if(!current())return;
   const result=await inspectSelectedUpload(file,kind,{
    current,readHeader:()=>$('bankHasHeader').checked,
    inspect:(csvText,hasHeader)=>post(uploadScopeUrl('/api/import-inspect'),{csvText,hasHeader}),
   });
   if(!current()||!result)return;
   const {investmentSources,inspection}=result;
   if(inspection?.info.kind==='investment'){
    $('uploadKind').value='transactions';uploadCenterContext=null;
    if(investmentSources>1){importWizard.releaseTarget();$('bankImportAccount').value='';$('bankImportOwner').value='';}
    history.replaceState({},'','/import?type=transactions');updateUploadKind();
   }
   if($('uploadKind').value==='transactions')await readTransactionCsv(file,inspection);
   return investmentSources&&kind==='investments'?`${investmentSources} investment accounts detected. Match each account next.`:'Check the details below.';
  }
 });
}
function clearImportReview(){
 importReviewView?.unmount();
 importReviewView=null;
 clearImportReviewFeatures();
 activeImport=null;
 importWizard?.reset();
 ++inspectionRevision;
 inspectedBankFile=null;
 csvImportFile=null;
 csvImportText='';
 importMappingView?.render(null);
 $('transactionImportReview').replaceChildren();
 renderUploadWizard();
}
const wizardRenderImport=renderImport;renderImport=function(){
 if(!activeImport)return;
 if(!importReviewMount){
  const version=ownerScopeVersion,draft=activeImport.id,profile=signedInUser?.id;
  $('transactionImportReview').textContent='Loading import review…';
  loadImportWorkspace().then(module=>{
   importReviewMount=module.mountImportReview;
   importDuplicateMount=module.mountDuplicateReview;
   if(version===ownerScopeVersion&&draft===activeImport?.id&&profile===signedInUser?.id)renderImport();
  }).catch(error=>{
   if(version===ownerScopeVersion&&draft===activeImport?.id)$('uploadCenterMessage').textContent=error.message;
  });
  return;
 }
 wizardRenderImport();
 if(activePulseView==='import'){
  let choice=null;
  try{choice=sessionStorage.getItem('pulse-cleanup-choice:'+activeImport.id);}catch{}
  importWizard.adoptDraft(activeImport,choice);
  if(importWizard.state.step===6)$('uploadCenterMessage').textContent=activeImport.providerKind==='investment'?'✓ Investment activity saved separately. Open Investments to review it.':'✓ Import complete. Your transactions have been saved.';
  renderUploadWizard();
 }
};
function completeUploadDestination(kind,message){
 if(!importWizard||activePulseView!=='import'||$('uploadKind').value!==kind)return;
 importWizard.showCompletedDestination();
 $('uploadCenterMessage').textContent=message;
 renderUploadWizard();
}
async function loadImportOptions(){
 const version=++uploadCenterVersion,scope=ownerScopeVersion,profile=signedInUser?.id;
 const scopeChanged=uploadCenterScope!==selectedOwner;
 uploadCenterScope=selectedOwner;
 const requestedOwner=scopeChanged?'':$('bankImportOwner').value;
 const current=()=>version===uploadCenterVersion&&scope===ownerScopeVersion&&profile===signedInUser?.id&&activePulseView==='import';
 try{
  const [module]=await Promise.all([loadImportWorkspace(),loadImportPersonOptions(scopeChanged),loadImportAiStatus()]);
  if(!current())return;
  if(requestedOwner&&Array.from($('bankImportOwner').options).some(option=>option.value===requestedOwner))$('bankImportOwner').value=requestedOwner;
  await applyUploadDestination(current);
  if(!current())return;
  updateUploadKind();
  renderImportProgress||=module.mountImportProgress($('uploadSteps'));
  renderImportCleanup||=module.mountCleanupGuide($('importCleanupGuide'));
  renderUploadWizard();
  await Promise.all([loadUnifiedImportHistory(),loadUploadHostStatus()]);
 }catch(error){
  if(current())$('uploadCenterMessage').textContent=error.message;
 }
}
renderUploadWizard();

function resetMainImportWizard(){clearImportReview();$('unifiedUploadFile').value='';$('bankImportAccount').value='';$('uploadCenterMessage').textContent='';renderUploadWizard();}
for(const id of ['bankImportAccount','bankImportOwner','bankDateFormat','bankAmountSign','bankHasHeader']){const el=$(id),previous=el.onchange;el.onchange=event=>{if(previous)previous(event);if(importWizard?.invalidateMapping()){$('uploadCenterMessage').textContent='Import details changed. Prepare a new review before saving.';renderUploadWizard();}};}

function navigateImportStage(step){
 const transaction=['transactions','screenshot'].includes($('uploadKind').value);
 const result=importWizard?.navigate(step,activeImport,transaction,{
  matchesDirty:!!document.querySelector('.provider-match-review[data-dirty=true]'),
  editOpen:!!document.querySelector('.pulse-import-inline'),
 });
 if(!result?.moved){
  if(result?.reason){$('uploadCenterMessage').textContent=result.reason;renderUploadWizard();}
  return;
 }
 $('uploadCenterMessage').textContent='';
 renderUploadWizard();
 $('uploadSteps').scrollIntoView({block:'start',behavior:'smooth'});
}
function renderCleanupStage(){
 const stage=activeImport,guide=$('importCleanupGuide');
 const inReview=['transactions','screenshot'].includes($('uploadKind').value)&&stage?.status==='staged'&&importWizard.state.step>=3;
 guide.hidden=!inReview;
 if(!inReview){renderImportCleanup?.(null);return;}
 const root=$('transactionImportReview'),extras=root.querySelector('.import-ai-tools');
 if(!extras)return;
 const {rows}=stage,scope=ownerScopeVersion,profile=signedInUser?.id;
 const current=()=>scope===ownerScopeVersion&&profile===signedInUser?.id&&stage.id===activeImport?.id&&importWizard.state.step===4;
 renderImportCleanup?.({
  draftId:stage.id,step:importWizard.state.step,counts:importStageFlow.counts(stage),
  progress:importStageFlow.cleanupProgress(stage),method:importWizard.state.method,
  investment:stage.providerKind==='investment',
  choose(method){
   if(!current())return;
   importWizard.choose(method);
   try{sessionStorage.setItem('pulse-cleanup-choice:'+stage.id,method);}catch{}
   $('uploadCenterMessage').textContent='';
   renderCleanupStage();
  },
  async decide(decision){
   if(!current())throw Error('The import view changed. Reopen the draft to continue.');
   const result=await post(`/api/transaction-imports/${stage.id}/proposal-decisions`,{decision});
   if(!current())return;
   const changed=rows.filter(row=>row.proposals.some(proposal=>proposal.status==='pending')).map(row=>row.id);
   activeImport=result.stage;
   renderImport();
   showImportRowUpdate(changed,decision==='accept'?`${result.count} suggestions accepted. Draft rows updated.`:`${result.count} suggestions rejected. Draft values kept.`);
  }
 });
 const details=[...extras.children].filter(e=>e.tagName==='DETAILS'),chat=details.find(e=>e.querySelector('[data-chat-copy]')),rules=details.find(e=>e.classList.contains('merchant-rules-review'));
 const editing=importWizard.state.step===4;extras.classList.toggle('hidden',!editing);
 for(const d of details){const show=editing&&(d===chat&&importWizard.state.method==='chat'||d===rules&&rows.some(r=>r.proposals.some(p=>p.status==='accepted'&&p.changes.merchant)));d.classList.toggle('hidden',!show);if(d!==rules)d.open=!!show;}

 sourceReviewView?.render(editing&&importWizard.state.method==='api');
 $('importDuplicateReview')?.classList.toggle('hidden',importWizard.state.step!==3);
 const table=root.querySelector('.import-preview-scroll');if(table)table.classList.toggle('hidden',![4,5].includes(importWizard.state.step));
 $('pendingProposals')?.classList.toggle('hidden',!editing);
 importReviewView?.render(editing);
 const sourceHeading=[...root.children].find(e=>e.tagName==='H3');if(sourceHeading){sourceHeading.classList.toggle('hidden',importWizard.state.step!==5);sourceHeading.textContent=activeImport.filename;sourceHeading.nextElementSibling?.classList.add('hidden');}
}

// Keep file interpretation controls available without leading with them.
const bankAdvanced=document.createElement('details');bankAdvanced.className='bank-advanced';bankAdvanced.innerHTML='<summary>Date & amount settings</summary><div class="formgrid"></div>';$('bankColumnMapping').after(bankAdvanced);for(const control of ['bankDateFormat','bankAmountSign'])bankAdvanced.querySelector('.formgrid').append($(control).closest('label'));$('importFormat').closest('label').classList.add('hidden');$('bankHasHeader').onchange=async()=>{if(csvImportText)try{await inspectProviderCsv();}catch(error){$('importMsg').textContent=error.message;}};

const destinationChanged=$('bankImportAccount').onchange;$('bankImportAccount').onchange=e=>{if(destinationChanged)destinationChanged(e);syncImportDestination();if($('bankImportAccount').value)$('uploadCenterMessage').textContent='Account selected. Continue to review.';};

function syncImportFooter(){
 const kind=$('uploadKind').value,step=importWizard.state.step;
 const transaction=['transactions','screenshot'].includes(kind);
 const target=transaction&&step>=3?$('uploadTransactionsPanel'):kind==='balances'&&step>=3?$('uploadBalancesPanel'):document.querySelector('.upload-center');
 const stage=activeImport,scope=ownerScopeVersion,profile=signedInUser?.id;
 const final=transaction&&step===5&&stage?.status==='staged';
 const submit=final?{
  draftId:stage.id,disabled:importWizard.state.busy||!!importStageFlow.block(stage,5,{cleanupMethod:importWizard.state.method}),
  submit(){
   let operation;
   const target=importWizard.state.target;
   const current=()=>stage.id===activeImport?.id&&scope===ownerScopeVersion&&profile===signedInUser?.id;
   const endpoint='/api/transaction-imports/'+encodeURIComponent(stage.id);
   return importStageFlow.submitReview({
    current,
    blocked:()=>importWizard.state.step!==5||importWizard.state.busy||!!importStageFlow.block(activeImport,5,{cleanupMethod:importWizard.state.method}),
    busy:value=>{if(value)operation=importWizard.begin();else operation?.finish();renderUploadWizard();},
    commit:async()=>(await post(endpoint+'/commit')).stage,
    recover:async()=>(await api(endpoint)).stage,
    async saved(submitted){
     activeImport=submitted;
     renderImport();
     await refreshAccounts();
     if(!current())return;
     loadDashboard();
     void loadUnifiedImportHistory();
     await importStageFlow.openCommittedDestination(submitted,{
      accountId:accountsCache.find(account=>account.name===target)?.id,
      current:()=>scope===ownerScopeVersion&&profile===signedInUser?.id,
      open:goView,
      openAccount:id=>openAccountDetail('account:'+id),
     });
    },
   });
  }
 }:null;
 renderImportActions({
  state:importWizard.state,kind,file:$('unifiedUploadFile').files[0],destinationLabel:uploadKinds[kind].destination,
  prepare:advanceUpload,back:()=>navigateImportStage(Math.max(1,step-1)),manualPayroll:()=>$('manualPayroll').click(),openDestination:openUploadDestination,submit,
 },target);
}

// Reveal account and owner controls only after a file has been read.
function renderImportContext(){if(!importWizard)return;let box=$('uploadDetectedContext');if(!box){box=document.createElement('section');box.id='uploadDetectedContext';box.innerHTML='<div class="detected-context-summary"><div><span class="eyebrow">Destination</span><strong id="uploadDetectedAccount"></strong><span id="uploadDetectedOwner"></span></div><button type="button" class="text-action" id="changeUploadContext" aria-expanded="false">Change</button></div><div id="uploadContextFields" class="hidden"></div>';document.querySelector('.upload-context-grid').after(box);$('uploadContextFields').append($('uploadAccountLabel'),$('uploadOwnerLabel'));$('changeUploadContext').onclick=()=>{const fields=$('uploadContextFields'),open=fields.classList.contains('hidden');fields.classList.toggle('hidden',!open);$('changeUploadContext').setAttribute('aria-expanded',String(open));$('changeUploadContext').textContent=open?'Done':'Change';};}
const choosing=importWizard.state.step===2;box.classList.toggle('hidden',!choosing);if(!choosing)return;if(inspectedBankFile?.kind==='investment'){const n=inspectedBankFile.sources.length;$('uploadDetectedAccount').textContent=n+' investment account'+(n===1?'':'s')+' found';$('uploadDetectedOwner').textContent='Owners follow the accounts you match below';$('uploadContextFields').classList.add('hidden');$('changeUploadContext').classList.add('hidden');return;}$('changeUploadContext').classList.remove('hidden');const info=inspectedBankFile,selected=$('bankImportAccount').value,a=info?.accounts.find(a=>a.name===selected),owner=$('bankImportOwner').value,owners=a?.owners?.length?a.owners:a?.person?[a.person]:[];const kind=$('uploadKind').value;if(info&&!info.kind&&kind==='transactions')$('bankImportAccount').required=!importMappingView?.read().columns.account;const needsAccount=$('bankImportAccount').required&&!selected;const needsOwner=kind==='payroll'&&!owner;$('uploadDetectedAccount').textContent=kind==='payroll'?'Pay statement':selected||(needsAccount?'Choose the destination account':'Use accounts in file');if(selected&&kind!=='payroll')$('uploadDetectedAccount').textContent=selected;$('uploadDetectedOwner').textContent=owner?'Owner: '+owner:owners.length?'Owner'+(owners.length>1?'s':'')+': '+owners.join(' & '):'Owners from the file or matched accounts';if(needsAccount||needsOwner||!info&&['investments','receipt','screenshot'].includes(kind)){$('uploadContextFields').classList.remove('hidden');$('changeUploadContext').setAttribute('aria-expanded','true');$('changeUploadContext').textContent='Done';}}
const existingContextAccountChange=$('bankImportAccount').onchange;$('bankImportAccount').onchange=e=>{if(existingContextAccountChange)existingContextAccountChange(e);renderImportContext();};const existingContextOwnerChange=$('bankImportOwner').onchange;$('bankImportOwner').onchange=e=>{if(existingContextOwnerChange)existingContextOwnerChange(e);renderImportContext();};
renderImportContext();
