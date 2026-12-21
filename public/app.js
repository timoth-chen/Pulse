const $ = id => document.getElementById(id);
const localToday=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Toronto"}).format(new Date());
const pulseCurrency = new Intl.NumberFormat('en-CA',{style:'currency',currency:'CAD',signDisplay:'negative'});
const money = n => pulseCurrency.format(Number(n)||0);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

let pulse;

const sessionRuntime=import('/dashboard-assets/session.js');
let browserSession;
const activeOwnerName=()=>browserSession?.activeOwnerName()??'';
const setOwnerScope=(owner,options)=>pulse.setOwnerScope(owner,options);
const refreshOwnerChoices=()=>pulse.refreshOwnerChoices();
for(const [name,key] of Object.entries({selectedOwner:'owner',ownerScopeVersion:'version',scopeOwners:'owners',signedInUser:'profile',defaultOwnerView:'defaultView'})){
  Object.defineProperty(window,name,{get:()=>browserSession?.ownerScope[key]});
}
async function api(url, opts={}) {
  const original=url;
  const d=await (await sessionRuntime).request(url,opts);
  if(opts.method&&opts.method!=='GET'&&/^(?:\/api\/(?:transactions(?:[/?]|$)|expenses(?:[/?]|$)|budget-workspace\/repayment(?:[/?]|$)|bills(?:[/?]|$)|reimbursements(?:[/?]|$)|transfer-links(?:[/?]|$)|transfers(?:[/?]|$)|accounts(?:[/?]|$))|\/api\/(?:transaction-imports|balance-imports)\/[^/?]+\/commit(?:\?|$))/.test(original)){
   document.dispatchEvent(new Event('pulse:financial-records-changed'));
  }
  return d;
}
const post=(u,b)=>api(u,{method:'POST',body:JSON.stringify(b||{})});
const put=(u,b)=>api(u,{method:'PUT',body:JSON.stringify(b||{})});
const del=u=>api(u,{method:'DELETE'});

Object.defineProperties(window, {
  accountsCache: { get: () => pulse?.accounts ?? [] },
  activePulseView: { get: () => pulse?.view ?? 'dashboard' },
});
function goView(view, target){return pulse?.goView(view,target);}
const refreshAccounts=()=>pulse?.refreshAccounts();
const loadDashboard=()=>pulse?.loadDashboard();
const loadCoverage=()=>pulse?.loadCoverage();
const loadTransactions=()=>pulse?.loadTransactions();
const loadBudgets=()=>pulse?.loadBudgets();
const loadAccountsLoans=()=>pulse?.loadAccountsLoans();

function legacyWorkspaces(){
  const refreshImports=()=>Promise.all([loadBalanceImports(),loadImportOptions()]);
  return {
    read:api,write:post,update:put,remove:del,
    openAccountDetail,openAccountEditor,loadAccountsOverview,renderAccountGroups,refreshOpenAccountDetail,loadPayoff,
    closeDetailContext,clearAccountsWorkspace,refreshTransactionAfterEdit,
    openBudgetRepayments,renderBudgetWorkspace,resetBudgetEditors,openBudgetSources,reorderBudgetGroups,addBudgetInline,
    openInvestmentImport,writeInvestmentOverview,renderInvestmentPortfolio,clearInvestmentViews,
    openUploadCenter,openBalanceUploadHistory,openTransactionUploadHistory,uploadPersonValue,clearImportReview,
    importingOwner(){const selection=uploadSelection();return selection.kind==='payroll'?selection.owner:undefined;},
    enterImports(){if(!uploadCenterContext)resetMainImportWizard();return refreshImports();},
    refreshImports,
    importReview: {
      currentStage:()=>activeImport,
      setStage:stage=>{activeImport=stage;},
      step:()=>importWizard?.state.step,
      loadWorkspace:loadImportWorkspace,
      optionsUrl:()=>uploadScopeUrl('/api/transaction-options'),
      clearFeatures:clearImportReviewFeatures,
      renderFeatures(stage,mountDuplicate){renderImportSourceReview(stage);renderImportDuplicateReview(stage,mountDuplicate);},
      afterRender(stage){
        if(activePulseView!=='import')return;
        let choice=null;
        try{choice=sessionStorage.getItem('pulse-cleanup-choice:'+stage.id);}catch{}
        importWizard.adoptDraft(stage,choice);
        if(importWizard.state.step===6)$('uploadCenterMessage').textContent=stage.providerKind==='investment'?'✓ Investment activity saved separately. Open Investments to review it.':'✓ Import complete. Your transactions have been saved.';
        renderUploadWizard();
      },
    },
  };
}

if('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).then(registration=>registration.update()).catch(()=>{});
document.addEventListener('DOMContentLoaded', async () => {
  try {
    browserSession=await sessionRuntime;
    await browserSession.startBrowserSession({
      async connectShell(){
        if(pulse){pulse.renderApplicationShell();return;}
        const {createWorkspaceRuntime}=await import('/dashboard-assets/shell.js');
        pulse=createWorkspaceRuntime(legacyWorkspaces());
      },
      leaveWorkspaces(){pulse?.leave();},
      async enterWorkspace(){await pulse.enter();},
    });
  }catch(error){$('authMsg').textContent=error.message;}
},{once:true});
