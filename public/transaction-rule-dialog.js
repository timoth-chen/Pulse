// Row changes are saved first. Rules and changes to other rows require separate choices.
function suggestTransactionRule(before,changes){
 const changed=Object.fromEntries(Object.entries(changes).filter(([k,v])=>['displayName','merchant','category','person','tags','notes'].includes(k)&&v!==(k==='displayName'?before.displayName||before.merchant:before[k])));
 if(!Object.keys(changed).length)return;
 document.querySelector('.transaction-rule-toast')?.remove();
 const toast=document.createElement('aside');toast.className='transaction-rule-toast';toast.setAttribute('aria-label','Transaction saved');
 toast.innerHTML='<div role="status" aria-live="polite"><strong>Transaction saved</strong><p>Use this change on future imports?</p></div><button type="button" data-create>Create rule</button><button type="button" class="icon-button" data-dismiss aria-label="Dismiss rule suggestion">×</button>';
 document.body.append(toast);
 toast.querySelector('[data-dismiss]').onclick=()=>toast.remove();
 toast.querySelector('[data-create]').onclick=()=>{toast.remove();const set={};for(const [key,value]of Object.entries(changed))set[key==='displayName'?'merchant':key]=value;const match=before.originalStatement?{merchant:before.originalStatement}:{merchantName:before.merchant};openTransactionRuleDialog({name:'Update '+(before.displayName||before.merchant),match,set});};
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
