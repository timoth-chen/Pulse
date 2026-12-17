let activeAccountKey=null,accountDetailData=null,detailRequest=0,detailActiveTab='overview',accountActivity,disposeDetailLoan,disposeCardCycles,disposeVehicleValue;
function closeDetailContext(){closePriceHistory?.();disposeInvestmentEvidence($('accountDetailContent'));disposeVehicleValue?.();disposeVehicleValue=null;disposeDetailLoan?.();disposeDetailLoan=null;disposeCardCycles?.();disposeCardCycles=null;disposeAccountBalanceView($('detailBalanceChart'));disposeAccountBalanceView($('detailHistoryPanel'));accountActivity?.dispose();accountActivity=null;document.querySelector('.account-header-controls')?.remove();activeAccountKey=null;detailActiveTab='overview';}
async function openAccountDetail(key){
 closePriceHistory?.();
 disposeInvestmentEvidence($('accountDetailContent'));
 disposeAccountBalanceView($('detailBalanceChart'));disposeAccountBalanceView($('detailHistoryPanel'));
 accountActivity?.dispose();accountActivity=null;
 document.querySelector('.account-header-controls')?.remove();
 recordAccountPath(key);activeAccountKey=key;detailActiveTab='overview';
 document.querySelectorAll('#appView > div[id^="view-"]').forEach(el=>el.classList.toggle('hidden',el.id!=='view-account-detail'));
 document.querySelector('.page-heading').classList.add('hidden');
 activePulseView = 'accounts';renderApplicationShell();
 $('accountDetailContent').innerHTML='<p class="muted">Loading account…</p>';
 window.scrollTo({top:0,behavior:'instant'});await loadAccountDetail(key);
}
async function refreshOpenAccountDetail(){if(activeAccountKey&&!$('view-account-detail').classList.contains('hidden'))await loadAccountDetail(activeAccountKey);}
async function loadAccountDetail(key,period){
 const request=++detailRequest,scope=ownerScopeVersion;
 const [kind,id]=key.split(':');period=period||$('detailPeriod')?.value||'6m';
 try{
  const d=await readAccountWorkspace(`/api/account-detail/${kind}/${id}?period=${encodeURIComponent(period)}`);if(request!==detailRequest||key!==activeAccountKey||scope!==ownerScopeVersion)return;
  accountDetailData=d;const options=await readAccountWorkspace('/api/transaction-options');if(request!==detailRequest||scope!==ownerScopeVersion)return;transactionCategories=options.categories;const a=d.record,debt=kind==='loan'||a.type==='credit',delta=d.history.length>1?Math.round((d.history.at(-1).value-d.history[0].value)*100)/100:null,percent=delta!==null&&d.history[0].value?Math.abs(delta/d.history[0].value*100):null,favorable=delta!==null&&(debt?delta<=0:delta>=0);
  $('accountDetailName').textContent=a.name;
  const date=d.lastRecordedAt?shortAccountDate(d.lastRecordedAt.slice(0,10)):'Not yet recorded';
  disposeAccountBalanceView($('detailBalanceChart'));disposeAccountBalanceView($('detailHistoryPanel'));
  accountActivity?.dispose();accountActivity=null;
  disposeDetailLoan?.();disposeDetailLoan=null;
  disposeCardCycles?.();disposeCardCycles=null;
  disposeVehicleValue?.();disposeVehicleValue=null;
  disposeInvestmentEvidence($('accountDetailContent'));
  $('accountDetailContent').innerHTML=`<div class="card detail-balance"><div class="worth-heading"><div><div class="eyebrow">${debt?'AMOUNT OWED':'CURRENT BALANCE'}</div><strong class="wealth-number">${money(a.balance)}</strong><div class="detail-balance-change">${delta!==null?`<span class="${favorable?'delta-positive':'delta-negative'}">${delta>0?'+':delta<0?'−':''}${money(Math.abs(delta))}${percent!==null?' ('+percent.toFixed(1)+'%)':''}</span><span>${esc(({'1m':'1 month','3m':'3 months','6m':'6 months',ytd:'Year to date','1y':'1 year',all:'All time'})[period])} change</span>`:''}</div><p class="chart-caption">CAD · ${a.transactionBalanceAnchor?'Calculated from posted transactions':'Recorded '+esc(date)}</p></div><div class="chart-controls"><details class="filter-popover account-import-menu"><summary aria-label="Import into this account"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/></svg>Import</summary><div class="filter-fields"><button data-account-import="transactions">Import transactions</button><button data-account-import="balances">Import balance history</button>${a.type==='investment'?'<button data-account-import="investments">Import holdings / statement</button>':''}</div></details><div id="accountActivityFilters" class="pulse-dashboard-ui"></div><button id="editDetailAccount">Edit ${kind==='loan'?'loan':'account'}</button></div></div><div class="tw:flex tw:flex-wrap tw:items-center tw:gap-2"><div class="chart-tabs" role="tablist" aria-label="Account overview or history"><button id="detailOverviewTab" role="tab" aria-controls="detailOverviewPanel" aria-selected="true">Overview</button><button id="detailHistoryTab" role="tab" aria-controls="detailHistoryPanel" aria-selected="false">History</button></div><div class="tw:ms-auto"><label class="sr-only" for="detailPeriod">Account chart period</label><select id="detailPeriod">${[['1m','1 month'],['3m','3 months'],['6m','6 months'],['ytd','Year to date'],['1y','1 year'],['all','All time']].map(([v,label])=>`<option value="${v}" ${period===v?'selected':''}>${label}</option>`).join('')}</select></div></div><div id="detailOverviewPanel" role="tabpanel" aria-labelledby="detailOverviewTab"><div id="detailBalanceChart" class="account-chart-host"></div></div><div id="detailHistoryPanel" class="hidden history-panel" role="tabpanel" aria-labelledby="detailHistoryTab"></div>${a.type==='credit'?'<div id="detailCardCycles" class="pulse-dashboard-ui"></div>':''}</div><div class="detail-columns"><div>${a.type==='investment'?`<section class="card"><div class="widget-head"><h3>Holdings</h3><button id="detailAddHolding">+ Add holding</button></div>${d.holdings.length?d.holdings.map(h=>`<div class="activity-row"><span class="details"><strong>${esc(h.name)}</strong><small>${esc(h.symbol||h.assetType||'Holding')}</small></span><strong>${money(h.currentValue)}</strong></div>`).join(''):'<div class="detail-empty"><strong>No holdings added yet</strong><p class="muted">The balance CSV contains account totals. Add individual holdings to see the investments inside this account.</p></div>'}</section>`:''}<section class="card account-transaction-card"><div class="widget-head"><h3>Transactions</h3><div class="account-activity-actions"><button id="detailAddTransaction">+ Add transaction</button></div></div><div id="detailTransactionTable" class="detail-transaction-scroll"></div><p id="detailTransactionMessage" class="chart-caption" role="status"></p><p id="accountActivityNotice" class="pulse-dashboard-ui tw:text-sm tw:text-positive tw:empty:hidden" role="status"></p></section></div><aside class="account-detail-aside"><section class="card account-filter-summary hidden" id="detailFilteredSummary"></section>${a.type==='credit'?'<div id="detailCreditDetails" class="pulse-dashboard-ui"></div>'+cardRewardsSummary(a):''}<section class="card"><h3>Summary</h3><dl class="account-metadata"><dt>Institution</dt><dd>${esc(a.institution||a.lender||'Not set')}</dd><dt>Type</dt><dd>${esc(accountTypeNames[a.type]||(kind==='loan'?'Loan':'Account'))}</dd><dt>Owner</dt><dd>${esc(accountOwnerLabel(a))}</dd><dt>Data source</dt><dd>Manual / CSV</dd>${d.uploads?.length?`<dt>Latest upload</dt><dd>${esc(d.uploads[0].filename)}<small>${esc(d.uploads[0].kind)} · ${esc(new Date(d.uploads[0].uploadedAt).toLocaleString('en-CA'))}${d.uploads[0].through?' · Records through '+esc(d.uploads[0].through):''}</small></dd>`:'<dt>Latest upload</dt><dd>No uploaded file for this account</dd>'}</dl><label class="overview-setting"><input id="detailOverviewToggle" type="checkbox" ${a.includeInOverview!==false?'checked':''}/>Include in overview charts</label><p class="chart-caption">Hiding affects the overview totals and charts. The account and its history stay available here.</p></section>${kind==='loan'?`<section class="card"><h3>Payoff plan</h3><p class="wealth-number">${a.maturityDate?shortAccountDate(a.maturityDate):d.payoff.monthsToPayoff?d.payoff.monthsToPayoff+' months':'—'}</p><p class="muted">${esc(a.maturityDate?'Contract maturity':d.payoff.payoffDate?'Estimated '+shortAccountDate(d.payoff.payoffDate):d.payoff.estimateReason)}</p><button id="detailPayoffPlan">Manage in Payoff</button></section>`:''}<section class="card"><h3>Notes</h3><label class="sr-only" for="detailNotes">Account notes</label><textarea id="detailNotes" placeholder="What would you like to remember about this account?">${esc(a.note||'')}</textarea><button id="saveDetailNotes">Save notes</button><p id="detailMsg" role="status"></p></section></aside></div>`;
  const controls=$('accountDetailContent').querySelector('.detail-balance .chart-controls');
  document.querySelector('.account-header-controls')?.remove();
  controls.classList.add('account-header-controls');
  $('ownerSwitcher').before(controls);
  document.querySelectorAll('[data-account-import]').forEach(b=>b.onclick=()=>openUploadCenter(b.dataset.accountImport,{account:a.name,owner:a.person||'',accountOnly:true}));
  if(a.type==='other'&&kind==='account')void mountScopedVehicleValue(a,key,request,scope);
  await renderAccountTransactions();
  if(request!==detailRequest||scope!==ownerScopeVersion)return;
  bindWelcomeOffer(a,key);
  bindRewardHistory(a,key);
  renderBalanceHistory(d.history,'detailHistoryPanel',debt?'Amount owed':'Balance');
  const setTab=history=>{detailActiveTab=history?'history':'overview';$('detailOverviewTab').setAttribute('aria-selected',String(!history));$('detailHistoryTab').setAttribute('aria-selected',String(history));$('detailOverviewPanel').classList.toggle('hidden',history);$('detailHistoryPanel').classList.toggle('hidden',!history);if(!history&&a.type!=='investment')renderNetWorthChart(d.history,'detailBalanceChart',debt?'Amount owed':'Balance');};
  $('detailOverviewTab').onclick=()=>setTab(false);$('detailHistoryTab').onclick=()=>setTab(true);setTab(detailActiveTab==='history');
  $('detailPeriod').onchange=()=>loadAccountDetail(key,$('detailPeriod').value);
  if(a.type==='credit')void mountScopedCardCycles(a,d,request,scope);
  $('editDetailAccount').onclick=()=>kind==='loan'?openLoanEditor(a):openAccountEditor(a);
  $('detailOverviewToggle').onchange=async()=>{const box=$('detailOverviewToggle');box.disabled=true;try{await setOverviewVisibility(key,box.checked);loadDashboard();}catch(e){box.checked=!box.checked;$('detailMsg').textContent=e.message;}finally{box.disabled=false;}};
  $('saveDetailNotes').onclick=async()=>{try{await put(`/api/${kind==='loan'?'loans':'accounts'}/${id}`,{note:$('detailNotes').value});$('detailMsg').textContent='Notes saved.';}catch(e){$('detailMsg').textContent=e.message;}};
  $('detailAddTransaction').onclick=()=>{openNewTransaction({account:a.name,person:a.person||''});};
  if($('detailImportTransactions'))$('detailImportTransactions').onclick=()=>openUploadCenter('transactions',{account:a.name,owner:a.person||'',accountOnly:true});
  if($('detailAddHolding'))$('detailAddHolding').onclick=()=>openHoldingFromAccount(a.id);
  if(a.type==='investment'&&typeof enhanceInvestmentDetail==='function'){
   await enhanceInvestmentDetail(a,key,request);
   if(request===detailRequest&&!$('detailBalanceChart')?.dataset.investmentEnhanced&&detailActiveTab!=='history')renderNetWorthChart(d.history,'detailBalanceChart','Balance');
  }
  if($('detailPayoffPlan')){
   $('detailPayoffPlan').onclick=()=>{goView('payoff');openLoanEditor(a);};
   const host=document.createElement('div');
   host.className='pulse-dashboard-ui tw:mt-3';
   $('detailPayoffPlan').before(host);
   const {renderLoanHistory}=await loadLoansModule();
   if(request===detailRequest&&scope===ownerScopeVersion&&host.isConnected)disposeDetailLoan=renderLoanHistory(host,d.payoff);
  }
 }catch(e){if(request===detailRequest)$('accountDetailContent').innerHTML=`<div class="card"><p>${esc(e.message)}</p></div>`;}
}
$('backToAccounts').onclick=()=>goView('accounts');

function accountTransactionVisible(){return !!activeAccountKey&&!$('view-account-detail').classList.contains('hidden');}
async function refreshTransactionAfterEdit(){
 const fields=['searchBox','fCategory','fPerson','fAccount','txSort','txMinAmount','txMaxAmount','txFrom','txTo','txReview','txStatus'];
 const snapshot=Object.fromEntries(fields.map(id=>[id,$(id).value]));
 const facets=typeof txFacets==='undefined'?null:structuredClone(txFacets),merchant=transactionMerchantFilter;
 const accountKey=accountTransactionVisible()?activeAccountKey:null;
 if(accountKey){await refreshAccounts();await refreshOpenAccountDetail();}else{await loadTransactions();loadDashboard();return;}
 if(!accountTransactionVisible()||activeAccountKey!==accountKey)return;
 // Rebuilding options and account panels must not reset the user's ledger workspace.
 for(const [id,value]of Object.entries(snapshot)){const el=$(id);if(el.tagName==='SELECT'&&value&&![...el.options].some(o=>o.value===value))el.add(new Option(value,value));el.value=value;}
 if(facets!==null)txFacets=facets;transactionMerchantFilter=merchant;
 if(typeof renderActiveTransactionFilters==='function')renderActiveTransactionFilters();
 loadDashboard();
}
async function renderAccountTransactions(){
 const host=$('detailTransactionTable'),data=accountDetailData,key=activeAccountKey,scope=ownerScopeVersion;
 if(!host||!data)return;
 const current=()=>scope===ownerScopeVersion&&key===activeAccountKey&&host.isConnected&&accountDetailData===data;
 try{
  const {mountAccountActivity}=await loadAccountsModule();
  if(!current())return;
  host.classList.add('transaction-table-wrap','pulse-dashboard-ui');
  accountActivity||=mountAccountActivity(host,$('detailTransactionMessage'),$('detailFilteredSummary'),$('accountActivityFilters'));
  accountActivity.render({
   key:JSON.stringify([signedInUser?.id,key,selectedOwner]),rows:data.transactions,owner:data.record.person,
   describe:row=>({merchantBrand:merchantBrand(row),annotations:transactionAnnotationData(row)}),
   open:async id=>{const {transaction}=await api('/api/transactions/'+encodeURIComponent(id));if(current())await openTransactionDetail(transaction);},
   onImport:()=>openUploadCenter('transactions',{account:data.record.name,owner:data.record.person||'',accountOnly:true}),
   edits:{
    profile:signedInUser?.id||'',scope:selectedOwner,owners:scopeOwners,categories:transactionCategories,
    async readOptions(){
     const [options,{items}]=await Promise.all([readAccountWorkspace('/api/transaction-options'),readAccountWorkspace('/api/accounts')]);
     if(!current())throw Error('The account view changed. Reopen the transaction.');
     return {...options,accounts:items.filter(account=>!account.archived)};
    },
    async save(id,field,value){
     if(!current())throw Error('The account view changed. Reopen the transaction.');
     await put('/api/transactions/'+encodeURIComponent(id),{[field]:value});
     if(!current())return;
     await refreshTransactionAfterEdit();
     if(scope===ownerScopeVersion&&key===activeAccountKey&&$('accountActivityNotice'))$('accountActivityNotice').textContent='Transaction updated.';
     if(field==='category'||field==='displayName'){
      const row=data.transactions.find(item=>item.id===id);
      if(row)void suggestTransactionRule(row,{[field]:value});
     }
    },
   },
  });
 }catch(error){if(current())$('detailTransactionMessage').textContent=error.message;}
}
// Explicit save/delete handlers refresh the account; closing without saving makes no request.

async function mountScopedVehicleValue(account,key,request,scope){
 const profile=signedInUser?.id,owner=selectedOwner;
 const current=()=>request===detailRequest&&scope===ownerScopeVersion&&profile===signedInUser?.id&&activeAccountKey===key;
 const check=()=>{if(!current())throw Error('The account view changed. Reopen this vehicle.');};
 const path='/api/accounts/'+encodeURIComponent(account.id)+'/vehicle';
 const scoped=url=>url+'?'+new URLSearchParams({scopeOwner:owner});
 try{
  const {loadVehicleValue}=await loadAccountsModule();
  const {mountVehicleValue}=await loadVehicleValue();
  const holder=$('accountDetailContent').querySelector('.detail-columns>div');
  if(!current()||!holder)return;
  const host=document.createElement('div');
  host.className='pulse-dashboard-ui';
  holder.prepend(host);
  disposeVehicleValue=mountVehicleValue(host,{
   account:account.id,scope:[profile,owner],
   initialOpen:!!account.vehicle||/hyundai|toyota|honda|mazda|ford|chevrolet|volkswagen|tesla|vehicle|\bcar\b|elantra/i.test(account.name),
   async read(signal){check();const data=await api(scoped(path),{signal});check();return data;},
   async save(body){check();return put(scoped(path),body);},
   async estimate(){check();return post(scoped(path+'/estimate'),{consent:true});},
   async apply(id){
    check();
    await post(scoped(path+'/apply'),{estimateId:id});
    document.dispatchEvent(new Event('pulse:financial-records-changed'));
    if(current())void refreshAccounts().then(()=>{if(current())return refreshOpenAccountDetail();}).catch(error=>{if(current()&&$('detailMsg'))$('detailMsg').textContent=error.message;});
   },
   record:()=>openAccountEditor(account,{updateBalance:true}),
  });
 }catch(error){if(current()&&$('detailMsg'))$('detailMsg').textContent=error.message;}
}

async function mountScopedCardCycles(card,data,request,scope){
 try{
  const {loadCardCycles}=await loadAccountsModule();
  const {mountCardCycles}=await loadCardCycles();
  if(request!==detailRequest||scope!==ownerScopeVersion||activeAccountKey!=='account:'+card.id)return;
  const cycles=$('detailCardCycles'),details=$('detailCreditDetails');
  if(!cycles||!details)return;
  disposeCardCycles=mountCardCycles(cycles,details,{
   card,statement:data.statement,transactions:data.transactions,
   funding:accountsCache.find(item=>item.id===card.payFromAccountId)?.name,
   edit:()=>openAccountEditor(card,{statement:true}),
  });
 }catch(error){if(request===detailRequest&&$('detailMsg'))$('detailMsg').textContent=error.message;}
}

const cardRewardsGuides=[
 {match:/\bamerican express cobalt\b/i,program:'Membership Rewards',
  perks:["Transfer to participating loyalty programs. Check each partner\u2019s transfer ratio.", "Amex Offers must be added to the card when the offer requires it. Travel and purchase coverage have separate eligibility rules."],
  tiers:[['5×','Food & groceries','Eligible Canadian purchases · $2,500 monthly spend cap'],['3×','Streaming','Eligible Canadian subscriptions'],['2×','Gas, transit & rideshare','Eligible Canadian purchases'],['1×','Other purchases'],['+1','Amex Travel Online','Eligible hotels and car rentals']],
  source:'https://www.americanexpress.com/ca/en/benefits/cobalt-card/'},
 {match:/\brogers red world elite mastercard\b/i,program:'Cash back',rogers:true,
  perks:["A $75 annual roaming credit starts Jan 12, 2027 for eligible roaming purchases.", "Check the certificate before booking. Trip cancellation, interruption and delay coverage ended Nov 18, 2026."],
  perkSource:"https://www.rogersbank.com/en/help_centre_answers/upcoming_account_changes/",
  tiers:[['5%','Select Rogers purchases','From Nov 18, 2026'],['3%','Eligible USD purchases'],['2%','Other eligible purchases','With qualifying Rogers service · otherwise 1.5%']],
  note:'After $61,000 in annual spending, the rate is 1.5%. The 1.5× redemption bonus ended Nov 18, 2026.',
  source:'https://www.rogersbank.com/en/rogers_red_worldelite_mastercard_details/'},
 {match:/\bscotia momentum visa infinite\b/i,program:'Cash back',
  perks:["Up to $1,000 of eligible mobile device coverage, subject to the certificate and deductible.", "Link the card for Shell savings. Visa Infinite also offers an eligible annual GigSky data plan."],
  perkSource:"https://www.scotiabank.com/momentuminfinite/",
  tiers:[['4%','Groceries & qualifying recurring bills'],['2%','Gas, EV charging, transit, rideshare & select delivery'],['1%','Other eligible purchases']],
  note:'Each bonus tier has a separate $25,000 annual spending limit. Since Oct 22, 2026, rent (MCC 6513) and tax (MCC 9311) no longer qualify for 4%. Redeem through Scotia from $25.',
  source:'https://www.scotiabank.com/ca/en/personal/credit-cards/visa/momentum-infinite-card/welcome-kit/terms-conditions-momentum-infinite.html'},
 {match:/\bwealthsimple visa infinite privilege\b/i,program:'Cash back',
  perks:["Six Visa Airport Companion lounge visits every 12 months after enrolment.", "No foreign transaction fee. Select airports offer priority services."],
  perkSource:"https://help.wealthsimple.com/hc/en-ca/articles/40719871760667-Compare-Visa-Infinite-and-Visa-Infinite-Privilege-credit-cards",
  tiers:[['2%','Eligible purchases','Unlimited']],
  note:'Redeem manually into an eligible Wealthsimple account.',
  source:'https://help.wealthsimple.com/hc/en-ca/articles/37750003281563-Earn-cash-back-with-your-credit-card'},
 {match:/\btd aeroplan visa infinite\b/i,program:'Aeroplan points',
  perks:["Link the card to Aeroplan for the first checked bag on eligible Air Canada itineraries, for up to nine travellers on the same reservation.", "Eligible NEXUS application fee credit of up to $100 CAD per cardholder every 48 months."],
  perkSource:"https://www.td.com/ca/en/personal-banking/products/credit-cards/aeroplan/aeroplan-visa-infinite-card/welcome-guide",
  tiers:[['1.5×','Groceries, gas, EV charging & Air Canada'],['1×','Other eligible purchases']],
  note:'First checked bag benefit on eligible Air Canada itineraries.',
  source:'https://www.td.com/ca/en/personal-banking/products/credit-cards/aeroplan/aeroplan-visa-infinite-card'},
 {match:/\brbc ion\+ visa\b/i,program:'Avion Rewards',
  perks:["Link your RBC card to a Petro-Points account for eligible fuel savings and extra points."],
  rates:'3× on eligible groceries, dining, delivery, transit, rideshare, gas, EV charging, streaming and gaming or digital subscriptions. 1× on other eligible purchases.',
  source:'https://www.rbcroyalbank.com/credit-cards/rbc-ion-plus-visa.html'},
 {match:/\bscotiabank passport visa infinite\b/i,program:'Scene+',
  perks:["Redeem Scene+ points through eligible partners or against eligible travel."],
  perkSource:"https://www.scotiabank.com/ca/en/personal/programs-services/sceneplus-rewards/earn-redeem.html",
  rates:'3× at participating grocers, 2× on other eligible groceries, dining, entertainment and daily transit, 1× on other eligible purchases.',
  source:'https://www.scotiabank.com/ca/en/personal/credit-cards/visa/passport-infinite-card/welcome-kit/scene-program.html'}
];

function cardRewardsSummary(account){
 const guide=cardRewardsGuides.find(entry=>[account.name,account.displayName,account.sourceName].some(name=>entry.match.test(name||'')));
 const importedCashback=cardCashbackMarkup(accountDetailData?.transactions||[]);
 if(!guide)return `<section class="card card-rewards-guide"><h3>Rewards</h3><details><summary>Additional perks</summary><p class="muted">Confirm the card product to see issuer perks.</p></details>${importedCashback}${rewardHistoryMarkup(account)}</section>`;
 const tiles=guide.tiers?.map(([rate,label,detail])=>`<div><strong>${esc(rate)}</strong><span>${esc(label)}</span>${detail?`<small>${esc(detail)}</small>`:''}</div>`).join('');
 const chexy=guide.rogers?`<div class="card-chexy-offer"><strong>Chexy · +1% cash back</strong><p>Nov 11, 2026 – May 10, 2027. Up to $10,000 in eligible posted payments for this card ($100 maximum bonus). Up to 3% total with eligible Rogers service, before Chexy’s 1.75% fee.</p><a href="https://chexy.co/rogers" target="_blank" rel="noopener noreferrer">Chexy offer terms ↗</a></div>`:'';
 const credits=(accountDetailData?.transactions||[]).filter(t=>!t.pending&&t.amount>0&&/\b(?:welcome|spend) bonus\b/i.test(t.displayName||t.merchant||''));
 const perks=`<details class="card-perks"><summary>Additional perks</summary><ul>${guide.perks.map(perk=>`<li>${esc(perk)}</li>`).join('')}</ul>
  <a href="${esc(guide.perkSource||guide.source)}" target="_blank" rel="noopener noreferrer">Issuer benefit details ↗</a></details>`;
 const offer=account.welcomeOffer||{terms:'',deadline:'',status:'unverified'};
 const states={'unverified':'Unverified','in-progress':'In progress','completed':'Completed','expired':'Expired'};
 const welcome=guide.tiers?`<div class="card-welcome-offer">
  <strong>Welcome offer</strong><p>${esc(states[offer.status])}${offer.deadline?' · Deadline '+esc(txDateLabel(offer.deadline)):''}</p>
  ${offer.terms?`<p>${esc(offer.terms)}</p>`:''}
  ${credits.map(t=>`<p>${esc(t.displayName||t.merchant)} · ${money(t.amount)} · ${esc(txDateLabel(t.date))}</p>`).join('')}
  <details><summary>Edit offer</summary><form id="cardWelcomeOfferForm">
   <label>Opening offer terms<textarea name="terms" maxlength="1500" placeholder="Reward, required spend and any separate milestones">${esc(offer.terms)}</textarea></label>
   <label>Deadline<input name="deadline" type="date" value="${esc(offer.deadline)}"></label>
   <label>Status<select name="status">${Object.entries(states).map(([value,label])=>`<option value="${value}" ${value===offer.status?'selected':''}>${label}</option>`).join('')}</select></label>
   <button>Save offer</button><small role="status"></small>
  </form></details></div>`:'';

 return `<section class="card card-rewards-guide"><h3>Rewards</h3><p>${esc(guide.program)}</p>${tiles?`<div class="card-reward-tiers">${tiles}</div>`:`<p>${esc(guide.rates)}</p>`}${guide.note?`<p>${esc(guide.note)}</p>`:''}<a href="${esc(guide.source)}" target="_blank" rel="noopener noreferrer">Issuer terms ↗</a>${importedCashback}${perks}${chexy}${welcome}${rewardHistoryMarkup(account,guide.program==='Cash back'?'cashback':'points')}</section>`;
}

function bindWelcomeOffer(account,key){
 const form=$('cardWelcomeOfferForm');
 if(!form)return;
 form.onsubmit=async event=>{
  event.preventDefault();
  const button=form.querySelector('button'),status=form.querySelector('[role=status]');
  button.disabled=true;
  try{
   const welcomeOffer=Object.fromEntries(new FormData(form));
   await put('/api/accounts/'+encodeURIComponent(account.id),{welcomeOffer});
   if(activeAccountKey===key)await loadAccountDetail(key,$('detailPeriod').value);
  }catch(error){status.textContent=error.message;}
  finally{button.disabled=false;}
 };
}

function rewardHistoryMarkup(account,unit='cashback'){
 const history=[...(account.rewardHistory||[])].sort((a,b)=>b.date.localeCompare(a.date)||a.unit.localeCompare(b.unit));
 const balance=r=>r.unit==='cashback'?money(r.amount):r.amount.toLocaleString('en-CA')+' points';
 const latest=['points','cashback'].map(kind=>history.find(r=>r.unit===kind)).filter(Boolean);
 return `<details class="card-reward-history"><summary>Rewards history${latest.length?' · '+latest.map(balance).join(' and '):''}</summary>
  <p class="muted">Record the available balance shown by the issuer. The same date and reward type updates that entry.</p>
  ${history.length?`<ul>${history.map(r=>`<li>${esc(txDateLabel(r.date))} · <strong>${esc(balance(r))}</strong></li>`).join('')}</ul>`:''}
  <form id="cardRewardHistoryForm">
   <label>As of<input name="date" type="date" value="${esc(localToday())}" required></label>
   <label>Reward type<select name="unit"><option value="cashback" ${unit==='cashback'?'selected':''}>Cash back (CAD)</option><option value="points" ${unit==='points'?'selected':''}>Points</option></select></label>
   <label>Available balance<input name="amount" type="number" inputmode="decimal" min="0" max="1000000000" step=".01" required></label>
   <button>Save balance</button><small role="status"></small>
  </form></details>`;
}

function bindRewardHistory(account,key){
 const form=$('cardRewardHistoryForm');
 if(!form)return;
 const amount=form.elements.amount,unit=form.elements.unit,updateStep=()=>amount.step=unit.value==='points'?'1':'.01';
 unit.onchange=updateStep;updateStep();
 form.onsubmit=async event=>{
  event.preventDefault();
  const button=form.querySelector('button'),status=form.querySelector('[role=status]');
  button.disabled=true;
  try{
   await post('/api/accounts/'+encodeURIComponent(account.id)+'/reward-history',Object.fromEntries(new FormData(form)));
   if(activeAccountKey===key){
    await loadAccountDetail(key,$('detailPeriod').value);
    $('cardRewardHistoryForm')?.closest('details').setAttribute('open','');
   }
  }catch(error){status.textContent=error.message;}
  finally{button.disabled=false;}
 };
}

function cardCashbackMarkup(transactions){
 const credits=transactions.filter(t=>!t.pending&&!t.hidden&&t.category==='Cashback');
 const cents=credits.reduce((total,t)=>total+Math.round(t.amount*100),0);
 const bonus=credits.filter(t=>t.amount>0&&/\b(?:welcome|spend) bonus\b/i.test(t.displayName||t.merchant||''))
  .reduce((total,t)=>total+Math.round(t.amount*100),0);
 return `<div class="card-imported-cashback"><strong>${money(cents/100)}</strong>
  <span>Cashback posted to this card</span>
  <small>${credits.length?`${credits.length} recorded entries${bonus?' · includes '+money(bonus/100)+' in bonus credits':''}`:'No cashback credits recorded on this card.'}</small></div>`;
}
