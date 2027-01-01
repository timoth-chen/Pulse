import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { chromium } from "playwright";
import { seedAcceptance } from "./dashboard-acceptance-fixtures.mjs";
import {
  createVerificationDirectory,
  removeVerificationDirectory,
  startVerificationServer,
  verificationServerURL,
} from "./verification-browser.mjs";

const directory = createVerificationDirectory("retired-category-pwa");
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
seedAcceptance(directory, today, false);
const server = startVerificationServer(directory, [
  "avery-demo",
  "morgan-demo",
]);
let browser;
const retired = [
  "/assets/ledger-contours.svg",
  "/fonts/fraunces-latin-600-normal.woff2",
  "/styles.css",
  "/pulse-design.css",
  "/dashboard-assets/loans.js",
  "/dashboard-assets/savings.js",
  "/dashboard-assets/settings.js",
  "/dashboard-assets/auth-entry.js",
  "/dashboard-assets/tax-documents.js",
  "/dashboard-assets/financial-analysis.js",
  "/dashboard-assets/financial-calculators.js",
  "/dashboard-assets/purchase-savings.js",
  "/dashboard-assets/savings-forecast.js",
  "/dashboard-assets/reporting.js",
  "/dashboard-assets/entity-insight.js",
  "/app.js",
  "/import-wizard.js",
  "/transaction-import-ui.js",
  "/upload-center.js",
  "/transaction-presentation.js",
  "/category-search-model.js",
  "/owner-scope.js",
  "/application-shell.js",
  "/budget-expense-sections.js",
  "/budget-workspace.js",
  "/accounts.js",
  "/account-detail.js",
  "/investments.js",
  "/investment-history.js",
  "/dashboard-assets/investments.js",
  "/dashboard-assets/investments-data.js",
  "/investment-allocation-model.js",
  "/investment-chart-model.js",
  "/investment-total-model.js",
  "/transactions.js",
  "/payroll.js",
  "/dashboard-assets/payroll.js",
  "/budget-progress-model.js",
  "/dashboard-assets/import-history.js",
  "/layout-model.js",
  "/navigation.js",
  "/form-fields.js",
  "/dashboard-assets/legacy-category-select.js",
];
try {
  browser = await chromium.launch({ channel: "chrome" });
  const baseURL = await verificationServerURL(server);
  const context = await browser.newContext({
    baseURL,
    serviceWorkers: "allow",
  });
  for (const path of [
    "/assets/pulse-icon.svg",
    "/assets/pulse-logo-light.svg",
    "/assets/pulse-logo-dark.svg",
    "/assets/merchants/amazon.svg",
    "/fonts/ibm-plex-sans-latin-400-normal.woff2",
    "/fonts/ibm-plex-sans-latin-600-normal.woff2",
    "/pulse-chatgpt-transaction-review.txt",
    "/manifest.webmanifest",
    "/dashboard-assets/bootstrap.js",
  ]) {
    const asset = await context.request.get(path);
    assert.ok(asset.ok() && (await asset.body()).length, path);
  }
  const stylesheet = await (
    await context.request.get("/dashboard-assets/dashboard.css")
  ).text();
  for (const asset of [
    "/assets/pulse-logo-light.svg",
    "/assets/pulse-logo-dark.svg",
    "/fonts/ibm-plex-sans-latin-400-normal.woff2",
    "/fonts/ibm-plex-sans-latin-600-normal.woff2",
  ]) {
    assert.ok(stylesheet.includes(`url(${asset})`), asset);
  }
  await context.request.post("/api/profiles/select", {
    data: { userId: "avery-demo" },
  });
  const page = await context.newPage();
  await page.goto("/health");
  await page.evaluate(async () => {
    for (const name of [
      "household-finance-v305",
      "household-finance-v311",
      "household-finance-v312",
      "household-finance-v313",
      "household-finance-v314",
      "household-finance-v315",
      "household-finance-v316",
      "household-finance-v317",
      "household-finance-v318",
      "household-finance-v319",
      "household-finance-v320",
      "household-finance-v321",
      "household-finance-v322",
      "household-finance-v323",
      "household-finance-v324",
      "household-finance-v328",
      "household-finance-v329",
      "household-finance-v330",
      "household-finance-v338",
    ]) {
      const previous = await caches.open(name);
      await previous.put("/app.js", new Response("previous shell"));
    }
    await caches.open("pulse-unrelated-review");
  });
  await page.goto("/transactions");
  await page
    .getByRole("table", { name: "Transactions", exact: true })
    .waitFor();
  await page.evaluate(() =>
    Promise.race([
      navigator.serviceWorker.ready.then(() => true),
      new Promise((_, reject) =>
        setTimeout(
          () => reject(new Error("Service worker did not activate.")),
          15000,
        ),
      ),
    ]),
  );
  await page.reload();
  await page.waitForFunction(
    () => navigator.serviceWorker.controller !== null,
    undefined,
    { timeout: 30000 },
  );
  assert.equal(
    await page.evaluate(async () => (await fetch("/api/me")).status),
    200,
  );
  const cache = await page.evaluate(async () => {
    const names = await caches.keys();
    const entries = await Promise.all(
      names.map(async (name) => ({
        name,
        paths: (await (await caches.open(name)).keys()).map(
          (request) => new URL(request.url).pathname,
        ),
      })),
    );
    return entries;
  });
  assert.ok(cache.some((item) => item.name === "household-finance-v340"));
  assert.ok(!cache.some((item) => item.name === "household-finance-v339"));
  assert.ok(!cache.some((item) => item.name === "household-finance-v338"));
  assert.ok(!cache.some((item) => item.name === "household-finance-v330"));
  assert.ok(!cache.some((item) => item.name === "household-finance-v329"));
  assert.ok(
    !cache.some(({ name }) =>
      /^household-finance-v(305|31[1-9]|32[0-5])$/.test(name),
    ),
  );
  assert.ok(cache.some((item) => item.name === "pulse-unrelated-review"));
  assert.ok(
    cache.some(({ paths }) => paths.includes("/dashboard-assets/session.js")),
  );
  assert.ok(
    cache.some(({ paths }) =>
      paths.includes("/dashboard-assets/dashboard.css"),
    ),
  );
  for (const item of cache) {
    assert.ok(item.paths.every((path) => !path.startsWith("/api/")));
    for (const path of retired) assert.ok(!item.paths.includes(path));
  }
  const observations = [];
  for (const path of [
    "/transactions",
    "/budget",
    "/accounts",
    "/payroll",
    "/recurring",
    "/calendar",
    "/import",
    "/settings",
  ]) {
    await page.goto(path);
    await page.locator("body.signed-in").waitFor();
    await page.waitForTimeout(300);
    const result = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          'select[name="category"],select[name="replacement"],#feeBaseCategory,#fCategory,#blCategory,#bulkTxCategory,input[name="splitBase"],input[name="splitFee"]',
        ),
      ].map((element) => ({
        id: element.id,
        name: element.name,
        visible: element.checkVisibility(),
      })),
    );
    assert.ok(result.every((row) => !row.visible));
    assert.equal(await page.locator("pulse-legacy-category-select").count(), 0);
    observations.push({ path, formerTargets: result });
  }
  for (const path of retired) {
    const response = await context.request.get(path);
    assert.equal(response.status(), 404);
  }
  await mkdir(dirname(process.argv[2]), { recursive: true });
  await writeFile(
    process.argv[2],
    JSON.stringify(
      {
        caches: cache,
        observations,
        retired,
        authenticatedResponseExcluded: true,
      },
      null,
      2,
    ),
  );
  console.log(
    "Service worker installed, all former selector targets hidden, retired static URLs return 404.",
  );
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    server.kill();
    await once(server, "exit");
  }
  removeVerificationDirectory(directory);
}
