import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { seedAcceptance } from "./dashboard-acceptance-fixtures.mjs";
import {
  createVerificationDirectory,
  removeVerificationDirectory,
  startVerificationServer,
  verificationServerURL,
} from "./verification-browser.mjs";

const output = process.argv[2];
if (!output) throw new Error("Supply a synthetic review output directory.");
const directory = createVerificationDirectory("entity-insight-review");
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
const { avery, morgan } = seedAcceptance(directory, today, false);
const server = startVerificationServer(directory, [
  "avery-demo",
  "morgan-demo",
]);
let browser;
try {
  await mkdir(output, { recursive: true });
  browser = await chromium.launch({ channel: "chrome" });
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
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const responseFor = (owner, from = "", to = "") =>
    page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.pathname === "/api/transaction-insight" &&
        url.searchParams.get("category") === "Groceries" &&
        (url.searchParams.get("scopeOwner") || "") === owner &&
        (url.searchParams.get("from") || "") === from &&
        (url.searchParams.get("to") || "") === to
      );
    });
  let releaseLedger;
  let ledgerContinued;
  const continued = new Promise((resolve) => {
    ledgerContinued = resolve;
  });
  const holdLedger = new Promise((resolve) => {
    releaseLedger = resolve;
  });
  let held = false;
  await page.route("**/api/transactions?*", async (route) => {
    const url = new URL(route.request().url());
    if (!held && url.searchParams.get("category") === "Groceries") {
      held = true;
      await holdLedger;
      await route.continue();
      ledgerContinued();
      return;
    }
    await route.continue();
  });
  const baseline = responseFor("");
  await page.goto("/transactions/categories/Groceries");
  const all = await (await baseline).json();
  assert.equal(
    held,
    true,
    "The category evidence returned while its ledger request was deliberately held.",
  );
  assert.equal(await page.locator("#entityInsightRoot > *").count(), 0);
  releaseLedger();
  await continued;
  await page.unroute("**/api/transactions?*");
  assert.equal(all.summary.spending, 709);
  assert.equal(all.summary.count, 9);
  await page.locator("#entityInsightRoot > *").first().waitFor();
  const selectOwner = async (name, owner) => {
    const result = responseFor(owner);
    await page
      .getByRole("button", { name: `View ${name}`, exact: true })
      .click();
    const data = await (await result).json();
    await page.locator("#scopeFeedback").waitFor({ state: "hidden" });
    return data;
  };
  const other = await selectOwner(morgan, morgan);
  assert.equal(other.summary.spending, 0);
  assert.equal(other.summary.count, 0);
  await page.screenshot({
    path: join(output, "other-owner-empty-category.png"),
  });
  const personal = await selectOwner(avery, avery);
  assert.equal(personal.summary.spending, 709);
  assert.equal(personal.summary.count, 9);
  const from = `${today.slice(0, 7)}-01`;
  const dated = responseFor("", from, today);
  // A new document opens the configured default owner and the date-bearing deep link.
  await page.goto(
    `/transactions/categories/Groceries?${new URLSearchParams({ from, to: today })}`,
  );
  const period = await (await dated).json();
  assert.equal(period.summary.spending, 535);
  assert.equal(period.summary.count, 5);
  await page
    .getByRole("button", { name: "Edit subcategory", exact: true })
    .click();
  const editor = page.getByRole("dialog", { name: "Edit category" });
  await editor.waitFor();
  assert.equal(
    await editor.getByLabel("Name", { exact: true }).inputValue(),
    "Groceries",
  );
  await editor
    .getByLabel("Subcategory colour", { exact: true })
    .fill("#6d28d9");
  for (const theme of ["light", "dark"]) {
    await page.evaluate((theme) => {
      document.documentElement.dataset.theme = theme;
    }, theme);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 950 });
      const type = editor.getByRole("combobox", {
        name: "Financial type",
        exact: true,
      });
      const name = editor.getByLabel("Name", { exact: true });
      const heights = await Promise.all(
        [type, name].map((locator) =>
          locator.evaluate((node) => node.getBoundingClientRect().height),
        ),
      );
      assert.ok(
        Math.abs(heights[0] - heights[1]) <= 2,
        `Financial type height ${heights[0]} differs from name ${heights[1]}`,
      );
      if (width === 1440) {
        const positions = await Promise.all(
          [type, name].map((locator) =>
            locator.evaluate((node) => node.getBoundingClientRect().top),
          ),
        );
        assert.ok(
          Math.abs(positions[0] - positions[1]) <= 2,
          `Financial type top ${positions[0]} differs from name ${positions[1]}`,
        );
      }
      await editor.screenshot({
        path: join(output, `direct-category-editor-${theme}-${width}.png`),
        animations: "disabled",
      });
      await type.click();
      await page
        .getByRole("option", { name: "Expense", exact: true })
        .waitFor();
      await page.screenshot({
        path: join(output, `category-type-selector-${theme}-${width}.png`),
        animations: "disabled",
      });
      await page.getByRole("option", { name: "Expense", exact: true }).click();
    }
  }
  await page.setViewportSize({ width: 1440, height: 950 });
  await editor
    .getByRole("button", { name: "Save category", exact: true })
    .click();
  await editor.waitFor({ state: "hidden" });
  const catalogue = await (await context.request.get("/api/categories")).json();
  assert.equal(
    catalogue.categories.find((row) => row.name === "Groceries")
      .customIdentityColor,
    "#6d28d9",
  );
  const restored = responseFor("", from, today);
  await page.goBack();
  const restoredPeriod = await (await restored).json();
  assert.equal(restoredPeriod.summary.spending, 535);
  assert.equal(new URL(page.url()).searchParams.get("from"), from);
  await page.locator("#entityInsightRoot > *").first().waitFor();
  await page.waitForLoadState("networkidle");
  await page.locator("#txTable[aria-busy=false]").waitFor();
  await page.screenshot({
    path: join(output, "restored-dated-category.png"),
    animations: "disabled",
  });
  assert.deepEqual(errors, []);
  await writeFile(
    join(output, "verified.json"),
    JSON.stringify(
      {
        today,
        concurrentLedgerAndInsightReads: true,
        allOwnerSpending: 709,
        personalSpending: 709,
        otherOwnerSpending: 0,
        datedSpending: 535,
        datedRows: 5,
        categoryIdentitySaved: true,
        directEditor: true,
        historyRestoredDates: true,
        errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "Verified dated category insight, independent owner totals, direct category editor and saved identity, and browser history restoration.",
  );
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    server.kill();
    await once(server, "exit");
  }
  removeVerificationDirectory(directory);
}
