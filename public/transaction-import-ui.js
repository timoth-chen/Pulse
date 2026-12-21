let inspectedBankFile=null;
let csvImportFile=null,csvImportText='';
async function loadImportAiStatus(){
 try{
  const status=await api('/api/import-ai/status');
  $('openAiStatus').textContent=status.configured?'OpenAI configured · '+status.model:'OpenAI is not configured on this server.';
  $('extractScreenshot').disabled=!status.configured;
 }catch(error){$('openAiStatus').textContent=error.message;}
}
let importMappingView,inspectionRevision=0;
async function readTransactionCsv(file,known){
 if(!file)return;
 const scope=ownerScopeVersion,profile=signedInUser?.id;
 csvImportFile=file;
 const text=known?.text??await file.text();
 const current=()=>csvImportFile===file&&scope===ownerScopeVersion&&profile===signedInUser?.id;
 if(!current())return;
 csvImportText=text;
 if(!uploadSelection().explicitOwner)importSetup.write({owner:''});
 await inspectProviderCsv(known);
 if(current())$('importMsg').textContent='Check the mapping, then continue to review.';
}

async function previewCsv(){
 const file=csvImportFile,version=inspectionRevision,scope=ownerScopeVersion,profile=signedInUser?.id;
 if(!file){$('importMsg').textContent='Choose a CSV first.';return;}
 const configuration=()=>JSON.stringify([uploadSelection().account,uploadSelection().owner,uploadPersonValue(),
  uploadSelection().hasHeader,uploadSelection().dateFormat,uploadSelection().amountSign,importMappingView?.read()]);
 const snapshot=configuration();
 const current=()=>activePulseView==='import'&&file===csvImportFile&&version===inspectionRevision&&
  scope===ownerScopeVersion&&profile===signedInUser?.id&&snapshot===configuration();
 try{
  $('importMsg').textContent='Preparing preview…';
  const {columns={},accountMap={},rememberFormat=false}=importMappingView?.read()||{};
  const {stage}=await post(uploadScopeUrl('/api/transaction-imports'),{csvText:csvImportText,filename:file.name,format:'bank',bankOptions:{
   rememberFormat,accountMap,columns,hasHeader:uploadSelection().hasHeader,dateFormat:uploadSelection().dateFormat,amountSign:uploadSelection().amountSign,
   account:uploadSelection().account,owner:uploadSelection().owner||(uploadPersonValue()==='__everyone__'?'':uploadPersonValue()),
  }});
  if(!current())return;
  const module=await loadImportWorkspace();
  const {requireUploadAccount}=await module.loadUploadRouting();
  if(!current())return;
  requireUploadAccount(importWizard.state.target,stage.rows.map(row=>row.transaction.account));
  activeImport=stage;pulse.importReviewLifecycle.render();$('importMsg').textContent='Preview ready. Rules and history identified recognized rows.';
  void pulse.loadUnifiedImportHistory();
  return {stage};
 }catch(error){if(current())$('importMsg').textContent=error.message;throw error;}
}
$('extractScreenshot').onclick=async()=>{
 const button=$('extractScreenshot'),input=$('screenshotImportFile'),consent=$('screenshotConsent');
 const file=input.files[0],scope=ownerScopeVersion,profile=signedInUser?.id,owner=uploadPersonValue(),account=uploadSelection().account;
 const current=()=>activePulseView==='import'&&scope===ownerScopeVersion&&profile===signedInUser?.id&&
  file===input.files[0]&&owner===uploadPersonValue()&&account===uploadSelection().account;
 const status=message=>{if(current())$('screenshotImportMsg').textContent=message;};
 try{
  if(!consent.checked)throw Error('Confirm sending this image to OpenAI.');
  if(!file)throw Error('Choose a screenshot first.');
  if(file.size>5*1024*1024)throw Error('Choose an image up to 5 MB.');
  button.disabled=true;status('Extracting visible rows…');
  const module=await loadImportWorkspace();
  const image=await (await module.loadUploadRouting()).readUploadDataURL(file);
  if(!current()||!consent.checked)return;
  const {stage}=await post(uploadScopeUrl('/api/screenshot-imports'),{
   filename:file.name,image,account,owner:uploadSelection().owner||(owner==='__everyone__'?'':owner),consent:true,
  });
  if(!current())return;
  activeImport=stage;pulse.importReviewLifecycle.render();
  $('transactionImportReview').scrollIntoView({block:'start'});
  status('Draft ready. Check the source image before importing.');
  void pulse.loadUnifiedImportHistory();
 }catch(error){status(error.message);}
 finally{if(current())button.disabled=false;}
};

let cleanupIntegrations,unmountImportDuplicates;
function clearImportReviewFeatures(){
 cleanupIntegrations?.unmount();
 cleanupIntegrations=null;
 unmountImportDuplicates?.();
 unmountImportDuplicates=null;
}
function renderImportSourceReview(draft){
 const scope=ownerScopeVersion,profile=signedInUser?.id,person=uploadPersonValue();
 const root=$('transactionImportReview'),extras=document.createElement('section');
 const current=()=>extras.isConnected&&scope===ownerScopeVersion&&profile===signedInUser?.id&&person===uploadPersonValue()&&activePulseView==='import'&&activeImport?.id===draft.id;
 extras.className='import-ai-tools pulse-dashboard-ui';
 root.prepend(extras);
 cleanupIntegrations=importStageFlow.mountCleanupIntegrations(extras,draft,{
  read:api,send:post,current,connectedStage:()=>importWizard.state.step===4,
  rememberBatch:batch=>{activeImport.cleanupBatch=batch;},
  replace(stage){activeImport=stage;pulse.importReviewLifecycle.render();},
  redirect(stage){
   activeImport=stage;
   pulse.importReviewLifecycle.render();
   importWizard.choose('chat');
   navigateImportStage(4);
   renderUploadWizard();
   if(importWizard.state.step===4)return true;
   $('uploadCenterMessage').textContent='Opened the matching draft. Resolve its duplicates, then continue to Edit & cleanup.';
   return false;
  },
  message:text=>pulse.importReviewLifecycle.markRows([],text),
 });
}

async function inspectProviderCsv(known){
 const revision=++inspectionRevision,scope=ownerScopeVersion,owner=uploadPersonValue(),file=csvImportFile;
 const hasHeader=uploadSelection().hasHeader;
 const [info,{mountImportMapping}]=await Promise.all([
  known?.info&&known.hasHeader===hasHeader?known.info:post(uploadScopeUrl('/api/import-inspect'),{csvText:csvImportText,hasHeader}),
  import('/dashboard-assets/import-review.js')
 ]);
 if(revision!==inspectionRevision||scope!==ownerScopeVersion||file!==csvImportFile||owner!==uploadPersonValue()||hasHeader!==uploadSelection().hasHeader)return;
 importMappingView||=mountImportMapping($('bankColumnMapping'),$('providerCsvMapping'),()=>{
  if(importWizard.invalidateMapping()){
   $('uploadCenterMessage').textContent='Column mapping changed. Prepare a new review before saving.';
  }
  renderImportContext();
 });
 inspectedBankFile=info;
 importMappingView.render(info);
 importSetup.write({
  dateFormat:info.preset?.dateFormat||'auto',
  amountSign:info.preset?.amountSign||'signed',
  account:importStageFlow.suggestedDestination(uploadSelection(),info),
 });
 renderImportContext();
}
function renderImportDuplicateReview(stage,mountDuplicate){
 const existing=stage.rows.filter(row=>row.existingReviewRequired);
 const captures=stage.rows.filter(row=>row.captureReviewRequired);
 if(!existing.length&&!captures.length)return;
 const host=$('importDuplicateReview'),scope=ownerScopeVersion,profile=signedInUser?.id,person=uploadPersonValue();
 const stillCurrent=()=>host.isConnected&&scope===ownerScopeVersion&&profile===signedInUser?.id&&person===uploadPersonValue()&&activePulseView==='import'&&activeImport?.id===stage.id;
 const assertCurrent=()=>{if(!stillCurrent())throw Error('The owner or draft changed. Open the matching review again.');};
 unmountImportDuplicates=mountDuplicate(host,{
  existing,captures,
  comparisons:async()=>{assertCurrent();const result=await api(`/api/transaction-imports/${stage.id}/matches`);assertCurrent();return result.rows;},
  async saveExisting(decisions){
   assertCurrent();
   const result=await post(`/api/transaction-imports/${stage.id}/match-existing`,{decisions});
   if(!stillCurrent())return;
   activeImport=result.stage;
   pulse.importReviewLifecycle.render();
   const pending=result.stage.rows.filter(row=>row.existingReviewRequired&&!row.existingDecision).length;
   const status=document.querySelector('[data-match-status]');
   if(status)status.textContent=pending?`${result.decided} confirmed. ${pending} still need review.`:'All matching decisions confirmed.';
  },
  async saveCaptures(choices){
   for(const {id,value} of choices){
    assertCurrent();
    const result=await post(`/api/transaction-imports/${stage.id}/rows/${id}/match-capture`,{transactionId:value==='new'?'':value,keepSeparate:value==='new'});
    if(!stillCurrent())return;
    activeImport=result.stage;
   }
   pulse.importReviewLifecycle.render();
  }
 });
}
