function uploadPersonValue(){return document.getElementById('uploadPerson')?.value||'';}
function uploadScopeUrl(url){const owner=uploadPersonValue(),u=new URL(url,location.origin);if(owner){u.searchParams.set('importOwner',owner);u.searchParams.set('scopeOwner',owner==='__everyone__'?'':owner);}return u.pathname+u.search;}
let importDestinationLoad;
async function loadImportPersonOptions(useDefault){
 const workspace=await loadImportWorkspace();
 const {connectImportDestination}=await workspace.loadUploadRouting();
 importDestinationLoad||=connectImportDestination({
  person:$('uploadPerson'),account:$('bankImportAccount'),owner:$('bankImportOwner'),
  readPeople:async()=> (await api('/api/owners')).items,
  readAccounts:async()=> (await api(uploadScopeUrl('/api/accounts'))).items,
  defaultPerson:()=>activeOwnerName()||signedInUser?.name||'',
  resetDraft:()=>{clearImportReview();uploadCenterContext=null;},
  applyAccounts:items=>{if(inspectedBankFile)inspectedBankFile.accounts=items;syncImportDestination();},
  announce:message=>{$('uploadCenterMessage').textContent=message;},changed:renderUploadWizard,
  scopeVersion:()=>ownerScopeVersion,
 });
 await importDestinationLoad(useDefault);
}
let uploadCenterContext=null,uploadCenterVersion=0,receiptSearchVersion=0,uploadHostCapabilities=null,uploadCenterScope=null;
const uploadKinds={investments:{accept:'.csv,application/pdf,image/png,image/jpeg',hint:'Holdings CSV, PDF, PNG or JPEG · up to 8 MB',help:'Choose one investment account. Holdings CSV rows and account values are reviewed before saving. PDF/photos are saved as dated, verified account snapshots; no trades or cash transactions are created.',destination:'View investments →'},transactions:{accept:'.csv,text/csv',hint:'CSV · bank export · up to 8 MB',help:'Bank exports and Pulse CSVs welcome. We’ll help match the columns and check for existing transactions.',destination:'View transactions →'},balances:{accept:'.csv,text/csv',hint:'CSV · Date, Balance, and optionally Account · up to 8 MB',help:'Choose an account only if the CSV has no account names. Multi-account files are mapped one account at a time during review. Balances do not create transactions.',destination:'View accounts →'},payroll:{accept:'application/pdf,image/png,image/jpeg',hint:'PDF, PNG or JPEG · up to 8 MB · up to 20 PDF pages',help:'Choose the employee who owns this pay stub. Employer and figures are checked during review. A bank account is not required; match the net-pay deposit afterward.',destination:'View payroll →'},screenshot:{accept:'image/png,image/jpeg,image/webp',hint:'PNG, JPEG or WebP · up to 5 MB',help:'Assign the account for these transaction rows. This optional reader requires separate consent to use external AI. CSV is preferable when available.',destination:'View transactions →'},receipt:{accept:'application/pdf,image/png,image/jpeg,image/webp',hint:'PDF or photo · up to 5 MB',help:'Choose the existing purchase this document belongs to. Its account and owner are retained. This adds an attachment, not a second expense.',destination:'View transaction →'}};
function updateUploadKind(){const kind=$('uploadKind').value,config=uploadKinds[kind];if($('bankImportAccount').options[0])$('bankImportAccount').options[0].textContent=kind==='receipt'?'All accounts':['screenshot','investments'].includes(kind)?'Choose an account':'Use accounts in file';if($('bankImportOwner').options[0])$('bankImportOwner').options[0].textContent=kind==='payroll'?'Choose owner':'Use source / account owner';$('unifiedUploadFile').accept=config.accept;$('uploadFileHint').textContent=config.hint;$('uploadKindHelp').textContent=config.help;$('uploadAccountLabel').classList.toggle('hidden',kind==='payroll');$('uploadOwnerLabel').classList.toggle('hidden',kind==='receipt');$('uploadAccountLabel').firstChild.textContent=kind==='receipt'?'Filter transactions by account':kind==='investments'?'Investment account':kind==='screenshot'?'Account for screenshot rows':'Account for rows without an account';$('uploadOwnerLabel').firstChild.textContent=kind==='payroll'?'Pay-stub owner':'Owner for rows without an owner';$('uploadManualPayroll').classList.toggle('hidden',kind!=='payroll');$('uploadOpenDestination').textContent=config.destination;$('uploadReceiptContext').classList.toggle('hidden',kind!=='receipt');$('uploadTransactionsPanel').classList.toggle('hidden',!['transactions','screenshot'].includes(kind));$('uploadBalancesPanel').classList.toggle('hidden',kind!=='balances');$('uploadScreenshotPanel').classList.toggle('hidden',kind!=='screenshot');$('uploadCsvOptions').classList.toggle('hidden',kind!=='transactions');$('unifiedUploadPreview').textContent=kind==='receipt'?'Review attachment':kind==='payroll'?'Read pay stub':kind==='screenshot'?'Select screenshot for extraction':'Preview file';if(kind==='payroll'&&!$('bankImportOwner').value)$('bankImportOwner').value=activeOwnerName()||signedInUser?.name||'';if(kind==='receipt')loadReceiptTransactions();if(kind==='screenshot')$('unifiedUploadPreview').hidden=true;else $('unifiedUploadPreview').hidden=false;renderUploadHostStatus();}
async function loadUploadHostStatus(){try{uploadHostCapabilities=await api('/api/import-capabilities');renderUploadHostStatus();}catch(error){$('uploadHostStatus').textContent=error.message;}}
function renderUploadHostStatus(){if(!uploadHostCapabilities)return;const c=uploadHostCapabilities,kind=$('uploadKind').value;const local=kind==='payroll',ready=c.pdfTextReady&&c.photoReady&&c.scannedPdfReady;$('uploadHostStatus').innerHTML=local?`<strong>${ready?'● Local PDF / photo reader ready':'○ Some local extraction tools are missing'}</strong><span>Processing host: ${esc(c.host)} · ${esc(c.engine)} · no AI service used</span><details><summary>Reader setup</summary><p>${c.tools.map(t=>`${esc(t.name)}: ${t.available?'ready':'not found'}`).join(' · ')}</p><p>${ready?'Pay stubs are read on this host. Confirm the extracted fields before saving.':'You can still paste text or enter fields manually. For Windows hosting, the Docker setup bundles the readers; native installations need Poppler and Tesseract on PATH or configured executable paths.'}</p><p class="muted">Run <code>npm run imports:check</code> on the host to check setup.</p></details>`:kind==='screenshot'?'<span>External AI is used only after the explicit consent below. Pay-stub extraction stays local.</span>':'<span>Review before saving · your file does not immediately change financial records.</span>';}
async function applyUploadDestination(current){
 const context=uploadCenterContext;
 if(!context){
  const kind=new URLSearchParams(location.search).get('type');
  if(uploadKinds[kind])$('uploadKind').value=kind;
  return;
 }
 $('uploadKind').value=uploadKinds[context.kind]?context.kind:'transactions';
 $('bankImportAccount').value=context.account||'';
 $('bankImportOwner').value=context.owner||'';
 if(!context.transactionId){uploadCenterContext=null;return;}
 const {transaction}=await api('/api/transactions/'+encodeURIComponent(context.transactionId));
 if(!current()||uploadCenterContext!==context)return;
 uploadCenterContext=null;
 $('receiptTransactionSelect').innerHTML=receiptOption(transaction);
 $('receiptTransactionSelect').value=transaction.id;
 $('receiptTransactionSelect').dataset.preset=transaction.id;
}

function openUploadCenter(kind='transactions',context={}){uploadCenterContext={kind,...context};if(isTransactionDetailOpen())closeTransactionDetail();goView('import');$('uploadKind').value=kind;updateUploadKind();history.replaceState({},'','/import?type='+encodeURIComponent(kind));$('unifiedUploadFile').value='';$('uploadCenterMessage').textContent='';}
$('uploadKind').onchange=()=>{$('unifiedUploadFile').value='';$('screenshotImportFile').value='';$('screenshotConsent').checked=false;$('uploadCenterMessage').textContent='';updateUploadKind();if(!$('view-import').classList.contains('hidden'))history.replaceState({},'','/import?type='+encodeURIComponent($('uploadKind').value));};
async function uploadBase64(file){
 const module=await loadImportWorkspace();
 return (await module.loadUploadRouting()).readUploadBase64(file);
}
function setInternalFile(input,file){const transfer=new DataTransfer();transfer.items.add(file);input.files=transfer.files;}
$('unifiedUploadFile').onchange=()=>{const file=$('unifiedUploadFile').files[0];if(!file)return;$('uploadCenterMessage').textContent=file.name+' · ready for review';if($('uploadKind').value==='screenshot')setInternalFile($('screenshotImportFile'),file);};
$('unifiedUploadPreview').onclick=async()=>{
 const input=$('unifiedUploadFile'),button=$('unifiedUploadPreview'),kind=$('uploadKind').value;
 const file=input.files[0],account=$('bankImportAccount').value,owner=$('bankImportOwner').value;
 const importOwner=uploadPersonValue(),scope=ownerScopeVersion,profile=signedInUser?.id,view=activePulseView;
 const current=()=>input.files[0]===file&&$('uploadKind').value===kind&&uploadPersonValue()===importOwner&&
  scope===ownerScopeVersion&&profile===signedInUser?.id&&view===activePulseView&&
  (kind==='transactions'||$('bankImportAccount').value===account&&$('bankImportOwner').value===owner);
 const checkCurrent=()=>{if(!current())throw Error('The upload changed. Select the file again.');};
 const status=message=>{if(current())$('uploadCenterMessage').textContent=message;};
 button.disabled=true;
 try{
  const module=await import('/dashboard-assets/import-review.js');
  const {routeSelectedUpload,requireUploadAccount}=await module.loadUploadRouting();
  const prepared=await routeSelectedUpload({file,kind,account,owner,receiptTransactionId:$('receiptTransactionSelect').value},{
   checkCurrent,
   async bank(file){
    if(csvImportFile!==file)await readTransactionCsv(file);
    checkCurrent();
    const review=await previewCsv();
    if(!current()||!review)return false;
    status($('importMsg').textContent);
    return true;
   },
   async balances(payload){
    const d=await post(uploadScopeUrl('/api/balance-imports'),payload);
    if(!current())return false;
    requireUploadAccount(importWizard.state.target,d.item.mapping.map(mapping=>mapping.name));
    $('balanceImportMsg').textContent='Review the account mapping and confirm the currency below.';
    await loadBalanceImports();
    status(d.item.status==='imported'?'This balance file has already been imported.':`Upload received · ${d.item.mapping.length} accounts found. Review below to save them to Accounts.`);
    await loadUnifiedImportHistory();
    if(current())$('uploadBalancesPanel').scrollIntoView({block:'start',behavior:'smooth'});
    return current();
   },
   async payroll(payload){
    status('Reading on the host… first use on a Mac can take 1–2 minutes to prepare the local reader.');
    const d=await post('/api/payroll/imports',payload);
    if(!current())return false;
    d.stage.draft.person=payload.owner;
    openPayrollReview(d.stage);
    status(d.stages?.length>1?d.stages.length+' separate pay statements found. Review each draft in upload history.':'Pay-stub draft ready. Check the figures against the original before saving.');
    await loadUnifiedImportHistory();
    return current();
   },
   async accountId(name){
    const {items}=await api(uploadScopeUrl('/api/accounts'));
    return items.find(item=>item.name===name&&item.type==='investment')?.id;
   },
   async investments(payload){
    const d=await post(uploadScopeUrl('/api/investments/imports'),payload);
    if(!current())return false;
    openInvestmentImport(d.stage);
    await loadUnifiedImportHistory();
    return current();
   },
   async attachment(file,id){
    await reviewReceiptUpload(file,id,()=>current()&&$('receiptTransactionSelect').value===id);
    return false;
   },
  });
  return current()&&prepared;
 }catch(error){status(error.message);return false;}
 finally{button.disabled=false;}
};
const baseExtractScreenshot=$('extractScreenshot').onclick;$('extractScreenshot').onclick=async()=>{if(!$('bankImportAccount').value){$('screenshotImportMsg').textContent='Choose the account these transaction rows belong to.';return;}if(!$('unifiedUploadFile').files[0]){$('screenshotImportMsg').textContent='Choose a screenshot in the upload area above.';return;}setInternalFile($('screenshotImportFile'),$('unifiedUploadFile').files[0]);await baseExtractScreenshot();loadUnifiedImportHistory();};
function receiptOption(t){return `<option value="${esc(t.id)}">${esc(txDateLabel(t.date))} · ${esc(t.displayName||t.merchant)} · ${money(t.amount)} · ${esc(t.account||'No account')}</option>`;}
async function loadReceiptTransactions(){const version=++receiptSearchVersion;if($('receiptTransactionSelect').dataset.preset){delete $('receiptTransactionSelect').dataset.preset;return;}try{const current=$('receiptTransactionSelect').value,q=new URLSearchParams({account:$('bankImportAccount').value,q:$('receiptTransactionSearch').value,limit:'80',sort:'date-desc'}),d=await api(uploadScopeUrl('/api/transactions?'+q));if(version!==receiptSearchVersion)return;const rows=d.transactions.filter(t=>!t.scopePartial);$('receiptTransactionSelect').innerHTML='<option value="">Choose a transaction</option>'+rows.map(receiptOption).join('');if(rows.some(t=>t.id===current))$('receiptTransactionSelect').value=current;}catch(error){$('uploadCenterMessage').textContent=error.message;}}
let receiptSearchTimer;$('receiptTransactionSearch').oninput=()=>{++receiptSearchVersion;clearTimeout(receiptSearchTimer);receiptSearchTimer=setTimeout(loadReceiptTransactions,250);};$('bankImportAccount').onchange=()=>{if($('uploadKind').value==='receipt')loadReceiptTransactions();};
async function reviewReceiptUpload(file,id,current){const t=(await api('/api/transactions/'+encodeURIComponent(id))).transaction;if(!current())return;if(t.scopePartial)throw Error('Choose Everyone to attach a document to the complete transaction.');const d=payrollDialog('Review attachment'),body=d.querySelector('.payroll-dialog-body'),url=URL.createObjectURL(file);d.addEventListener('close',()=>URL.revokeObjectURL(url),{once:true});body.innerHTML=`<p><strong>${esc(t.displayName||t.merchant)}</strong> · ${esc(txDateLabel(t.date))} · ${money(t.amount)}</p><p class="muted">${esc(t.account)} · ${esc(t.person||'Account owner')} · ${esc(file.name)}</p>${(file.type==='application/pdf'||/\.pdf$/i.test(file.name))?`<iframe class="payroll-original" title="Receipt preview" src="${url}"></iframe>`:`<img class="payroll-original" alt="Receipt preview" src="${url}"/>`}<p role="status"></p><div class="dialog-actions"><button data-cancel-receipt>Cancel</button><button data-save-receipt class="primary">Attach to this transaction</button></div>`;body.querySelector('[data-cancel-receipt]').onclick=()=>d.close();body.querySelector('[data-save-receipt]').onclick=async event=>{event.target.disabled=true;try{const data=await uploadBase64(file);if(!current())throw Error('The upload changed. Select the receipt again.');await post('/api/transactions/'+encodeURIComponent(id)+'/attachments',{name:file.name,data});if(current())completeUploadDestination('receipt','Document attached. No transaction or account balance was created.');d.close();loadUnifiedImportHistory();}catch(error){body.querySelector('[role=status]').textContent=error.message;event.target.disabled=false;}};}
$('uploadOpenDestination').onclick=async()=>{const kind=$('uploadKind').value;if(kind==='investments')goView('investments');else if(kind==='payroll')goView('payroll');else if(kind==='balances')goView('accounts');else{const id=kind==='receipt'?$('receiptTransactionSelect').value:'';goView('transactions');if(id){const d=await api('/api/transactions/'+encodeURIComponent(id));openTransactionDetail(d.transaction);}}};$('uploadManualPayroll').onclick=()=>$('manualPayroll').click();$('uploadPayroll').onclick=()=>openUploadCenter('payroll',{owner:activeOwnerName()||signedInUser?.name||''});
let uploadHistoryModule;
let uploadHistory;
let uploadHistoryVersion=0;

function clearUploadHistory(){
 uploadHistoryVersion++;
 uploadHistory?.clear();
}

async function loadUnifiedImportHistory(){
 if(!signedInUser||$('view-import').classList.contains('hidden'))return;
 const version=uploadHistoryVersion,profile=signedInUser.id,owner=selectedOwner;
 try{
  uploadHistoryModule||=import('/dashboard-assets/import-history.js').catch(error=>{
   uploadHistoryModule=null;
   throw error;
  });
  const {mountUploadHistory}=await uploadHistoryModule;
  if(version!==uploadHistoryVersion||profile!==signedInUser?.id||owner!==selectedOwner||$('view-import').classList.contains('hidden'))return;
  uploadHistory||=mountUploadHistory($('unifiedImportHistory'));
  await uploadHistory.render({profile,owner,open:openUploadHistoryItem});
 }catch(error){
  if(version===uploadHistoryVersion)$('uploadCenterMessage').textContent=error.message;
 }
}

async function openUploadHistoryItem(item){
 const version=ownerScopeVersion;
 const current=()=>version===ownerScopeVersion;
 const itemId=encodeURIComponent(item.id);
 if(item.kind==='investments'){
  if(item.status==='Saved')goView('investments');
  else{
   const {stage}=await api('/api/investments/imports/'+itemId);
   if(current())openInvestmentImport(stage);
  }
 }else if(item.kind==='payroll-draft'){
  const {stage}=await api('/api/payroll/imports/'+itemId);
  if(current())openPayrollReview(stage);
 }else if(item.kind==='payroll'){
  const {record}=await api('/api/payroll/'+itemId);
  if(!current())return;
  goView('payroll');
  payrollSelected=record.id;
  const year=record.payDate.slice(0,4);
  if(!Array.from($('payrollYear').options).some(option=>option.value===year))$('payrollYear').add(new Option(year,year));
  $('payrollYear').value=year;
  await loadPayroll();
 }else if(item.kind==='balances'){
  $('uploadKind').value='balances';
  updateUploadKind();
  await loadBalanceImports();
  if(current())$('balanceImportList').scrollIntoView({block:'start'});
 }else if(item.kind==='receipt'){
  const {transaction}=await api('/api/transactions/'+encodeURIComponent(item.transactionId));
  if(!current())return;
  goView('transactions');
  openTransactionDetail(transaction);
 }else{
  const {stage}=await api('/api/transaction-imports/'+itemId);
  if(!current())return;
  $('uploadKind').value=item.kind==='screenshot'?'screenshot':'transactions';
  updateUploadKind();
  activeImport=stage;
  renderImport();
  $('transactionImportReview').scrollIntoView({block:'start'});
 }
}

document.addEventListener('pulse-payroll-saved',()=>{if(!$('view-import').classList.contains('hidden')){completeUploadDestination('payroll','Pay statement saved. Open Payroll to see your gross-to-net breakdown.');loadUnifiedImportHistory();}});updateUploadKind();

const originalUploadBalanceHistory=loadBalanceImports;loadBalanceImports=async function(){await originalUploadBalanceHistory();if(!$('view-import').classList.contains('hidden'))await loadUnifiedImportHistory();};
