import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";
import storage from "../backend/src/database/storage.js";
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
  assert.equal(await table.getAttribute("data-loaded-row-count"), "200");
  const initiallyMounted = await table
    .locator("[data-transaction-row]")
    .count();
  assert.ok(initiallyMounted > 0 && initiallyMounted < 200);

  const measurePaint = async (selector, text, key) => {
    await page.evaluate(
      ({ selector, text, key }) => {
        window.pulseLedgerPaint = new Promise((resolve, reject) => {
          const type = key === null ? "click" : "keydown";
          let observed = "waiting for activation";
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
            if (key !== null && event.key !== key) return;
            document.removeEventListener(type, start, true);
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
          document.addEventListener(type, start, true);
        });
      },
      { selector, text, key },
    );
    return () => page.evaluate(() => window.pulseLedgerPaint);
  };
  const selectionPaint = await measurePaint(
    '#transactionBulk [role="status"]',
    "200 selected",
    null,
  );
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
  const loadedSelectionPaintMilliseconds = await selectionPaint();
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
  await search.fill("kitchen cookware");
  await page
    .getByRole("option", { name: "Furniture & Housewares", exact: true })
    .waitFor();
  const searchStart = performance.now();
  await search.fill("groceries");
  const choice = page.getByRole("option", { name: "Groceries", exact: true });
  await choice.waitFor();
  const searchMilliseconds = Math.round(performance.now() - searchStart);
  const afterSearch = await sampleBrowser();
  const editRequests = [];
  const recordRequest = (request) => {
    const url = new URL(request.url());
    if (!url.pathname.startsWith("/api/")) return;
    editRequests.push({
      method: request.method(),
      path: url.pathname,
      targeted: url.searchParams.get("matchingId") === "volume-1",
    });
  };
  page.on("request", recordRequest);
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
  const requestToFirstByte = async (response) => {
    const timing = (await response).request().timing();
    return timing.responseStart < 0 || timing.requestStart < 0
      ? null
      : Math.round(timing.responseStart - timing.requestStart);
  };
  const inline = {
    editRequests,
    openMilliseconds,
    openPaintMilliseconds,
    editPaintMilliseconds: await editingPaint(),
    searchMilliseconds,
    visibleMilliseconds,
    persistedMilliseconds: await persistedMilliseconds,
    writeFirstByteMilliseconds: await requestToFirstByte(persisted),
    refreshMilliseconds: await refreshMilliseconds,
    reconciliationFirstByteMilliseconds: await requestToFirstByte(match),
    rendererMilliseconds: {
      open: elapsedBrowser(beforeOpen, afterOpen),
      search: elapsedBrowser(afterOpen, afterSearch),
      choice: elapsedBrowser(afterSearch, afterChoice),
    },
  };
  page.off("request", recordRequest);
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
  // Keyboard traversal can advance beyond the initially mounted range without
  // losing the native table's logical order or the selected transaction.
  await page.evaluate(() => window.scrollTo(0, 0));
  await table.locator('[data-transaction-row="volume-1"]').waitFor();
  const lastRendered = table.locator("[data-transaction-row]").last();
  const rowId = await lastRendered.getAttribute("data-transaction-row");
  const open = table.locator(`[data-open-transaction="${rowId}"]`);
  const order = (
    await (await context.request.get("/api/transactions?limit=400")).json()
  ).transactions.map((row) => row.id);
  const nextRow = order[order.indexOf(rowId) + 1];
  await open.focus();
  await page.keyboard.press("Tab");
  assert.equal(
    await page.evaluate(
      () =>
        document.activeElement.closest("[data-transaction-row]")?.dataset
          .transactionRow,
    ),
    nextRow,
  );
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole("button", { name: "Columns", exact: true }).click();
  await page
    .getByRole("menuitemcheckbox", { name: "Show all loaded rows" })
    .click();
  await page.keyboard.press("Escape");
  await table.locator('[data-transaction-row="volume-210"]').waitFor();
  assert.equal(await table.getAttribute("data-windowed"), "false");
  assert.equal(
    await table.locator("[data-transaction-row]").count(),
    Number(await table.getAttribute("data-loaded-row-count")),
  );
  await page.getByRole("button", { name: "Columns", exact: true }).click();
  await page
    .getByRole("menuitemcheckbox", { name: "Show all loaded rows" })
    .click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(
    () => document.querySelector("#txTable table")?.dataset.windowed === "true",
  );
  const mountedAfterWindow = await table
    .locator("[data-transaction-row]")
    .count();
  assert.ok(mountedAfterWindow < 200);
  const geometry = [];
  for (const theme of ["light", "dark"]) {
    await page.evaluate((theme) => {
      document.documentElement.dataset.theme = theme;
      localStorage.setItem("hf-theme", theme);
    }, theme);
    for (const width of [390, 480, 768, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 960 });
      await page.evaluate(() => window.scrollTo(0, 1500));
      await page.waitForTimeout(180);
      const result = await table.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        const rows = [...element.querySelectorAll("[data-ledger-entry]")];
        const visible = rows.filter((row) => {
          const rect = row.getBoundingClientRect();
          return rect.bottom > 0 && rect.top < innerHeight;
        });
        const indexes = rows.map((row) =>
          Number(row.getAttribute("aria-rowindex")),
        );
        return {
          mounted: rows.filter((row) =>
            row.hasAttribute("data-transaction-row"),
          ).length,
          loaded: Number(element.dataset.loadedRowCount),
          visible: visible.length,
          ordered: indexes.every(
            (index, i) => i === 0 || index > indexes[i - 1],
          ),
          overflow: document.documentElement.scrollWidth - innerWidth,
          tableOverflow: bounds.right - innerWidth,
          overlap: visible.some(
            (row, i) =>
              i > 0 &&
              row.getBoundingClientRect().top <
                visible[i - 1].getBoundingClientRect().bottom - 1,
          ),
        };
      });
      assert.ok(
        result.visible > 0 &&
          result.mounted < result.loaded &&
          result.ordered &&
          result.overflow <= 1 &&
          result.tableOverflow <= 1 &&
          !result.overlap,
        JSON.stringify({ theme, width, ...result }),
      );
      const accessibility = await new AxeBuilder({ page })
        .include("#txTable")
        .analyze();
      assert.deepEqual(
        accessibility.violations.map(({ id, nodes }) => ({
          id,
          nodes: nodes.map((node) => node.target),
        })),
        [],
      );
      geometry.push({ theme, width, ...result, accessibility: [] });
      if (output) {
        await mkdir(output, { recursive: true });
        await page.screenshot({
          path: join(output, `window-${theme}-${width}.png`),
        });
      }
    }
  }
  if (output)
    await writeFile(
      join(output, "geometry.json"),
      JSON.stringify(geometry, null, 2),
    );
  inline.initiallyMounted = initiallyMounted;
  inline.mountedAfterWindow = mountedAfterWindow;
  const returns = [];
  const returnSearch = page.getByRole("searchbox", {
    name: "Search transactions",
  });
  const nav = async (destination, width) => {
    if (width === 390)
      await page.getByRole("button", { name: "Show navigation" }).click();
    await page.locator(`#shellNavLinks a[data-view="${destination}"]`).click();
  };
  const painted = () =>
    page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
  for (const { theme, width, query, target } of [
    { theme: "light", width: 1440, query: "Synthetic", target: 2000 },
    { theme: "dark", width: 390, query: "Synthetic café", target: 600 },
  ]) {
    await page.setViewportSize({ width, height: 960 });
    await page.evaluate((value) => {
      document.documentElement.dataset.theme = value;
    }, theme);
    const sortOrder = width === 1440 ? "date-desc" : "amount-asc";
    await page
      .getByLabel("Sort transactions", { exact: true })
      .selectOption(sortOrder);
    await page.locator("#openTransactionDates").click();
    await page.getByLabel("From", { exact: true }).fill(fixture.day(-610));
    await page.getByRole("button", { name: "Apply dates" }).click();
    assert.equal(await page.locator("#txFrom").inputValue(), fixture.day(-610));
    await page.getByRole("button", { name: /^Filters/ }).click();
    const filters = page.getByRole("dialog", { name: "Transaction filters" });
    await filters
      .getByRole("button", { name: "Accounts", exact: true })
      .click();
    await filters.getByRole("checkbox", { name: "Juniper Chequing" }).check();
    await filters.getByRole("button", { name: "Apply filters" }).click();
    const accountFilter = page
      .locator("#activeTxFilters")
      .getByRole("button", { name: /Accounts: Juniper Chequing/ });
    await accountFilter.waitFor();
    await returnSearch.fill(query);
    await page.waitForFunction(
      () =>
        document.querySelector("#txTable")?.getAttribute("aria-busy") ===
        "false",
    );
    for (let loaded = 200; loaded < target; loaded += 200) {
      await page.locator("#transactionScrollSentinel").scrollIntoViewIfNeeded();
      await page.waitForFunction(
        (count) =>
          Number(
            document.querySelector("#txTable table")?.dataset.loadedRowCount,
          ) >= count,
        loaded + 200,
      );
    }
    await page.evaluate(() =>
      window.scrollTo({ top: 7600, behavior: "instant" }),
    );
    await painted();
    const loaded = Number(await table.getAttribute("data-loaded-row-count"));
    let before;
    let anchor;
    const captureAnchor = async () => {
      before = await page.evaluate(() => window.scrollY);
      anchor = await table
        .locator("[data-transaction-row]")
        .evaluateAll((rows) => {
          const edge = document
            .querySelector("header")
            .getBoundingClientRect().bottom;
          const row = rows.find(
            (item) => item.getBoundingClientRect().bottom > edge,
          );
          return (
            row && {
              id: row.getAttribute("data-transaction-row"),
              y: row.getBoundingClientRect().top,
            }
          );
        });
      assert.ok(anchor && before > 0);
    };
    await captureAnchor();
    const verifyReturn = async (handoff) => {
      await table.waitFor();
      await page.waitForFunction(({ id, y }) => {
        const row = document.querySelector(
          `[data-transaction-row="${CSS.escape(id)}"]`,
        );
        return row && Math.abs(row.getBoundingClientRect().top - y) <= 3;
      }, anchor);
      await painted();
      const after = await page.evaluate(() => window.scrollY);
      assert.equal(await returnSearch.inputValue(), query);
      assert.ok(await accountFilter.isVisible());
      assert.equal(
        await page
          .getByLabel("Sort transactions", { exact: true })
          .inputValue(),
        sortOrder,
      );
      assert.equal(
        await page.locator("#txFrom").inputValue(),
        fixture.day(-610),
      );
      assert.equal(
        Number(await table.getAttribute("data-loaded-row-count")),
        loaded,
      );
      const position = await table
        .locator(`[data-transaction-row="${anchor.id}"]`)
        .evaluate((item) => item.getBoundingClientRect().top);
      assert.ok(
        Math.abs(position - anchor.y) <= 3,
        JSON.stringify({ width, before, after, position, anchor, handoff }),
      );
      returns.push({
        width,
        theme,
        handoff,
        query,
        loaded,
        before,
        after,
        anchorDelta: position - anchor.y,
      });
    };
    await nav("accounts", width);
    await page.locator("#accountList [data-open-account]").first().waitFor();
    await page.goBack();
    await verifyReturn("Browser Back");
    await captureAnchor();
    await page.goForward();
    await page.locator("#accountList [data-open-account]").first().waitFor();
    await nav("transactions", width);
    await verifyReturn("Sidebar after Browser Forward");
    if (width === 1440) {
      await captureAnchor();
      const visibleId = await table
        .locator("[data-transaction-row]")
        .evaluateAll((rows) =>
          rows
            .find((row) => row.getBoundingClientRect().top > 300)
            ?.getAttribute("data-transaction-row"),
        );
      assert.ok(visibleId);
      const amountCell = await table
        .locator(`[data-transaction-row="${visibleId}"] .tx-money`)
        .boundingBox();
      assert.ok(amountCell);
      await page.mouse.click(
        amountCell.x + amountCell.width / 2,
        amountCell.y + amountCell.height / 2,
      );
      await page
        .getByRole("button", { name: "More transaction actions" })
        .click();
      await page.getByRole("menuitem", { name: "Account details" }).click();
      await page.locator("#detailBalanceChart").waitFor();
      await nav("transactions", width);
      await verifyReturn("Sidebar after Transaction Account Detail");
      await captureAnchor();
      await page.getByRole("button", { name: "Rules", exact: true }).click();
      await page
        .getByRole("button", { name: "Create rule", exact: true })
        .waitFor();
      await page.goBack();
      await verifyReturn("Browser Back from Rules");
      await captureAnchor();
      await page.getByRole("button", { name: "Rules", exact: true }).click();
      await page
        .getByRole("button", { name: "Create rule", exact: true })
        .waitFor();
      await page.getByRole("button", { name: "All", exact: true }).click();
      await verifyReturn("All after closing Rules");
    }
  }
  await page.setViewportSize({ width: 1440, height: 960 });
  await nav("accounts", 1440);
  await page
    .getByRole("button", { name: "View Avery Demo", exact: true })
    .click();
  await page.waitForFunction(
    () => !document.getElementById("mainNavigation").inert,
  );
  await page.goBack();
  await table.waitFor();
  await painted();
  assert.equal(await page.evaluate(() => window.scrollY), 0);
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
          loadedSelectionPaintMilliseconds,
          inline,
          measures,
          returns,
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
      loadedSelectionPaintMilliseconds,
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
