const financialNav=document.querySelector('.financial-tool-nav');
const savingButton=document.createElement('button');
savingButton.dataset.financialTool='saving';
savingButton.textContent='Save for a purchase';
savingButton.setAttribute('aria-selected','false');
financialNav.append(savingButton);
const purchasePanel=document.createElement('section');
purchasePanel.id='financialTool-saving';
purchasePanel.className='financial-tool-panel pulse-dashboard-ui hidden';
$('toolsAnalysisHost').before(purchasePanel);
let purchaseSavingsModule,updatePurchaseSavings;
async function loadPurchaseSavings(){
 const profile=signedInUser?.id,owner=selectedOwner,scope=ownerScopeVersion;
 const current=()=>scope===ownerScopeVersion&&profile===signedInUser?.id&&activePulseView==='tools'&&activeFinancialTool==='saving';
 try{
  purchaseSavingsModule||=import('/dashboard-assets/purchase-savings.js').catch(error=>{purchaseSavingsModule=null;throw error;});
  const {mountPurchaseSavings}=await purchaseSavingsModule;
  if(!current())return;
  updatePurchaseSavings||=mountPurchaseSavings(purchasePanel);
  updatePurchaseSavings({
   scope:JSON.stringify([profile,owner]),
   async save(goal){
    if(!current())throw Error('The owner view changed. Reopen this estimate.');
    await post('/api/buckets?'+new URLSearchParams({scopeOwner:owner}),{...goal,person:activeOwnerName()||'Household / Joint'});
    document.dispatchEvent(new Event('pulse:financial-records-changed'));
    if(current())void loadDashboard();
   },
  });
 }catch(error){if(current())purchasePanel.textContent=error.message;}
}

const financialToolsView=$('view-tools');
const inlineTools={
 forecast:{label:'Savings forecast',node:()=>$('savingsForecastContainer'),load:loadSavingsForecast}
};
const inlineToolHomes=new Map();
let activeFinancialTool='salary';
function restoreInlineTools(){
 for(const [node,home] of inlineToolHomes)home.after(node);
}
function addInlineTool(key,tool){
 const section=document.createElement('section');
 section.className='financial-tool-panel hidden';
 section.id='financialTool-'+key;
 $('toolsAnalysisHost').before(section);
 const button=key==='forecast'?$('openForecastTool'):document.createElement('button');
 button.type='button';
 button.dataset.financialTool=key;
 button.textContent=tool.label;
 if(!button.isConnected)financialNav.insertBefore(button,savingButton);
}
Object.entries(inlineTools).forEach(([key,tool])=>addInlineTool(key,tool));

async function showFinancialTool(key){
 activeFinancialTool=key;
 restoreInlineTools();
 const panel=$('financialTool-'+key);
 for(const button of financialNav.querySelectorAll('[data-financial-tool]'))button.setAttribute('aria-selected',String(button.dataset.financialTool===key));
 for(const section of financialToolsView.querySelectorAll(':scope>.financial-tool-panel'))section.classList.toggle('hidden',section!==panel);
 renderFinancialTools();
 const tool=inlineTools[key];
 if(!tool){if(key==='saving')await loadPurchaseSavings();return;}
 const node=tool.node();
 if(!inlineToolHomes.has(node)){
  const home=document.createComment('Tool panel home');
  node.before(home);inlineToolHomes.set(node,home);
 }
 panel.append(node);
 try{await tool.load();}
 catch(error){
  let status=panel.querySelector('.inline-tool-status');
  if(!status){status=document.createElement('p');status.className='inline-tool-status';status.setAttribute('role','status');panel.prepend(status);}
  status.textContent=error.message;
 }
}
for(const button of financialNav.querySelectorAll('[data-financial-tool]')){
 button.onclick=()=>showFinancialTool(button.dataset.financialTool);
}
new MutationObserver(()=>{
 if(financialToolsView.classList.contains('hidden'))restoreInlineTools();
 else showFinancialTool(activeFinancialTool);
}).observe(financialToolsView,{attributes:true,attributeFilter:['class']});

const toolHelp={
 salary:'Use this to compare a salary change. Adjust the annual gross or deductions and choose how often you want to view take-home pay.',
 cpp:'Use this to estimate when payroll deductions reach their yearly limits. Review pensionable earnings and other fields against your latest pay stub.',
 room:'Enter the opening room you verified, then add this year’s contributions and any applicable withdrawals or transfers.',
 saving:'Enter the purchase total, how much you’ve set aside, and the number of months you have to save.',
 forecast:'Use this for a multi-year savings scenario. It projects contributions and assumed growth.'
};
const toolInstructions=document.createElement('p');
toolInstructions.className='muted financial-tool-instructions';
$('toolsOwnerNote').after(toolInstructions);
function updateFinancialToolInstructions(){
 toolInstructions.textContent=toolHelp[activeFinancialTool]||'';
}

const renderToolsWithInstructions=renderFinancialTools;
let mountedToolOwner=null;
renderFinancialTools=function(){
 void renderToolsWithInstructions();
 updateFinancialToolInstructions();
 const scope=(signedInUser?.id||'')+':'+selectedOwner;
 if(scope!==mountedToolOwner){
  mountedToolOwner=scope;
  if(activeFinancialTool==='saving'&&!financialToolsView.classList.contains('hidden'))void loadPurchaseSavings();
  if(!financialToolsView.classList.contains('hidden')&&inlineTools[activeFinancialTool]){
   const tool=inlineTools[activeFinancialTool];
   if($('financialTool-'+activeFinancialTool).contains(tool.node()))tool.load().catch(()=>{});
  }
 }
};
