const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const plan = fs.readFileSync(path.join(root, 'public/funds-plan.js'), 'utf8');
const quick = fs.readFileSync(path.join(root, 'public/funds-quick.js'), 'utf8');
const profile = fs.readFileSync(path.join(root, 'public/profile-arrival.js'), 'utf8');
const design = fs.readFileSync(path.join(root, 'public/pulse-design.css'), 'utf8');
const app = fs.readFileSync(path.join(root, 'public/app.js'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'public/sw.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
const calendar = fs.readFileSync(path.join(root, 'public/cash-calendar.js'), 'utf8');
const routes = fs.readFileSync(path.join(root, 'lib/forecast/funds-setup-routes.js'), 'utf8');

test('Funds Check delegates plotting and interactions to ECharts', () => {
  const chart = fs.readFileSync(path.join(root, 'public/funds-chart.js'), 'utf8');
  for (const capability of ["step:'end'", "type:'time'", "symbol:'diamond'", "confine:true", "ResizeObserver", "showTip"]) {
    assert.ok(chart.includes(capability), capability);
  }
  assert.doesNotMatch(plan, /function (fundsChart|bindFundsChart)/);
});

test('SPA navigation initializes saved Funds Check setup before drawing', () => {
  const wrapper = quick.slice(quick.indexOf('const loadCoverageBeforeFundsForecast'), quick.indexOf('async function runFundsQuickCheck'));
  assert.match(wrapper, /await loadCoverageBeforeFundsForecast\(\)/);
  assert.match(wrapper, /await initFundPlan\(\)/);
  assert.ok(wrapper.indexOf('await initFundPlan()') < wrapper.indexOf('await refreshFundsForecast()'));
});

test('editing assumptions preserves the prior graph while marking it stale', () => {
  const dirty = quick.match(/function dirtyFundsSetup\(\)\{[^\n]+/)[0];
  assert.match(dirty, /markFundsForecastStale/);
  assert.doesNotMatch(dirty, /fcQuickResults.*innerHTML/);
  assert.match(design, /#fcQuickResults\.is-stale/);
});

test('profile arrival protects previous financial data and respects reduced motion', () => {
  assert.match(profile, /profile-arrival-backdrop/);
  assert.match(profile, /profileSignInBusy/);
  assert.match(design, /prefers-reduced-motion:reduce/);
  assert.match(design, /\.profile-arrival-backdrop/);
});

test('Slate and Indigo browser chrome and fresh service worker are configured', () => {
  assert.match(require("node:fs").readFileSync("frontend/src/app/shell/sidebar.tsx", "utf8"), /getPropertyValue\("--shell-header"\)/);
  assert.match(app, /updateViaCache:'none'/);
  assert.match(sw, /household-finance-v236/);
});

test('dashboard Funds Check owns one in-place interactive scenario flow', () => {
  assert.doesNotMatch(html, /id="quickCheckBtn"/);
  assert.match(quick, /group\.add\.onclick/);
  assert.match(quick, /mirrorPurchases\(group,other\)/);
  assert.match(quick, /renderPurchaseImpacts\(group,d\)/);
  assert.match(quick, /runDashboardFundsCheck/);
  assert.match(quick, /dashboardFundsDays/);
  assert.match(quick, /dashboardFundsReset/);
  assert.doesNotMatch(plan, /\$\('quickCheckBtn'\)\.onclick/);
  assert.doesNotMatch(app, /\$\('quickCheckBtn'\)\.onclick/);
  assert.doesNotMatch(calendar, /dashboardFundsPlot|renderDashboardFundsPlot/);
  assert.doesNotMatch(html, /Follow dashboard period/);
  assert.match(html, /class="dashboard-funds-header-actions"[\s\S]*id="dashboardFundsDays"[\s\S]*value="60" selected/);
  assert.doesNotMatch(quick, /dashboardRangePreset/);

  assert.match(html, /<option value="365">Next year<\/option>/);
  assert.match(routes, /days>365/);
});

test('forecast chart aligns by date and groups marker details without changing event order',()=>{
 const {fundsChartData}=require('../public/funds-chart');
 const first={date:'2027-01-13',balance:3673.89,events:[]};
 const last={date:'2027-01-14',balance:1673.89,events:[{kind:'Card payment',amount:-2015.99},{kind:'Income estimate',amount:50}]};
 const forecast={timeline:[last,first],baseline:{timeline:[first,{...last,balance:3673.89}]},purchaseImpacts:[
  {account:'Card A',cashFlows:[{date:last.date,amount:1500}]},
  {account:'Card B',cashFlows:[{date:last.date,amount:500}]},
  {account:'Later card',cashFlows:[{date:'2027-03-01',amount:250}]}
 ]};
 const [before,after]=fundsChartData(forecast,true);
 assert.equal(before.difference,0);
 assert.equal(after.difference,-2000);
 assert.equal(after.time,Date.UTC(2027,0,14));
 assert.deepEqual(after.events,last.events);
 assert.deepEqual(after.impacts.map(row=>[row.account,row.amount]),[['Card A',1500],['Card B',500]]);
 assert.equal(fundsChartData(forecast,false)[1].difference,0);
 assert.throws(()=>fundsChartData({...forecast,baseline:{timeline:[first]}},true),/same dates/);
});
test('quick purchase assumptions refresh the prominent forecast', () => {
  assert.match(quick, /id="fcQuickPurchaseDate"/);
  assert.match(quick, /forecastFromToday:true/);
  assert.match(quick, /purchaseDate:today,purchases/);
  assert.match(quick, /\+ Add purchase/);
  assert.match(quick, /function runFundsQuickCheck\(\)\{return runCashForecast\('advanced'\)/);
  assert.match(quick, /fcForecastDays'\)\.onchange=\(\)=>changeCashOutlookPeriod/);
  assert.match(quick, /decorateFundsAccount\(\$\(group.account\)\)/);
  assert.match(quick, /funds-forecast-panel/);
  assert.match(quick, /Estimated/);
  assert.match(quick, /Recorded or scheduled/);
});

