// Row changes are saved first. Rules and changes to other rows require separate choices.
let transactionRuleNotice, transactionNoticeRevision=0;
function closeTransactionRuleNotice(){transactionNoticeRevision++;transactionRuleNotice?.close();}
async function suggestTransactionRule(before,changes){
 const changed=Object.fromEntries(Object.entries(changes).filter(([key,value])=>['displayName','merchant','category','person','tags','notes'].includes(key)&&value!==(key==='displayName'?before.displayName||before.merchant:before[key])));
 if(!Object.keys(changed).length)return;
 const revision=++transactionNoticeRevision,scope=ownerScopeVersion;
 const current=()=>revision===transactionNoticeRevision&&scope===ownerScopeVersion&&!$('view-transactions').classList.contains('hidden');
 try{
  const {mountRuleNotice}=await (await loadTransactionLedger()).loadRuleNotice();
  if(!current())return;
  if(!transactionRuleNotice){const host=document.createElement('div');document.body.append(host);transactionRuleNotice=mountRuleNotice(host);}
  const name=before.displayName||before.merchant;
  const title=changed.category?'Category updated':'Transaction updated';
  const description=changed.category?name+' → '+changed.category:name;
  transactionRuleNotice.show(title,description,()=>{
   if(!current())return;
   const set=Object.fromEntries(Object.entries(changed).map(([key,value])=>[key==='displayName'?'merchant':key,value]));
   const match=before.originalStatement?{merchant:before.originalStatement}:{merchantName:before.merchant};
   if(before.account)match.account=before.account;
   if(before.person)match.person=before.person;
   openTransactionRuleDialog({name:'Update '+name,match,set});
  });
 }catch(error){if(current())$('transactionMsg').textContent=error.message;}
}
let ruleEditorClose,ruleEditorRevision=0;
async function openTransactionRuleDialog(rule={}){
 const revision=++ruleEditorRevision,version=ownerScopeVersion,profile=signedInUser?.id;
 const current=()=>revision===ruleEditorRevision&&version===ownerScopeVersion&&profile===signedInUser?.id;
 const query='?scopeOwner='+encodeURIComponent(selectedOwner);
 try{
  const {openRuleEditor}=await (await loadTransactionLedger()).loadRuleEditor();
  if(!current())return;
  ruleEditorClose?.();
  ruleEditorClose=openRuleEditor(rule,{
   options:()=>api('/api/transaction-options'),
   async preview(draft){
    if(!current())throw Error('The owner view changed. Open the rule again.');
    return post('/api/transaction-rules/preview-draft'+query,draft);
   },
   async save(draft){
    if(!current())throw Error('The owner view changed. Open the rule again.');
    const {rule:saved}=await(rule.id?put('/api/transaction-rules/'+encodeURIComponent(rule.id),draft):post('/api/transaction-rules',draft));
    if(!current())return;
    if(transactionToolTab==='rules')await loadRules();
    void showRuleExistingPreview(saved.id,true);
   }
  });
 }catch(error){if(current())$('transactionMsg').textContent=error.message;}
}
let rulePreviewClose,rulePreviewRevision=0;
function closeExistingRulePreview(){
 ++rulePreviewRevision;
 rulePreviewClose?.();
 rulePreviewClose=null;
}
async function showRuleExistingPreview(ruleId,saved=false){
 closeExistingRulePreview();
 const revision=rulePreviewRevision,version=ownerScopeVersion,profile=signedInUser?.id,scope=selectedOwner;
 const current=()=>revision===rulePreviewRevision&&version===ownerScopeVersion&&profile===signedInUser?.id;
 const path='/api/transaction-rules/'+encodeURIComponent(ruleId);
 const query='?scopeOwner='+encodeURIComponent(scope);
 try{
  const {openRulePreview}=await (await loadTransactionLedger()).loadRulePreview();
  if(!current())return;
  rulePreviewClose=openRulePreview({
   saved,queryKey:['transaction-rule-preview',profile||'',scope,ruleId],
   preview:()=>post(path+'/preview'+query),
   async apply(ids){
    if(!current())throw Error('The owner view changed. Preview the rule again.');
    const {updated}=await post(path+'/apply'+query,{ids});
    if(current()){
     await loadTransactions();
     loadDashboard();
    }
    return updated;
   }
  });
 }catch(error){
  if(current())$('transactionMsg').textContent=error.message;
 }
}
