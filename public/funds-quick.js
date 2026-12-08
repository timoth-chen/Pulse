/* Saved cash-flow setup and a purchase-first interface. */
let fundsSavedSetup=null,fundsQuickScope=null,fundsSetupRequest=null;
const fundsScopeQuery=()=>selectedOwner?'?scopeOwner='+encodeURIComponent(selectedOwner):'';
const fundsHost=$('view-funds').querySelector('section.card'),fundsSettings=document.createElement('details');fundsSettings.id='fcSavedSetup';fundsSettings.innerHTML='<summary>Your cash-flow setup <span id="fcSetupStatus">Not saved yet</span><svg class="funds-setup-chevron" viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="m5 7 5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg></summary>';
while(fundsHost.firstChild)fundsSettings.append(fundsHost.firstChild);fundsHost.append(fundsSettings);
fundsSettings.querySelector('h3').textContent='Set up once, update when things change';fundsSettings.querySelector('p.muted').textContent='Choose chequing, pay and a forecast window. Linked bills and card payments are included automatically. Add transfers only when you expect them.';
const forecastRefreshIcon='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>';
const quickHero=document.createElement('div');
quickHero.className='funds-quick cash-forecast-surface';
quickHero.innerHTML=`<div class="widget-head cash-forecast-heading"><div><h3>Cash Forecast</h3><p class="muted">Projected chequing balance</p></div><div class="dashboard-funds-header-actions"><div class="dashboard-funds-period"><select id="fcForecastDays" aria-label="Forecast duration" disabled></select><label id="fcForecastEndLabel" class="hidden">Forecast ends<input id="fcForecastEnd" type="date" data-no-clear></label></div><button id="fcBaselineBtn" type="button" class="ghost" aria-label="Refresh forecast" title="Refresh forecast">${forecastRefreshIcon}</button><button id="fcOpenSetup" type="button" class="ghost">Advanced setup</button></div></div><div id="fcQuickResults" aria-live="polite"></div><h4 class="cash-forecast-purchases-title">Planned purchases</h4><div class="funds-quick-controls"><label>Amount · CAD<input id="fcQuickAmount" inputmode="decimal" placeholder="0.00"></label><label>Purchase date<input id="fcQuickPurchaseDate" type="date" data-no-clear disabled></label><label>Pay with<select id="fcPurchaseAccount" disabled></select></label><span></span></div><p id="fcQuickStatus" class="muted" role="status"></p>`;
$('view-dashboard').querySelector('.dashboard-funds').classList.add('cash-forecast-surface');
$('dashboardFundsAdvanced').className='ghost';
$('dashboardFundsAdvanced').before(Object.assign(document.createElement('button'),{id:'dashboardFundsRefresh',type:'button',className:'ghost',innerHTML:forecastRefreshIcon,title:'Refresh forecast',ariaLabel:'Refresh forecast'}));
fundsHost.prepend(quickHero);
function setFundsButtonsDisabled(disabled){$('fcBaselineBtn').disabled=$('fcQuickAmount').disabled=$('fcQuickPurchaseDate').disabled=$('fcForecastDays').disabled=$('fcPurchaseAccount').disabled=disabled;}
setFundsButtonsDisabled(true);fundsSettings.querySelector('.funds-purchase h4').textContent='Default payment method';['fcPurchaseName','fcAmount','fcPurchaseDate','fcTaxRate'].forEach(id=>$(id).closest('label').classList.add('hidden'));$('fcIncludesTax').closest('label').classList.add('hidden');$('fcBtn').classList.add('hidden');$('fcEnd').closest('label').classList.add('hidden');$('fcStart').closest('label').classList.add('hidden');

const chargeBlock=document.createElement('section');chargeBlock.className='funds-planned-charges hidden';chargeBlock.innerHTML='<h4>Recurring card charges · rent, utilities, internet or Chexy</h4><p class="muted">Add only charges not already scheduled in Recurring or Loans. Enter the base amount and an optional processing fee. Your partner’s repayment belongs under incoming e-transfers; it does not reduce what the card issuer is owed.</p><div id="fcPlannedCharges"></div><button id="fcAddCharge" class="text-action" type="button">＋ Recurring card charge</button>';
$('fcExtraFlows').parentElement.after(chargeBlock);const saveRow=document.createElement('div');saveRow.className='funds-save-row';saveRow.innerHTML='<button id="fcSaveSetup" class="primary" type="button">Save cash-flow setup</button><p id="fcSaveStatus" role="status"></p>';fundsSettings.append(saveRow);
const paySources=document.createElement('div');paySources.className='formgrid';paySources.innerHTML='<label>Pay estimate<select id="fcPaySource"><option value="payroll">Predict from Payroll</option><option value="manual">Manual estimate</option><option value="none">No expected pay</option></select></label><label id="fcPayOwnerLabel">Payroll profile<select id="fcPayOwner"></select></label><label id="fcPayEmployerLabel">Employer<select id="fcPayEmployer"><option value="">Choose automatically</option></select></label>';const payNote=document.createElement('p');payNote.id='fcPayPrediction';payNote.className='muted';$('fcIncomeAmount').closest('.formgrid').before(paySources,payNote);const billSources=document.createElement('section');billSources.innerHTML='<h4>Recurring payments come from Bills</h4><p class="muted">Rent, utilities, internet and Chexy charges are managed in Bills. Cash Outlook automatically uses their amount, processing fee, date and payment account. Card charges are paid through the card’s statement cycle.</p><button id="fcOpenBills" class="text-action" type="button">Manage bills</button><div id="fcBillsPreview"></div>';chargeBlock.after(billSources);$('fcOpenBills').onclick=()=>goView('bills');
let fundsSourcesRequest=0;
async function refreshFundsSources(){const version=++fundsSourcesRequest;const manual=$('fcPaySource').value==='manual',payroll=$('fcPaySource').value==='payroll';for(const id of ['fcIncomeAmount','fcIncomeDate','fcIncomeFrequency'])$(id).closest('label').classList.toggle('hidden',!manual);$('fcUsePayroll').classList.add('hidden');$('fcPayrollNote').classList.add('hidden');$('fcPayOwnerLabel').classList.toggle('hidden',!payroll);$('fcPayEmployerLabel').classList.toggle('hidden',!payroll);try{const [profiles,bills]=await Promise.all([api('/api/profiles'),api('/api/bills')]);if(version!==fundsSourcesRequest)return;const owner=$('fcPayOwner').value||activeOwnerName()||signedInUser.name;$('fcPayOwner').innerHTML=profiles.profiles.map(u=>`<option value="${esc(u.name)}">${esc(u.name)}</option>`).join('');$('fcPayOwner').value=owner;$('fcBillsPreview').innerHTML=bills.items.map(b=>`<p>${esc(b.name)} · ${money(Number(b.amount||0)*(1+Number(b.processingFeePercent||0)/100))} · ${esc(b.frequency||'monthly')}${b.payFromAccountId?'':' · payment account needed'}</p>`).join('')||'<p class="muted">No bills saved yet.</p>';if(!payroll){$('fcPayPrediction').textContent=manual?'Manual pay estimate is used instead of Payroll.':'No paycheques will be forecast.';return;}const employer=$('fcPayEmployer').value;const d=await api('/api/funds-payroll-estimate?owner='+encodeURIComponent(owner)+'&date='+localToday()+'&employer='+encodeURIComponent(employer));if(version!==fundsSourcesRequest)return;if(d.employers){$('fcPayEmployer').innerHTML='<option value="">Choose an employer</option>'+d.employers.map(e=>`<option>${esc(e)}</option>`).join('');}else if(d.employer){$('fcPayEmployer').innerHTML=`<option value="">Choose automatically</option><option value="${esc(d.employer)}">${esc(d.employer)}</option>`;if(employer)$('fcPayEmployer').value=employer;}$('fcPayPrediction').textContent=d.amount?money(d.amount)+' take-home · '+d.frequency+' · next predicted payday '+txDateLabel(d.nextDate)+' · '+d.employer+'. '+(d.warning||'Automatically updates when you save a newer pay statement.'):d.warning;}catch(e){if(version===fundsSourcesRequest)$('fcPayPrediction').textContent=e.message;}}
$('fcPaySource').onchange=refreshFundsSources;$('fcPayOwner').onchange=()=>{$('fcPayEmployer').value='';refreshFundsSources();};$('fcPayEmployer').onchange=refreshFundsSources;
function addPlannedCharge(value={}){const row=document.createElement('div');row.className='funds-charge-row';row.dataset.id=value.id||crypto.randomUUID();row.innerHTML=`<label>Charge<input data-charge="label" placeholder="e.g. Rent via Chexy"/></label><label>Card<select data-charge="cardId">${fundCards.filter(c=>c.payFromAccountId===$('fcAccount').value).map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></label><label>Base amount<input data-charge="amount" type="number" min="0" step=".01"/></label><label>Fee %<input data-charge="feePercent" type="number" min="0" max="100" step=".01" value="0"/></label><label>Next charge<input data-charge="date" type="date" value="${localToday()}"/></label><label>Repeat<select data-charge="frequency"><option value="monthly">Monthly</option><option value="biweekly">Every two weeks</option><option value="weekly">Weekly</option><option value="once">Once</option></select></label><button class="icon-button" type="button" aria-label="Remove planned charge">×</button>`;for(const [key,v]of Object.entries(value)){const field=row.querySelector('[data-charge="'+key+'"]');if(field)field.value=v;}row.querySelector('button').onclick=()=>{row.remove();dirtyFundsSetup();};$('fcPlannedCharges').append(row);}
$('fcAddCharge').onclick=()=>{addPlannedCharge();dirtyFundsSetup();};
function fundsSetupPayload(){return {accountId:$('fcAccount').value,cardId:$('fcCard').value,payWith:$('fcPayWith').value,buffer:$('fcBuffer').value||0,days:Math.max(30,Math.min(180,cashOutlookPeriod==='custom'?(fundsSavedSetup?.days||60):Number(cashOutlookPeriod))),dailySpend:$('fcDailySpend').value,dailyPayWith:$('fcDailyPayWith').value,incomeSource:$('fcPaySource').value,payrollOwner:$('fcPayOwner').value,payrollEmployer:$('fcPayEmployer').value,incomeAmount:$('fcIncomeAmount').value,incomeDate:$('fcIncomeDate').value,incomeFrequency:$('fcIncomeFrequency').value,extra:[...$('fcExtraFlows').children].map((row,i)=>({id:row.dataset.id||'flow:'+i,label:row.querySelector('[data-flow-label]').value,date:row.querySelector('[data-flow-date]').value,amount:row.dataset.kind==='outgoing'?-Math.abs(Number(row.querySelector('[data-flow-amount]').value)):row.querySelector('[data-flow-amount]').value,frequency:row.querySelector('[data-flow-frequency]').value,kind:row.dataset.kind})),charges:[...$('fcPlannedCharges').children].map(row=>({id:row.dataset.id,...Object.fromEntries([...row.querySelectorAll('[data-charge]')].map(f=>[f.dataset.charge,f.value]))}))};}
function markFundsForecastStale(message='Updating forecast…'){
 const results=$('fcQuickResults');
 if(results.children.length){results.classList.add('is-stale');results.setAttribute('aria-busy','true');}
 $('fcQuickStatus').textContent=message;
}
function dirtyFundsSetup(){clearTimeout(fundsPurchaseGroups.advanced.timer);++fundsPurchaseGroups.advanced.run;markFundsForecastStale('Forecast paused until these setup changes are saved.');$('fcSetupStatus').textContent='Unsaved changes';setFundsButtonsDisabled(true);$('fcSaveStatus').textContent='Save your changes to refresh the forecast.';}
fundsSettings.addEventListener('input',dirtyFundsSetup);fundsSettings.addEventListener('change',dirtyFundsSetup);
function updatePurchaseAccounts(){
 const select=$('fcPurchaseAccount'),setup=fundsSavedSetup;
 for(const group of Object.values(fundsPurchaseGroups))group.add.disabled=!setup;
 if(!setup){
  select.replaceChildren();
  $('dashboardFundsAccount').replaceChildren();
  return;
 }
 const checking=fundPlanAccounts.find(a=>a.id===setup.accountId);
 const cards=fundCards.filter(a=>a.payFromAccountId===setup.accountId);
 const wanted=select.value||(setup.payWith==='credit'?setup.cardId:setup.accountId);
 const accounts=[checking,...cards].filter(Boolean);
 select.replaceChildren(...accounts.map(a=>new Option(a.name,a.id)));
 select.value=accounts.some(a=>a.id===wanted)?wanted:checking?.id||'';
 for(const field of document.querySelectorAll('.funds-extra-purchase select')){
  const previous=field.value;
  field.replaceChildren(...accounts.map(a=>new Option(a.name,a.id)));
  field.value=accounts.some(a=>a.id===previous)?previous:checking?.id||'';
 }
 const dashboard=$('dashboardFundsAccount');if(dashboard){const preferred=dashboard.value||wanted;dashboard.replaceChildren(...accounts.map(a=>new Option(a.name,a.id)));dashboard.value=accounts.some(a=>a.id===preferred)?preferred:checking?.id||'';}
 for(const group of Object.values(fundsPurchaseGroups)){
  group.controls.updateAccountIcon();
  for(const row of group.host.children)row.updateAccountIcon();
 }
}
const cashOutlookEnd=(start,days)=>new Date(Date.parse(start)+days*86400000).toISOString().slice(0,10);
let cashOutlookPeriod='60';
try{
 const saved=localStorage.getItem('pulse-cash-outlook-period');
 if([...$('dashboardFundsDays').options].some(option=>option.value===saved)&&saved!=='custom')cashOutlookPeriod=saved;
}catch{}
function dashboardFundsDays(){
 if(cashOutlookPeriod!=='custom')return Number(cashOutlookPeriod);
 const days=(Date.parse($('dashboardFundsEnd').value)-Date.parse(localToday()))/86400000;
 if(!Number.isInteger(days)||days<7||days>365)throw Error('Choose a custom forecast between 7 and 365 days.');
 return days;
}
function syncCashOutlookPeriod(){
 $('dashboardFundsDays').value=cashOutlookPeriod;
 $('fcForecastDays').value=cashOutlookPeriod;
 const custom=cashOutlookPeriod==='custom';
 $('dashboardFundsEndLabel').classList.toggle('hidden',!custom);
 $('fcForecastEndLabel').classList.toggle('hidden',!custom);
 $('fcForecastEnd').value=$('dashboardFundsEnd').value;
}
function changeCashOutlookPeriod(value){
 cashOutlookPeriod=value;
 if(value==='custom'&&!$('dashboardFundsEnd').value)$('dashboardFundsEnd').value=cashOutlookEnd(localToday(),60);
 if(value!=='custom')try{localStorage.setItem('pulse-cash-outlook-period',value);}catch{}
 syncCashOutlookPeriod();
 if(!$('view-dashboard').classList.contains('hidden'))runDashboardFundsCheck();
 refreshFundsForecast();
}
function hydrateDashboardFunds(){
 if(!$('dashboardFundsDate').value)$('dashboardFundsDate').value=localToday();
 syncCashOutlookPeriod();
 updatePurchaseAccounts();
 for(const id of ['quickAmount','dashboardFundsDate','dashboardFundsAccount','dashboardFundsReset','dashboardFundsDays','dashboardFundsEnd','dashboardFundsRefresh'])$(id).disabled=!fundsSavedSetup;
 $('quickCheckMsg').textContent=fundsSavedSetup?'':'Complete Advanced setup before using the dashboard forecast.';
}
function hydrateFundsSetup(s){
 updatePurchaseAccounts();
 if(s){
  const range=$('fcForecastDays');
  range.replaceChildren(...[...$('dashboardFundsDays').options].map(option=>new Option(option.text,option.value)));
  if(!$('fcQuickPurchaseDate').value)$('fcQuickPurchaseDate').value=localToday();
  hydrateDashboardFunds();
 }
 if(!s){hydrateDashboardFunds();$('fcSetupStatus').textContent='Not saved yet';fundsSettings.open=true;setFundsButtonsDisabled(true);$('fcQuickStatus').textContent='Forecast setup required';$('fcQuickResults').innerHTML='<section class="funds-setup-required"><h4>Complete the cash-flow setup</h4><p>Choose a chequing account and forecast period. Then choose Payroll, a manual pay estimate or no expected pay. Assign payment accounts to bills and credit cards so they can appear in the projection.</p></section>';return;}if(s.payrollOwner&&!Array.from($('fcPayOwner').options).some(o=>o.value===s.payrollOwner))$('fcPayOwner').add(new Option(s.payrollOwner,s.payrollOwner));if(s.payrollEmployer&&!Array.from($('fcPayEmployer').options).some(o=>o.value===s.payrollEmployer))$('fcPayEmployer').add(new Option(s.payrollEmployer,s.payrollEmployer));$('fcAccount').value=s.accountId;fundAccountChanged();for(const [id,key]of Object.entries({fcCard:'cardId',fcPayWith:'payWith',fcBuffer:'buffer',fcDailySpend:'dailySpend',fcDailyPayWith:'dailyPayWith',fcIncomeAmount:'incomeAmount',fcIncomeDate:'incomeDate',fcIncomeFrequency:'incomeFrequency',fcPaySource:'incomeSource',fcPayOwner:'payrollOwner',fcPayEmployer:'payrollEmployer'}))$(id).value=s[key]??'';$('fcPayWith').onchange();if(!s.incomeSource)$('fcPaySource').value='payroll';if(!s.payrollOwner)$('fcPayOwner').value=activeOwnerName()||signedInUser.name;refreshFundsSources();$('fcExtraFlows').innerHTML='';for(const value of s.extra||[]){extraFundFlow(value.kind==='incoming');const row=$('fcExtraFlows').lastElementChild;row.dataset.id=value.id;for(const [attr,key]of [['label','label'],['date','date'],['amount','amount'],['frequency','frequency']])row.querySelector('[data-flow-'+attr+']').value=key==='amount'?Math.abs(value[key]):value[key];}$('fcPlannedCharges').innerHTML='';for(const value of s.charges||[])addPlannedCharge(value);setFundsButtonsDisabled(false);$('fcSetupStatus').textContent='Saved';$('fcSaveStatus').textContent='';fundsSettings.open=false;}
function clearFundsScope(){
 fundsQuickScope=null;
 fundsSetupRequest=null;
 fundsSavedSetup=null;
 fundPlanOwner=null;
 fundPlanAccounts=[];
 fundCards=[];
 ++fundsSourcesRequest;
 for(const group of Object.values(fundsPurchaseGroups)){
  clearTimeout(group.timer);
  ++group.run;
  const results=$(group.results);
  results.replaceChildren();
  results.classList.remove('is-stale');
  results.removeAttribute('aria-busy');
  group.host.replaceChildren();
  group.editing=null;
  group.add.textContent='+ Add purchase';
  group.add.disabled=true;
  $(group.refreshId).disabled=true;
  $(group.message).textContent='Loading cash forecast…';
  group.panel.querySelector(':scope > .cash-forecast-status')?.remove();
  renderPurchaseImpacts(group,{purchaseImpacts:[]});
 }
 for(const id of ['fcAccount','fcPurchaseAccount','dashboardFundsAccount','fcCards','fcExtraFlows','fcPlannedCharges','fcResults','fcBillsPreview']){
  $(id).replaceChildren();
 }
 for(const id of ['fcQuickAmount','quickAmount','fcOpening','fcAsOf','fcBuffer','fcDailySpend','fcIncomeAmount','fcIncomeDate','fcBalanceNote','fcPayPrediction','fcSaveStatus']){
  const node=$(id);
  if(node instanceof HTMLInputElement)node.value='';
  else node.textContent='';
 }
 $('fcSetupStatus').textContent='Loading setup…';
 $('fcSaveSetup').disabled=false;
 $('fcQuickPurchaseDate').value=localToday();
 for(const id of ['quickAmount','dashboardFundsDate','dashboardFundsAccount','dashboardFundsReset','dashboardFundsDays','dashboardFundsEnd']){
  $(id).disabled=true;
 }
 setFundsButtonsDisabled(true);
}

const oldInitFunds=initFundPlan;
initFundPlan=async function(){
 const version=ownerScopeVersion;
 if(fundsSetupRequest?.version===version)return fundsSetupRequest.promise;
 const request={version,promise:null};
 request.promise=(async()=>{
  await oldInitFunds();
  if(version!==ownerScopeVersion)return;
  if(fundsQuickScope===version){updatePurchaseAccounts();return;}
  const {setup}=await api('/api/funds-setup');
  if(version!==ownerScopeVersion)return;
  fundsSavedSetup=setup;
  fundsQuickScope=version;
  hydrateFundsSetup(setup);
 })();
 fundsSetupRequest=request;
 try{await request.promise;}
 catch(error){
  if(version!==ownerScopeVersion)return;
  $('fcQuickStatus').textContent=error.message;
  throw error;
 }finally{
  if(fundsSetupRequest===request)fundsSetupRequest=null;
 }
};

function fundsToolVisible(){
 const panel=$('financialTool-funds');
 return !$('view-funds').classList.contains('hidden')||
  !!panel&&!panel.classList.contains('hidden')&&!$('view-tools').classList.contains('hidden');
}
function refreshFundsForecast(){
 if(!fundsToolVisible()||!fundsSavedSetup||$('fcSetupStatus').textContent==='Unsaved changes')return;
 return runFundsQuickCheck();
}
const loadCoverageBeforeFundsForecast=loadCoverage;
loadCoverage=async function(){
 await loadCoverageBeforeFundsForecast();
 if(fundsToolVisible()){
  await initFundPlan();
  await refreshFundsForecast();
 }
};
$('fcSaveSetup').onclick=async()=>{
 const button=$('fcSaveSetup'),version=ownerScopeVersion;
 button.disabled=true;
 try{
  const {setup}=await put('/api/funds-setup'+fundsScopeQuery(),fundsSetupPayload());
  if(version!==ownerScopeVersion)return;
  fundsSavedSetup=setup;
  hydrateFundsSetup(setup);
  await Promise.all([refreshFundsForecast(),loadDashboardForecast()]);
 }catch(error){if(version===ownerScopeVersion)$('fcSaveStatus').textContent=error.message;}
 finally{if(version===ownerScopeVersion)button.disabled=false;}
};
const forecastEventEstimated=event=>!!event.estimated||/estimate|expected|awaiting/i.test(`${event.kind||''} ${event.label||''}`);
function fundsOpeningBreakdown(forecast){
 const rows=[['Last recorded balance',forecast.recordedBalance],['Posted activity since balance',forecast.activitySinceBalance],
  ['Recorded cash including posted activity',forecast.recordedCash],['Unmatched expected income',forecast.estimatedIncome],
  ['Unmatched expected expenses',-forecast.estimatedExpenses],['Estimated cash at forecast start',forecast.startingBalance]];
 const estimates=(forecast.openingEstimates||[]).map(event=>`<li>${esc(event.label)} · ${money(event.amount)}</li>`).join('');
 return `<details class="funds-opening-breakdown"><summary>Opening balance breakdown</summary><dl>${rows.map(([label,value])=>`<dt>${label}</dt><dd>${money(value)}</dd>`).join('')}</dl>${estimates?`<ul>${estimates}</ul>`:''}<p class="muted">Unmatched amounts are estimates. Scheduled payments within the forecast are shown in its timeline.</p>${forecast.snapshotDifference?`<p>The latest balance differs from the previous balance plus known posted activity by ${money(forecast.snapshotDifference)}.</p>`:''}</details>`;
}
function forecastMetric(label, value, date, before, beforeDate=date) {
 const amount = value => `<strong class="forecast-money">${money(value)}</strong>`;
 const day = date => `<small>${esc(forecastDateLabel(date))}</small>`;
 if (before === undefined)
  return `<div><span>${label}</span>${amount(value)}${date?day(date):''}</div>`;
 const difference=(Math.round(value*100)-Math.round(before*100))/100;
 const showSeparateDates=date!==beforeDate;
 return `<div><span>${label}</span>
  <dl class="forecast-comparison">
   <div><dt>Before purchases</dt><dd>${amount(before)}${showSeparateDates?day(beforeDate):''}</dd></div>
   <div><dt>After purchases</dt><dd>${amount(value)}${showSeparateDates?day(date):''}</dd></div>
   <div><dt>Difference</dt><dd class="forecast-money" data-direction="${Math.sign(difference)}">${difference>0?'+':''}${money(difference)}</dd></div>
  </dl>
  ${date&&!showSeparateDates?day(date):''}</div>`;
}
function cashForecastMarkup(d,compare,advanced){
 const baseline=compare?d.baseline:null;
 const openingLabel=(!d.balanceDate||d.openingEstimates?.length)?'Estimated cash at start':'Recorded cash at start';
 const today=d.timeline[0];
 const metrics=[
  forecastMetric(openingLabel,d.startingBalance,d.start),
  ...(today.events.length?[forecastMetric('After today’s activity',today.balance,d.start,baseline?.timeline[0].balance)]:[]),
  forecastMetric('Projected low',d.minimum,d.minimumDate,baseline?.minimum,baseline?.minimumDate),
  forecastMetric('Projected ending balance',d.endBalance,d.end,baseline?.endBalance)
 ].join('');
 const failure=d.firstAtOrBelowZero;
 const startingBelowZero=failure?.label==='Starting balance'&&d.startingBalance<0;
 const status=startingBelowZero?'Starting cash is below zero':failure?'Cash reaches zero on '+forecastDateLabel(failure.date):!d.complete?'Forecast incomplete':d.minimum<d.buffer?'Below your cash buffer':d.minimum>d.buffer?'Above your cash buffer':'At your cash buffer';
 const tone=failure?'short':!d.complete?'review':d.minimum<=d.buffer?'uncertain':'covered';
 const warnings=[...(d.dataWarnings||[]),...d.unscheduledCards.map(card=>card.name+' · '+card.reason),...(d.unassignedBills?['Some recurring bills have no payment account.']:[])];
 const payday=d.timeline.findIndex((row,index)=>index>0&&row.events.some(event=>/payday|paycheque|take-home pay/i.test(event.label)));
 const nearTerm=d.timeline.slice(0,payday>=0?payday+1:d.timeline.length);
 const cashAboveBuffer=Math.max(0,Math.min(d.startingBalance,...nearTerm.flatMap(row=>[row.balance,...row.events.map(event=>event.balance)]))-d.buffer);
 const details=`<details class="cash-forecast-disclosure"><summary>Forecast assumptions</summary><dl><dt>Cash buffer</dt><dd>${money(d.buffer)}</dd><dt>Reserved after forecast</dt><dd>${money(d.reservedForLater)}</dd>${d.complete?`<dt>Above buffer until ${payday>=0?'next payday':'forecast end'}</dt><dd>${money(cashAboveBuffer)}</dd>`:''}</dl><p>Scheduled pay and card payments are estimates. Cards are projected to be paid in full. Longer forecasts carry more uncertainty.</p>${d.balanceDate?`<p>Recorded activity included through ${esc(forecastDateLabel(d.includedThrough||d.balanceDate))}</p>`:''}${d.confirmedForecasts?.length?`<p>Matched activity counted once · ${d.confirmedForecasts.map(row=>(row.transactionId?`<a href="/transactions/${encodeURIComponent(row.transactionId)}">${esc(row.label)}</a>`:esc(row.label))+' ('+esc(forecastDateLabel(row.date))+')').join(', ')}</p>`:''}${d.payrollPrediction?.amount?`<p>Expected pay · ${money(d.payrollPrediction.amount)} · ${esc(d.payrollPrediction.frequency)}</p>`:''}</details>`;
 const timeline=advanced?`<details class="cash-forecast-disclosure"><summary>Cash timeline</summary><div class="payroll-table-scroll"><table><thead><tr><th>Date</th><th>Event</th><th>Status</th><th>Amount</th></tr></thead><tbody>${d.events.map(event=>`<tr><td>${esc(forecastDateLabel(event.date))}</td><td>${esc(event.label)}${event.parts?.length?`<details><summary>Statement breakdown</summary>${event.parts.map(part=>`<div>${esc(part.label)} · ${money(part.amount)}</div>`).join('')}</details>`:''}</td><td>${forecastEventEstimated(event)?'Estimated':'Recorded or scheduled'}</td><td>${money(event.amount)}</td></tr>`).join('')}</tbody></table></div></details>`:'';
 return `<section class="funds-forecast-panel" aria-label="Projected chequing balance">
 <p class="cash-forecast-range"><strong>${esc(d.account.name)}</strong> · ${esc(ownerScopeLabel())}<br>${esc(forecastDateLabel(d.start))} – ${esc(forecastDateLabel(d.end))}${d.balanceDate?` · Verified balance dated ${esc(forecastDateLabel(d.balanceDate))}`:''}</p>
 <div class="dashboard-funds-metrics">${metrics}</div>
 ${fundsChart(d)}
 <div class="cash-forecast-status ${tone}"><strong>${esc(status)}</strong>${warnings.length?`<ul>${warnings.map(warning=>`<li>${esc(warning)}</li>`).join('')}</ul>`:''}</div>
 <div class="cash-forecast-notes">${fundsOpeningBreakdown(d)}${details}${timeline}</div></section>`;
}
async function runCashForecast(key){
 const group=fundsPurchaseGroups[key],advanced=key==='advanced',host=$(group.results),message=$(group.message);
 const run=++group.run,scope=fundsScopeQuery();
 clearTimeout(group.timer);
 if(!fundsSavedSetup)return;
 host.setAttribute('aria-busy','true');
 $(group.refreshId).disabled=true;
 message.textContent='Updating forecast…';
 try{
  const scenario=fundsPurchasePayload(key),compare=!!(scenario.amount||scenario.purchases.length);
  const d=await post('/api/funds-setup/check'+scope,{...scenario,date:scenario.purchaseDate,forecastFromToday:true,days:dashboardFundsDays()});
  if(run!==group.run||scope!==fundsScopeQuery())return;
  host.innerHTML=cashForecastMarkup(d,compare,advanced);
  host.classList.remove('is-stale');
  message.textContent='';
  group.panel.querySelector(':scope > .cash-forecast-status')?.remove();
  group.panel.prepend(host.querySelector('.cash-forecast-status'));
  if(scenario.inactiveCount)message.textContent=String(scenario.inactiveCount)+' saved scenario '+(scenario.inactiveCount===1?'purchase is':'purchases are')+' outside the forecast period.';
  renderPurchaseImpacts(group,d);
  bindFundsChart(host,d,compare);
 }catch(error){
  if(run!==group.run||scope!==fundsScopeQuery())return;
  host.classList.add('is-stale');
  message.textContent=error.message;
 }finally{
  if(run===group.run){
   host.removeAttribute('aria-busy');
   $(group.refreshId).disabled=!fundsSavedSetup;
  }
 }
}
function runFundsQuickCheck(){return runCashForecast('advanced');}
function runDashboardFundsCheck(){return runCashForecast('dashboard');}
let dashboardForecastRequest;
function loadDashboardForecast(){
 if($('view-dashboard').classList.contains('hidden')||!signedInUser||personalLayout.dashboard.hidden.includes('funds'))return;
 const version=ownerScopeVersion;
 if(dashboardForecastRequest?.version===version)return dashboardForecastRequest.promise;
 const status=$('quickCheckMsg');
 status.textContent='Loading cash forecast…';
 const request={version,promise:null};
 request.promise=(async()=>{
  try{
   await initFundPlan();
   if(version!==ownerScopeVersion)return;
   $('quickCoverage').replaceChildren();
   if(!fundsSavedSetup){status.textContent='Complete Advanced setup to see your forecast.';return;}
   await runDashboardFundsCheck();
  }catch(error){
   if(version===ownerScopeVersion){
    status.textContent=error.message;
    $('dashboardFundsRefresh').disabled=false;
   }
  }finally{
   if(dashboardForecastRequest===request)dashboardForecastRequest=null;
  }
 })();
 dashboardForecastRequest=request;
 return request.promise;
}
$('fcBaselineBtn').onclick=refreshFundsForecast;
$('dashboardFundsRefresh').onclick=()=>fundsSavedSetup?runDashboardFundsCheck():loadDashboardForecast();
$('fcOpenSetup').onclick=()=>{fundsSettings.open=true;fundsSettings.scrollIntoView({block:'nearest'});fundsSettings.querySelector('summary').focus();};
$('dashboardFundsAdvanced').onclick=()=>{goView('funds');fundsSettings.open=true;};
$('fcForecastDays').onchange=()=>changeCashOutlookPeriod($('fcForecastDays').value);
$('dashboardFundsDays').onchange=()=>changeCashOutlookPeriod($('dashboardFundsDays').value);
function changeForecastEnd(event){
 $('dashboardFundsEnd').value=event.target.value;
 syncCashOutlookPeriod();
 if(!$('view-dashboard').classList.contains('hidden'))runDashboardFundsCheck();
 refreshFundsForecast();
}
$('dashboardFundsEnd').onchange=$('fcForecastEnd').onchange=changeForecastEnd;


const fundsPurchaseGroups={
 dashboard:{amount:'quickAmount',date:'dashboardFundsDate',account:'dashboardFundsAccount',results:'dashboardFundsResults',message:'quickCheckMsg',refreshId:'dashboardFundsRefresh',resetId:'dashboardFundsReset'},
 advanced:{amount:'fcQuickAmount',date:'fcQuickPurchaseDate',account:'fcPurchaseAccount',results:'fcQuickResults',message:'fcQuickStatus',refreshId:'fcBaselineBtn'}
};
const fundsAmountFormat=new Intl.NumberFormat('en-CA',{minimumFractionDigits:2,maximumFractionDigits:2});
function fundsAmount(value){
 const text=value.trim().replace(/^\$\s*/,'');
 if(!text)return 0;
 if(!/^(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{0,2})?|\.\d{1,2})$/.test(text))throw Error('Enter a valid CAD amount with up to two decimal places.');
 return Number(text.replaceAll(',',''));
}
function fundsCurrencyField(field){
 field.addEventListener('focus',()=>{field.value=field.value.replaceAll(',','');});
 field.addEventListener('blur',()=>{
  try{if(field.value.trim())field.value=fundsAmountFormat.format(fundsAmount(field.value));}catch{}
 });
}
const fundsAccountGlyph=type=>type==='credit'?'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/>':'<path d="m3 9 9-5 9 5M5 11v6m7-6v6m7-6v6M3 20h18"/>';
function decorateFundsAccount(select){
 const wrap=document.createElement('span');
 wrap.className='cash-forecast-account';
 select.before(wrap);
 wrap.append(select);
 const icon=document.createElement('span');
 icon.className='cash-forecast-account-icon';
 wrap.prepend(icon);
 const update=()=>{
  const card=fundCards.some(row=>row.id===select.value);
  icon.innerHTML=`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">${fundsAccountGlyph(card?'credit':'checking')}</svg>`;
 };
 select.addEventListener('change',update);
 update();
 return update;
}
function purchaseFields(row){return [...row.querySelectorAll('input,select')];}
function mirrorPurchases(source,target){
 const from=[source.controls,...source.host.children],to=[target.controls,...target.host.children];
 for(let index=0;index<from.length;index++){
  const row=to[index]||target.createRow();
  const destination=purchaseFields(row);
  purchaseFields(from[index]).forEach((field,i)=>{
   destination[i].value=field.value;
   if(i===0&&field.value.trim()){
    try{destination[i].value=fundsAmountFormat.format(fundsAmount(field.value));}catch{}
   }
  });
  row.updateAccountIcon();
 }
 to.slice(from.length).forEach(row=>row.remove());
}
function purchaseEdited(key){
 const group=fundsPurchaseGroups[key],other=fundsPurchaseGroups[key==='dashboard'?'advanced':'dashboard'];
 mirrorPurchases(group,other);
 other.editing=null;
 other.add.textContent='+ Add purchase';
 for(const item of Object.values(fundsPurchaseGroups)){
  clearTimeout(item.timer);
  ++item.run;
  $(item.results).classList.add('is-stale');
  $(item.results).removeAttribute('aria-busy');
  $(item.refreshId).disabled=!fundsSavedSetup;
  renderPurchaseImpacts(item,{purchaseImpacts:[]});
 }
 if(key==='advanced'&&$('fcSetupStatus').textContent==='Unsaved changes')return;
 group.timer=setTimeout(()=>runCashForecast(key),250);
}
for(const [key,group] of Object.entries(fundsPurchaseGroups)){
 group.run=0;
 group.controls=$(group.amount).closest('.dashboard-funds-controls,.funds-quick-controls');
 group.controls.classList.add('cash-purchase-row');
 group.controls.insertAdjacentHTML('beforeend','<div class="cash-purchase-impact"></div>');
 group.controls.updateAccountIcon=decorateFundsAccount($(group.account));
 fundsCurrencyField($(group.amount));
 group.host=document.createElement('div');
 group.host.className='funds-extra-purchases';
 group.add=document.createElement('button');
 group.add.type='button';
 group.add.className='primary';
 group.add.textContent='+ Add purchase';
 group.add.disabled=true;
 group.panel=document.createElement('section');
 group.panel.className='cash-purchase-panel';
 group.key=key;
 const heading=group.controls.previousElementSibling;
 heading.textContent='Simulate purchases';
 group.total=document.createElement('strong');
 group.total.className='cash-purchase-total';
 heading.append(group.total);
 heading.before(group.panel);
 group.list=document.createElement('div');
 group.list.className='cash-purchase-list';
 group.paymentDetails=document.createElement('details');
 group.paymentDetails.className='cash-purchase-details';
 group.paymentDetails.innerHTML='<summary>Statement and payment details</summary><div></div>';
 group.panel.append(heading,group.list,group.host,group.controls,group.add,group.paymentDetails);
 group.host.hidden=true;
 const reset=group.resetId?$(group.resetId):Object.assign(document.createElement('button'),{type:'button',textContent:'Reset'});
 reset.className='ghost';
 const actions=document.createElement('div');
 actions.className='cash-purchase-actions';
 group.add.before(actions);
 actions.append(group.add,reset);
 reset.textContent='Reset all';
 group.reset=reset;
 (group.controls.querySelector('.dashboard-funds-actions')||group.controls.children[3]).remove();
 group.controls.addEventListener('keydown',event=>{
  if(event.key==='Enter'&&event.target.matches('input')){event.preventDefault();group.add.click();}
 });
 group.createRow=()=>{
  const row=document.createElement('div');
  row.className='funds-extra-purchase cash-purchase-row';
  row.innerHTML='<label>Amount · CAD<input inputmode="decimal" placeholder="0.00"></label><label>Purchase date<input type="date" data-no-clear></label><label>Pay with<select></select></label><button type="button" class="ghost cash-purchase-remove" aria-label="Remove purchase" title="Remove purchase">×</button><div class="cash-purchase-impact"></div>';
  const [amount,date,account]=purchaseFields(row);
  fundsCurrencyField(amount);
  date.value=$(group.date).value||localToday();
  account.replaceChildren(...[...$(group.account).options].map(option=>new Option(option.text,option.value)));
  account.value=$(group.account).value;
  row.updateAccountIcon=decorateFundsAccount(account);
  row.addEventListener('input',()=>purchaseEdited(key));
  row.querySelector('button').onclick=()=>{
   const next=row.nextElementSibling?.querySelector('input')||row.previousElementSibling?.querySelector('input')||group.add;
   row.remove();
   next.focus();
   purchaseEdited(key);
  };
  group.host.append(row);
  return row;
 };
 group.add.onclick=()=>{
  try{
   const [amount,date,account]=purchaseFields(group.controls),value=fundsAmount(amount.value);
   if(!value||!date.value||!account.value)throw Error('Enter an amount, purchase date and account.');
   if(group.host.children.length>=20&&!group.editing)throw Error('You can plan up to 20 purchases.');
   const row=group.editing||group.createRow();
   purchaseFields(row).forEach((field,index)=>{field.value=[String(value),date.value,account.value][index];});
   group.editing=null;
   group.add.textContent='+ Add purchase';
   amount.value='';
   purchaseEdited(key);
   amount.focus();
  }catch(error){$(group.message).textContent=error.message;}
 };
 reset.onclick=()=>{
  group.host.replaceChildren();
  group.editing=null;
  group.add.textContent='+ Add purchase';
  $(group.amount).value='';
  $(group.date).value=localToday();
  purchaseEdited(key);
  $(group.amount).focus();
 };
}
function fundsPurchasePayload(key){
 const group=fundsPurchaseGroups[key];
 const read=row=>{
  const [amount,date,account]=purchaseFields(row),value=fundsAmount(amount.value);
  if(!value)return null;
  if(!date.value||!account.value)throw Error('Choose a purchase date and payment account.');
  return {amount:value,date:date.value,purchaseAccountId:account.value};
 };
 const today=localToday(),end=cashOutlookEnd(today,dashboardFundsDays());
 const saved=[...group.host.children].map(read).filter(Boolean);
 const purchases=saved.filter(row=>row.date>=today&&row.date<=end);
 return {amount:0,purchaseDate:today,purchases,inactiveCount:saved.length-purchases.length};
}
const purchaseDateLabel=new Intl.DateTimeFormat('en-CA',{month:'short',day:'numeric',timeZone:'UTC'});
const shortPurchaseDate=date=>purchaseDateLabel.format(new Date(date+'T00:00:00Z'));
function renderPurchaseImpacts(group,forecast){
 const impacts=[...(forecast.purchaseImpacts||[])];
 const details=group.paymentDetails.querySelector('div');
 details.replaceChildren();
 group.list.replaceChildren();
 let total=0;
 for(const row of group.host.children){
  const [amount,date,account]=purchaseFields(row);
  total+=Math.round(fundsAmount(amount.value)*100);
  const index=impacts.findIndex(item=>item.accountId===account.value&&item.purchaseDate===date.value&&item.amount===fundsAmount(amount.value));
  const impact=index<0?{}:impacts.splice(index,1)[0];
  const outside=forecast.start&&(date.value<forecast.start||date.value>forecast.end);
  const when=outside?'Outside forecast period':impact.date?(impact.estimated?'Estimated cash impact':'Cash impact')+' '+shortPurchaseDate(impact.date)+(impact.date>forecast.end?' · After forecast':''):
   impact.dueDate?'No additional cash payment in forecast':index<0?'Updating impact…':'Payment date unavailable';
  const payments=[...(forecast.events||[]),...(forecast.afterHorizon||[])].filter(event=>
   event.cardId===impact.accountId&&impact.cashFlows?.some(flow=>flow.date===event.date));
  const notes=[
   ...(impact.statementClose?['Statement closes '+forecastDateLabel(impact.statementClose)]:[]),
   ...(impact.dueDate?['Estimated due '+forecastDateLabel(impact.dueDate)]:[]),
   ...(impact.cashFlows?.length>1?impact.cashFlows.map(flow=>'Cash impact '+money(-flow.amount)+' on '+forecastDateLabel(flow.date)):[]),
   ...payments.map(event=>'Estimated payment '+money(Math.abs(event.amount))+' on '+forecastDateLabel(event.date))
  ];
  const name=account.selectedOptions[0]?.text||'Payment account';
  const item=document.createElement('div');
  item.className='cash-purchase-item';
  item.innerHTML=`<span class="cash-purchase-tile"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">${fundsAccountGlyph(fundCards.some(card=>card.id===account.value)?'credit':'checking')}</svg></span><span class="cash-purchase-name"><strong>${esc(name)}</strong><small>${esc(shortPurchaseDate(date.value))} · ${esc(when)}</small></span><strong class="forecast-money">${money(fundsAmount(amount.value))}</strong><span class="cash-inline-actions"><button type="button" class="ghost icon-button" title="Edit purchase" aria-label="Edit purchase"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m4 16-1 5 5-1L20 8l-4-4zM14 6l4 4"/></svg></button><button type="button" class="ghost icon-button cash-inline-remove" title="Remove purchase" aria-label="Remove purchase">×</button></span>`;
  const [edit,remove]=item.querySelectorAll('button');
  edit.onclick=()=>{
   const form=document.createElement('form');
   form.className='cash-inline-editor';
   const fields=[...group.controls.querySelectorAll(':scope > label')].map(label=>label.cloneNode(true));
   for(const label of fields)for(const field of label.querySelectorAll('[id]'))field.removeAttribute('id');
   form.append(...fields);
   form.insertAdjacentHTML('beforeend','<span class="cash-inline-actions"><button class="primary">Save</button><button type="button" class="ghost">Cancel</button></span>');
   const controls=purchaseFields(form);
   purchaseFields(row).forEach((field,i)=>{controls[i].value=field.value;});
   fundsCurrencyField(controls[0]);
   controls[2].addEventListener('change',()=>{
    form.querySelector('.cash-forecast-account-icon svg').innerHTML=fundsAccountGlyph(fundCards.some(card=>card.id===controls[2].value)?'credit':'checking');
   });
   controls[2].dispatchEvent(new Event('change'));
   const cancel=()=>{form.replaceWith(item);edit.focus();};
   form.querySelector('button[type=button]').onclick=cancel;
   form.onkeydown=event=>{if(event.key==='Escape'){event.preventDefault();cancel();}};
   form.onsubmit=event=>{
    event.preventDefault();
    try{
     if(!fundsAmount(controls[0].value)||!controls[1].value||!controls[2].value)throw Error('Enter an amount, purchase date and account.');
     purchaseFields(row).forEach((field,i)=>{field.value=controls[i].value;});
     purchaseEdited(group.key);
     group.list.children[[...group.host.children].indexOf(row)]?.querySelector('button')?.focus();
    }catch(error){$(group.message).textContent=error.message;}
   };
   item.replaceWith(form);
   controls[0].focus();
  };
  remove.onclick=()=>{
   if(group.editing===row){group.editing=null;group.add.textContent='+ Add purchase';$(group.amount).value='';}
   row.remove();
   purchaseEdited(group.key);
   group.add.focus();
  };
  group.list.append(item);
  if(notes.length)details.insertAdjacentHTML('beforeend',`<p><strong>${esc(name)}</strong><br>${notes.map(esc).join(' · ')}</p>`);
 }
 group.total.textContent=money(total/100)+' total';
 group.paymentDetails.hidden=!details.childElementCount;
}


const previousExtraFundFlow=extraFundFlow;extraFundFlow=function(incoming=false){previousExtraFundFlow(incoming);const row=$('fcExtraFlows').lastElementChild;if(!incoming){row.dataset.kind='outgoing';row.querySelector('[data-flow-amount]').min='.01';row.querySelector('[data-flow-amount]').placeholder='Amount to send';}row.querySelector('button').onclick=()=>{row.remove();dirtyFundsSetup();};dirtyFundsSetup();};
$('fcAddIncoming').onclick=()=>extraFundFlow(true);$('fcAddExtra').textContent='＋ Planned transfer out';$('fcAddExtra').onclick=()=>extraFundFlow(false);
$('accountDialog').addEventListener('close',()=>{if(fundsToolVisible()){refreshFundsForecast();}});

const previousRenderFundCards=renderFundCards;
let fundCardStatusRevision=0;
renderFundCards=function(){
 previousRenderFundCards();
 const host=$('fcCards'),accountId=$('fcAccount').value,revision=++fundCardStatusRevision;
 host.querySelectorAll('.fund-card-setup .formgrid,.fund-card-setup small').forEach(element=>element.hidden=true);
 if(!accountId)return;
 for(const row of host.querySelectorAll('.fund-card-setup')){
  const label=document.createElement('p');label.className='fund-cycle-note';label.textContent='Checking statement…';row.append(label);
 }
 api('/api/funds-card-status?accountId='+encodeURIComponent(accountId)+'&date='+localToday()).then(({items})=>{
  if(revision!==fundCardStatusRevision)return;
  for(const {id,cycle} of items){
   const row=[...host.querySelectorAll('[data-fund-card]')].find(el=>el.dataset.fundCard===id),label=row?.querySelector('.fund-cycle-note');
   if(!label)continue;
   label.textContent=!cycle?'Statement dates needed':cycle.mode==='conservative'
    ?money(cycle.statementRemaining)+' reserved from current balance · statement amount unconfirmed'
    :cycle.statementRemaining>0
     ?money(cycle.statementRemaining)+(cycle.estimated?' estimated':' remaining')+' · due '+forecastDateLabel(cycle.paymentDueDate)
     :'$0 remaining on the last statement';
   if(cycle&&cycle.unbilled>0)label.textContent+=' · '+money(cycle.unbilled)+' unbilled';
  }
 }).catch(error=>{
  if(revision===fundCardStatusRevision)host.querySelectorAll('.fund-cycle-note').forEach(label=>label.textContent=error.message);
 });
};
$('fcCardSetup').querySelector('summary').textContent='Cards paid from this account';
$('fcCardSetup').querySelector('p.muted').textContent='Current statement status. Scheduled card charges only enter the cash forecast when the card payment is due.';
const fundAdvanced=document.createElement('details');
fundAdvanced.className='fund-advanced';
fundAdvanced.innerHTML='<summary>Purchase defaults and everyday spending</summary>';
fundAdvanced.append(fundsSettings.querySelector('.funds-purchase'));
for(const id of ['fcDailySpend','fcDailyPayWith'])fundAdvanced.append($(id).closest('label'));
$('fcCardSetup').after(fundAdvanced);

$('fcOpening').readOnly=true;$('fcAsOf').readOnly=true;const editCash=document.createElement('button');editCash.type='button';editCash.className='text-action';editCash.textContent='Update chequing balance or owner';editCash.onclick=()=>openAccountEditor(fundPlanAccounts.find(a=>a.id===$('fcAccount').value));$('fcBalanceNote').after(editCash);
let financialRefresh;
function refreshVisibleCashForecast(){
 if(!$('view-dashboard').classList.contains('hidden')&&!personalLayout.dashboard.hidden.includes('funds')){
  if(fundsSavedSetup)void runDashboardFundsCheck();
  else void loadDashboardForecast();
 }
 void refreshFundsForecast();
}
document.addEventListener('pulse:financial-records-changed',()=>{
 for(const group of Object.values(fundsPurchaseGroups))++group.run;
 clearTimeout(financialRefresh);
 financialRefresh=setTimeout(refreshVisibleCashForecast,0);
});
let forecastDay=localToday();
function checkCashForecastDay(){
 const today=localToday();
 if(forecastDay===today)return;
 forecastDay=today;
 refreshVisibleCashForecast();
}
window.addEventListener('focus',checkCashForecastDay);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkCashForecastDay();});
setInterval(checkCashForecastDay,30_000);
if(!$('view-funds').classList.contains('hidden')&&signedInUser)initFundPlan().then(refreshFundsForecast).catch(e=>$('fcQuickStatus').textContent=e.message);

const previousUsePayrollForFunds=$('fcUsePayroll').onclick;$('fcUsePayroll').onclick=async()=>{await previousUsePayrollForFunds();dirtyFundsSetup();};
