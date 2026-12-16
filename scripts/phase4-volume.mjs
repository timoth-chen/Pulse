import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import storage from "../lib/storage.js";
import { seedAcceptance } from "./dashboard-acceptance-fixtures.mjs";
import {
  createVerificationDirectory,
  removeVerificationDirectory,
  startVerificationServer,
  verificationServerURL,
} from "./verification-browser.mjs";

const directory = createVerificationDirectory("ledger-volume");
const output = process.env.PULSE_VOLUME_OUTPUT;
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
const fixture = seedAcceptance(directory, today, true);
const store = new storage.Store(directory);
const count = 3900;
try {
  const data = store.load();
  const merchants = [
    "Synthetic café",
    "Synthetic pharmacy",
    "Synthetic toll",
    "Synthetic bookstore",
    "Synthetic grocery",
  ];
  const categories = [
    "Coffee Shops",
    "Medical",
    "Parking & Tolls",
    "Shopping",
    "Groceries",
  ];
  data.transactions = Array.from({ length: count }, (_, index) => ({
    id: `volume-${index}`,
    date: fixture.day(-Math.floor(index / 6)),
    account: "Juniper Chequing",
    accountId: "avery-cash",
    person: fixture.avery,
    merchant: merchants[index % merchants.length],
    category: categories[index % categories.length],
    amount: -(499 + (index % 39287)) / 100,
    tags: index % 4 ? "" : "Synthetic tag",
    pending: index % 129 === 0,
  }));
  store.save(data);
} finally {
  store.close();
}

const child = startVerificationServer(directory, ["avery-demo", "morgan-demo"]);
let browser;
try {
  const baseURL = await verificationServerURL(child);
  assert.ok(baseURL);
  browser = await chromium.launch({ channel: "chrome" });
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1440, height: 960 },
    serviceWorkers: "block",
  });
  assert.ok(
    (
      await context.request.post("/api/profiles/select", {
        data: { userId: "avery-demo" },
      })
    ).ok(),
  );
  const cases = [
    { name: "first page", parameters: "limit=200", rows: 3900 },
    {
      name: "merchant search",
      parameters: "limit=200&q=Synthetic%20bookstore",
      rows: 780,
    },
    {
      name: "category filter",
      parameters: "limit=200&category=Parking%20%26%20Tolls",
      rows: 780,
    },
    {
      name: "sort by amount",
      parameters: "limit=200&sort=amount-desc",
      rows: 3900,
    },
    { name: "next page", parameters: "limit=200&offset=200", rows: 3900 },
  ];
  const measures = [];
  for (const item of cases) {
    const timings = [];
    let size = 0;
    for (let repeat = 0; repeat < 3; repeat++) {
      const start = performance.now();
      const response = await context.request.get(
        `/api/transactions?${item.parameters}`,
      );
      assert.ok(response.ok());
      const raw = await response.body();
      const body = JSON.parse(raw.toString());
      timings.push(Math.round(performance.now() - start));
      size = raw.length;
      assert.equal(body.total, item.rows);
      assert.equal(body.transactions.length, 200);
      assert.equal(new Set(body.transactions.map(({ id }) => id)).size, 200);
    }
    measures.push({
      case: item.name,
      ms: timings.sort((a, b) => a - b),
      payloadBytes: size,
    });
  }
  const exportStart = performance.now();
  const exported = await context.request.get("/api/transactions?format=csv");
  assert.ok(exported.ok());
  const { csv } = await exported.json();
  assert.ok(csv.startsWith('"Pulse Transaction ID","Date"'));
  assert.equal(csv.split("\r\n").length, count + 1);
  measures.push({
    case: "full CSV export",
    ms: [Math.round(performance.now() - exportStart)],
    payloadBytes: Buffer.byteLength(csv),
  });
  const page = await context.newPage();
  const started = performance.now();
  await page.goto("/transactions");
  const table = page.getByRole("table", { name: "Transactions", exact: true });
  await table.waitFor();
  const renderMilliseconds = Math.round(performance.now() - started);
  assert.equal(await table.locator("[data-transaction-row]").count(), 200);
  const selectedStart = performance.now();
  await table
    .getByRole("checkbox", {
      name: "Select all loaded editable transactions",
      exact: true,
    })
    .check();
  await page.getByText("200 selected", { exact: true }).waitFor();
  const loadedSelectionMilliseconds = Math.round(
    performance.now() - selectedStart,
  );
  await page
    .getByRole("button", { name: "Clear selection", exact: true })
    .click();
  await page
    .getByRole("searchbox", { name: "Search transactions" })
    .fill("Synthetic bookstore");
  await page
    .locator("[data-matching-transactions]")
    .getByText("780", { exact: true })
    .waitFor();
  await page.getByRole("searchbox", { name: "Search transactions" }).fill("");
  await page
    .locator("[data-matching-transactions]")
    .getByText("3,900", { exact: true })
    .waitFor();
  const row = table.locator('[data-transaction-row="volume-1"]');
  const category = row.getByRole("combobox", { name: /^Edit category/ });
  const metrics = await context.newCDPSession(page);
  await metrics.send("Performance.enable");
  const metricNames = [
    "TaskDuration",
    "ScriptDuration",
    "LayoutDuration",
    "RecalcStyleDuration",
  ];
  const sampleBrowser = async () =>
    Object.fromEntries(
      (await metrics.send("Performance.getMetrics")).metrics.map(
        ({ name, value }) => [name, value],
      ),
    );
  const elapsedBrowser = (before, after) =>
    Object.fromEntries(
      metricNames.map((name) => [
        name,
        Math.round((after[name] - before[name]) * 1000),
      ]),
    );
  const measurePaint = async (selector, text, key) => {
    await page.evaluate(
      ({ selector, text, key }) => {
        window.pulseLedgerPaint = new Promise((resolve, reject) => {
          let observed = "waiting for key";
          const timeout = setTimeout(
            () =>
              reject(
                Error(
                  `Expected ledger paint did not occur (${observed}; ${document.visibilityState}; ${selector}).`,
                ),
              ),
            5000,
          );
          function start(event) {
            if (event.key !== key) return;
            document.removeEventListener("keydown", start, true);
            const started = performance.now();
            observed = "waiting for visible control";
            function painted() {
              const ready = Array.from(
                document.querySelectorAll(selector),
              ).some(
                (element) =>
                  element.checkVisibility() &&
                  (!text || element.textContent.includes(text)),
              );
              if (ready) {
                observed = "waiting for second frame";
                requestAnimationFrame(() => {
                  clearTimeout(timeout);
                  resolve(Math.round(performance.now() - started));
                });
              } else requestAnimationFrame(painted);
            }
            requestAnimationFrame(painted);
          }
          document.addEventListener("keydown", start, true);
        });
      },
      { selector, text, key },
    );
    return () => page.evaluate(() => window.pulseLedgerPaint);
  };
  const openingPaint = await measurePaint(
    '[aria-label="Search categories"]',
    null,
    "Enter",
  );
  await page.bringToFront();
  const beforeOpen = await sampleBrowser();
  const categoryOpen = performance.now();
  await category.press("Enter");
  const search = page.getByRole("combobox", { name: "Search categories" });
  await search.waitFor();
  const openMilliseconds = Math.round(performance.now() - categoryOpen);
  const openPaintMilliseconds = await openingPaint();
  const afterOpen = await sampleBrowser();
  const searchStart = performance.now();
  await search.fill("groceries");
  const choice = page.getByRole("option", { name: "Groceries", exact: true });
  await choice.waitFor();
  const searchMilliseconds = Math.round(performance.now() - searchStart);
  const afterSearch = await sampleBrowser();
  const match = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.searchParams.get("matchingId") === "volume-1" && response.ok();
  });
  const persisted = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/transactions/volume-1" &&
      response.request().method() === "PUT" &&
      response.ok(),
  );
  await search.press("ArrowDown");
  const editingPaint = await measurePaint(
    '[data-transaction-row="volume-1"] .tx-category',
    "Groceries",
    "Enter",
  );
  const picked = performance.now();
  const persistedMilliseconds = persisted.then(() =>
    Math.round(performance.now() - picked),
  );
  const refreshMilliseconds = match.then(() =>
    Math.round(performance.now() - picked),
  );
  await search.press("Enter");
  await category.getByText("Groceries", { exact: true }).waitFor();
  const visibleMilliseconds = Math.round(performance.now() - picked);
  const afterChoice = await sampleBrowser();
  const inline = {
    openMilliseconds,
    openPaintMilliseconds,
    editPaintMilliseconds: await editingPaint(),
    searchMilliseconds,
    visibleMilliseconds,
    persistedMilliseconds: await persistedMilliseconds,
    refreshMilliseconds: await refreshMilliseconds,
    rendererMilliseconds: {
      open: elapsedBrowser(beforeOpen, afterOpen),
      search: elapsedBrowser(afterOpen, afterSearch),
      choice: elapsedBrowser(afterSearch, afterChoice),
    },
  };
  const waiting = table
    .locator('[data-transaction-row="volume-2"]')
    .getByRole("combobox", { name: /^Edit category/ });
  const concurrent = table
    .locator('[data-transaction-row="volume-3"]')
    .getByRole("combobox", { name: /^Edit category/ });
  let release;
  const delay = new Promise((resolve) => {
    release = resolve;
  });
  await page.route("**/api/transactions/volume-2", async (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    await delay;
    await route.fulfill({
      status: 503,
      json: { error: "Synthetic delayed failure" },
    });
  });
  await waiting.click();
  const failureStarted = performance.now();
  await page.getByRole("option", { name: "Groceries", exact: true }).click();
  await waiting.getByText("Groceries", { exact: true }).waitFor();
  await concurrent.click();
  await page.getByRole("option", { name: "Groceries", exact: true }).click();
  await page.getByText("Transaction updated.", { exact: true }).waitFor();
  release();
  const failedRow = table.locator('[data-transaction-row="volume-2"]');
  await failedRow
    .getByRole("alert")
    .filter({ hasText: "Synthetic delayed failure" })
    .waitFor();
  await waiting.getByText("Parking & Tolls", { exact: true }).waitFor();
  inline.delayedFailureAndRollbackMilliseconds = Math.round(
    performance.now() - failureStarted,
  );
  await page.unroute("**/api/transactions/volume-2");
  await failedRow.getByRole("button", { name: "Retry", exact: true }).click();
  await waiting.getByText("Groceries", { exact: true }).waitFor();
  await page.locator("#transactionScrollSentinel").scrollIntoViewIfNeeded();
  await table.locator('[data-transaction-row="volume-210"]').waitFor();
  await page.waitForFunction(() => {
    const top = document.querySelector("header").getBoundingClientRect().bottom;
    const tools = document
      .querySelector("#transactionListControls")
      .getBoundingClientRect().top;
    const summary = document
      .querySelector(".transaction-statistics")
      .getBoundingClientRect().bottom;
    return tools >= top - 1 && summary <= tools + 1;
  });
  await table
    .locator('[data-transaction-row="volume-210"]')
    .getByRole("combobox", { name: /^Edit category/ })
    .click();
  await page.getByRole("option", { name: "Medical", exact: true }).click();
  await table
    .locator('[data-transaction-row="volume-210"]')
    .getByText("Medical", { exact: true })
    .waitFor();
  if (output) {
    await mkdir(output, { recursive: true });
    await page.screenshot({ path: join(output, "ledger-volume.png") });
    await writeFile(
      join(output, "ledger-volume.json"),
      JSON.stringify(
        {
          sampleCount: count,
          chrome: browser.version(),
          renderMilliseconds,
          loadedSelectionMilliseconds,
          inline,
          measures,
          method:
            "Local loopback. Server read timings use three HTTP/JSON samples. Playwright timings include local driver, keyboard, DOM, render and response overhead. The induced failure waits for a separate row edit before rolling back.",
        },
        null,
        2,
      ),
    );
  }
  console.log(
    JSON.stringify({
      count,
      renderMilliseconds,
      loadedSelectionMilliseconds,
      inline,
      measures,
    }),
  );
} finally {
  await browser?.close();
  if (child.exitCode === null) {
    child.kill("SIGTERM");
    await once(child, "exit");
  }
  removeVerificationDirectory(directory);
}
