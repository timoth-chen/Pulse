import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, firefox, webkit } from "playwright";
import { seedAcceptance } from "./dashboard-acceptance-fixtures.mjs";
import {
  createVerificationDirectory,
  removeVerificationDirectory,
  startVerificationServer,
  verificationServerURL,
} from "./verification-browser.mjs";

const [output, engine = "chromium"] = process.argv.slice(2);
const browser = await { chromium, firefox, webkit }[engine].launch(
  engine === "chromium" ? { channel: "chrome" } : {},
);
const directory = createVerificationDirectory("route-navigation");
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
seedAcceptance(directory, today, false);
const server = startVerificationServer(directory, [
  "avery-demo",
  "morgan-demo",
]);
try {
  const context = await browser.newContext({
    baseURL: await verificationServerURL(server),
    viewport: { width: 1440, height: 950 },
    serviceWorkers: "block",
  });
  assert.ok(
    (
      await context.request.post("/api/profiles/select", {
        data: { userId: "avery-demo" },
      })
    ).ok(),
  );
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const requests = [];
  const errors = [];
  page.on("request", (request) =>
    requests.push(new URL(request.url()).pathname),
  );
  page.on("pageerror", (error) => errors.push(error.message));
  const count = (path) => requests.filter((request) => request === path).length;
  const go = async (path) => {
    requests.length = 0;
    await page.goto(path);
    await page.waitForLoadState("networkidle");
  };
  await go("/transactions");
  await page.locator("[data-transaction-row]").first().waitFor();
  assert.equal(count("/api/transactions"), 1);
  await go("/transactions/categories");
  await page.locator("#transactionTools button").first().waitFor();
  assert.equal(count("/api/transactions"), 0);
  await go("/accounts/visa");
  await page.locator("#detailBalanceChart").waitFor();
  assert.equal(count("/api/account-detail/account/visa"), 1);
  assert.equal(count("/api/accounts-overview"), 0);
  await go("/accounts/broker");
  await page
    .locator("[data-clean-investment] [data-evidence-summary] > *")
    .first()
    .waitFor();
  assert.equal(count("/api/account-detail/account/broker"), 1);
  await page.goBack();
  await page.locator("#detailBalanceChart").waitFor();
  await page.goForward();
  await page.locator("[data-clean-investment]").waitFor();
  let release;
  let requested;
  const waiting = new Promise((resolve) => {
    requested = resolve;
  });
  const delayed = new Promise((resolve) => {
    release = resolve;
  });
  await page.route("**/api/transactions/groceries-0", async (route) => {
    requested();
    await delayed;
    await route.continue();
  });
  await page.goto("/transactions/groceries-0", {
    waitUntil: "domcontentloaded",
  });
  await waiting;
  const nav = page.locator("#shellNavLinks a[data-view='dashboard']");
  await nav.waitFor();
  await nav.click();
  await page.locator("#view-dashboard [data-widget]").first().waitFor();
  release();
  await page.waitForLoadState("networkidle");
  assert.equal(new URL(page.url()).pathname, "/dashboard");
  assert.equal(await page.locator("#transactionDialog").isVisible(), false);
  await mkdir(output, { recursive: true });
  await page.screenshot({
    path: join(output, "superseded-deep-link.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.unroute("**/api/transactions/groceries-0");
  await go("/transactions/groceries-0");
  await page.locator("#transactionDialog").waitFor();
  await page.getByRole("button", { name: "Close transaction" }).click();
  assert.equal(new URL(page.url()).pathname, "/transactions");
  assert.deepEqual(errors, []);
  await writeFile(
    join(output, "verified.json"),
    JSON.stringify(
      {
        engine,
        today,
        ledgerRequests: 1,
        categoryLedgerRequests: 0,
        directAccountDetailRequests: 1,
        directAccountOverviewRequests: 0,
        backForward: true,
        supersededDeepLink: true,
        sheetClose: true,
        errors,
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
  server.kill();
  if (server.exitCode === null) await once(server, "exit");
  removeVerificationDirectory(directory);
}
