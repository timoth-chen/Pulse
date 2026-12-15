$('uploadReceiptContext').after($('uploadCsvOptions'));
let importWizard;
let importReviewLoading,importStageFlow,renderImportProgress,renderImportCleanup,renderImportSubmit;
function loadImportWorkspace(){
 return importReviewLoading||=import('/dashboard-assets/import-review.js').then(module=>{
  importStageFlow=module;
  importWizard||=module.createImportWizard();
  return module;
 }).catch(error=>{importReviewLoading=null;throw error;});
}

function renderUploadWizard(){
 if(!importWizard)return;
 $('view-import').dataset.uploadStep=importWizard.state.step;const kind=$('uploadKind').value,csv=kind==='transactions',file=$('unifiedUploadFile').files[0];
 const transaction=['transactions','screenshot'].includes(kind),done=transaction?6:4;
 if(renderImportProgress){
  const counts=transaction&&activeImport?importStageFlow.counts(activeImport):null;
  const issue=importWizard.state.issue||(importWizard.state.step===3&&counts?.unresolved||importWizard.state.step===4&&counts?.pending?'attention':undefined);
  renderImportProgress({transaction,step:importWizard.state.step,busy:importWizard.state.busy,hasFile:!!file,draftValid:importWizard.state.valid,issue,navigate:step=>{
   if(step===2&&importWizard.state.step===1)return $('unifiedUploadPreview').onclick();
   navigateImportStage(step);
  }});
 }
 $('uploadDestination').textContent=importWizard.state.target?'Importing into: '+importWizard.state.target:'Import to your accounts';
 $('uploadSelectedFile').textContent=file?'✓ '+file.name+' · '+(file.size/1024).toFixed(1)+' KB · file selected':'No file selected';
 $('uploadPerson').disabled=importWizard.state.busy;$('uploadOwnerLabel').classList.toggle('hidden',$('uploadKind').value!=='payroll'||uploadPersonValue()!=='__everyone__');
 $('uploadKind').disabled=!!importWizard.state.target||importWizard.state.busy;
 $('bankImportAccount').disabled=!!importWizard.state.target||importWizard.state.busy;
 $('unifiedUploadFile').disabled=importWizard.state.busy;
 $('uploadCsvOptions').open=csv&&importWizard.state.step===2;
 $('uploadCsvOptions').classList.toggle('hidden',!csv||importWizard.state.step!==2);
 $('transactionImportReview').classList.toggle('hidden',importWizard.state.step<3);
 $('uploadTransactionsPanel').classList.toggle('hidden',!['transactions','screenshot'].includes(kind)||importWizard.state.step<3);
 $('uploadBalancesPanel').classList.toggle('hidden',kind!=='balances'||importWizard.state.step<3);
 $('uploadStepBack').classList.toggle('hidden',importWizard.state.step<2||importWizard.state.step===done);
 $('unifiedUploadPreview').hidden=kind==='screenshot'&&importWizard.state.step<3||importWizard.state.step>=done||transaction&&importWizard.state.step===5;
 $('unifiedUploadPreview').disabled=(!file&&!importWizard.state.valid)||importWizard.state.busy||transaction&&importWizard.state.step===5;
 $('unifiedUploadPreview').textContent=importWizard.state.busy?'Reading file…':importWizard.state.step===1?'Continue':transaction&&importWizard.state.step===3?'Continue to editing':transaction&&importWizard.state.step===4?'Review import':'Continue';
 $('uploadStepBack').disabled=importWizard.state.busy;$('previewCsvImport').classList.toggle('hidden',importWizard.state.step<3);
 $('view-import').setAttribute('aria-busy',String(importWizard.state.busy));
 const choosing=importWizard.state.step<=2;document.querySelector('.upload-context-grid').classList.toggle('hidden',!choosing);document.querySelector('.upload-file-zone').classList.toggle('hidden',importWizard.state.step!==1);$('uploadKindHelp').classList.toggle('hidden',!choosing);$('uploadHostStatus').classList.toggle('hidden',!choosing);$('uploadOpenDestination').classList.toggle('hidden',importWizard.state.step!==done);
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
const wizardPrepare=$('unifiedUploadPreview').onclick;$('unifiedUploadPreview').onclick=async()=>{
 if(!importWizard||importWizard.state.busy)return;if(importWizard.state.step<=2&&!uploadPersonValue()){$('uploadCenterMessage').textContent='Choose who this upload is for.';$('uploadPerson').focus();return;}if([3,4].includes(importWizard.state.step)&&['transactions','screenshot'].includes($('uploadKind').value)){navigateImportStage(importWizard.state.step+1);return;}if(importWizard.state.step===2&&importWizard.state.valid){navigateImportStage(3);return;}const file=$('unifiedUploadFile').files[0];if(!file)return;const kind=$('uploadKind').value;
 if(importWizard.state.step===1){
  const scope=ownerScopeVersion,profile=signedInUser?.id,owner=uploadPersonValue();
  const operation=importWizard.begin();
  const current=()=>operation.current()&&scope===ownerScopeVersion&&profile===signedInUser?.id&&owner===uploadPersonValue()&&
   activePulseView==='import'&&file===$('unifiedUploadFile').files[0];
  renderUploadWizard();$('uploadCenterMessage').textContent='Checking the file…';
  try{
   const module=await loadImportWorkspace();
   const {inspectSelectedUpload}=await module.loadUploadRouting();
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
   if(!current())return;
   importWizard.showMapping();
   $('uploadCenterMessage').textContent=investmentSources&&kind==='investments'?`${investmentSources} investment accounts detected. Match each account next.`:'Check the details below.';
  }catch(error){
   if(current()){importWizard.fail();$('uploadCenterMessage').textContent=`Couldn't check this file. ${error.message} Choose Continue to retry.`;}
  }finally{
   operation.finish();renderUploadWizard();
  }
  return;
 }
 if(importWizard.state.step===2&&inspectedBankFile?.kind==='investment'){const maps=[...document.querySelectorAll('[data-provider-account]')],missing=maps.find(el=>!el.value);if(missing){$('uploadCenterMessage').textContent='Choose a destination for each of the '+maps.length+' investment accounts.';missing.focus();return;}if(new Set(maps.map(el=>el.value)).size!==maps.length){$('uploadCenterMessage').textContent='Choose a different Pulse account for each source account.';return;}}
 if(importWizard.state.step===2&&$('bankImportAccount').required&&!$('bankImportAccount').value){$('uploadCenterMessage').textContent='Choose the account this file belongs to before continuing.';$('bankImportAccount').reportValidity();$('bankImportAccount').focus();return;}const operation=importWizard.begin();renderUploadWizard();$('uploadCenterMessage').textContent='Reading your file and preparing review…';
 try{if(await wizardPrepare()&&operation.current())importWizard.showPrepared();}
 finally{operation.finish();renderUploadWizard();}
};
$('uploadStepBack').onclick=()=>navigateImportStage(Math.max(1,importWizard.state.step-1));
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
  renderImportSubmit||=module.mountImportSubmit($('importSubmitAction'));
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
 const actions=document.querySelector('.upload-primary-actions'),kind=$('uploadKind').value;
 const transaction=['transactions','screenshot'].includes(kind),done=transaction?6:4;
 const target=transaction&&importWizard.state.step>=3?$('uploadTransactionsPanel'):kind==='balances'&&importWizard.state.step>=3?$('uploadBalancesPanel'):document.querySelector('.upload-center');
 if(actions.parentElement!==target)target.append(actions);
 const message=$('uploadCenterMessage');
 if(message.parentElement!==target)target.insertBefore(message,actions);
 const stage=activeImport,scope=ownerScopeVersion,profile=signedInUser?.id;
 const final=transaction&&importWizard.state.step===5&&stage?.status==='staged';
 $('importSubmitAction').hidden=!final;
 renderImportSubmit?.(final?{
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
 }:null);
 const visible=new Set();
 $('uploadStepBack').textContent=transaction&&importWizard.state.step===5?'Edit':'Back';
 if(importWizard.state.step>1&&importWizard.state.step<done)visible.add('uploadStepBack');
 if(!$('unifiedUploadPreview').hidden)visible.add('unifiedUploadPreview');
 if(kind==='payroll'&&importWizard.state.step<done)visible.add('uploadManualPayroll');
 if(importWizard.state.step===done)visible.add('uploadOpenDestination');
 for(const button of actions.querySelectorAll(':scope > button')){
  const show=visible.has(button.id);
  button.hidden=!show;
  button.classList.toggle('hidden',!show);
 }
}

// Reveal account and owner controls only after a file has been read.
function renderImportContext(){if(!importWizard)return;let box=$('uploadDetectedContext');if(!box){box=document.createElement('section');box.id='uploadDetectedContext';box.innerHTML='<div class="detected-context-summary"><div><span class="eyebrow">Destination</span><strong id="uploadDetectedAccount"></strong><span id="uploadDetectedOwner"></span></div><button type="button" class="text-action" id="changeUploadContext" aria-expanded="false">Change</button></div><div id="uploadContextFields" class="hidden"></div>';document.querySelector('.upload-context-grid').after(box);$('uploadContextFields').append($('uploadAccountLabel'),$('uploadOwnerLabel'));$('changeUploadContext').onclick=()=>{const fields=$('uploadContextFields'),open=fields.classList.contains('hidden');fields.classList.toggle('hidden',!open);$('changeUploadContext').setAttribute('aria-expanded',String(open));$('changeUploadContext').textContent=open?'Done':'Change';};}
const choosing=importWizard.state.step===2;box.classList.toggle('hidden',!choosing);if(!choosing)return;if(inspectedBankFile?.kind==='investment'){const n=inspectedBankFile.sources.length;$('uploadDetectedAccount').textContent=n+' investment account'+(n===1?'':'s')+' found';$('uploadDetectedOwner').textContent='Owners follow the accounts you match below';$('uploadContextFields').classList.add('hidden');$('changeUploadContext').classList.add('hidden');return;}$('changeUploadContext').classList.remove('hidden');const info=inspectedBankFile,selected=$('bankImportAccount').value,a=info?.accounts.find(a=>a.name===selected),owner=$('bankImportOwner').value,owners=a?.owners?.length?a.owners:a?.person?[a.person]:[];const kind=$('uploadKind').value;if(info&&!info.kind&&kind==='transactions')$('bankImportAccount').required=!importMappingView?.read().columns.account;const needsAccount=$('bankImportAccount').required&&!selected;const needsOwner=kind==='payroll'&&!owner;$('uploadDetectedAccount').textContent=kind==='payroll'?'Pay statement':selected||(needsAccount?'Choose the destination account':'Use accounts in file');if(selected&&kind!=='payroll')$('uploadDetectedAccount').textContent=selected;$('uploadDetectedOwner').textContent=owner?'Owner: '+owner:owners.length?'Owner'+(owners.length>1?'s':'')+': '+owners.join(' & '):'Owners from the file or matched accounts';if(needsAccount||needsOwner||!info&&['investments','receipt','screenshot'].includes(kind)){$('uploadContextFields').classList.remove('hidden');$('changeUploadContext').setAttribute('aria-expanded','true');$('changeUploadContext').textContent='Done';}}
const existingContextAccountChange=$('bankImportAccount').onchange;$('bankImportAccount').onchange=e=>{if(existingContextAccountChange)existingContextAccountChange(e);renderImportContext();};const existingContextOwnerChange=$('bankImportOwner').onchange;$('bankImportOwner').onchange=e=>{if(existingContextOwnerChange)existingContextOwnerChange(e);renderImportContext();};
const fileZone=document.querySelector('.upload-file-zone');for(const name of ['dragenter','dragover'])fileZone.addEventListener(name,e=>{if(!e.dataTransfer?.types.includes('Files'))return;e.preventDefault();fileZone.classList.add('is-dragging');});fileZone.addEventListener('dragleave',e=>{if(!fileZone.contains(e.relatedTarget))fileZone.classList.remove('is-dragging');});fileZone.addEventListener('drop',e=>{e.preventDefault();fileZone.classList.remove('is-dragging');if(importWizard.state.busy)return;const files=e.dataTransfer?.files;if(!files?.length)return;if(files.length!==1){$('uploadCenterMessage').textContent='Choose one file at a time.';return;}const transfer=new DataTransfer();transfer.items.add(files[0]);$('unifiedUploadFile').files=transfer.files;$('unifiedUploadFile').dispatchEvent(new Event('change',{bubbles:true}));});
renderImportContext();
