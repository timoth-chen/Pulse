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

const [output] = process.argv.slice(2);
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
const rounds = Number(process.env.PULSE_SCROLL_SAMPLES || 3);
const steps = Number(process.env.PULSE_SCROLL_STEPS || 30);
const fixtures = process.env.PULSE_SCROLL_FIXTURE
  ? [process.env.PULSE_SCROLL_FIXTURE]
  : ["everyday", "stress"];
const navRoutes = [
  ["dashboard", "[data-widget]"],
  ["accounts", "#accountList button"],
  ["transactions", "[data-transaction-row]"],
  ["budgets", "#budgetWorkspaceTable > *"],
  ["calendar", "#cashCalendarDays button"],
  ["bills", "#bills-root button"],
  ["investments", "#invOverview > *"],
  ["payroll", "#payrollOverview > *"],
  ["cashflow", "#reportingRoot > *"],
  ["reports", "#reportingRoot > *"],
  ["funds", "#pulse-forecast button"],
  ["goals", "#savingsWorkspace > *"],
];
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const metricNames = [
  "TaskDuration",
  "ScriptDuration",
  "LayoutDuration",
  "RecalcStyleDuration",
  "LayoutCount",
  "RecalcStyleCount",
  "Nodes",
  "JSHeapUsedSize",
];
const summary = (values) => {
  const sorted = values.slice().sort((a, b) => a - b);
  const value = (p) =>
    sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)] ?? 0;
  return {
    n: sorted.length,
    median: value(0.5),
    p95: value(0.95),
    p99: value(0.99),
    max: sorted.at(-1) ?? 0,
  };
};

async function renderedState(page, account = false) {
  return page.evaluate((account) => {
    const table = account
      ? document.querySelector(
          '#view-account-detail table[aria-label="Account transactions"]',
        )
      : document.getElementById("txTable");
    const mounted =
      table?.querySelectorAll("[data-transaction-row]").length || 0;
    return {
      loaded: account
        ? Number(table?.dataset.loadedRowCount || mounted)
        : Number(
            (
              document
                .getElementById("transactionMsg")
                ?.textContent?.match(
                  /([\d,]+) of [\d,]+ transactions loaded/,
                )?.[1] || "0"
            ).replaceAll(",", ""),
          ),
      mounted,
      nodes: table?.querySelectorAll("*").length || 0,
      scrollY,
      height: document.documentElement.scrollHeight,
    };
  }, account);
}
async function waitLoaded(page, count) {
  await page.waitForFunction(
    (count) => {
      const text = document.getElementById("transactionMsg")?.textContent;
      const loaded = Number(
        (
          text?.match(/([\d,]+) of [\d,]+ transactions loaded/)?.[1] || "0"
        ).replaceAll(",", ""),
      );
      return (
        loaded >= count &&
        document.getElementById("txTable")?.getAttribute("aria-busy") ===
          "false"
      );
    },
    count,
    { timeout: 30000 },
  );
}
async function loadThrough(page, target) {
  while ((await renderedState(page)).loaded < target) {
    const before = (await renderedState(page)).loaded;
    await page.evaluate(() =>
      window.scrollTo({
        top: document.documentElement.scrollHeight,
        behavior: "instant",
      }),
    );
    await waitLoaded(page, Math.min(target, before + 200));
  }
}
async function cdpSnapshot(cdp) {
  const { metrics } = await cdp.send("Performance.getMetrics");
  return Object.fromEntries(
    metrics
      .filter((m) => metricNames.includes(m.name))
      .map((m) => [m.name, m.value]),
  );
}
async function continuousScroll(page, cdp, nearEnd, account = false) {
  const start = await renderedState(page, account);
  await page.evaluate(
    (nearEnd) =>
      window.scrollTo({
        top: nearEnd
          ? Math.max(
              0,
              document.documentElement.scrollHeight - innerHeight - 1100,
            )
          : Math.min(800, document.documentElement.scrollHeight - innerHeight),
        behavior: "instant",
      }),
    nearEnd,
  );
  await page.mouse.move(820, 680);
  await pause(100);
  await page.evaluate(() => {
    const frames = [],
      longTasks = [];
    let last = performance.now(),
      id;
    const observer = new PerformanceObserver((list) =>
      longTasks.push(
        ...list.getEntries().map((entry) => ({
          start: entry.startTime,
          duration: entry.duration,
        })),
      ),
    );
    observer.observe({ entryTypes: ["longtask"] });
    function sample(now) {
      frames.push(now - last);
      last = now;
      id = requestAnimationFrame(sample);
    }
    id = requestAnimationFrame(sample);
    window.pulseScrollFinish = () => {
      cancelAnimationFrame(id);
      observer.disconnect();
      return { frames, longTasks };
    };
  });
  const before = await cdpSnapshot(cdp);
  for (let frame = 0; frame < steps; frame++) {
    await page.mouse.wheel(0, 84);
    await pause(16);
  }
  await pause(180);
  const timing = await page.evaluate(() => window.pulseScrollFinish());
  const after = await cdpSnapshot(cdp);
  const end = await renderedState(page, account);
  const counters = Object.fromEntries(
    metricNames.map((key) => [
      key,
      key.endsWith("Duration")
        ? Math.round((after[key] - before[key]) * 1000)
        : after[key] - before[key],
    ]),
  );
  return {
    nearEnd,
    start,
    end,
    frames: timing.frames,
    frameSummary: summary(timing.frames),
    framesOver25ms: timing.frames.filter((ms) => ms > 25).length,
    longTasks: timing.longTasks,
    counters,
  };
}
async function navSample(page, view, ready) {
  const requests = [];
  const track = (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith("/api/"))
      requests.push(`${request.method()} ${url.pathname}${url.search}`);
  };
  page.on("request", track);
  try {
    await page.evaluate((view) => {
      window.pulseNavStart = 0;
      window.pulseNavAck = new Promise((resolve) => {
        const click = (event) => {
          if (
            !(event.target instanceof Element) ||
            !event.target.closest(`a[data-view="${view}"]`)
          )
            return;
          document.removeEventListener("click", click, true);
          window.pulseNavStart = performance.now();
          function painted() {
            if (
              document.body.dataset.activeView === view &&
              !document
                .getElementById(`view-${view}`)
                .classList.contains("hidden")
            )
              requestAnimationFrame(() =>
                resolve(performance.now() - window.pulseNavStart),
              );
            else requestAnimationFrame(painted);
          }
          requestAnimationFrame(painted);
        };
        document.addEventListener("click", click, true);
      });
    }, view);
    await page.locator(`nav a[data-view="${view}"]`).first().click();
    await page
      .locator(`#view-${view}`)
      .locator(ready)
      .first()
      .waitFor({ timeout: 15000 });
    const useful = await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() =>
              resolve(performance.now() - window.pulseNavStart),
            ),
          ),
        ),
    );
    const ack = await page.evaluate(() => window.pulseNavAck);
    await pause(180);
    return {
      view,
      ack,
      useful,
      requests,
      duplicates: requests.filter(
        (request, index) => requests.indexOf(request) < index,
      ),
    };
  } finally {
    page.off("request", track);
  }
}

async function editorSamples(page) {
  const samples = [];
  await page.evaluate(() => window.scrollTo(0, 0));
  const row = page.locator('#txTable [data-transaction-row="volume-1"]');
  await row.waitFor();
  for (let repeat = 0; repeat < rounds; repeat++) {
    for (const [field, label] of [
      ["merchant", "merchants"],
      ["category", "categories"],
      ["account", "accounts"],
      ["owner", "owners"],
    ]) {
      const trigger = row.getByRole("combobox", {
        name: new RegExp(`^Edit ${field}`),
      });
      await trigger.scrollIntoViewIfNeeded();
      await trigger.focus();
      const start = performance.now();
      await page.keyboard.press("Enter");
      const picker = page.getByRole("combobox", { name: `Search ${label}` });
      await picker.waitFor();
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      );
      samples.push({ field, repeat, ms: performance.now() - start });
      await picker.press("Escape");
      await picker.waitFor({ state: "hidden" });
    }
    const start = performance.now();
    await row.locator('[data-open-transaction="volume-1"]').click();
    await page.locator("#editTxMerchant").waitFor();
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    samples.push({ field: "detail", repeat, ms: performance.now() - start });
    await page.getByRole("button", { name: "Close transaction" }).click();
    await page.locator("#editTxMerchant").waitFor({ state: "hidden" });
  }
  return samples;
}

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const results = [];
try {
  for (const fixture of fixtures) {
    const count = fixture === "stress" ? 3900 : 240;
    const directory = createVerificationDirectory("ledger-volume");
    const { avery, day } = seedAcceptance(
      directory,
      today,
      fixture === "stress",
    );
    const store = new storage.Store(directory);
    try {
      const db = store.load();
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
      db.transactions = Array.from({ length: count }, (_, index) => ({
        id: `volume-${index}`,
        date: day(-Math.floor(index / 6)),
        account: "Juniper Chequing",
        accountId: "avery-cash",
        person: avery,
        merchant:
          index % 31 === 0
            ? "Long Synthetic Merchant Name for Statement Reconciliation and Household Purchases"
            : merchants[index % 5],
        category: categories[index % 5],
        amount: -(499 + (index % 39287)) / 100,
        tags: index % 4 ? "" : "Synthetic tag",
        pending: index % 129 === 0,
      }));
      store.save(db);
    } finally {
      store.close();
    }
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
      await page.bringToFront();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      const cdp = await context.newCDPSession(page);
      await cdp.send("Performance.enable");
      const coldStart = performance.now();
      await page.goto("/transactions");
      await waitLoaded(page, 200);
      const coldMs = performance.now() - coldStart;
      const observation = {
        fixture,
        count,
        today,
        coldMs,
        navigation: [],
        scroll: [],
        editors: [],
        activity: [],
      };
      results.push(observation);
      const save = () =>
        writeFile(
          join(output, "results.json"),
          JSON.stringify({ today, rounds, steps, results }, null, 2),
        );
      for (let round = 0; round < rounds; round++) {
        for (const [view, ready] of navRoutes)
          observation.navigation.push({
            round,
            ...(await navSample(page, view, ready)),
          });
        await save();
      }
      console.log(
        `${fixture}: completed ${observation.navigation.length} navigation observations`,
      );
      await navSample(page, "transactions", "[data-transaction-row]");
      await waitLoaded(page, 200);
      for (let repeat = 0; repeat < rounds; repeat++) {
        observation.scroll.push({
          stage: "early",
          repeat,
          ...(await continuousScroll(page, cdp, repeat === 0)),
        });
        await save();
      }
      console.log(`${fixture}: completed early scroll samples`);
      if (fixture === "stress") {
        await loadThrough(page, 2000);
        console.log(`${fixture}: loaded 2,000 rows`);
        for (let repeat = 0; repeat < rounds; repeat++) {
          observation.scroll.push({
            stage: "loaded",
            repeat,
            ...(await continuousScroll(page, cdp, false)),
          });
          await save();
          console.log(
            `${fixture}: completed loaded scroll sample ${repeat + 1}`,
          );
        }
      }
      observation.editors = await editorSamples(page);
      await save();
      console.log(`${fixture}: completed loaded editor measurements`);
      const accountStarted = performance.now();
      await page.goto("/accounts/avery-cash");
      await page.locator("#view-account-detail").waitFor();
      const accountTable = page.getByRole("table", {
        name: "Account transactions",
        exact: true,
      });
      await accountTable.waitFor({ timeout: 60000 });
      observation.accountColdMs = performance.now() - accountStarted;
      observation.activityRows = (await renderedState(page, true)).loaded;
      assert.ok(observation.activityRows > 0);
      await save();
      for (let repeat = 0; repeat < rounds; repeat++) {
        observation.activity.push(
          await continuousScroll(page, cdp, false, true),
        );
        await save();
      }
      assert.deepEqual(errors, []);
      await context.close();
      console.log(
        `${fixture}: ${observation.scroll.length} scrolling traces and ${observation.navigation.length} navigation observations`,
      );
    } finally {
      if (server.exitCode === null) {
        server.kill();
        await once(server, "exit");
      }
      removeVerificationDirectory(directory);
    }
  }
} finally {
  await browser.close();
}
