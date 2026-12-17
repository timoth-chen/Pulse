let importWizard,importSetup,renderImportSetup;
let importReviewLoading,importStageFlow,renderImportProgress,renderImportCleanup,renderImportActions,renderImportFileSelection;
function loadImportWorkspace(){
 return importReviewLoading||=import('/dashboard-assets/import-review.js').then(module=>{
  importStageFlow=module;
  importWizard||=module.createImportWizard();
  importSetup||=module.createImportSetup();
  renderImportSetup||=module.mountImportSetup($('importDestinationSetup'),$('importFileSettings'));
  connectReceiptDestination(module);
  renderImportActions||=module.mountImportActions($('uploadActions'),$('uploadCenterMessage'));
  renderImportFileSelection||=module.mountImportFileSelection($('uploadFileSelection'),$('unifiedUploadFile'),message=>{$('uploadCenterMessage').textContent=message;});
  return module;
 }).catch(error=>{importReviewLoading=null;throw error;});
}

function renderUploadWizard(){
 if(!importWizard)return;
 $('view-import').dataset.uploadStep=importWizard.state.step;const kind=uploadSelection().kind,csv=kind==='transactions',file=$('unifiedUploadFile').files[0];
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
 $('unifiedUploadFile').disabled=importWizard.state.busy;
 $('transactionImportReview').classList.toggle('hidden',importWizard.state.step<3);
 $('uploadTransactionsPanel').classList.toggle('hidden',!transaction||(importWizard.state.step<3&&!(csv&&importWizard.state.step===2)));
 $('uploadBalancesPanel').classList.toggle('hidden',kind!=='balances'||importWizard.state.step<3);
 $('view-import').setAttribute('aria-busy',String(importWizard.state.busy));
 const choosing=importWizard.state.step<=2;
 $('uploadFileZone').classList.toggle('hidden',importWizard.state.step!==1);
 $('uploadKindHelp').classList.toggle('hidden',!choosing);
 $('uploadHostStatus').classList.toggle('hidden',!choosing);
 renderReceiptOptions();
 $('uploadScreenshotPanel').classList.toggle('hidden',kind!=='screenshot'||importWizard.state.step!==2);
 renderImportContext();
 renderCleanupStage();
 syncImportFooter();
}
function renderImportContext(){
 if(!importSetup)return;
 const fields=importSetup.read(),step=importWizard.state.step;
 const mapping=step===2&&fields.kind==='transactions';
 $('providerCsvMapping').hidden=!mapping||!inspectedBankFile;
 $('bankColumnMapping').hidden=!mapping||!inspectedBankFile||!!inspectedBankFile.kind;
 $('importFileSettings').hidden=!mapping;
 renderImportSetup({
  fields, stage:step,busy:importWizard.state.busy,target:importWizard.state.target,
  info:inspectedBankFile,accountColumn:!!importMappingView?.read().columns.account,change:changeImportSetup,
 });
}
async function changeImportSetup(patch){
 if(patch.account!==undefined&&uploadSelection().kind==='receipt'){receiptPreset=undefined;patch={...patch,receiptId:''};}
 importSetup.write(patch);
 if(patch.kind!==undefined){
  clearImportReview();
  uploadCenterContext=null;
  importSetup.write({account:'',owner:'',explicitOwner:false});
  changeUploadKind(patch.kind);
  return;
 }
 if(patch.person!==undefined){
  const revision=++importDestinationRevision;
  const current=()=>revision===importDestinationRevision;
  uploadCenterContext=null;
  clearImportReview();
  importSetup.write({accounts:[],account:'',owner:'',explicitOwner:false,pending:true});
  updateUploadKind();
  try{
   await refreshImportAccounts(current);
   if(current()&&activePulseView==='import')updateUploadKind();
  }catch(error){if(current()&&activePulseView==='import')$('uploadCenterMessage').textContent=error.message;}
  return;
 }
 if(importWizard.invalidateMapping())$('uploadCenterMessage').textContent='Import details changed. Prepare a new review before saving.';
 renderUploadWizard();
 if(patch.hasHeader!==undefined&&csvImportText){
  try{await inspectProviderCsv();}catch(error){$('importMsg').textContent=error.message;}
 }

}
const wizardOpenUpload=openUploadCenter;
openUploadCenter=async function(kind='transactions',context={}){
 const scope=ownerScopeVersion;
 try{await loadImportWorkspace();}catch(error){$('uploadCenterMessage').textContent=error.message;return;}
 if(scope!==ownerScopeVersion)return;
 clearImportReview();
 importWizard.reset(context.accountOnly?context.account||'':'');
 inspectedBankFile=null;
 wizardOpenUpload(kind,context);
 renderUploadWizard();
};
const wizardFileChange=$('unifiedUploadFile').onchange;
$('unifiedUploadFile').onchange=()=>{
 ++inspectionRevision;
 csvImportFile=null;
 csvImportText='';
 importMappingView?.render(null);
 importWizard?.reset(importWizard.state.target);
 inspectedBankFile=null;
 wizardFileChange();
 $('uploadCenterMessage').textContent='Ready to continue.';
 renderUploadWizard();
};
function advanceUpload(){
 const input=$('unifiedUploadFile'),file=input.files[0],kind=uploadSelection().kind;
 const scope=ownerScopeVersion,profile=signedInUser?.id,owner=uploadPersonValue();
 const announce=message=>{$('uploadCenterMessage').textContent=message;};
 return importStageFlow.advanceImportWizard(importWizard,{
  transaction:['transactions','screenshot'].includes(kind),hasFile:!!file,
  current:()=>scope===ownerScopeVersion&&profile===signedInUser?.id&&owner===uploadPersonValue()&&activePulseView==='import'&&file===input.files[0],
  announce,render:renderUploadWizard,navigate:navigateImportStage,prepare:prepareSelectedUpload,
  validate(step){
   if(step<=2&&uploadSelection().pending){announce('Wait for accounts to load.');return false;}
   if(step<=2&&!owner){announce('Choose who this upload is for.');$('uploadPerson')?.focus();return false;}
   if(step!==2||importWizard.state.valid)return true;
   if(inspectedBankFile?.kind==='investment'){
    const mappings=[...document.querySelectorAll('[data-provider-account]')],missing=mappings.find(el=>!el.value);
    if(missing){announce('Choose a destination for each of the '+mappings.length+' investment accounts.');missing.focus();return false;}
    if(new Set(mappings.map(el=>el.value)).size!==mappings.length){announce('Choose a different Pulse account for each source account.');return false;}
   }
   const selection=uploadSelection();
   if(importStageFlow.importAccountRequired(selection,inspectedBankFile,!!importMappingView?.read().columns.account)&&!selection.account){
    announce('Choose the account this file belongs to before continuing.');
    $('bankImportAccount')?.focus();
    return false;
   }
   if(kind==='payroll'&&!selection.owner){announce('Choose the employee who owns this pay stub.');$('bankImportOwner')?.focus();return false;}
   return true;
  },
  async inspect(current){
   const {inspectSelectedUpload}=await importStageFlow.loadUploadRouting();
   if(!current())return;
   const result=await inspectSelectedUpload(file,kind,{
    current,readHeader:()=>uploadSelection().hasHeader,
    inspect:(csvText,hasHeader)=>post(uploadScopeUrl('/api/import-inspect'),{csvText,hasHeader}),
   });
   if(!current()||!result)return;
   const {investmentSources,inspection}=result;
   if(inspection?.info.kind==='investment'){
    importSetup.write({kind:'transactions'});uploadCenterContext=null;
    if(investmentSources>1){importWizard.releaseTarget();importSetup.write({account:'',owner:'',explicitOwner:false});}
    history.replaceState({},'','/import?type=transactions');updateUploadKind();
   }
   if(uploadSelection().kind==='transactions')await readTransactionCsv(file,inspection);
   return investmentSources&&kind==='investments'?`${investmentSources} investment accounts detected. Match each account next.`:'Check the details below.';
  }
 });
}
function clearImportReview(){
 clearReceiptReview();
 receiptPreset=undefined;
 importSetup?.write({receiptId:''});
 renderReceiptDestination?.();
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
 if(!importWizard||activePulseView!=='import'||uploadSelection().kind!==kind)return;
 importWizard.showCompletedDestination();
 $('uploadCenterMessage').textContent=message;
 renderUploadWizard();
}
async function loadImportOptions(){
 const version=++uploadCenterVersion,scope=ownerScopeVersion,profile=signedInUser?.id;
 const scopeChanged=uploadCenterScope!==selectedOwner||uploadCenterProfile!==profile;
 uploadCenterScope=selectedOwner;
 uploadCenterProfile=profile;
 const current=()=>version===uploadCenterVersion&&scope===ownerScopeVersion&&profile===signedInUser?.id&&activePulseView==='import';
 try{
  const module=await loadImportWorkspace();
  if(!current())return;
  if(scopeChanged)importSetup.write({account:'',owner:'',explicitOwner:false});
  await Promise.all([loadImportPersonOptions(scopeChanged,current),loadImportAiStatus()]);
  if(!current())return;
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

function resetMainImportWizard(){
 clearImportReview();
 $('unifiedUploadFile').value='';
 importSetup?.write({account:'',owner:'',explicitOwner:false});
 $('uploadCenterMessage').textContent='';
 renderUploadWizard();
}
function navigateImportStage(step){
 const transaction=['transactions','screenshot'].includes(uploadSelection().kind);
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
 const inReview=['transactions','screenshot'].includes(uploadSelection().kind)&&stage?.status==='staged'&&importWizard.state.step>=3;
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

function syncImportFooter(){
 const kind=uploadSelection().kind,step=importWizard.state.step;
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
