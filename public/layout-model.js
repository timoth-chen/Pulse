(function(root){
 const sidebar=[['dashboard','Dashboard'],['accounts','Accounts'],['transactions','Transactions'],['funds','Cash Forecast'],['budgets','Budget'],['bills','Bills'],['calendar','Calendar'],['import','Imports'],['cashflow','Cash Flow'],['payroll','Payroll'],['investments','Investments'],['goals','Savings'],['payoff','Payoff'],['reports','Reports'],['tools','Financial tools']];
 const previousDashboardOrder='funds,networth,budgets,bills,activity,overview,spending,trend,savings,investments,largest,breakdown,flow,recap';
 const dashboard=[['overview','Income & spending totals'],['networth','Net worth'],['funds','Cash Outlook'],['budgets','This month’s budget'],['attention','Action Centre'],['bills','Upcoming bills'],['activity','Recent transactions'],['outlook','Spending pace and outlook'],['trend','Income & spending trend'],['spending','Spending by category'],['investments','Investments'],['savings','Savings'],['largest','Largest expenses'],['breakdown','By person & account'],['flow','Sankey diagram'],['recap','Welcome banner']];
 const wideOnly = new Set(['funds', 'flow']);
 const narrowWidgets = new Set(['overview', 'networth', 'attention', 'bills', 'activity', 'spending', 'investments', 'savings', 'largest', 'recap']);
 const widths = Object.freeze(Object.fromEntries(dashboard.map(([id]) => [
  id, Object.freeze(wideOnly.has(id) ? ['wide'] : narrowWidgets.has(id) ? ['normal', 'wide', 'narrow'] : ['normal', 'wide'])
 ])));
 function normalizeSizes(sizes, strict) {
  if (!sizes || typeof sizes !== 'object' || Array.isArray(sizes)) throw Error('Choose valid widget sizes.');
  const result = {};
  for (const [id, value] of Object.entries(sizes)) {
   const allowed = Object.hasOwn(widths, id) ? widths[id] : undefined;
   if (allowed?.includes(value)) result[id] = value;
   else if (allowed?.length === 1 && value === 'normal') result[id] = allowed[0];
   else if (strict) throw Error('Choose a supported widget size.');
  }
  return result;
 }
 const reportingPresets=['day','week','biweekly','month','last-month','last-30','quarter','last-6','year','last-12'];
 const worthPeriods=['1m','3m','6m','ytd','1y','all','reporting'];
 const defaults=()=>({sidebar:{order:sidebar.map(([id])=>id),hidden:[]},dashboard:{order:dashboard.map(([id])=>id),hidden:['outlook','largest','breakdown','flow','recap'],sizes:{},views:{}}});
 function normalize(input,{strictWidths=false}={}){if(input===null||input===undefined)return defaults();if(typeof input!=='object'||Array.isArray(input))throw Error('Invalid layout.');const out=defaults();for(const [key,catalog]of Object.entries({sidebar,dashboard})){const s=input[key];if(!s)continue;const allowed=catalog.map(([id])=>id);for(const field of ['order','hidden']){if(!Array.isArray(s[field])||s[field].some(id=>!allowed.includes(id))||new Set(s[field]).size!==s[field].length)throw Error('Choose valid, unique layout items.');}const order=key==='dashboard'&&s.order.join(',')===previousDashboardOrder?allowed:s.order;out[key]={order:[...order,...allowed.filter(id=>!order.includes(id))],hidden:s.hidden.filter(id=>key!=='sidebar'||id!=='dashboard')};}out.dashboard.sizes=normalizeSizes(input.dashboard?.sizes??{},strictWidths);const views=input.dashboard?.views||{};if(typeof views!=='object'||Array.isArray(views)||Object.entries(views).some(([id,view])=>!['activity','bills','budgets','trend','largest','networth','investments'].includes(id)||!['compact','detailed'].includes(view)))throw Error('Choose a valid widget view.');out.dashboard.views={...views};const prefs=input.dashboard||{};for(const [field,values] of [['defaultPeriod',reportingPresets],['worthPeriod',worthPeriods]]){if(prefs[field]!==undefined){if(!values.includes(prefs[field]))throw Error('Choose a valid default period.');out.dashboard[field]=prefs[field];}}if(prefs.worthAccount!==undefined){if(typeof prefs.worthAccount!=='string'||prefs.worthAccount.length>200)throw Error('Choose a valid default net worth account.');out.dashboard.worthAccount=prefs.worthAccount;}if(input.dashboard?.v2Order===true)out.dashboard.v2Order=true;return out;}
 function mergeSection(current,changes,section){if(!['sidebar','dashboard'].includes(section))throw Error('Choose sidebar or dashboard.');const out=normalize(current);out[section]=normalize(changes,{strictWidths:true})[section];return out;}
 function dashboardDefaults(owner) {
  const result=defaults().dashboard;
  result.order=['overview','networth','attention',...result.order.filter(id=>!['overview','networth','attention'].includes(id))];
  if (/^Rebekah(?:\s|$)/i.test(owner)) {
   result.order=['networth','overview',...result.order.filter(id=>!['networth','overview'].includes(id))];
   result.hidden=result.order.slice(2);
   result.views.networth='compact';
  }
  return result;
 }
 const api={sidebar,dashboard,widths,defaults,normalize,mergeSection,dashboardDefaults};if(typeof module!=='undefined')module.exports=api;else root.PulseLayout=api;
})(typeof window==='undefined'?globalThis:window);
