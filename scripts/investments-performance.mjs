import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import storage from "../backend/src/database/storage.js";
import { seedAcceptance } from "./dashboard-acceptance-fixtures.mjs";
import {
  createVerificationDirectory,
  removeVerificationDirectory,
  startVerificationServer,
  verificationServerURL,
} from "./verification-browser.mjs";

const output = process.argv[2];
const stress = process.argv.includes("--stress");
const directory = createVerificationDirectory("investments-performance");
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
const fixture = seedAcceptance(directory, today, stress);
const count = stress ? 14 : 3;
const store = new storage.Store(directory);
try {
  const data = store.load();
  const broker = data.accounts.find((account) => account.id === "broker");
  for (let index = 0; index < count; index++) {
    const accountId = index ? `synthetic-investment-${index}` : broker.id;
    if (index) data.accounts.push({ ...broker, id: accountId, name: `Synthetic account ${index}`, balance: 20000 + index });
    for (let holding = 0; holding < (stress ? 36 : 6); holding++) {
      data.holdings.push({
        id: `position-${index}-${holding}`, accountId, person: fixture.avery,
        name: `Synthetic fund ${holding}`, symbol: `TEST${holding}`, currency: "CAD",
        mode: "value", currentValue: 25, costBasis: 20, asOf: today,
      });
    }
    for (let offset = -180; offset <= 0; offset += 3) {
      data.investmentSnapshots.push({ id: `snapshot-${index}-${offset}`, accountId, kind: "account", date: fixture.day(offset), valueCAD: 19500 + offset + index });
    }
  }
  store.save(data);
} finally {
  store.close();
}
const server = startVerificationServer(directory, ["avery-demo", "morgan-demo"]);
let browser;
try {
  const baseURL = await verificationServerURL(server);
  browser = await chromium.launch({ channel: "chrome" });
  const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 960 }, serviceWorkers: "block" });
  assert.ok((await context.request.post("/api/profiles/select", { data: { userId: "avery-demo" } })).ok());
  const page = await context.newPage();
  const session = await context.newCDPSession(page);
  await session.send("Performance.enable");
  const metrics = async () => Object.fromEntries((await session.send("Performance.getMetrics")).metrics.map(({ name, value }) => [name, value]));
  const origin = new URL(baseURL).origin;
  const physicalPortfolio = await context.request.get("/api/investments/portfolio");
  assert.ok(physicalPortfolio.ok());
  const totals = await physicalPortfolio.json();
  assert.equal(totals.accounts.length, count);
  await mkdir(output, { recursive: true });
  const samples = [];
  async function measure(label, navigate) {
    const before = await metrics();
    const started = performance.now();
    await navigate();
    const overview = page.locator("#invOverview strong").first();
    await overview.waitFor({ state: "visible" });
    const usable = performance.now() - started;
    const account = page.locator("[data-investment-account-group]").first();
    await account.waitFor();
    if (!(await account.evaluate((element) => element.open))) await account.locator("summary > svg").first().click();
    await account.locator("[data-evidence-holdings] tbody tr").first().waitFor();
    const holdings = performance.now() - started;
    await page.locator("#invAccountHistory [data-investment-panel='history'] .pulse-chart svg").first().waitFor();
    const chart = performance.now() - started;
    const after = await metrics();
    await page.waitForLoadState("networkidle");
    const resources = await page.evaluate(() =>
      performance.getEntriesByType("resource").filter((row) =>
        /investments|investment-|dashboard-assets|\/api\/reports/.test(row.name)
      ).map((row) => ({ path: new URL(row.name).pathname, start: Math.round(row.startTime), ms: Math.round(row.duration), bytes: row.transferSize, server: row.serverTiming.map(({name,duration})=>({name,duration})) })),
    );
    samples.push({
      label, usable: Math.round(usable), holdings: Math.round(holdings), chart: Math.round(chart),
      script: Math.round(1000 * (after.ScriptDuration - before.ScriptDuration)),
      layout: Math.round(1000 * (after.LayoutDuration - before.LayoutDuration)),
      resources,
    });
  }
  await measure("cold", () => page.goto("/investments", { waitUntil: "domcontentloaded" }));
  const navigate = (path) => page.locator(`#mainNavigation a[href="${path}"]`).evaluate((link) => link.click());
  await navigate("/accounts");
  await page.locator("#view-investments").waitFor({ state: "hidden" });
  await page.evaluate(() => performance.clearResourceTimings());
  await measure("warm", () => navigate("/investments"));
  const group = page.locator("[data-investment-account-group]").nth(1);
  if (await group.evaluate((element) => element.open)) await group.locator("summary > svg").first().click();
  const accountStart = performance.now();
  await group.locator("summary > svg").first().click();
  await group.locator("[data-evidence-holdings] tbody tr").first().waitFor();
  const accountOpen = Math.round(performance.now() - accountStart);
  const sort = group.getByRole("combobox", { name: /Sort holdings for/ });
  const sortStart = performance.now();
  await sort.click();
  await page.getByRole("option", { name: "Holding: A–Z" }).click();
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const sortFeedback = Math.round(performance.now() - sortStart);
  const overview = page.locator("#invOverview strong").first();
  const recorded = await overview.textContent();
  await page.locator("#invSettings").click();
  await page.route("**/api/investments/refresh", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 250));
    await route.fulfill({ json: { messages: ["Synthetic quote refresh complete."] } });
  });
  const quoteStart = performance.now();
  const refreshed = page.waitForResponse((response) => response.url().endsWith("/api/investments/refresh"));
  await page.getByRole("button", { name: "Refresh prices" }).click();
  assert.equal(await overview.textContent(), recorded);
  assert.ok(await overview.isVisible());
  await refreshed;
  const mockQuoteResponse = Math.round(performance.now() - quoteStart);
  await page.getByRole("dialog", { name: "Investment settings" }).getByRole("button", { name: "Close", exact: true }).click();
  await page.waitForFunction(() => !document.querySelector("#view-investments").getAnimations({ subtree: true }).some((animation) => animation.playState === "running"));
  await page.screenshot({ path: join(output, "portfolio.png"), animations: "disabled" });
  let cashEdited = false;
  if (process.argv.includes("--verify-cash")) {
    await group.getByLabel(/Manage Synthetic account/).click();
    await page.getByRole("menuitem", { name: "Adjust cash" }).click();
    const dialog = page.getByRole("dialog", { name: /Cash inside Synthetic account/ });
    await dialog.getByRole("textbox", { name: /Cash balance/ }).fill("44.21");
    await dialog.getByRole("button", { name: "Save cash balance" }).click();
    await dialog.waitFor({ state: "hidden" });
    const stored = await (await context.request.get("/api/investments/portfolio")).json();
    assert.ok(stored.accounts.some((account) => account.investmentCash?.valueCAD === 44.21));
    cashEdited = true;
  }
  const expected = new URL("/api/investments/portfolio", origin).pathname;
  const report = { fixture: { accounts: count, holdings: totals.holdings.length, snapshots: totals.snapshots.length }, portfolioBytes: (await physicalPortfolio.body()).length, portfolioPath: expected, accountOpen, sortFeedback, mockQuoteResponse, cashEdited, samples };
  await writeFile(join(output, "performance.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ fixture: report.fixture, samples: samples.map(({ resources, ...sample }) => ({ ...sample, investmentRequests: resources.filter((row) => row.path.startsWith("/api/investments/")) })) }));
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    server.kill();
    await once(server, "exit");
  }
  removeVerificationDirectory(directory);
}
