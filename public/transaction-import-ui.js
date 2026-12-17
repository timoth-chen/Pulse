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
  activeImport=stage;renderImport();$('importMsg').textContent='Preview ready. Rules and history identified recognized rows.';
  void loadUnifiedImportHistory();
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
  activeImport=stage;renderImport();
  $('transactionImportReview').scrollIntoView({block:'start'});
  status('Draft ready. Check the source image before importing.');
  void loadUnifiedImportHistory();
 }catch(error){status(error.message);}
 finally{if(current())button.disabled=false;}
};

let sourceReviewView,unmountChatgptReview;
function clearImportReviewFeatures(){
 sourceReviewView?.unmount();
 sourceReviewView=null;
 unmountChatgptReview?.();
 unmountChatgptReview=null;
 unmountImportDuplicates?.();
 unmountImportDuplicates=null;
}
function renderImportSourceReview(s){
 const scope=ownerScopeVersion,profile=signedInUser?.id;
 const root=$('transactionImportReview'),extras=document.createElement('section'),source=document.createElement('div');
 const current=()=>extras.isConnected&&scope===ownerScopeVersion&&profile===signedInUser?.id&&activeImport?.id===s.id;
 extras.className='import-ai-tools pulse-dashboard-ui';
 const id=encodeURIComponent(s.id);
 extras.innerHTML=`<details class="merchant-rules-review"><summary>Merchant rules</summary><p>Accepted merchant-name changes become merchant-only rules when you submit this import. The source statement stays intact.</p><div>${s.rows.filter(r=>r.proposals.some(p=>p.status==='accepted'&&p.changes.merchant)).map(r=>`<div class="merchant-rule-summary"><strong>${esc(r.transaction.merchant)}</strong><small>Rule ready for submission</small></div>`).join('')||'<p>No accepted merchant-name changes yet.</p>'}</div></details>`;
 root.prepend(extras);
 extras.prepend(source);
 const chat=document.createElement('details');
 chat.className='chatgpt-import-review';
 extras.append(chat);
 const batchIds=new Set(s.cleanupBatch?.rowIds||[]), batchRows=s.rows.filter(row=>batchIds.has(row.id));
 const legacy=batchRows.flatMap(row=>row.proposals.filter(proposal=>proposal.source!=='merchant-normalization'));
 const check=()=>{if(!current())throw Error('The import view changed. Reopen the draft to continue.');};
 const endpoint='/api/transaction-imports/'+id;
 const loaded=!!s.cleanupBatch?.responseLoaded||legacy.length>0;
 unmountChatgptReview=importStageFlow.mountChatgptReview(chat,{
  id:s.id,ready:!!s.cleanupBatch,loaded,batchSize:batchIds.size,
  eligible:importStageFlow.counts(s).eligible,
  remaining:s.rows.filter(row=>!batchIds.has(row.id)&&row.include&&!row.cleanupReviewed&&!row.error&&!row.duplicate&&!row.excluded&&!row.recognized&&!row.matchedRules?.length&&!row.proposals.some(proposal=>proposal.source!=='merchant-normalization'||proposal.status==='pending')).length,
  count:s.cleanupBatch?.responseCount??legacy.length,
  pending:batchRows.reduce((total,row)=>total+row.proposals.filter(proposal=>proposal.status==='pending').length,0),
  previous:s.rows.some(row=>row.cleanupReviewed),
  async prompt(format){
   check();
   const result=await api(endpoint+'/chatgpt-prompt?format='+format);
   check();
   activeImport.cleanupBatch=result.batch;
   return result;
  },
  preview:text=>{check();return post(endpoint+'/cleanup-response/preview',{text});},
  async destination(text){check();return (await post('/api/cleanup-response/destination',{text})).destination;},
  async openDestination(destination,text){
   check();
   const {stage}=await api('/api/transaction-imports/'+encodeURIComponent(destination.id));
   check();
   activeImport=stage;
   renderImport();
   importWizard.choose('chat');
   navigateImportStage(4);
   renderUploadWizard();
   if(importWizard.state.step!==4){$('uploadCenterMessage').textContent='Opened the matching draft. Resolve its duplicates, then continue to Edit & cleanup.';return;}
   document.querySelector('.chatgpt-import-review [data-chat-response]')?.dispatchEvent(new CustomEvent('pulse-response-paste',{detail:{text}}));
  },
  async apply(text,replace){
   check();
   const {stage,count}=await post(endpoint+'/cleanup-response',{text,replace});
   check();
   activeImport=stage;
   renderImport();
   showImportRowUpdate([],count+' ChatGPT suggestion'+(count===1?'':'s')+' loaded. Review the before-and-after comparison.');
   document.querySelector(count?'.existing-update-actions':'.chatgpt-import-review [data-chat-loaded-step]')?.scrollIntoView({block:'start',behavior:'smooth'});
  },
  async finish(){
   check();
   const {stage}=await post(endpoint+'/cleanup-batch/complete',{});
   check();
   activeImport=stage;
   renderImport();
   document.querySelector('.cleanup-progress')?.scrollIntoView({block:'center',behavior:'smooth'});
   const remaining=importStageFlow.counts(stage).eligible;
   const status=document.querySelector('.chatgpt-import-review [data-chat-status]');
   if(status)status.textContent=remaining?`Batch complete. ${remaining} transactions remain.`:'Cleanup complete. Continue to Review.';
  },
  viewChanges:()=>$('pendingProposals')?.scrollIntoView({block:'start',behavior:'smooth'}),
 });
 sourceReviewView=importStageFlow.mountSourceReview(source,{
  eligible:importStageFlow.counts(s).eligible,
  sources:s.aiReview?.sources||[],
  status:()=>api('/api/import-ai/status'),
  async review(webLookup){
   if(!current()||importWizard.state.step!==4)throw Error('Open the current draft to review these rows.');
   const d=await post('/api/transaction-imports/'+id+'/ai-cleanup',{consent:true,webLookup});
   if(!current())return;
   activeImport=d.stage;
   renderImport();
   showImportRowUpdate([],d.sent+' unrecognized rows reviewed. Accept or reject suggestions below.');
  },
  screenshot:s.format==='screenshot'?{
   url:'/api/transaction-imports/'+id+'/source-image',
   verified:s.imageVerified,
   async verify(){
    if(!current())throw Error('Open the current draft to verify its screenshot.');
    const d=await post('/api/transaction-imports/'+id+'/verify',{verified:true});
    if(!current())return;
    activeImport=d.stage;renderImport();
   }
  }:undefined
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
function renderImportDuplicateReview(stage){
 const existing=stage.rows.filter(row=>row.existingReviewRequired);
 const captures=stage.rows.filter(row=>row.captureReviewRequired);
 if(!existing.length&&!captures.length)return;
 const host=$('importDuplicateReview'),scope=ownerScopeVersion,profile=signedInUser?.id;
 const stillCurrent=()=>host.isConnected&&scope===ownerScopeVersion&&profile===signedInUser?.id&&activeImport?.id===stage.id;
 const assertCurrent=()=>{if(!stillCurrent())throw Error('The owner or draft changed. Open the matching review again.');};
 unmountImportDuplicates=importDuplicateMount(host,{
  existing,captures,
  comparisons:async()=>(await api(`/api/transaction-imports/${stage.id}/matches`)).rows,
  async saveExisting(decisions){
   assertCurrent();
   const result=await post(`/api/transaction-imports/${stage.id}/match-existing`,{decisions});
   if(!stillCurrent())return;
   activeImport=result.stage;
   renderImport();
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
   renderImport();
  }
 });
}
