let investmentData=null,investmentVersion=0,investmentShownScope='',investmentPortfolioModule;
const investmentOpenGroups=new Map();
const loadedInvestmentCharts=new WeakSet();
function loadInvestmentPortfolioModule(){
 return investmentPortfolioModule||=import('/dashboard-assets/investments-data.js').catch(error=>{investmentPortfolioModule=null;throw error;});
}
document.addEventListener('pulse:financial-records-changed',()=>{
 if(investmentPortfolioModule)void investmentPortfolioModule.then(module=>module.invalidateInvestmentPortfolios()).catch(()=>{});
});
const investmentRoot=document.createElement('div');investmentRoot.innerHTML=`<div class="investment-toolbar"><button id="invAddPosition" class="primary">Add holding</button><button id="invUpload">Import investments</button><button id="invSettings" class="icon-button" aria-label="Investment settings" title="Investment settings"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m9 3-.7 2.2-2 .9-2.1-.5-2 3.4 1.5 1.7v2.6L2.2 15l2 3.4 2.1-.5 2 .9L9 21h4l.7-2.2 2-.9 2.1.5 2-3.4-1.5-1.7v-2.6L19.8 9l-2-3.4-2.1.5-2-.9L13 3Z"/><circle cx="11" cy="12" r="3"/></svg></button></div><p id="invMarketStatus" role="status"></p><div id="invOverview" class="report-totals"></div><section class="card"><div class="row"><h3>Investments · CAD</h3></div><div id="invAccountHistory"></div></section><div id="invPositions"></div><div id="invConfiguration" class="hidden"><h3>Market data</h3><button id="invRefresh">Refresh prices</button><div id="invIbkrConnections"></div><p id="invQuoteSetup"></p><p class="muted">Daily dated quotes and Bank of Canada exchange rates. Shares and cash require a holdings snapshot or verified account activity.</p></div>`;$('view-investments').prepend(investmentRoot);
const investmentScope=()=>selectedOwner?'?scopeOwner='+encodeURIComponent(selectedOwner):'';
const investmentChartSettings=new Map(),investmentChartRows=new Map();
let investmentHistoryModule;
function loadInvestmentCharts(){
 return investmentHistoryModule||=import('/dashboard-assets/investments.js').catch(error=>{investmentHistoryModule=null;throw error;});
}
function investmentChart(rows,key='portfolio',label='Value history'){
 investmentChartRows.set(key,{label,rows});
 if(!investmentChartSettings.has(key))investmentChartSettings.set(key,{range:'180',type:'area'});
 return `<pulse-investment-history class="tw:block tw:min-w-0" data-inv-chart="${esc(key)}"></pulse-investment-history>`;
}
function bindInvestmentCharts(root=investmentRoot){
 const hosts=[...root.querySelectorAll('pulse-investment-history[data-inv-chart]')].filter(host=>!loadedInvestmentCharts.has(host));
 if(!hosts.length)return;
 const inputs=hosts.map(host=>{
  const key=host.dataset.invChart;
  return {host,data:{...investmentChartRows.get(key),config:investmentChartSettings.get(key),ranges:PulseInvestmentChart.ranges,
   range:PulseInvestmentChart.range,summary:PulseInvestmentChart.summary,performance:PulseInvestmentChart.performance}};
 });
 void loadInvestmentCharts().then(({mountInvestmentHistory})=>{
  for(const {host,data} of inputs)if(host.isConnected&&!loadedInvestmentCharts.has(host)){
   loadedInvestmentCharts.add(host);mountInvestmentHistory(host,data);
  }
 }).catch(()=>{for(const {host} of inputs)if(host.isConnected)host.textContent='Investment chart could not be loaded.';});
}
function investmentPortfolioRows(){const d=PulseInvestmentTotals.included(investmentData);return PulseInvestmentChart.portfolio(d.accounts,d.snapshots,d.rebuiltHistory||[]);}
function renderInvestmentAccountHistory(){$('invAccountHistory').innerHTML=renderInvestmentVisualization(investmentData,null,investmentChart(investmentPortfolioRows(),'portfolio','Portfolio value'));}
function clearInvestmentWorkspace(){
 investmentVersion++;
 investmentShownScope='';investmentData=null;investmentChartRows.clear();
 closeInvestmentCash?.();closeInvestmentCash=null;
 for(const id of ['invOverview','invAccountHistory','invPositions','invIbkrConnections'])$(id).replaceChildren();
 if(typeof renderOtherInvestments==='function')renderOtherInvestments({otherInvestments:[]});
}
function writeInvestmentOverview(data){
 const included=PulseInvestmentTotals.included(data);
 const cash=included.summaries.filter(summary=>summary.cash);
 const holdings=included.holdings.filter(holding=>Number.isFinite(holding.currentValue));
 const values=[
  ['Portfolio · CAD',money(included.accounts.reduce((sum,account)=>sum+Number(account.balance||0),0))],
  ['Recorded cash',cash.length?money(cash.reduce((sum,summary)=>sum+summary.cash.valueCAD,0)):'Not entered'],
  ['Priced holdings',holdings.length?money(holdings.reduce((sum,holding)=>sum+holding.currentValue,0)):'Not entered'],
 ];
 $('invOverview').innerHTML=values.map(([label,value])=>`<div><strong>${value}</strong><span>${label}</span></div>`).join('');
 const observation=included.accounts.map(account=>account.balanceAsOf).filter(Boolean).sort().at(-1);
 $('invOverview').nextElementSibling.querySelector('h3').textContent=observation?'Recorded portfolio · latest observation '+txDateLabel(observation):'Recorded portfolio · CAD';
}

async function loadInvestments({fresh=false}={}){
 const version=++investmentVersion,scopeVersion=ownerScopeVersion,profile=signedInUser?.id||'',owner=selectedOwner||'';
 const scope=JSON.stringify([profile,owner]);
 const current=()=>version===investmentVersion&&scopeVersion===ownerScopeVersion&&signedInUser?.id===profile;
 if(investmentShownScope!==scope){
  investmentShownScope=scope;investmentData=null;investmentChartRows.clear();
  for(const id of ['invOverview','invAccountHistory','invPositions','invIbkrConnections'])$(id).replaceChildren();
  if(typeof renderOtherInvestments==='function')renderOtherInvestments({otherInvestments:[]});
 }
 const status=$('invMarketStatus');
 if(!investmentData)status.textContent='Loading recorded portfolio…';
 function show(data){
  if(!current()||data===investmentData)return;
  investmentData=data;
  writeInvestmentOverview(data);
  // Let the recorded totals paint before configuring history and account details.
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
   if(scopeVersion!==ownerScopeVersion||signedInUser?.id!==profile||data!==investmentData)return;
   const accounts=[...data.accounts].sort((a,b)=>Number(b.balance||0)-Number(a.balance||0)||a.name.localeCompare(b.name));
   $('invQuoteSetup').textContent=data.quoteKeyConfigured?'Daily quotes configured. Quotes already checked today are reused.':'Set ALPHAVANTAGE_API_KEY for daily quotes. Statements and entered prices work without it.';
   renderInvestmentAccountHistory();
   const openGroups=investmentOpenGroups.get(scope)||new Set(accounts.filter(a=>Math.abs(Number(a.balance)||0)>=.005).slice(0,1).map(a=>a.id));
   investmentOpenGroups.set(scope,openGroups);
   $('invPositions').innerHTML=accounts.length?accounts.map(account=>renderInvestmentAccountGroup(account,openGroups.has(account.id))).join(''):
    '<section class="card"><p class="muted">Create an investment account in Accounts, then add holdings or upload a statement.</p></section>';
   for(const group of $('invPositions').querySelectorAll('[data-investment-account-group]')){
    group.addEventListener('toggle',()=>{if(group.open)openGroups.add(group.dataset.investmentAccountGroup);else openGroups.delete(group.dataset.investmentAccountGroup);});
   }
   bindInvestmentCharts($('invAccountHistory'));
   bindCleanInvestmentAccounts(investmentRoot,data);
   bindInvestmentVisibility(data);
   renderOtherInvestments(data);
   if(!$('invConfiguration').classList.contains('hidden'))void renderIbkrConnections(data);
  }));
 }
 try{
  const module=await loadInvestmentPortfolioModule();
  if(!current())return;
  const cached=module.cachedInvestmentPortfolio(profile,owner);
  if(cached&&!fresh){show(cached);status.textContent='';}
  const data=await module.readInvestmentPortfolio({profile,owner,fresh,fetch:async()=>{
   const result=await api('/api/investments/portfolio');
   if(scopeVersion!==ownerScopeVersion||signedInUser?.id!==profile)throw Error('The owner view changed.');
   return result;
  }});
  if(current()){show(data);status.textContent='';}
 }catch(error){
  if(current())status.textContent=investmentData?'Showing the last recorded portfolio. '+error.message:error.message;
 }
}

async function openHoldingFromAccount(accountId){
 const scope=ownerScopeVersion;
 try{
  const data=await api('/api/investments/portfolio');
  if(scope!==ownerScopeVersion)return;
  if(!data.accounts.some(account=>account.id===accountId))throw Error('Investment account unavailable in this owner view.');
  investmentData=data;
  editInvestmentPosition({accountId});
 }catch(error){if(scope===ownerScopeVersion&&$('detailMsg'))$('detailMsg').textContent=error.message;}
}

let closeInvestmentCash;
async function editInvestmentCash(account){
 const scope=ownerScopeVersion,view=activePulseView;
 const current=()=>scope===ownerScopeVersion&&view===activePulseView;
 try{
  const {loadCashEditor}=await loadInvestmentPortfolioModule();
  const {openInvestmentCashEditor}=await loadCashEditor();
  if(!current())return;
  closeInvestmentCash?.();
  closeInvestmentCash=openInvestmentCashEditor({
   account,
   async save(values){
    if(!current())throw Error('The owner view changed. Reopen the account.');
    await post('/api/investments/accounts/'+encodeURIComponent(account.id)+'/cash'+investmentScope(),values);
    if(current()){
     await loadInvestments({fresh:true});
     if(typeof refreshOpenAccountDetail==='function')await refreshOpenAccountDetail();
    }
   },
  });
 }catch(error){if(current())$('invMarketStatus').textContent=error.message;}
}
function editInvestmentPosition(h={}){if(!investmentData?.accounts.length){$('invMarketStatus').textContent='Create an investment account and assign its owner in Accounts first.';return;}const modal=payrollDialog(h.id?'Edit holding':'Add holding'),area=modal.querySelector('.payroll-dialog-body');area.innerHTML=`<form class="investment-form"><div class="formgrid"><label>Account<select name="accountId">${investmentData.accounts.map(a=>`<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></label><label>Broker / provider<select name="broker"><option>Wealthsimple</option><option>IBKR</option><option>Sun Life</option><option>Other</option></select></label><label>Owner<select name="person">${scopeOwners.filter(o=>o.value&&!o.value.startsWith('__')).map(o=>`<option>${esc(o.value)}</option>`).join('')}<option>Household / Joint</option></select></label><label>Name<input name="name" required/></label><label>Valuation<select name="mode"><option value="shares">Shares / units × price</option><option value="snapshot">Manually reported value</option></select></label><label>Type<select name="assetType"><option>Stock</option><option>ETF</option><option>Mutual fund</option><option>Bond / GIC</option><option>Other</option></select></label><label>Quote currency<select name="currency"><option>CAD</option><option>USD</option></select></label><label>Value / price date<input name="asOf" type="date" required/></label><label data-position-shares>Symbol<input name="symbol" placeholder="AAPL or XEQT"/></label><label data-position-shares>Exchange<select name="exchange"><option>NASDAQ</option><option>NYSE</option><option>TSX</option></select></label><label data-position-shares>Quantity<input name="shares" type="number" min="0" step="any"/></label><label data-position-shares>Current share price · optional<input name="lastPrice" type="number" min="0" step="any"/></label><label data-position-shares>Average purchase price · optional<input name="averageCost" type="number" min="0" step="any"/></label><label data-position-shares>Purchase CAD per USD · if known<input name="purchaseFx" type="number" min="0" step="any"/></label><label data-position-snapshot>Reported value · quote currency<input name="nativeValue" type="number" min="0" step=".01"/></label><label>Current CAD per USD · USD only<input name="fxRate" type="number" min="0" step="any" placeholder="Leave blank until FX refresh"/></label><label>Total cost in CAD · optional<input name="costBasis" type="number" min="0" step=".01"/></label></div><details><summary>Quote options</summary><label>Provider symbol override<input name="providerSymbol" placeholder="Optional; TSX symbols use .TRT for this provider"/></label><label class="import-check"><input name="autoQuote" type="checkbox"/>Refresh stock/ETF quotes daily</label></details><p class="muted">One current position per account and symbol. Edit quantity after purchases/sales, or review a holdings CSV. Positions do not create trades, cash balances or HOOPP pension values.</p><button class="primary">Save holding</button><p role="status"></p></form>`;const form=area.querySelector('form');for(const [key,value]of Object.entries({accountId:h.accountId||investmentData.accounts.find(a=>a.name===h.account)?.id||investmentData.accounts[0].id,person:h.person||activeOwnerName()||signedInUser.name,name:h.name||'',mode:h.id&&h.mode!=='shares'?'snapshot':'shares',broker:h.broker||'Wealthsimple',assetType:h.assetType||'Stock',currency:h.currency||'CAD',asOf:h.asOf||localToday(),symbol:h.symbol||'',exchange:h.exchange||'NASDAQ',shares:h.shares??'',lastPrice:h.lastPrice??'',averageCost:h.averageCost??'',purchaseFx:h.purchaseFx??'',nativeValue:h.nativeValue??h.currentValue??'',fxRate:h.fxRate??'',costBasis:h.costBasis??'',providerSymbol:h.providerSymbol||''})){if(form.elements[key])form.elements[key].value=value;}form.elements.autoQuote.checked=h.id?!!h.autoQuote:true;const mode=()=>{area.querySelectorAll('[data-position-shares]').forEach(e=>e.classList.toggle('hidden',form.elements.mode.value!=='shares'));area.querySelectorAll('[data-position-snapshot]').forEach(e=>e.classList.toggle('hidden',form.elements.mode.value!=='snapshot'));};form.elements.mode.onchange=mode;mode();form.onsubmit=async e=>{e.preventDefault();try{await post('/api/investments/positions'+investmentScope(),{...Object.fromEntries(new FormData(form)),autoQuote:form.elements.autoQuote.checked,...(h.id?{id:h.id}:{})});modal.close();await loadInvestments({fresh:true});if(typeof refreshOpenAccountDetail==='function')await refreshOpenAccountDetail();}catch(error){area.querySelector('[role=status]').textContent=error.message;}};}
$('invAddPosition').onclick=()=>editInvestmentPosition();$('invUpload').onclick=()=>openUploadCenter('investments');$('invRefresh').onclick=async()=>{const b=$('invRefresh');b.disabled=true;$('invMarketStatus').textContent='Checking dated quotes and CAD exchange rate…';try{const d=await post('/api/investments/refresh');await loadInvestments({fresh:true});$('invMarketStatus').textContent=d.messages?.join(' ')||'Dated prices and exchange rate refreshed.';}catch(e){$('invMarketStatus').textContent=e.message;}finally{b.disabled=false;}};
function openInvestmentImport(stage){const modal=payrollDialog('Review investment '+(stage.kind==='positions'?'positions':'account snapshot')),area=modal.querySelector('.payroll-dialog-body');area.innerHTML=`<p>${esc(stage.name)} · ${esc(stage.owner||'Account owner')} · <a href="/api/investments/imports/${stage.id}/source${investmentScope()}" target="_blank" rel="noopener">View original</a></p>${stage.extractionError?`<p class="payroll-warning">${esc(stage.extractionError)} You can still review the original and enter its total.</p>`:''}<form class="investment-form"><label>Statement / value date<input name="date" type="date" required/></label>${stage.kind==='positions'?`<p class="muted">Current quantities replace matching positions. Unlisted holdings remain unless you confirm a complete snapshot below. Check currency carefully; USD cost is not silently treated as CAD.</p><label>CAD per USD · optional<input name="fxRate" type="number" min="0" step="any"/></label><div class="payroll-table-scroll"><table><thead><tr><th>Symbol</th><th>Quantity</th><th>Price</th><th>Currency</th></tr></thead><tbody>${stage.positions.map((p,i)=>`<tr data-investment-import-row="${i}"><td>${esc(p.symbol)}${p.sourceAccount?'<small>Source '+esc(p.sourceAccount)+'</small>':''}</td><td><input data-field="shares" type="number" min="0" step="any" value="${p.shares}"/></td><td><input data-field="lastPrice" type="number" min="0" step="any" value="${p.lastPrice??''}"/></td><td><select data-field="currency"><option value="">Choose</option><option ${p.currency==='CAD'?'selected':''}>CAD</option><option ${p.currency==='USD'?'selected':''}>USD</option></select></td></tr>`).join('')}</tbody></table></div>`:`<label>Verified total account value · CAD<input name="valueCAD" type="number" min="0" step=".01" required/></label><label>Net contributions since previous snapshot · optional<input name="contributions" type="number" step=".01" placeholder="Positive deposits, negative withdrawals"/></label><p class="muted">Enter the account’s total in CAD after checking the source. This updates its reported balance and preserves earlier dated snapshots. A value change alone does not prove investment growth.</p><details><summary>Locally extracted text</summary><pre class="investment-source-text">${esc(stage.text||'No text extracted; inspect the original document.')}</pre></details>`}${stage.kind==='positions'?'<label class="import-check"><input name="complete" type="checkbox"/>This lists every current holding. Remove positions missing from this snapshot.</label>':''}<label class="import-check"><input name="verified" type="checkbox" required/>I checked the account, date, values and currency against the source.</label><button class="primary">Save reviewed ${stage.kind==='positions'?'positions':'snapshot'}</button><p role="status"></p></form>`;area.querySelector('form').onsubmit=async e=>{e.preventDefault();const button=e.target.querySelector('button');button.disabled=true;try{const payload=Object.fromEntries(new FormData(e.target));payload.verified=e.target.elements.verified.checked;payload.complete=!!e.target.elements.complete?.checked;if(stage.kind==='positions')payload.positions=[...area.querySelectorAll('[data-investment-import-row]')].map(row=>{const p={...stage.positions[Number(row.dataset.investmentImportRow)]};row.querySelectorAll('[data-field]').forEach(f=>p[f.dataset.field]=f.value);p.exchange=p.currency==='CAD'?'TSX':'NASDAQ';return p;});await post('/api/investments/imports/'+stage.id+'/commit'+investmentScope(),payload);modal.close();await loadUnifiedImportHistory();if(!$('view-investments').classList.contains('hidden'))loadInvestments({fresh:true});$('uploadCenterMessage').textContent='Reviewed investment data saved. No trades or cash transactions were created.';}catch(error){area.querySelector('[role=status]').textContent=error.message;button.disabled=false;}};}
if(!$('view-investments').classList.contains('hidden')&&signedInUser)loadInvestments();


async function openInvestmentReconstruction(account){
 const summary=investmentData.summaries.find(s=>s.accountId===account.id);if(!summary?.review?.rows?.length){openUploadCenter('transactions',{accountId:account.id,account:account.name,owner:account.owners?.length===1?account.owners[0]:account.person});return;}
 const modal=payrollDialog('Build holdings & cash'),body=modal.querySelector('.payroll-dialog-body');modal.classList.add('investment-reconcile-dialog');let plan=null,positionSettings={},busy=false,previewVersion=0;
 body.innerHTML=`<p><strong>${esc(account.name)}</strong></p><p class="muted">Review exactly what will change. This updates holdings and cash; trades do not become household income or expenses.</p><div class="formgrid"><label>History to apply<select data-reconcile-mode>${account.investmentActivityBaseline?'<option value="incremental">New activity since last confirmation</option>':''}<option value="rebuild">Rebuild from all imported activity</option></select></label><label data-opening-label>Cash before the first imported activity · CAD<input data-opening-cash type="number" min="0" step=".01" value="${account.investmentActivityBaseline?.openingCash||0}"></label></div><p class="muted" data-opening-help>Rebuild assumes no opening shares. If you already held shares before this history starts, import the missing history or use a complete holdings snapshot instead.</p><div data-reconcile-result aria-live="polite"></div><div class="investment-reconcile-options"><label class="import-check"><input type="checkbox" data-auto-update ${account.investmentActivityBaseline?.autoUpdate===false?'':'checked'}>Apply new supported activity automatically after future imports.</label><label class="import-check"><input type="checkbox" data-use-holdings ${account.investmentValuationMode==='holdings'?'checked':''}>Use holdings + cash for this account’s value when all prices are available.</label><label class="import-check"><input type="checkbox" data-reconcile-confirm>I checked the quantities and cash against my source, and this history includes all opening shares.</label></div><div class="investment-reconcile-actions"><button type="button" data-reconcile-cancel>Cancel</button><button type="button" class="primary" data-reconcile-apply disabled>Apply holdings & cash</button></div><p role="status" data-reconcile-status></p>`;
 const mode=body.querySelector('[data-reconcile-mode]'),opening=body.querySelector('[data-opening-cash]'),confirm=body.querySelector('[data-reconcile-confirm]'),applyButton=body.querySelector('[data-reconcile-apply]'),status=body.querySelector('[data-reconcile-status]'),result=body.querySelector('[data-reconcile-result]');
 const payload=()=>({mode:mode.value,openingCash:opening.value,positions:positionSettings});
 const enabled=()=>{applyButton.disabled=busy||!plan||!!plan.errors.length||plan.unchanged||!confirm.checked;};
 const preview=async()=>{const version=++previewVersion;busy=true;plan=null;confirm.checked=false;enabled();status.textContent='Checking imported activity…';body.querySelector('[data-opening-label]').classList.toggle('hidden',mode.value!=='rebuild');body.querySelector('[data-opening-help]').classList.toggle('hidden',mode.value!=='rebuild');try{const data=await post('/api/investments/accounts/'+account.id+'/reconstruction/preview'+investmentScope(),payload());if(!modal.open||version!==previewVersion)return;plan=data.preview;const old=investmentData.holdings.filter(h=>h.accountId===account.id);result.innerHTML=`${plan.errors.length?`<div class="investment-reconcile-alert">${plan.errors.map(e=>`<p>${esc(e)}</p>`).join('')}</div>`:''}${plan.warnings.map(w=>`<p class="muted">${esc(w)}</p>`).join('')}<p><strong>${plan.newActivityCount}</strong> ${plan.mode==='incremental'?'new':'imported'} activities${plan.throughDate?' · through '+esc(txDateLabel(plan.throughDate)):''}</p><p class="muted">Identified deposits ${money(plan.funding.deposits)} · withdrawals ${money(plan.funding.withdrawals)} · ${plan.funding.unresolved} activities need funding classification. These are imported-period figures, not lifetime contribution room.</p><div class="scrollx"><table><thead><tr><th>Holding / cash</th><th>Saved now</th><th>After applying</th><th>Quote currency</th><th>Exchange</th></tr></thead><tbody><tr><td>Cash · CAD</td><td>${plan.beforeCash?money(plan.beforeCash.valueCAD):'Not recorded'}</td><td><strong>${money(plan.afterCash)}</strong></td><td colspan="2">CAD</td></tr>${plan.positions.map(p=>`<tr data-reconcile-position="${esc(p.symbol)}"><td>${esc(p.name)}<small>${esc(p.symbol)}</small></td><td>${esc(p.beforeShares)}</td><td><strong>${esc(p.shares)}</strong></td><td><select data-reconcile-currency aria-label="${esc(p.symbol)} quote currency"><option ${p.currency==='CAD'?'selected':''}>CAD</option><option ${p.currency==='USD'?'selected':''}>USD</option></select></td><td><select data-reconcile-exchange aria-label="${esc(p.symbol)} exchange">${['TSX','NASDAQ','NYSE'].map(v=>`<option ${p.exchange===v?'selected':''}>${v}</option>`).join('')}</select></td></tr>`).join('')}${plan.removed.map(h=>`<tr><td>${esc(h.symbol)}</td><td>${esc(h.shares??'Reported position')}</td><td>Removed</td><td colspan="2">Not present in the reconstructed holdings</td></tr>`).join('')}</tbody></table></div><p class="muted">Quote prices are retained only for matching quote settings. New holdings need current prices; old trade prices are not used as today’s market value.</p>`;
 result.querySelectorAll('[data-reconcile-position] select').forEach(s=>s.onchange=()=>{for(const row of result.querySelectorAll('[data-reconcile-position]'))positionSettings[row.dataset.reconcilePosition]={currency:row.querySelector('[data-reconcile-currency]').value,exchange:row.querySelector('[data-reconcile-exchange]').value};preview();});status.textContent=plan.unchanged?'Already up to date. No activity will be applied twice.':plan.errors.length?'Resolve these issues before applying.':'Preview ready. Nothing has been changed.';
 }catch(e){if(version===previewVersion)status.textContent=e.message;}finally{if(version===previewVersion){busy=false;enabled();}}};
 mode.onchange=()=>{positionSettings={};preview();};opening.onchange=preview;confirm.onchange=enabled;body.querySelector('[data-reconcile-cancel]').onclick=()=>modal.close();
 applyButton.onclick=async()=>{if(applyButton.disabled||!plan)return;busy=true;enabled();status.textContent='Applying confirmed holdings and cash…';try{const response=await post('/api/investments/accounts/'+account.id+'/reconstruction/apply'+investmentScope(),{...payload(),token:plan.token,confirmed:confirm.checked,autoUpdate:body.querySelector('[data-auto-update]').checked,useHoldingsValue:body.querySelector('[data-use-holdings]').checked});modal.close();await loadInvestments({fresh:true});$('invMarketStatus').textContent='Applied '+response.applied+' activities to '+account.name+'. Holdings and cash saved.';}catch(e){status.textContent=e.message;busy=false;enabled();}};
 await preview();
}



$('invSettings').onclick=()=>{openInvestmentConfiguration();if(investmentData)void renderIbkrConnections(investmentData);};

function bindInvestmentVisibility(data){for(const a of data.accounts){const card=[...investmentRoot.querySelectorAll("[data-investment-account-group]")].find(group=>group.dataset.investmentAccountGroup===a.id),heading=card?.closest("[data-investment-account-shell]")?.querySelector("[data-investment-visibility-slot]");if(!heading||heading.querySelector('[data-investment-visibility]'))continue;const button=document.createElement('button');button.className='visibility-toggle';button.dataset.investmentVisibility=a.id;button.setAttribute('role','switch');button.setAttribute('aria-checked',a.includeInOverview!==false);button.setAttribute('aria-label','Include '+a.name+' in totals');button.title=a.includeInOverview===false?'Include in totals':'Hide from totals';button.innerHTML=overviewEye(a.includeInOverview!==false);heading.append(button);button.onclick=async event=>{event.preventDefault();event.stopPropagation();button.disabled=true;try{await put('/api/accounts/'+a.id,{includeInOverview:a.includeInOverview===false});await loadInvestments({fresh:true});loadDashboard();}catch(e){$('invMarketStatus').textContent=e.message;}finally{button.disabled=false;}};}}
