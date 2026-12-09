import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";
import { seedAcceptance } from "./dashboard-acceptance-fixtures.mjs";

const output = process.env.PULSE_PHASE4_OUTPUT;
const data = await mkdtemp(join(tmpdir(), "pulse-phase4-fixture-"));
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
const fixture = seedAcceptance(data, today, false);
const server = spawn(process.execPath, ["server.js"], {
  env: {
    PATH: process.env.PATH,
    HF_DATA_DIR: data,
    HOST: "127.0.0.1",
    PORT: "0",
  },
  stdio: ["ignore", "pipe", "inherit"],
});
let browser;
try {
  const [chunk] = await once(server.stdout, "data");
  const baseURL = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
  assert.ok(baseURL);
  browser = await chromium.launch({ channel: "chrome" });
  const main = await browser.newContext({
    baseURL,
    viewport: { width: 1440, height: 960 },
    serviceWorkers: "block",
  });
  const other = await browser.newContext({ baseURL, serviceWorkers: "block" });
  async function fetch(context, method, url, data) {
    const response = await context.request.fetch(url, { method, data });
    assert.ok(
      response.ok(),
      `${method} ${url} ${response.status()} ${await response.text()}`,
    );
    return response.json();
  }
  await Promise.all([
    fetch(main, "POST", "/api/profiles/select", { userId: "avery-demo" }),
    fetch(other, "POST", "/api/profiles/select", { userId: "morgan-demo" }),
  ]);
  const unchanged = await fetch(other, "GET", "/api/preferences");
  const { layout } = await fetch(main, "GET", "/api/preferences");
  layout.dashboard.sizes.activity = "narrow";
  layout.dashboard.hidden.push("funds");
  await fetch(main, "PUT", "/api/preferences/layout", {
    section: "dashboard",
    layout,
  });
  const page = await main.newPage();
  page.setDefaultTimeout(12_000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/dashboard");
  await page.locator("[data-widget=spending] .pulse-chart svg").waitFor();
  assert.equal(await page.locator("[data-widget=funds]").isVisible(), false);
  await page
    .getByRole("button", { name: `View ${fixture.avery}`, exact: true })
    .press("Enter");
  await page.locator("[data-widget=activity][data-width=narrow]").waitFor();
  assert.equal(await page.locator("[data-widget=funds]").isVisible(), false);
  assert.deepEqual(await fetch(other, "GET", "/api/preferences"), unchanged);
  const body = {
    filename: "synthetic-cafe.csv",
    format: "bank",
    csvText: `Date,Merchant,Amount,Account,Owner\n${today},Demo Café,\x2d19.44,Juniper Chequing,${fixture.avery}`,
    bankOptions: { account: "Juniper Chequing", owner: fixture.avery },
  };
  const { stage } = await fetch(main, "POST", "/api/transaction-imports", body);
  assert.equal(stage.rows[0].transaction.amount, -19.44);
  assert.equal(stage.rows[0].include, true);
  assert.equal(
    (await fetch(other, "GET", "/api/transaction-imports")).imports.length,
    0,
  );
  const before = await fetch(
    main,
    "GET",
    "/api/transactions?q=Demo%20Caf%C3%A9",
  );
  assert.equal(before.total, 0);
  await page.locator('nav a[data-view="import"]').click();
  await page.getByText("Upload history", { exact: true }).first().click();
  const history = page.locator("#unifiedImportHistory");
  const draft = history.getByRole("button", {
    name: "Review synthetic-cafe.csv",
    exact: true,
  });
  await draft.waitFor();
  await draft.press("Enter");
  await page.locator("#transactionImportReview").waitFor();
  if (output) {
    await mkdir(output, { recursive: true });
    await history.screenshot({
      path: join(output, "upload-history-draft.png"),
    });
  }
  const { result } = await fetch(
    main,
    "POST",
    `/api/transaction-imports/${stage.id}/commit`,
    {},
  );
  assert.equal(result.imported, 1);
  await history.getByRole("button", { name: "Refresh history" }).click();
  await history
    .getByRole("button", { name: "View synthetic-cafe.csv", exact: true })
    .waitFor();
  const posted = await fetch(
    main,
    "GET",
    `/api/transactions?q=Demo%20Caf%C3%A9&scopeOwner=${encodeURIComponent(fixture.avery)}`,
  );
  assert.equal(posted.total, 1);
  assert.equal(posted.transactions[0].amount, -19.44);
  const hidden = await fetch(
    main,
    "GET",
    `/api/transactions?q=Demo%20Caf%C3%A9&scopeOwner=${encodeURIComponent(fixture.morgan)}`,
  );
  assert.equal(hidden.total, 0);
  const retry = await fetch(main, "POST", "/api/transaction-imports", body);
  assert.equal(retry.stage.rows[0].duplicate, true);
  const { violations } = await new AxeBuilder({ page })
    .include("#unifiedImportHistory")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  assert.deepEqual(
    violations.map(({ id }) => id),
    [],
  );
  await page.goto("/transactions/rules");
  await page.getByRole("button", { name: "Create rule", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "New rule" });
  await editor
    .getByRole("textbox", { name: "Rule name" })
    .fill("Demo café rule");
  await editor
    .getByRole("switch", { name: "Original statement", exact: true })
    .check();
  await editor
    .getByRole("textbox", { name: "Original statement", exact: true })
    .fill("Demo Café");
  await editor
    .getByRole("switch", { name: "Update category", exact: true })
    .check();
  await editor
    .getByLabel("Update category", { exact: true })
    .last()
    .fill("Coffee Shops");
  await editor.getByRole("button", { name: "Save rule", exact: true }).click();
  await page
    .getByRole("button", {
      name: "Apply to 1 existing transactions",
      exact: true,
    })
    .click();
  await page.getByText("1 transactions updated.", { exact: true }).waitFor();
  const updated = await fetch(
    main,
    "GET",
    `/api/transactions/${posted.transactions[0].id}`,
  );
  assert.equal(updated.transaction.category, "Coffee Shops");
  assert.equal(updated.transaction.amount, -19.44);
  const transactionId = updated.transaction.id;
  const transactionURL = `/api/transactions/${transactionId}`;
  const foreignScope = `?scopeOwner=${encodeURIComponent(fixture.morgan)}`;
  for (const [method, path, data] of [
    ["PUT", transactionURL + foreignScope, { tags: "Wrong scope" }],
    [
      "PUT",
      `${transactionURL}/splits${foreignScope}`,
      { splits: [{ amount: -10 }, { amount: -9.44 }] },
    ],
    ["DELETE", transactionURL + foreignScope],
  ]) {
    const response = await main.request.fetch(path, { method, data });
    assert.equal(response.status(), 404);
  }
  const invalidEdit = await main.request.put(transactionURL, {
    data: { displayName: "Rejected change", purchaseDetails: {} },
  });
  assert.equal(invalidEdit.status(), 400);
  assert.equal(
    (await fetch(main, "GET", transactionURL)).transaction.displayName,
    "Demo Café",
  );
  const { transaction: split } = await fetch(
    main,
    "POST",
    "/api/transactions",
    {
      date: today,
      merchant: "Shared synthetic receipt",
      amount: -50,
      account: "Juniper Chequing",
      person: fixture.avery,
      category: "Groceries",
    },
  );
  await fetch(main, "PUT", `/api/transactions/${split.id}/splits`, {
    splits: [
      { person: fixture.avery, category: "Groceries", amount: -25 },
      { person: fixture.morgan, category: "Groceries", amount: -25 },
    ],
  });
  const partial = await main.request.put(
    `/api/transactions/${split.id}?scopeOwner=${encodeURIComponent(fixture.avery)}`,
    { data: { amount: -60 } },
  );
  assert.equal(partial.status(), 400);
  assert.equal(
    (await fetch(main, "GET", `/api/transactions/${split.id}`)).transaction
      .amount,
    -50,
  );
  await fetch(main, "DELETE", `/api/transactions/${split.id}`);

  await page.goto("/transactions");
  const ledgerSummary = page.locator("#transactionStats");
  await ledgerSummary
    .getByText("Matching transactions", { exact: true })
    .waitFor();
  const selectScope = (name) =>
    page.getByRole("button", { name: `View ${name}`, exact: true });
  await selectScope(fixture.avery).click();
  const row = page.locator(`[data-transaction-row="${transactionId}"]`);
  await row.waitFor();
  await page.locator("#searchBox").fill("Demo Café");
  await page.waitForFunction(() => {
    const summary = document.querySelector("#transactionStats");
    return (
      summary?.querySelector("dd")?.textContent === "1" &&
      [...summary.querySelectorAll("dd")].filter(
        (el) => el.textContent === "$19.44",
      ).length >= 2
    );
  });
  await row
    .getByRole("button", { name: "Open Demo Café", exact: true })
    .press("Enter");
  await page.locator("#transactionDialog[open]").waitFor();
  await page.getByRole("button", { name: "Close transaction" }).press("Enter");
  await page.locator("#transactionDialog[open]").waitFor({ state: "hidden" });
  if (output) {
    await page.locator(".transaction-statistics").screenshot({
      path: join(output, "transaction-summary-desktop.png"),
    });
  }
  const summaryAxe = await new AxeBuilder({ page })
    .include(".transaction-statistics")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  assert.deepEqual(
    summaryAxe.violations.map(({ id }) => id),
    [],
  );
  await selectScope(fixture.morgan).click();
  await row.waitFor({ state: "detached" });
  await page.waitForFunction(
    () => document.querySelector("#transactionStats dd")?.textContent === "0",
  );
  await selectScope(fixture.avery).click();
  await row.waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  if (
    (await page.locator("#toggleSidebar").getAttribute("aria-expanded")) ===
    "true"
  )
    await page.keyboard.press("Escape");
  await page.waitForFunction(
    () =>
      document.getElementById("mainNavigation").getBoundingClientRect().right <=
      1,
  );
  const summaryBounds = await ledgerSummary.evaluate((element) => {
    const width = element.getBoundingClientRect().width;
    return { width, scrollWidth: element.scrollWidth };
  });
  assert.ok(summaryBounds.scrollWidth <= Math.ceil(summaryBounds.width));
  if (output) {
    await page.locator(".transaction-statistics").screenshot({
      path: join(output, "transaction-summary-mobile.png"),
    });
  }
  const following = await fetch(main, "POST", "/api/transaction-imports", {
    ...body,
    filename: "another-synthetic-cafe.csv",
    csvText: body.csvText.replace("19.44", "20.44"),
  });
  assert.equal(following.stage.rows[0].transaction.category, "Coffee Shops");
  assert.equal(following.stage.rows[0].matchedRules.length, 1);
  assert.deepEqual(errors, []);
  console.log(
    "Verified CSV review and commit, duplicates, rule creation and application, scoped transaction writes, rejected edits, split integrity, and ledger and Upload history keyboard, geometry and Axe checks.",
  );
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    server.kill("SIGTERM");
    await once(server, "exit");
  }
  await rm(data, { recursive: true, force: true });
}
