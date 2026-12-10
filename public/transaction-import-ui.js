let inspectedBankFile=null;
let csvImportFile=null,csvImportText='';
async function loadImportOptions(){try{const [accounts,owners,status]=await Promise.all([api(uploadScopeUrl('/api/accounts')),api('/api/owners'),api('/api/import-ai/status')]);const selected=$('bankImportAccount').value;$('bankImportAccount').innerHTML='<option value="">Choose account when missing in CSV</option>'+accounts.items.map(a=>`<option value="${esc(a.name)}">${esc(a.name)}</option>`).join('');$('bankImportAccount').value=selected;$('bankImportOwner').innerHTML='<option value="">Use source / account owner</option>'+owners.items.filter(o=>!o.value.startsWith('__')).map(o=>`<option>${esc(o.value)}</option>`).join('');$('openAiStatus').textContent=status.configured?'OpenAI configured · '+status.model:'OpenAI is not configured. Set OPENAI_API_KEY in the server’s .env file; never put a key in this chat or the browser.';$('extractScreenshot').disabled=!status.configured;}catch(e){$('openAiStatus').textContent=e.message;}}
let importMappingView,inspectionRevision=0;
$('fileInput').onchange=async event=>{
 const file=event.target.files[0];
 if(!file)return;
 csvImportFile=file;
 const text=await file.text();
 if(csvImportFile!==file)return;
 csvImportText=text;
 if(!$('bankImportOwner').dataset.explicitOverride)$('bankImportOwner').value='';
 await inspectProviderCsv();
 $('importMsg').textContent='Check the mapping, then continue to review.';
};
async function previewCsv(){if(!csvImportFile){$('importMsg').textContent='Choose a CSV first.';return;}try{$('importMsg').textContent='Preparing preview…';const header=csvImportText.split(/\r?\n/)[0].toLowerCase(),format=$('importFormat').value==='auto'?(header.includes('original statement')||header.includes('merchant')&&header.includes('category')?'monarch':'bank'):$('importFormat').value;const {columns={},accountMap={},rememberFormat=false}=importMappingView?.read()||{};const d=await post(uploadScopeUrl('/api/transaction-imports'),{csvText:csvImportText,filename:csvImportFile.name,format,bankOptions:{rememberFormat,accountMap,columns,hasHeader:$('bankHasHeader').checked,dateFormat:$('bankDateFormat').value,amountSign:$('bankAmountSign').value,account:$('bankImportAccount').value,owner:$('bankImportOwner').value||(uploadPersonValue()==='__everyone__'?'':uploadPersonValue())}});if(typeof validateUploadAccount==='function')validateUploadAccount(d.stage.rows.map(r=>r.transaction.account));activeImport=d.stage;renderImport();$('importMsg').textContent='Preview ready. Rules/history handled recognized rows. Nothing added to transactions.';loadTransactionImports();return d;}catch(e){$('importMsg').textContent=e.message;throw e;}}
$('previewCsvImport').onclick=()=>previewCsv().catch(()=>{});
$('extractScreenshot').onclick=async()=>{try{if(!$('screenshotConsent').checked)throw Error('Confirm sending this image to OpenAI.');const file=$('screenshotImportFile').files[0];if(!file)throw Error('Choose a screenshot first.');if(file.size>5*1024*1024)throw Error('Choose an image up to 5 MB.');const image=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});$('extractScreenshot').disabled=true;$('screenshotImportMsg').textContent='Extracting visible rows…';const d=await post(uploadScopeUrl('/api/screenshot-imports'),{filename:file.name,image,account:$('bankImportAccount').value,owner:$('bankImportOwner').value||(uploadPersonValue()==='__everyone__'?'':uploadPersonValue()),consent:true});activeImport=d.stage;renderImport();$('transactionImportReview').scrollIntoView({block:'start'});$('screenshotImportMsg').textContent='Draft ready. Check the source image before importing.';loadTransactionImports();}catch(e){$('screenshotImportMsg').textContent=e.message;}finally{$('extractScreenshot').disabled=false;}};
const baseRenderTransactionImport=renderImport;
renderImport=function(){baseRenderTransactionImport();const s=activeImport;if(s.status!=='staged')return;const scope=ownerScopeVersion,profile=signedInUser?.id;const root=$('transactionImportReview'),extras=document.createElement('section');const current=()=>extras.isConnected&&scope===ownerScopeVersion&&profile===signedInUser?.id&&activeImport?.id===s.id;extras.className='import-ai-tools';const unknown=s.rows.filter(r=>r.include&&!r.error&&!r.duplicate&&!r.cleanupReviewed&&!r.matchedRules.length&&!r.recognized&&!r.proposals.some(p=>p.source!=='merchant-normalization'||p.status==='pending')).length;extras.innerHTML=`<details><summary>Optional AI help · check unfamiliar names or missing categories</summary><p class="muted">No rule match does not mean a transaction is wrong. Keep useful names and categories as they are. Saved rules and statement history run first. If you choose AI, only eligible rows are sent: up to 10 with merchant lookup, or 50 without. Rows with a source category can also get a clearer merchant name. AI changes remain pending until accepted. Dates, amounts and accounts cannot be rewritten by cleanup.</p><label class="import-check"><input id="aiCleanupConsent" type="checkbox"/>Send eligible names, statement text, dates, amounts and labels to OpenAI</label><label class="import-check"><input id="merchantWebLookup" type="checkbox" checked/>Look up unfamiliar merchant names online (up to 10 rows per review; additional API usage)</label><p class="muted">Search receives merchant names only. Original statements remain unchanged. Check the suggested business before accepting.</p><button id="runImportAi">Review unrecognized rows</button><p id="importAiMsg" role="status"></p></details>${s.format==='screenshot'?`<section><h4>Verify screenshot extraction</h4><img class="screenshot-preview" src="/api/transaction-imports/${s.id}/source-image" alt="Original transaction screenshot"/><label class="import-check"><input id="verifyScreenshot" type="checkbox" ${s.imageVerified?'checked disabled':''}/>I checked the included dates, signs and amounts against the source image</label></section>`:''}<details class="merchant-rules-review"><summary>Merchant rules</summary><p>Accepted merchant-name changes are saved as merchant-only rules when you submit this import. Original statement text stays unchanged. Categories, owners and tags are not added to these rules.</p><div>${s.rows.filter(r=>r.proposals.some(p=>p.status==='accepted'&&p.changes.merchant)).map(r=>`<div class="merchant-rule-summary"><strong>${esc(r.transaction.merchant)}</strong><small>Rule ready for submission</small></div>`).join('')||'<p>No accepted merchant-name changes yet.</p>'}</div></details>`;root.prepend(extras);if(s.aiReview?.sources?.length){const sources=document.createElement('div');sources.className='merchant-lookup-sources';sources.innerHTML='<strong>Merchant lookup sources</strong> '+s.aiReview.sources.filter(v=>/^https?:\/\//.test(v.url)).map(v=>`<a href="${esc(v.url)}" target="_blank" rel="noopener noreferrer">${esc(v.title)}</a>`).join(' · ');extras.prepend(sources);}
 const chat=buildChatgptImportReview(s);extras.append(chat);
 $('runImportAi').onclick=async()=>{try{if(!$('aiCleanupConsent').checked)throw Error('Confirm sending the unrecognized rows to OpenAI.');$('runImportAi').disabled=true;const d=await post(`/api/transaction-imports/${s.id}/ai-cleanup`,{consent:true,webLookup:$('merchantWebLookup').checked});if(!current())return;activeImport=d.stage;renderImport();$('importAiMsg').textContent=d.sent+' unrecognized rows reviewed. Accept/reject suggestions below.';}catch(e){if(current())$('importAiMsg').textContent=e.message;}finally{if(current()&&$('runImportAi'))$('runImportAi').disabled=false;}};
 api('/api/import-ai/status').then(status=>{if(!current()||!$('runImportAi'))return;$('runImportAi').disabled=!status.configured||unknown===0;if(!status.configured)$('importAiMsg').textContent='Set OPENAI_API_KEY on the server to enable API cleanup. Export/import JSON review still works without it.';});
 if($('verifyScreenshot'))$('verifyScreenshot').onchange=async()=>{try{const d=await post(`/api/transaction-imports/${s.id}/verify`,{verified:true});if(!current())return;activeImport=d.stage;renderImport();}catch(e){if(current())$('stageMsg').textContent=e.message;}};

};


async function inspectProviderCsv(){
 const revision=++inspectionRevision,scope=ownerScopeVersion,owner=uploadPersonValue(),file=csvImportFile;
 const hasHeader=$('bankHasHeader').checked;
 const [info,{mountImportMapping}]=await Promise.all([
  post(uploadScopeUrl('/api/import-inspect'),{csvText:csvImportText,hasHeader}),
  import('/dashboard-assets/import-review.js')
 ]);
 if(revision!==inspectionRevision||scope!==ownerScopeVersion||file!==csvImportFile||owner!==uploadPersonValue()||hasHeader!==$('bankHasHeader').checked)return;
 let box=$('providerCsvMapping');
 if(!box){
  box=document.createElement('section');
  box.id='providerCsvMapping';
  $('uploadCsvOptions').before(box);
 }
 importMappingView||=mountImportMapping($('bankColumnMapping'),box,()=>{
  if(uploadWizardStep>=3){
   uploadWizardStep=2;
   $('uploadCenterMessage').textContent='Column mapping changed. Prepare a new review before saving.';
  }
  uploadDraftValid=false;
  renderImportContext();
 });
 inspectedBankFile=info;
 importMappingView.render(info);
 $('bankDateFormat').value=info.preset?.dateFormat||'auto';
 $('bankAmountSign').value=info.preset?.amountSign||'signed';
 syncImportDestination();
}
const renderBeforeDuplicateReview=renderImport;
renderImport=function(){
 renderBeforeDuplicateReview();
 const stage=activeImport;
 if(stage?.status!=='staged')return;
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
};
function syncImportDestination(){const info=inspectedBankFile,select=$('bankImportAccount');if(!info||$('uploadKind').value!=='transactions')return;const required=['credit','chequing'].includes(info.kind),types=info.kind==='credit'?['credit']:['checking','savings','cash'];if(required){const previous=select.value,eligible=info.accounts.filter(a=>types.includes(a.type));select.innerHTML='<option value="">Choose '+(info.kind==='credit'?'a credit card':'a cash account')+'</option>'+eligible.map(a=>`<option value="${esc(a.name)}">${esc(a.name)}</option>`).join('');if(eligible.some(a=>a.name===previous))select.value=previous;else{const bound=eligible.filter(a=>info.sources?.some(source=>(a.sourceIdentifiers||[]).some(s=>s.provider==='wealthsimple'&&s.kind===info.kind&&s.source===source.source)));if(bound.length===1)select.value=bound[0].name;else{const suggestion=eligible.find(a=>a.id===info.suggestedAccountId);if(suggestion)select.value=suggestion.name;}}}else if(select.dataset.providerRestricted==='true'){const previous=select.value;select.innerHTML='<option value="">Use accounts in file</option>'+info.accounts.map(a=>`<option value="${esc(a.name)}">${esc(a.name)}</option>`).join('');select.value=previous;}select.dataset.providerRestricted=String(required);select.required=required;select.setAttribute('aria-required',String(required));$('uploadAccountLabel').firstChild.textContent=required?(info.kind==='credit'?'Credit card to import into':'Cash account to import into'):'Account for rows without an account';let hint=$('importDestinationHint');if(!hint){hint=document.createElement('small');hint.id='importDestinationHint';hint.setAttribute('role','status');$('uploadAccountLabel').append(hint);}hint.textContent=required&&!select.value?'This file does not identify its Pulse account. Choose the account it belongs to.':'';hint.hidden=!hint.textContent;select.setAttribute('aria-describedby','importDestinationHint');const account=info.accounts.find(a=>a.name===select.value),owners=account?.owners?.length?account.owners:account?.person?[account.person]:[];if($('bankImportOwner').options[0])$('bankImportOwner').options[0].textContent=owners.length?owners.join(' & ')+' · account owner'+(owners.length>1?'s':''):'Use source / account owner';}

const importOwnerChanged=$('bankImportOwner').onchange;$('bankImportOwner').onchange=e=>{if(e.isTrusted)$('bankImportOwner').dataset.explicitOverride=$('bankImportOwner').value?'true':'';if(importOwnerChanged)importOwnerChanged(e);};
