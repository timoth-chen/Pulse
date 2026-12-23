import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { chromium, firefox, webkit } from "playwright";
import storage from "../backend/src/database/storage.js";
import dates from "../backend/src/modules/forecast/dates.js";
import {
  createVerificationDirectory,
  removeVerificationDirectory,
  startVerificationServer,
  verificationServerURL,
} from "./verification-browser.mjs";

const [output, mode = "candidate", engine = "chromium"] = process.argv.slice(2);
assert.ok(output);
await mkdir(output, { recursive: true });
const directory = createVerificationDirectory("daily-cash-review");
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
const day = (offset) => dates.addDays(today, offset);
const cents = (value) => Math.round(Number(value) * 100);
const avery = "Avery Demo";
const morgan = "Morgan Demo";
const cardLabel =
  "Northern Shore Travel Rewards Visa Infinite Household Account";
const recordedLabel = "Synthetic Recorded Statement Visa";
const transferLabel = "Synthetic household transfer";
const confirmedBill = "Synthetic confirmed variable bill";
const estimatedBill = "Synthetic estimated utility";
const extra = (id, offset, label, amount) => ({
  id,
  date: day(offset),
  label,
  amount,
  frequency: "once",
});
const card = (id, name, amount, due, statement) => ({
  id,
  name,
  type: "credit",
  person: avery,
  balance: amount,
  balanceAsOf: today,
  payFromAccountId: "cash",
  statementCloseDate: day(-4),
  paymentDueDate: day(due),
  ...(statement
    ? { statementBalance: amount, statementBalanceAsOf: today }
    : {}),
});
const db = storage.emptyDb();
db.users = [
  { id: "avery-demo", name: avery, preferences: { defaultView: "everyone" } },
  { id: "morgan-demo", name: morgan },
];
db.accounts = [
  {
    id: "cash",
    name: "Synthetic chequing",
    type: "checking",
    balance: 1382.21,
    balanceAsOf: today,
    person: avery,
  },
  {
    id: "other",
    name: "Synthetic receiving account",
    type: "checking",
    balance: 100,
    balanceAsOf: today,
    person: morgan,
  },
  card("estimate", cardLabel, 320.02, 5, false),
  card("statement", recordedLabel, 59.99, 7, true),
];
db.fundsSetups = [
  {
    id: "setup",
    userId: "avery-demo",
    scope: "",
    accountId: "cash",
    buffer: 1100,
    days: 30,
    incomeSource: "manual",
    incomeAmount: 0,
    payWith: "debit",
    cardId: "estimate",
    extra: [
      extra("income", 2, "Synthetic deposit", 150),
      extra("expense", 3, "Synthetic cash expense", -150),
      extra("mixed-a", 4, "Synthetic reimbursement", 100),
      extra("mixed-b", 4, "Synthetic supplier payment", -100),
      ...Array.from({ length: 8 }, (_, index) =>
        extra(
          `dense-${index}`,
          9,
          `Synthetic movement ${index + 1}`,
          index < 4 ? 25 : -24,
        ),
      ),
      extra("negative", 10, "Synthetic annual payment", -2000),
    ],
  },
];
db.scheduledTransfers = [
  {
    id: "transfer",
    date: day(6),
    label: transferLabel,
    fromPerson: avery,
    toPerson: morgan,
    fromAccountId: "cash",
    toAccountId: "other",
    amount: 10,
    frequency: "once",
  },
];
db.bills = [
  {
    id: "bill",
    name: estimatedBill,
    kind: "variable",
    frequency: "one-time",
    amount: 20.25,
    nextDueDate: day(8),
    payFromAccountId: "cash",
    person: avery,
  },
  {
    id: "bill-confirmed",
    name: confirmedBill,
    kind: "variable",
    frequency: "one-time",
    amount: 19,
    nextDueDate: day(8),
    payFromAccountId: "cash",
    person: avery,
    occurrenceAmounts: { [day(8)]: 19 },
  },
];
const store = new storage.Store(directory);
store.save(db);
store.close();
const server = startVerificationServer(directory, [
  "avery-demo",
  "morgan-demo",
]);
let browser;
const evidence = [];
const expected = new Map([
  [1, { incoming: 0, outgoing: 0, events: 0, kind: "quiet" }],
  [2, { incoming: 150, outgoing: 0, events: 1, kind: "incoming" }],
  [3, { incoming: 0, outgoing: 150, events: 1, kind: "outgoing" }],
  [4, { incoming: 100, outgoing: 100, events: 2, kind: "mixed" }],
  [
    5,
    {
      incoming: 0,
      outgoing: 320.02,
      events: 1,
      kind: "estimated-card",
      status: "Below cash buffer",
      movement: "Estimated statement payment",
    },
  ],
  [
    6,
    {
      incoming: 0,
      outgoing: 10,
      events: 1,
      kind: "transfer",
      movement: "Scheduled transfer",
    },
  ],
  [
    7,
    {
      incoming: 0,
      outgoing: 59.99,
      events: 1,
      kind: "recorded-card",
      movement: "Recorded statement amount · scheduled payment",
    },
  ],
  [
    8,
    {
      incoming: 0,
      outgoing: 39.25,
      events: 2,
      kind: "variable",
      movement: "Estimated bill payment",
    },
  ],
  [9, { incoming: 100, outgoing: 96, events: 8, kind: "dense" }],
  [
    10,
    {
      incoming: 0,
      outgoing: 2000,
      events: 1,
      kind: "negative",
      status: "Below zero",
    },
  ],
]);
try {
  browser = await { chromium, firefox, webkit }[engine].launch(
    engine === "chromium" ? { channel: "chrome" } : {},
  );
  const context = await browser.newContext({
    baseURL: await verificationServerURL(server),
    serviceWorkers: "block",
    viewport: { width: 1440, height: 960 },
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
  const loaded = page.waitForResponse(
    (response) =>
      response.url().includes("/api/funds-setup/check") && response.ok(),
  );
  await page.goto("/funds-check");
  const response = await (await loaded).json();
  const chart = page.getByRole("slider", { name: /Forecast date/ });
  const tooltip = page.locator(".cash-outlook-tooltip");
  await chart.waitFor();
  let preceding = 138221;
  for (const [offset, sample] of expected) {
    const source = response.timeline.find((row) => row.date === day(offset));
    assert.equal(
      cents(source.incoming),
      cents(sample.incoming),
      `${sample.kind} incoming: ${JSON.stringify(source.events)}`,
    );
    assert.equal(
      cents(source.outgoing),
      cents(sample.outgoing),
      `${sample.kind} outgoing: ${JSON.stringify(source.events)}`,
    );
    assert.equal(source.events.length, sample.events);
    assert.equal(cents(source.openingBalance), preceding);
    preceding += cents(sample.incoming) - cents(sample.outgoing);
    assert.equal(cents(source.balance), preceding);
    assert.equal(
      cents(source.netChange),
      cents(sample.incoming) - cents(sample.outgoing),
    );
  }
  if (mode === "candidate")
    assert.equal(
      cents(response.timeline.find((row) => row.date === day(5)).balance),
      106219,
    );
  for (const theme of ["light", "dark"]) {
    await page.evaluate((theme) => {
      document.documentElement.dataset.theme = theme;
      localStorage.setItem("hf-theme", theme);
    }, theme);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 950 });
      for (const [offset, sample] of expected) {
        await chart.scrollIntoViewIfNeeded();
        await chart.press("Home");
        for (let n = 0; n < offset; n++) await chart.press("ArrowRight");
        await tooltip.waitFor();
        const geometry = await tooltip.evaluate((node) => {
          const bounds = node.getBoundingClientRect();
          const chart = node
            .closest(".cash-outlook-chart")
            .getBoundingClientRect();
          const header = document
            .querySelector("body > header")
            .getBoundingClientRect();
          const values = [...node.querySelectorAll("[data-tip-amount]")].map(
            (value) => {
              const box = value.getBoundingClientRect();
              const label =
                value.previousElementSibling.getBoundingClientRect();
              const text = new Range();
              text.selectNodeContents(value);
              const r = text.getBoundingClientRect();
              return {
                value: value.textContent,
                right: box.right,
                gap: r.left - label.right,
                lines: text.getClientRects().length,
              };
            },
          );
          return {
            viewportOverlap: Math.max(
              0,
              header.bottom - bounds.top,
              bounds.bottom - innerHeight,
            ),
            text: node.textContent,
            values,
            overflow: node.scrollWidth - node.clientWidth,
            hOverflow: Math.max(
              0,
              chart.left - bounds.left,
              bounds.right - chart.right,
            ),
            vOverflow:
              chart.top >= header.bottom && chart.bottom <= innerHeight
                ? Math.max(
                    0,
                    chart.top - bounds.top,
                    bounds.bottom - chart.bottom,
                  )
                : 0,
            rows: [...node.querySelectorAll("[data-forecast-row]")].map(
              (row) => row.dataset.forecastRow,
            ),
            shown: node.querySelectorAll('[data-forecast-row="movement"]')
              .length,
          };
        });
        if (mode === "candidate") {
          assert.deepEqual(
            geometry.rows.filter((row) => row !== "movement"),
            ["opening", "in", "out", "net", "closing"],
          );
          assert.ok(
            geometry.overflow <= 1 &&
              geometry.hOverflow <= 1 &&
              geometry.vOverflow <= 1 &&
              geometry.viewportOverlap <= 1,
            JSON.stringify(geometry),
          );
          assert.ok(
            geometry.values.every(
              (value) => value.gap >= 10 && value.lines === 1,
            ),
            JSON.stringify(geometry),
          );
          assert.ok(
            Math.max(...geometry.values.map((value) => value.right)) -
              Math.min(...geometry.values.map((value) => value.right)) <=
              1,
            JSON.stringify(geometry),
          );
          if (sample.status) assert.ok(geometry.text.includes(sample.status));
          if (sample.events <= 2)
            assert.equal(
              geometry.shown,
              sample.events,
              JSON.stringify(geometry),
            );
          if (sample.movement)
            assert.ok(
              geometry.text.includes(sample.movement),
              JSON.stringify(geometry),
            );
          if (sample.kind === "dense")
            assert.ok(geometry.text.includes("View day details"));
        }
        await page.screenshot({
          path: join(output, `${sample.kind}-${theme}-${width}.png`),
        });
        evidence.push({ theme, width, ...sample, geometry });
        if (mode === "candidate" && sample.kind === "dense") {
          await tooltip
            .getByRole("button", { name: "View day details" })
            .click();
          const daily = page
            .getByRole("region", { name: /Daily cash flow for/ })
            .filter({ hasText: "Synthetic movement 8" });
          await daily.waitFor();
          assert.equal(
            await daily.locator('[data-forecast-row="movement"]').count(),
            8,
          );
          await daily.screenshot({
            path: join(output, `complete-day-${theme}-${width}.png`),
          });
        }
        await chart.press("Escape");
      }
    }
  }
  if (mode === "candidate") {
    const violations = (
      await new AxeBuilder({ page }).include("#pulse-forecast").analyze()
    ).violations;
    assert.deepEqual(
      violations.map(({ id }) => id),
      [],
    );
  }
  assert.deepEqual(errors, []);
  await writeFile(
    join(output, "results.json"),
    JSON.stringify(
      { today, engine, mode, expected: [...expected], evidence },
      null,
      2,
    ),
  );
  console.log(
    `Verified ${evidence.length} daily Cash Outlook views for ${engine}.`,
  );
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    server.kill();
    await once(server, "exit");
  }
  removeVerificationDirectory(directory);
}
