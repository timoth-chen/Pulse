$('uploadReceiptContext').after($('uploadCsvOptions'));
let uploadWizardStep=1,uploadAccountTarget='',uploadWizardBusy=false,uploadDraftValid=false,uploadCleanupMethod='',uploadRenderedDraft='',uploadStageIssue;
let importReviewLoading,importStageFlow,renderImportProgress,renderImportCleanup,renderImportSubmit;
function loadImportWorkspace(){
 return importReviewLoading||=import('/dashboard-assets/import-review.js').then(module=>{
  importStageFlow=module;
  return module;
 }).catch(error=>{importReviewLoading=null;throw error;});
}
function validateUploadAccount(names){if(!uploadAccountTarget)return;const normalize=s=>String(s||'').trim().toLowerCase(),other=[...new Set(names.filter(Boolean))].filter(n=>normalize(n)!==normalize(uploadAccountTarget));if(other.length)throw Error('This file contains other accounts ('+other.slice(0,3).join(', ')+'). Use main Imports for a multi-account file. No financial records were saved.');}
function renderUploadWizard(){
 $('view-import').dataset.uploadStep=uploadWizardStep;const kind=$('uploadKind').value,csv=kind==='transactions',file=$('unifiedUploadFile').files[0];
 const transaction=['transactions','screenshot'].includes(kind),done=transaction?6:4;
 if(renderImportProgress){
  const counts=transaction&&activeImport?importStageFlow.counts(activeImport):null;
  const issue=uploadStageIssue||(uploadWizardStep===3&&counts?.unresolved||uploadWizardStep===4&&counts?.pending?'attention':undefined);
  renderImportProgress({transaction,step:uploadWizardStep,busy:uploadWizardBusy,hasFile:!!file,draftValid:uploadDraftValid,issue,navigate:step=>{
   if(step===2&&uploadWizardStep===1)return $('unifiedUploadPreview').onclick();
   navigateImportStage(step);
  }});
 }
 $('uploadDestination').textContent=uploadAccountTarget?'Importing into: '+uploadAccountTarget:'Import to your accounts';
 $('uploadSelectedFile').textContent=file?'✓ '+file.name+' · '+(file.size/1024).toFixed(1)+' KB · file selected':'No file selected';
 $('uploadPerson').disabled=uploadWizardBusy;$('uploadOwnerLabel').classList.toggle('hidden',$('uploadKind').value!=='payroll'||uploadPersonValue()!=='__everyone__');
 $('uploadKind').disabled=!!uploadAccountTarget||uploadWizardBusy;
 $('bankImportAccount').disabled=!!uploadAccountTarget||uploadWizardBusy;
 $('unifiedUploadFile').disabled=uploadWizardBusy;
 $('uploadCsvOptions').open=csv&&uploadWizardStep===2;
 $('uploadCsvOptions').classList.toggle('hidden',!csv||uploadWizardStep!==2);
 $('transactionImportReview').classList.toggle('hidden',uploadWizardStep<3);
 $('uploadTransactionsPanel').classList.toggle('hidden',!['transactions','screenshot'].includes(kind)||uploadWizardStep<3);
 $('uploadBalancesPanel').classList.toggle('hidden',kind!=='balances'||uploadWizardStep<3);
 $('uploadStepBack').classList.toggle('hidden',uploadWizardStep<2||uploadWizardStep===done);
 $('unifiedUploadPreview').hidden=kind==='screenshot'&&uploadWizardStep<3||uploadWizardStep>=done||transaction&&uploadWizardStep===5;
 $('unifiedUploadPreview').disabled=(!file&&!uploadDraftValid)||uploadWizardBusy||transaction&&uploadWizardStep===5;
 $('unifiedUploadPreview').textContent=uploadWizardBusy?'Reading file…':uploadWizardStep===1?'Continue':transaction&&uploadWizardStep===3?'Continue to editing':transaction&&uploadWizardStep===4?'Review import':'Continue';
 $('uploadStepBack').disabled=uploadWizardBusy;$('previewCsvImport').classList.toggle('hidden',uploadWizardStep<3);
 $('view-import').setAttribute('aria-busy',String(uploadWizardBusy));
 const choosing=uploadWizardStep<=2;document.querySelector('.upload-context-grid').classList.toggle('hidden',!choosing);document.querySelector('.upload-file-zone').classList.toggle('hidden',uploadWizardStep!==1);$('uploadKindHelp').classList.toggle('hidden',!choosing);$('uploadHostStatus').classList.toggle('hidden',!choosing);$('uploadOpenDestination').classList.toggle('hidden',uploadWizardStep!==done);
 syncImportDestination();renderImportContext();$('uploadOwnerLabel').classList.toggle('hidden',$('uploadKind').value!=='payroll'||uploadPersonValue()!=='__everyone__');$('providerCsvMapping')?.classList.toggle('hidden',uploadWizardStep!==2||!inspectedBankFile);renderCleanupStage();syncImportFooter();
}
const wizardUpdateKind=updateUploadKind;updateUploadKind=function(){wizardUpdateKind();renderUploadWizard();};
const wizardOpenUpload=openUploadCenter;openUploadCenter=function(kind='transactions',context={}){if(context.owner&&Array.from($('uploadPerson').options).some(o=>o.value===context.owner))$('uploadPerson').value=context.owner;uploadAccountTarget=context.accountOnly?context.account||'':'';uploadWizardStep=1;uploadStageIssue=undefined;uploadDraftValid=false;inspectedBankFile=null;wizardOpenUpload(kind,context);renderUploadWizard();};
const wizardKindChange=$('uploadKind').onchange;$('uploadKind').onchange=()=>{uploadWizardStep=1;uploadStageIssue=undefined;uploadDraftValid=false;wizardKindChange();renderUploadWizard();};
const wizardFileChange=$('unifiedUploadFile').onchange;$('unifiedUploadFile').onchange=()=>{++inspectionRevision;csvImportFile=null;csvImportText='';importMappingView?.render(null);uploadWizardStep=1;uploadStageIssue=undefined;uploadDraftValid=false;inspectedBankFile=null;$('uploadContextFields')?.classList.add('hidden');if($('changeUploadContext')){$('changeUploadContext').textContent='Change';$('changeUploadContext').setAttribute('aria-expanded','false');}wizardFileChange();$('uploadCenterMessage').textContent='Ready to continue.';renderUploadWizard();};
const wizardPrepare=$('unifiedUploadPreview').onclick;$('unifiedUploadPreview').onclick=async()=>{
 if(uploadWizardBusy)return;uploadStageIssue=undefined;if(uploadWizardStep<=2&&!uploadPersonValue()){$('uploadCenterMessage').textContent='Choose who this upload is for.';$('uploadPerson').focus();return;}if([3,4].includes(uploadWizardStep)&&['transactions','screenshot'].includes($('uploadKind').value)){navigateImportStage(uploadWizardStep+1);return;}if(uploadWizardStep===2&&uploadDraftValid){navigateImportStage(3);return;}const file=$('unifiedUploadFile').files[0];if(!file)return;const kind=$('uploadKind').value;
 if(uploadWizardStep===1){
  const limit=['receipt','screenshot'].includes(kind)?5:8;
  if(file.size>limit*1024*1024){$('uploadCenterMessage').textContent=`Choose a file up to ${limit} MB.`;return;}
  const scope=ownerScopeVersion,profile=signedInUser?.id;
  const current=()=>scope===ownerScopeVersion&&profile===signedInUser?.id&&file===$('unifiedUploadFile').files[0];
  uploadWizardBusy=true;renderUploadWizard();$('uploadCenterMessage').textContent='Checking the file…';
  try{
   let investmentSources=0,inspection;
   if(/\.csv$/i.test(file.name)&&['transactions','investments'].includes(kind)){
    const text=await file.text();
    if(!current())return;
    const hasHeader=$('bankHasHeader').checked,info=await post(uploadScopeUrl('/api/import-inspect'),{csvText:text,hasHeader});
    inspection={text,info,hasHeader};
    if(!current())return;
    if(info.kind==='investment'){
     investmentSources=info.sources.length;
     $('uploadKind').value='transactions';uploadCenterContext=null;
     if(investmentSources>1){uploadAccountTarget='';$('bankImportAccount').value='';$('bankImportOwner').value='';}
     history.replaceState({},'','/import?type=transactions');updateUploadKind();
    }
   }
   if($('uploadKind').value==='transactions')await readTransactionCsv(file,inspection);
   if(!current())return;
   uploadDraftValid=false;uploadWizardStep=2;
   $('uploadCenterMessage').textContent=investmentSources&&kind==='investments'?`${investmentSources} investment accounts detected. Match each account next.`:'Check the details below.';
  }catch(error){
   if(current()){uploadStageIssue='failed';$('uploadCenterMessage').textContent=`Couldn't check this file. ${error.message} Choose Continue to retry.`;}
  }finally{
   uploadWizardBusy=false;renderUploadWizard();
  }
  return;
 }
 if(uploadWizardStep===2&&inspectedBankFile?.kind==='investment'){const maps=[...document.querySelectorAll('[data-provider-account]')],missing=maps.find(el=>!el.value);if(missing){$('uploadCenterMessage').textContent='Choose a destination for each of the '+maps.length+' investment accounts.';missing.focus();return;}if(new Set(maps.map(el=>el.value)).size!==maps.length){$('uploadCenterMessage').textContent='Choose a different Pulse account for each source account.';return;}}
 if(uploadWizardStep===2&&$('bankImportAccount').required&&!$('bankImportAccount').value){$('uploadCenterMessage').textContent='Choose the account this file belongs to before continuing.';$('bankImportAccount').reportValidity();$('bankImportAccount').focus();return;}uploadWizardBusy=true;renderUploadWizard();$('uploadCenterMessage').textContent='Reading your file and preparing review…';
 try{await wizardPrepare();const message=$('uploadCenterMessage').textContent;if(/ready|received|already been imported/.test(message)||kind==='investments'&&document.querySelector('dialog[open]'))uploadWizardStep=3;}finally{uploadWizardBusy=false;renderUploadWizard();}
};
$('uploadStepBack').onclick=()=>navigateImportStage(Math.max(1,uploadWizardStep-1));
function clearImportReview(){
 importReviewView?.unmount();
 importReviewView=null;
 if(typeof sourceReviewView!=='undefined'){sourceReviewView?.unmount();sourceReviewView=null;}
 unmountImportDuplicates?.();
 unmountImportDuplicates=null;
 activeImport=null;
 uploadRenderedDraft='';
 uploadWizardStep=1;
 uploadDraftValid=false;
 ++inspectionRevision;
 inspectedBankFile=null;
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
 wizardRenderImport();if(!$('view-import').classList.contains('hidden')){if(uploadRenderedDraft!==activeImport?.id){uploadCleanupMethod=sessionStorage.getItem('pulse-cleanup-choice:'+activeImport.id)||(activeImport.cleanupBatch||activeImport.rows.some(r=>r.cleanupReviewed)?'chat':'');uploadWizardStep=3;uploadRenderedDraft=activeImport?.id;}uploadDraftValid=true;uploadWizardStep=activeImport?.status==='staged'?Math.max(3,uploadWizardStep):6;if(uploadWizardStep===6)$('uploadCenterMessage').textContent=activeImport?.providerKind==='investment'?'✓ Investment activity saved separately. Open Investments to review it.':'✓ Import complete. Your transactions have been saved.';renderUploadWizard();}};
new MutationObserver(()=>{if(/Balances saved|Pay statement saved|Document attached/.test($('uploadCenterMessage').textContent)){uploadWizardStep=4;renderUploadWizard();}}).observe($('uploadCenterMessage'),{childList:true,subtree:true,characterData:true});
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

function resetMainImportWizard(){uploadAccountTarget='';uploadWizardStep=1;uploadStageIssue=undefined;uploadDraftValid=false;$('unifiedUploadFile').value='';$('bankImportAccount').value='';$('uploadCenterMessage').textContent='';renderUploadWizard();}
for(const id of ['bankImportAccount','bankImportOwner','bankDateFormat','bankAmountSign','bankHasHeader']){const el=$(id),previous=el.onchange;el.onchange=event=>{if(previous)previous(event);if(uploadWizardStep>=3){uploadDraftValid=false;uploadWizardStep=2;$('uploadCenterMessage').textContent='Import details changed. Prepare a new review before saving.';renderUploadWizard();}};}

function navigateImportStage(step){
 if(uploadWizardBusy||step>=3&&!uploadDraftValid)return;
 const transaction=['transactions','screenshot'].includes($('uploadKind').value);
 if(transaction&&step>=4){
  const reason=importStageFlow.block(activeImport,step,{
   matchesDirty:!!document.querySelector('.provider-match-review[data-dirty=true]'),
   editOpen:!!document.querySelector('.pulse-import-inline'),
   cleanupMethod:uploadCleanupMethod,
  });
  if(reason){uploadStageIssue='attention';$('uploadCenterMessage').textContent=reason;renderUploadWizard();return;}
 }
 uploadWizardStep=step;
 uploadStageIssue=undefined;
 $('uploadCenterMessage').textContent='';
 renderUploadWizard();
 $('uploadSteps').scrollIntoView({block:'start',behavior:'smooth'});
}
function renderCleanupStage(){
 const stage=activeImport,guide=$('importCleanupGuide');
 const inReview=['transactions','screenshot'].includes($('uploadKind').value)&&stage?.status==='staged'&&uploadWizardStep>=3;
 guide.hidden=!inReview;
 if(!inReview){renderImportCleanup?.(null);return;}
 const root=$('transactionImportReview'),extras=root.querySelector('.import-ai-tools');
 if(!extras)return;
 const {rows}=stage,scope=ownerScopeVersion,profile=signedInUser?.id;
 const current=()=>scope===ownerScopeVersion&&profile===signedInUser?.id&&stage.id===activeImport?.id&&uploadWizardStep===4;
 renderImportCleanup?.({
  draftId:stage.id,step:uploadWizardStep,counts:importStageFlow.counts(stage),
  progress:importStageFlow.cleanupProgress(stage),method:uploadCleanupMethod,
  investment:stage.providerKind==='investment',
  choose(method){
   if(!current())return;
   uploadCleanupMethod=method;
   sessionStorage.setItem('pulse-cleanup-choice:'+stage.id,method);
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
 const editing=uploadWizardStep===4;extras.classList.toggle('hidden',!editing);
 for(const d of details){const show=editing&&(d===chat&&uploadCleanupMethod==='chat'||d===rules&&rows.some(r=>r.proposals.some(p=>p.status==='accepted'&&p.changes.merchant)));d.classList.toggle('hidden',!show);if(d!==rules)d.open=!!show;}

 sourceReviewView?.render(editing&&uploadCleanupMethod==='api');
 $('importDuplicateReview')?.classList.toggle('hidden',uploadWizardStep!==3);
 const table=root.querySelector('.import-preview-scroll');if(table)table.classList.toggle('hidden',![4,5].includes(uploadWizardStep));
 $('pendingProposals')?.classList.toggle('hidden',!editing);
 importReviewView?.render(editing);
 const sourceHeading=[...root.children].find(e=>e.tagName==='H3');if(sourceHeading){sourceHeading.classList.toggle('hidden',uploadWizardStep!==5);sourceHeading.textContent=activeImport.filename;sourceHeading.nextElementSibling?.classList.add('hidden');}
}

// Keep file interpretation controls available without leading with them.
const bankAdvanced=document.createElement('details');bankAdvanced.className='bank-advanced';bankAdvanced.innerHTML='<summary>Date & amount settings</summary><div class="formgrid"></div>';$('bankColumnMapping').after(bankAdvanced);for(const control of ['bankDateFormat','bankAmountSign'])bankAdvanced.querySelector('.formgrid').append($(control).closest('label'));$('importFormat').closest('label').classList.add('hidden');$('bankHasHeader').onchange=async()=>{if(csvImportText)try{await inspectProviderCsv();}catch(error){$('importMsg').textContent=error.message;}};

const destinationChanged=$('bankImportAccount').onchange;$('bankImportAccount').onchange=e=>{if(destinationChanged)destinationChanged(e);syncImportDestination();if($('bankImportAccount').value)$('uploadCenterMessage').textContent='Account selected. Continue to review.';};

function syncImportFooter(){
 const actions=document.querySelector('.upload-primary-actions'),kind=$('uploadKind').value;
 const transaction=['transactions','screenshot'].includes(kind),done=transaction?6:4;
 const target=transaction&&uploadWizardStep>=3?$('uploadTransactionsPanel'):kind==='balances'&&uploadWizardStep>=3?$('uploadBalancesPanel'):document.querySelector('.upload-center');
 if(actions.parentElement!==target)target.append(actions);
 const message=$('uploadCenterMessage');
 if(message.parentElement!==target)target.insertBefore(message,actions);
 const stage=activeImport,scope=ownerScopeVersion,profile=signedInUser?.id;
 const final=transaction&&uploadWizardStep===5&&stage?.status==='staged';
 $('importSubmitAction').hidden=!final;
 renderImportSubmit?.(final?{
  draftId:stage.id,disabled:uploadWizardBusy||!!importStageFlow.block(stage,5,{cleanupMethod:uploadCleanupMethod}),
  submit(){
   const current=()=>stage.id===activeImport?.id&&scope===ownerScopeVersion&&profile===signedInUser?.id;
   const endpoint='/api/transaction-imports/'+encodeURIComponent(stage.id);
   return importStageFlow.submitReview({
    current,
    blocked:()=>uploadWizardBusy||!!importStageFlow.block(activeImport,5,{cleanupMethod:uploadCleanupMethod}),
    busy:value=>{uploadWizardBusy=value;renderUploadWizard();},
    commit:async()=>(await post(endpoint+'/commit')).stage,
    recover:async()=>(await api(endpoint)).stage,
    async saved(submitted){
     activeImport=submitted;
     renderImport();
     await refreshAccounts();
     if(!current())return;
     loadDashboard();
     loadTransactionImports();
     await finishImportDestination();
    },
   });
  }
 }:null);
 const visible=new Set();
 $('uploadStepBack').textContent=transaction&&uploadWizardStep===5?'Edit':'Back';
 if(uploadWizardStep>1&&uploadWizardStep<done)visible.add('uploadStepBack');
 if(!$('unifiedUploadPreview').hidden)visible.add('unifiedUploadPreview');
 if(kind==='payroll'&&uploadWizardStep<done)visible.add('uploadManualPayroll');
 if(uploadWizardStep===done)visible.add('uploadOpenDestination');
 for(const button of actions.querySelectorAll(':scope > button')){
  const show=visible.has(button.id);
  button.hidden=!show;
  button.classList.toggle('hidden',!show);
 }
}

// Reveal account and owner controls only after a file has been read.
function renderImportContext(){let box=$('uploadDetectedContext');if(!box){box=document.createElement('section');box.id='uploadDetectedContext';box.innerHTML='<div class="detected-context-summary"><div><span class="eyebrow">Destination</span><strong id="uploadDetectedAccount"></strong><span id="uploadDetectedOwner"></span></div><button type="button" class="text-action" id="changeUploadContext" aria-expanded="false">Change</button></div><div id="uploadContextFields" class="hidden"></div>';document.querySelector('.upload-context-grid').after(box);$('uploadContextFields').append($('uploadAccountLabel'),$('uploadOwnerLabel'));$('changeUploadContext').onclick=()=>{const fields=$('uploadContextFields'),open=fields.classList.contains('hidden');fields.classList.toggle('hidden',!open);$('changeUploadContext').setAttribute('aria-expanded',String(open));$('changeUploadContext').textContent=open?'Done':'Change';};}
const choosing=uploadWizardStep===2;box.classList.toggle('hidden',!choosing);if(!choosing)return;if(inspectedBankFile?.kind==='investment'){const n=inspectedBankFile.sources.length;$('uploadDetectedAccount').textContent=n+' investment account'+(n===1?'':'s')+' found';$('uploadDetectedOwner').textContent='Owners follow the accounts you match below';$('uploadContextFields').classList.add('hidden');$('changeUploadContext').classList.add('hidden');return;}$('changeUploadContext').classList.remove('hidden');const info=inspectedBankFile,selected=$('bankImportAccount').value,a=info?.accounts.find(a=>a.name===selected),owner=$('bankImportOwner').value,owners=a?.owners?.length?a.owners:a?.person?[a.person]:[];const kind=$('uploadKind').value;if(info&&!info.kind&&kind==='transactions')$('bankImportAccount').required=!importMappingView?.read().columns.account;const needsAccount=$('bankImportAccount').required&&!selected;const needsOwner=kind==='payroll'&&!owner;$('uploadDetectedAccount').textContent=kind==='payroll'?'Pay statement':selected||(needsAccount?'Choose the destination account':'Use accounts in file');if(selected&&kind!=='payroll')$('uploadDetectedAccount').textContent=selected;$('uploadDetectedOwner').textContent=owner?'Owner: '+owner:owners.length?'Owner'+(owners.length>1?'s':'')+': '+owners.join(' & '):'Owners from the file or matched accounts';if(needsAccount||needsOwner||!info&&['investments','receipt','screenshot'].includes(kind)){$('uploadContextFields').classList.remove('hidden');$('changeUploadContext').setAttribute('aria-expanded','true');$('changeUploadContext').textContent='Done';}}
const existingContextAccountChange=$('bankImportAccount').onchange;$('bankImportAccount').onchange=e=>{if(existingContextAccountChange)existingContextAccountChange(e);renderImportContext();};const existingContextOwnerChange=$('bankImportOwner').onchange;$('bankImportOwner').onchange=e=>{if(existingContextOwnerChange)existingContextOwnerChange(e);renderImportContext();};
const fileZone=document.querySelector('.upload-file-zone');for(const name of ['dragenter','dragover'])fileZone.addEventListener(name,e=>{if(!e.dataTransfer?.types.includes('Files'))return;e.preventDefault();fileZone.classList.add('is-dragging');});fileZone.addEventListener('dragleave',e=>{if(!fileZone.contains(e.relatedTarget))fileZone.classList.remove('is-dragging');});fileZone.addEventListener('drop',e=>{e.preventDefault();fileZone.classList.remove('is-dragging');if(uploadWizardBusy)return;const files=e.dataTransfer?.files;if(!files?.length)return;if(files.length!==1){$('uploadCenterMessage').textContent='Choose one file at a time.';return;}const transfer=new DataTransfer();transfer.items.add(files[0]);$('unifiedUploadFile').files=transfer.files;$('unifiedUploadFile').dispatchEvent(new Event('change',{bubbles:true}));});
renderImportContext();


async function finishImportDestination(){const stage=activeImport,result=stage.result||{};if(stage.providerKind==='investment')goView('investments');else if(uploadAccountTarget){const account=accountsCache.find(a=>a.name===uploadAccountTarget);if(account)await openAccountDetail('account:'+account.id);else goView('transactions');}else goView('transactions');let notice=$('importSavedNotice');if(!notice){notice=document.createElement('div');notice.id='importSavedNotice';notice.className='import-saved-notice';notice.setAttribute('role','status');document.body.append(notice);}notice.replaceChildren();const text=document.createElement('span');text.textContent=stage.providerKind==='investment'?'✓ Investment activity saved · '+(result.investmentActivities||0)+' new · '+((result.investmentReconciliation||[]).some(r=>r.needsReview)?'Holdings updates need review in Investments':(result.investmentReconciliation||[]).some(r=>r.applied)?'Holdings and cash updated':'Open an account to review & apply its history'):'✓ Import saved · '+(result.imported||0)+' new · '+(result.updated||0)+' updated';const close=document.createElement('button');close.className='ghost';close.textContent='×';close.setAttribute('aria-label','Dismiss import confirmation');close.onclick=()=>notice.remove();notice.append(text,close);setTimeout(()=>notice.remove(),10000);}
