function uploadPersonValue(){return importSetup?.read().person||'';}
function uploadSelection(){return importSetup?.read()||{kind:'transactions',person:'',account:'',owner:''};}
function uploadScopeUrl(url){const owner=uploadPersonValue(),u=new URL(url,location.origin);if(owner){u.searchParams.set('importOwner',owner);u.searchParams.set('scopeOwner',owner==='__everyone__'?'':owner);}return u.pathname+u.search;}
let importDestinationRevision=0;
async function loadImportPersonOptions(useDefault,current){
 const revision=++importDestinationRevision;
 const valid=()=>current()&&revision===importDestinationRevision;
 const people=(await api('/api/owners')).items.filter(({value})=>value&&!value.startsWith('__'));
 if(!valid())return;
 const before=useDefault?'':uploadPersonValue();
 const incoming=uploadCenterContext?.owner;
 const desired=incoming||before||activeOwnerName()||signedInUser?.name||'';
 const person=desired==='__everyone__'||people.some(choice=>choice.value===desired)?desired:people.length===1?people[0].value:'';
 importSetup.write({people,person,accounts:[],pending:true});
 renderUploadWizard();
 await refreshImportAccounts(valid);
}
async function refreshImportAccounts(current){
 const scope=ownerScopeVersion,profile=signedInUser?.id,person=uploadPersonValue();
 const valid=()=>current()&&scope===ownerScopeVersion&&profile===signedInUser?.id&&
  person===uploadPersonValue()&&activePulseView==='import';
 try{
  if(!person){if(valid())importSetup.write({accounts:[],account:'',owner:'',explicitOwner:false});return;}
  const {items}=await api(uploadScopeUrl('/api/accounts'));
  if(!valid())return;
  importSetup.write({accounts:items});
 }finally{
  if(valid()){importSetup.write({pending:false});renderUploadWizard();}
 }
}
let uploadCenterContext=null,uploadCenterVersion=0,receiptSearchVersion=0,uploadHostCapabilities=null,uploadCenterScope=null,uploadCenterProfile=null;
const uploadKinds={investments:{accept:'.csv,application/pdf,image/png,image/jpeg',hint:'Holdings CSV, PDF, PNG or JPEG · up to 8 MB',help:'Choose one investment account. Holdings CSV rows and account values are reviewed before saving. PDF/photos are saved as dated, verified account snapshots; no trades or cash transactions are created.',destination:'View investments →'},transactions:{accept:'.csv,text/csv',hint:'CSV · bank export · up to 8 MB',help:'Bank exports and Pulse CSVs welcome. We’ll help match the columns and check for existing transactions.',destination:'View transactions →'},balances:{accept:'.csv,text/csv',hint:'CSV · Date, Balance, and optionally Account · up to 8 MB',help:'Choose an account only if the CSV has no account names. Multi-account files are mapped one account at a time during review. Balances do not create transactions.',destination:'View accounts →'},payroll:{accept:'application/pdf,image/png,image/jpeg',hint:'PDF, PNG or JPEG · up to 8 MB · up to 20 PDF pages',help:'Choose the employee who owns this pay stub. Employer and figures are checked during review. A bank account is not required; match the net-pay deposit afterward.',destination:'View payroll →'},screenshot:{accept:'image/png,image/jpeg,image/webp',hint:'PNG, JPEG or WebP · up to 5 MB',help:'Assign the account for these transaction rows. This optional reader requires separate consent to use external AI. CSV is preferable when available.',destination:'View transactions →'},receipt:{accept:'application/pdf,image/png,image/jpeg,image/webp',hint:'PDF or photo · up to 5 MB',help:'Choose the existing purchase this document belongs to. Its account and owner are retained. This adds an attachment, not a second expense.',destination:'View transaction →'}};
function updateUploadKind(){
 const {kind,person,owner}=uploadSelection(),config=uploadKinds[kind];
 $('unifiedUploadFile').accept=config.accept;
 $('uploadFileHint').textContent=config.hint;
 $('uploadKindHelp').textContent=config.help;
 $('uploadReceiptContext').classList.toggle('hidden',kind!=='receipt');
 $('uploadScreenshotPanel').classList.toggle('hidden',kind!=='screenshot');
 if(kind==='payroll'&&!owner&&person&&person!=='__everyone__')importSetup?.write({owner:person});
 if(kind==='receipt')void loadReceiptTransactions();
 renderUploadHostStatus();
 renderUploadWizard();
}
async function loadUploadHostStatus(){try{uploadHostCapabilities=await api('/api/import-capabilities');renderUploadHostStatus();}catch(error){$('uploadHostStatus').textContent=error.message;}}
function renderUploadHostStatus(){if(!uploadHostCapabilities)return;const c=uploadHostCapabilities,kind=uploadSelection().kind;const local=kind==='payroll',ready=c.pdfTextReady&&c.photoReady&&c.scannedPdfReady;$('uploadHostStatus').innerHTML=local?`<strong>${ready?'● Local PDF / photo reader ready':'○ Some local extraction tools are missing'}</strong><span>Processing host: ${esc(c.host)} · ${esc(c.engine)} · no AI service used</span><details><summary>Reader setup</summary><p>${c.tools.map(t=>`${esc(t.name)}: ${t.available?'ready':'not found'}`).join(' · ')}</p><p>${ready?'Pay stubs are read on this host. Confirm the extracted fields before saving.':'You can still paste text or enter fields manually. For Windows hosting, the Docker setup bundles the readers; native installations need Poppler and Tesseract on PATH or configured executable paths.'}</p><p class="muted">Run <code>npm run imports:check</code> on the host to check setup.</p></details>`:kind==='screenshot'?'<span>External AI is used only after the explicit consent below. Pay-stub extraction stays local.</span>':'<span>Review before saving · your file does not immediately change financial records.</span>';}
async function applyUploadDestination(current){
 const context=uploadCenterContext;
 if(!context){
  const kind=new URLSearchParams(location.search).get('type');
  if(Object.hasOwn(uploadKinds,kind))importSetup.write({kind});
  return;
 }
 importSetup.write({
  kind:Object.hasOwn(uploadKinds,context.kind)?context.kind:'transactions',
  account:context.account||'',owner:context.owner||'',explicitOwner:!!context.owner,
 });
 if(!context.transactionId){uploadCenterContext=null;return;}
 const {transaction}=await api('/api/transactions/'+encodeURIComponent(context.transactionId));
 if(!current()||uploadCenterContext!==context)return;
 uploadCenterContext=null;
 $('receiptTransactionSelect').innerHTML=receiptOption(transaction);
 $('receiptTransactionSelect').value=transaction.id;
 $('receiptTransactionSelect').dataset.preset=transaction.id;
}

function openUploadCenter(kind='transactions',context={}){
 uploadCenterContext={kind,...context};
 importSetup.write({kind,account:context.account||'',owner:context.owner||'',explicitOwner:!!context.owner});
 if(isTransactionDetailOpen())closeTransactionDetail();
 goView('import');
 updateUploadKind();
 history.replaceState({},'','/import?type='+encodeURIComponent(kind));
 $('unifiedUploadFile').value='';
 $('uploadCenterMessage').textContent='';
}
function changeUploadKind(kind){
 $('unifiedUploadFile').value='';
 $('screenshotImportFile').value='';
 $('screenshotConsent').checked=false;
 $('uploadCenterMessage').textContent='';
 if(activePulseView==='import')history.replaceState({},'','/import?type='+encodeURIComponent(kind));
 updateUploadKind();
}
async function uploadBase64(file){
 const module=await loadImportWorkspace();
 return (await module.loadUploadRouting()).readUploadBase64(file);
}
function setInternalFile(input,file){const transfer=new DataTransfer();transfer.items.add(file);input.files=transfer.files;}
$('unifiedUploadFile').onchange=()=>{const file=$('unifiedUploadFile').files[0];if(!file)return;$('uploadCenterMessage').textContent=file.name+' · ready for review';if(uploadSelection().kind==='screenshot')setInternalFile($('screenshotImportFile'),file);};
async function prepareSelectedUpload(){
 const input=$('unifiedUploadFile'),kind=uploadSelection().kind;
 const file=input.files[0],account=uploadSelection().account,owner=uploadSelection().owner;
 const importOwner=uploadPersonValue(),scope=ownerScopeVersion,profile=signedInUser?.id,view=activePulseView;
 const current=()=>input.files[0]===file&&uploadSelection().kind===kind&&uploadPersonValue()===importOwner&&
  scope===ownerScopeVersion&&profile===signedInUser?.id&&view===activePulseView&&
  (kind==='transactions'||uploadSelection().account===account&&uploadSelection().owner===owner);
 const checkCurrent=()=>{if(!current())throw Error('The upload changed. Select the file again.');};
 const status=message=>{if(current())$('uploadCenterMessage').textContent=message;};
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
    await openInvestmentImport(d.stage,uploadScopeUrl);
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
}
const baseExtractScreenshot=$('extractScreenshot').onclick;$('extractScreenshot').onclick=async()=>{if(!uploadSelection().account){$('screenshotImportMsg').textContent='Choose the account these transaction rows belong to.';return;}if(!$('unifiedUploadFile').files[0]){$('screenshotImportMsg').textContent='Choose a screenshot in the upload area above.';return;}setInternalFile($('screenshotImportFile'),$('unifiedUploadFile').files[0]);await baseExtractScreenshot();loadUnifiedImportHistory();};
function receiptOption(t){return `<option value="${esc(t.id)}">${esc(txDateLabel(t.date))} · ${esc(t.displayName||t.merchant)} · ${money(t.amount)} · ${esc(t.account||'No account')}</option>`;}
async function loadReceiptTransactions(){const version=++receiptSearchVersion;if($('receiptTransactionSelect').dataset.preset){delete $('receiptTransactionSelect').dataset.preset;return;}try{const current=$('receiptTransactionSelect').value,q=new URLSearchParams({account:uploadSelection().account,q:$('receiptTransactionSearch').value,limit:'80',sort:'date-desc'}),d=await api(uploadScopeUrl('/api/transactions?'+q));if(version!==receiptSearchVersion)return;const rows=d.transactions.filter(t=>!t.scopePartial);$('receiptTransactionSelect').innerHTML='<option value="">Choose a transaction</option>'+rows.map(receiptOption).join('');if(rows.some(t=>t.id===current))$('receiptTransactionSelect').value=current;}catch(error){$('uploadCenterMessage').textContent=error.message;}}
let receiptSearchTimer;$('receiptTransactionSearch').oninput=()=>{++receiptSearchVersion;clearTimeout(receiptSearchTimer);receiptSearchTimer=setTimeout(loadReceiptTransactions,250);};
let closeReceiptReview;
function clearReceiptReview(){closeReceiptReview?.();closeReceiptReview=null;}
async function reviewReceiptUpload(file,id,current){
 const endpoint='/api/transactions/'+encodeURIComponent(id);
 const [{transaction},workspace]=await Promise.all([api(endpoint),loadImportWorkspace()]);
 if(!current())return;
 if(transaction.scopePartial)throw Error('Choose Everyone to attach a document to the complete transaction.');
 const {openReceiptReview}=await workspace.loadReceiptReview();
 if(!current())return;
 clearReceiptReview();
 closeReceiptReview=openReceiptReview({
  file,transaction,
  async save(){
   const data=await uploadBase64(file);
   if(!current())throw Error('The upload changed. Choose the receipt again.');
   await post(endpoint+'/attachments',{name:file.name,data});
   if(!current())return;
   completeUploadDestination('receipt','Document attached. Open Transactions to see the receipt.');
   void loadUnifiedImportHistory();
  },
 });
}
async function openUploadDestination(){const kind=uploadSelection().kind;if(kind==='investments')goView('investments');else if(kind==='payroll')goView('payroll');else if(kind==='balances')goView('accounts');else{const id=kind==='receipt'?$('receiptTransactionSelect').value:'';goView('transactions');if(id){const d=await api('/api/transactions/'+encodeURIComponent(id));openTransactionDetail(d.transaction);}}}
$('uploadPayroll').onclick=()=>openUploadCenter('payroll',{owner:activeOwnerName()||signedInUser?.name||''});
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
  importSetup.write({kind:'balances'});
  updateUploadKind();
  importWizard.showDestinationReview();
  renderUploadWizard();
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
  importSetup.write({kind:item.kind==='screenshot'?'screenshot':'transactions'});
  updateUploadKind();
  activeImport=stage;
  renderImport();
  $('transactionImportReview').scrollIntoView({block:'start'});
 }
}

document.addEventListener('pulse-payroll-saved',()=>{if(!$('view-import').classList.contains('hidden')){completeUploadDestination('payroll','Pay statement saved. Open Payroll to see your gross-to-net breakdown.');loadUnifiedImportHistory();}});

let importBalanceView,balanceReviewVersion=0,balanceReviewScope;
async function loadBalanceImports(){
 const revision=++balanceReviewVersion,scope=ownerScopeVersion,profile=signedInUser?.id;
 const key=JSON.stringify([profile,selectedOwner]);
 const current=()=>revision===balanceReviewVersion&&scope===ownerScopeVersion&&profile===signedInUser?.id&&activePulseView==='import';
 if(key!==balanceReviewScope){balanceReviewScope=key;importBalanceView?.();}
 try{
  const [{items},workspace]=await Promise.all([api('/api/balance-imports'),loadImportWorkspace()]);
  const {mountBalanceReview}=await workspace.loadBalanceReview();
  if(!current())return;
  importBalanceView||=mountBalanceReview($('balanceImportList'));
  importBalanceView({
   items,scope:key,
   accountTypes:Object.entries({...accountTypeNames,loan:'Loan / credit line'}).map(([value,label])=>({value,label})),
   owners:scopeOwners.filter(owner=>owner.value&&!owner.value.startsWith('__')),
   async commit(id,approval){
    if(!current())throw Error('The balance review changed. Reopen the draft.');
    await post('/api/balance-imports/'+encodeURIComponent(id)+'/commit',approval);
    if(!current())return;
    $('balanceImportMsg').textContent='Balance history imported. Open Accounts to explore your charts.';
    completeUploadDestination('balances','Balances saved. Open Accounts to see the imported balances and history.');
    await refreshAccounts();
    await loadBalanceImports();
    void loadUnifiedImportHistory();
   },
   async showEveryone(){
    if(!current())return;
    await setOwnerScope('');
    if(activePulseView!=='import')return;
    importSetup.write({kind:'balances'});
    importWizard.showDestinationReview();
    updateUploadKind();
    await loadBalanceImports();
    $('balanceImportList').scrollIntoView({block:'start',behavior:'smooth'});
   },
  });
 }catch(error){if(current())$('balanceImportMsg').textContent=error.message;}
}
