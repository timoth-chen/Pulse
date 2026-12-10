import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import storage from "../lib/storage.js";
import { seedAcceptance } from "./dashboard-acceptance-fixtures.mjs";

const directory = await mkdtemp(join(tmpdir(), "pulse-ledger-volume-"));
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

const child = spawn(process.execPath, ["server.js"], {
  env: {
    PATH: process.env.PATH,
    HF_DATA_DIR: directory,
    HOST: "127.0.0.1",
    PORT: "0",
  },
  stdio: ["ignore", "pipe", "inherit"],
});
let browser;
try {
  const [log] = await once(child.stdout, "data");
  const baseURL = String(log).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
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
          measures,
          method:
            "Local loopback. Three HTTP/JSON measurements for each server query. Browser measured navigation to first visible table and selection of all loaded rows.",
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
      measures,
    }),
  );
} finally {
  await browser?.close();
  if (child.exitCode === null) {
    child.kill("SIGTERM");
    await once(child, "exit");
  }
  await rm(directory, { recursive: true, force: true });
}
