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
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
const directory = createVerificationDirectory("owner-scope-review");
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
  const choose = (name) =>
    page.getByRole("button", { name: `View ${name}`, exact: true }).click();
  const scopedInsight = (owner) =>
    page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.pathname === "/api/transaction-insight" &&
        url.searchParams.get("category") === "Groceries" &&
        (url.searchParams.get("scopeOwner") || "") === owner
      );
    });
  const settled = async (owner) => {
    await page.locator("#scopeFeedback").waitFor({ state: "hidden" });
    assert.equal(
      await page.locator("#scopeStatus").getAttribute("data-owner"),
      owner,
    );
    assert.equal(
      await page.locator("#appView").getAttribute("aria-busy"),
      "false",
    );
  };
  const initial = scopedInsight("");
  await page.goto("/transactions/categories/Groceries");
  assert.equal((await (await initial).json()).summary.spending, 709);
  await page.locator("#entityInsightRoot > *").first().waitFor();

  let release;
  let entered;
  const held = new Promise((resolve) => {
    release = resolve;
  });
  const requested = new Promise((resolve) => {
    entered = resolve;
  });
  let delayAvery = true;
  let rejectAvery = false;
  await page.route("**/api/accounts?*", async (route) => {
    const url = new URL(route.request().url());
    if (
      url.pathname === "/api/accounts" &&
      url.searchParams.get("scopeOwner") === avery
    ) {
      if (delayAvery) {
        delayAvery = false;
        const response = await route.fetch();
        entered();
        await held;
        await route.fulfill({ response });
        return;
      }
      if (rejectAvery) {
        rejectAvery = false;
        await route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ error: "Synthetic owner read rejected." }),
        });
        return;
      }
    }
    await route.continue();
  });
  await choose(avery);
  await requested;
  await page.locator("#scopeFeedback").waitFor();
  assert.equal(
    await page.locator("#appView").getAttribute("aria-busy"),
    "true",
  );
  for (const selector of [
    "#view-transactions",
    ".page-actions",
    "#mainNavigation",
    "#pageHeaderActions",
  ]) {
    assert.equal(
      await page.locator(selector).evaluate((node) => node.inert),
      true,
    );
  }
  for (const theme of ["light", "dark"]) {
    await page.evaluate((theme) => {
      document.documentElement.dataset.theme = theme;
    }, theme);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 950 });
      await page.evaluate(() => window.scrollTo(0, 0));
      if (width === 390)
        await page.waitForFunction(
          () =>
            !document.body.classList.contains("sidebar-open") &&
            document.getElementById("mainNavigation").getBoundingClientRect()
              .right <= 1,
        );
      await page.screenshot({
        path: join(output, `delayed-owner-loading-${theme}-${width}.png`),
        animations: "disabled",
      });
    }
  }
  await page.setViewportSize({ width: 1440, height: 950 });
  const other = scopedInsight(morgan);
  await choose(morgan);
  assert.equal((await (await other).json()).summary.spending, 0);
  await settled(morgan);
  release();
  await page.waitForLoadState("networkidle");
  await settled(morgan);
  assert.equal(
    await page.locator("#view-transactions").evaluate((node) => node.inert),
    false,
  );
  assert.equal(
    await page.locator(".page-actions").evaluate((node) => node.inert),
    false,
  );
  await page.screenshot({
    path: join(output, "superseding-owner-settled.png"),
  });

  rejectAvery = true;
  await choose(avery);
  const retry = page.getByRole("button", { name: "Retry owner view" });
  await retry.waitFor();
  assert.match(
    await page.locator("#scopeFeedback").textContent(),
    /Synthetic owner read rejected/,
  );
  assert.equal(
    await page.locator("#view-transactions").evaluate((node) => node.inert),
    true,
  );
  assert.equal(
    await page.locator(".page-actions").evaluate((node) => node.inert),
    true,
  );
  for (const theme of ["light", "dark"]) {
    await page.evaluate((theme) => {
      document.documentElement.dataset.theme = theme;
    }, theme);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 950 });
      await page.evaluate(() => window.scrollTo(0, 0));
      if (width === 390)
        await page.waitForFunction(
          () =>
            !document.body.classList.contains("sidebar-open") &&
            document.getElementById("mainNavigation").getBoundingClientRect()
              .right <= 1,
        );
      assert.equal(
        await page
          .locator(".page-actions")
          .evaluate((node) => Number(getComputedStyle(node).opacity)),
        0.5,
      );
      assert.equal(
        await retry.evaluate((node) => {
          const text = document.createRange();
          text.selectNodeContents(node);
          return text.getClientRects().length;
        }),
        1,
      );
      await page.screenshot({
        path: join(output, `owner-rejected-${theme}-${width}.png`),
        animations: "disabled",
      });
    }
  }
  await page.setViewportSize({ width: 1440, height: 950 });
  const personal = scopedInsight(avery);
  await retry.click();
  assert.equal((await (await personal).json()).summary.spending, 709);
  await settled(avery);
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: join(output, "owner-recovered.png") });
  assert.deepEqual(errors, []);
  await writeFile(
    join(output, "verified.json"),
    JSON.stringify(
      {
        today,
        supersededOwnerSpending: 0,
        recoveredOwnerSpending: 709,
        staleResponseDiscarded: true,
        headerAndLedgerMasked: true,
        rejectedReadRetried: true,
        errors,
      },
      null,
      2,
    ),
  );
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    server.kill();
    await once(server, "exit");
  }
  removeVerificationDirectory(directory);
}
