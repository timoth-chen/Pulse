const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const source = (filename) => fs.readFileSync(path.join(root, filename), "utf8");

test("shared Cash Forecast delegates plotting and interactions to ECharts", () => {
  const chart = source("frontend/src/features/cash-forecast/chart.tsx");
  for (const capability of ['step: "end"', 'type: "time"', 'symbol: "diamond"', "ResizeObserver", "showTip"]) {
    assert.ok(chart.includes(capability), capability);
  }
  assert.match(chart, /position\s*\(\s*point/);
  assert.match(source("frontend/src/features/cash-forecast/result.tsx"), /<ForecastChart/);
});

test("SPA loading reads the scoped saved setup before requesting its projection", () => {
  const workspace = source("frontend/src/features/cash-forecast/workspace.tsx");
  const refresh = workspace.slice(workspace.indexOf("function refresh("));
  assert.ok(refresh.indexOf("await loadForecastSetup") < refresh.indexOf("await project()"));
  assert.match(workspace, /context\.owner !== next\.owner/);
  assert.match(workspace, /generation !== contextGeneration/);
});

test("same-scope forecast refresh marks prior figures stale but owner changes clear them", () => {
  const workspace = source("frontend/src/features/cash-forecast/workspace.tsx");
  assert.match(workspace, /pending && result \? "is-stale"/);
  assert.match(workspace, /result = undefined/);
  assert.match(workspace, /purchases = \[\]/);
  assert.match(source("frontend/src/features/cash-forecast/presentation.css"), /#fcQuickResults\.is-stale/);
});

test("profile arrival protects previous financial data and respects reduced motion", () => {
  const profile = source("frontend/src/features/settings/auth-lifecycle.ts");
  assert.match(profile, /profile-arrival-backdrop/);
  assert.match(profile, /if \(busy\) return/);
  assert.match(profile, /profile-entering/);
  assert.match(source("frontend/src/app/shell/header.css"), /prefers-reduced-motion:\s*reduce/);
  assert.match(source("frontend/src/app/shell/header.css"), /\.profile-arrival-backdrop/);
});

test("browser chrome derives from theme tokens and precaches the active entry points", () => {
  assert.match(source("frontend/src/app/shell/sidebar.tsx"), /getPropertyValue\("--shell-header"\)/);
  assert.match(source("frontend/src/app/bootstrap.ts"), /updateViaCache: "none"/);
  const serviceWorker = source("public/sw.js");
  const vite = source("vite.config.mts");
  assert.match(vite, /manifest: "precache-manifest\.json"/);
  assert.match(serviceWorker, /manifest\[entry\]\.isEntry/);
  assert.match(serviceWorker, /include\('style\.css'\)/);
  assert.match(serviceWorker, /chunk\.imports/);
  for (const entry of ["bootstrap", "shell", "forecast", "bills"]) assert.match(vite, new RegExp(`\\b${entry}:`));
  assert.doesNotMatch(serviceWorker, /funds-quick\.js|funds-chart\.js|funds-plan\.js/);
});

test("both forecast surfaces share multiple purchases, one duration and one projection request", () => {
  const workspace = source("frontend/src/features/cash-forecast/workspace.tsx");
  assert.match(workspace, /\["dashboard", "dedicated"\]/);
  assert.match(workspace, /changePurchases=/);
  assert.match(workspace, /forecastFromToday: true/);
  assert.match(workspace, /\["60", "Next 60 days"\]/);
  assert.match(workspace, /\["365", "Next year"\]/);
  assert.doesNotMatch(workspace, /dashboardRangePreset|Follow dashboard period/);
  assert.match(source("backend/src/modules/forecast/funds-setup-routes.js"), /days>365/);
});

test("forecast chart aligns by date and groups marker details without changing event order",()=>{
 const {fundsChartData}=require("../frontend/src/features/cash-forecast/chart-data.mts");
 const first={date:"2027-01-13",balance:3673.89,events:[]};
 const last={date:"2027-01-14",balance:1673.89,events:[{kind:"Card payment",amount:-2015.99},{kind:"Income estimate",amount:50}]};
 const forecast={timeline:[last,first],baseline:{timeline:[first,{...last,balance:3673.89}]},purchaseImpacts:[
  {account:"Card A",cashFlows:[{date:last.date,amount:1500}]},
  {account:"Card B",cashFlows:[{date:last.date,amount:500}]},
  {account:"Later card",cashFlows:[{date:"2027-03-01",amount:250}]}
 ]};
 const [before,after]=fundsChartData(forecast,true);
 assert.equal(before.difference,0);
 assert.equal(after.difference,-2000);
 assert.equal(after.time,Date.UTC(2027,0,14));
 assert.deepEqual(after.events,last.events);
 assert.deepEqual(after.impacts.map(row=>[row.account,row.amount]),[["Card A",1500],["Card B",500]]);
 assert.equal(fundsChartData(forecast,false)[1].difference,0);
 assert.throws(()=>fundsChartData({...forecast,baseline:{timeline:[first]}},true),/same dates/);
});

test("simulated purchase milestones keep dates and actual and estimated events separate", () => {
  const metrics = source("frontend/src/features/cash-forecast/metrics.tsx");
  assert.match(metrics, /before\.date !== after\.date/);
  assert.match(metrics, /before\.minimumDate/);
  assert.match(metrics, /Before purchases/);
  assert.match(metrics, /After purchases/);
  const details = source("frontend/src/features/cash-forecast/details.tsx");
  assert.match(details, /Estimated/);
  assert.match(details, /Recorded or scheduled/);
});
