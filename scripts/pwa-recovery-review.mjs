import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { chromium, firefox, webkit } from "playwright";
import { seedAcceptance } from "./dashboard-acceptance-fixtures.mjs";
import {
  createVerificationDirectory,
  removeVerificationDirectory,
  startVerificationServer,
  verificationServerURL,
} from "./verification-browser.mjs";

const [output, engine = "chromium"] = process.argv.slice(2);
const directory = createVerificationDirectory("pwa-recovery");
seedAcceptance(directory, new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date()));
const server = startVerificationServer(directory, ["avery-demo", "morgan-demo"]);
let browser;
try {
  const baseURL = await verificationServerURL(server);
  browser = await { chromium, firefox, webkit }[engine].launch(
    engine === "chromium" ? { channel: "chrome" } : {},
  );
  await mkdir(output, { recursive: true });
  const results = [];
  for (const [width, theme] of [[390, "dark"], [1440, "light"]]) {
    const context = await browser.newContext({
      baseURL,
      viewport: { width, height: 900 },
    });
    await context.addInitScript((theme) => localStorage.setItem("hf-theme", theme), theme);
    assert.ok((await context.request.post("/api/profiles/select", {
      data: { userId: "avery-demo" },
    })).ok());
    let page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    const watch = () => page.on("pageerror", (error) => errors.push(error.message));
    watch();
    await page.goto("/transactions");
    await page.getByRole("table", { name: "Transactions", exact: true }).waitFor();
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.close();

    await context.setOffline(true);
    page = await context.newPage();
    page.setDefaultTimeout(12000);
    watch();
    const connection = page.locator("#connectionStatus");
    const offline = connection.getByText("You’re offline", { exact: true });
    const retry = connection.getByRole("button", { name: "Retry", exact: true });
    const table = page.getByRole("table", { name: "Transactions", exact: true });
    const navigation = await page.goto("/transactions");
    assert.ok(navigation.fromServiceWorker());
    await offline.waitFor();
    assert.match(await page.evaluate(() => getComputedStyle(document.body).fontFamily), /IBM Plex Sans/);
    await retry.click();
    assert.equal(await page.locator("[data-transaction-row]").count(), 0);
    const axe = await new AxeBuilder({ page }).include("#connectionStatus").analyze();
    assert.deepEqual(axe.violations, []);
    await page.screenshot({ path: join(output, `offline-${width}-${theme}.png`) });

    let probes = 0;
    page.on("request", (request) => {
      if (new URL(request.url()).pathname === "/api/me") probes++;
    });
    const original = page.url();
    await context.setOffline(false);
    await table.waitFor();
    await connection.waitFor({ state: "hidden" });
    assert.equal(page.url(), original);
    assert.equal(probes, 1);
    const morgan = width === 390
      ? page.getByRole("menuitemradio", { name: "View Morgan Demo", exact: true })
      : page.getByRole("button", { name: "View Morgan Demo", exact: true });
    if (width === 390) await page.locator("#activeProfile").click();
    await morgan.click();
    await page.waitForFunction(() => document.getElementById("scopeStatus")?.dataset.owner === "Morgan Demo");
    await page.locator("#scopeFeedback").waitFor({ state: "hidden" });
    await table.waitFor();
    await page.screenshot({ path: join(output, `recovered-${width}-${theme}.png`) });

    const ledger = (url) => url.pathname === "/api/transactions";
    const search = page.getByRole("searchbox", { name: "Search transactions" });
    await page.route(ledger, (route) => route.abort("internetdisconnected"), { times: 1 });
    await search.fill("network test");
    await connection.getByText("Can’t reach Pulse", { exact: true }).waitFor();
    await retry.click();
    await connection.waitFor({ state: "hidden" });
    await page.getByRole("heading", { name: "No transactions in this view" }).waitFor();
    assert.equal(await search.inputValue(), "network test");
    assert.equal(await page.locator("#scopeStatus").getAttribute("data-owner"), "Morgan Demo");
    await search.clear();
    const edit = table.locator("[data-transaction-row]").first().getByRole("combobox", { name: /^Edit category/ });
    await edit.waitFor();
    const row = edit.locator("xpath=ancestor::*[@data-transaction-row]");
    const id = await row.getAttribute("data-transaction-row");
    let writes = 0;
    await page.route((url) => url.pathname === `/api/transactions/${id}`, async (route) => {
      if (route.request().method() !== "PUT") return route.fallback();
      writes++;
      const response = await route.fetch();
      assert.ok(response.ok());
      await route.abort("internetdisconnected");
    });
    await edit.click();
    const choice = (await edit.textContent()).includes("Groceries") ? "Restaurants & Eating out" : "Groceries";
    await page.getByRole("option", { name: choice, exact: true }).click();
    await row.getByRole("alert").getByText(/before confirming this change/).waitFor();
    await retry.click();
    await connection.waitFor({ state: "hidden" });
    await edit.getByText(choice, { exact: true }).waitFor();
    assert.equal(writes, 1);

    await context.setOffline(true);
    await offline.waitFor();
    const back = page.url();
    await page.evaluate(() => {
      history.pushState({}, "", "/budget");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await context.setOffline(false);
    try {
      await connection.waitFor({ state: "hidden" });
    } catch (error) {
      throw new Error(`Warm route did not recover. ${await connection.innerText()} | ${errors.join(" | ")}`, { cause: error });
    }
    assert.match(page.url(), /\/budget$/);
    await page.waitForFunction(() => document.body.dataset.activeView === "budgets");
    assert.equal(await page.locator("#scopeStatus").getAttribute("data-owner"), "Morgan Demo");

    await page.goto(back);
    await table.waitFor();
    await context.clearCookies();
    await search.fill("expired test");
    await page.getByRole("heading", { name: "Choose a profile" }).waitFor();
    await page.getByRole("button", { name: /Avery Demo/ }).waitFor();
    await page.getByText("Your session expired. Sign in to continue.", { exact: true }).waitFor();
    assert.equal(await page.locator("[data-transaction-row]:visible").count(), 0);
    assert.ok((await context.request.post("/api/profiles/select", {
      data: { userId: "avery-demo" },
    })).ok());
    await page.route("**/api/me", (route) => route.fulfill({ status: 503, json: {} }), { times: 1 });
    await page.goto(back);
    await connection.getByText("Pulse couldn’t load", { exact: true }).waitFor();
    assert.equal(await page.getByRole("heading", { name: "Choose a profile" }).isVisible(), false);
    await retry.click();
    await table.waitFor();
    await connection.waitFor({ state: "hidden" });
    assert.deepEqual(errors, []);
    results.push({ width, theme, offlineShellFromWorker: true, probes, uncertainMutationAppliedOnce: writes, axeViolations: 0, pageErrors: errors });
    await context.close();
  }
  await writeFile(join(output, "recovery.json"), JSON.stringify({ engine, results }, null, 2));
} finally {
  await browser?.close();
  if (server.exitCode === null && server.signalCode === null) {
    const exit = once(server, "exit");
    server.kill();
    await exit;
  }
  removeVerificationDirectory(directory);
}
