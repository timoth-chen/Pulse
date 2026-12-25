import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";
import storage from "../backend/src/database/storage.js";
import payroll from "../backend/src/modules/payroll/payroll.js";
import { seedAcceptance } from "./dashboard-acceptance-fixtures.mjs";
import {
  createVerificationDirectory,
  removeVerificationDirectory,
  startVerificationServer,
  verificationServerURL,
} from "./verification-browser.mjs";

const output = resolve(process.argv[2]);
const baseline = process.argv.includes("--baseline");
const focus = process.argv
  .find((arg) => arg.startsWith("--workspace="))
  ?.slice("--workspace=".length);
const widths = baseline ? [390, 1440] : [390, 430, 768, 1024, 1280, 1440, 1920];
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
const workspaces = [
  ["dashboard", "/dashboard", "[data-widget='networth']"],
  ["cash-outlook", "/funds-check", "#fcQuickResults .cash-outlook-chart svg"],
  ...(!baseline
    ? [
        [
          "cash-flow",
          "/cash-flow",
          '#reportingRoot [aria-label="Income and spending breakdown"]',
        ],
        [
          "reports",
          "/reports",
          '#reportingRoot [aria-label="Income and spending breakdown"]',
        ],
      ]
    : []),
  ["bills", "/recurring", ".pulse-bills-summary"],
  ["transactions", "/transactions", "[data-transaction-row]"],
  ["imports", "/import", "#uploadFileZone"],
  ["calendar", "/calendar", "[data-calendar-date]"],
  ["accounts", "/accounts", "[data-open-account]"],
  ["account-detail", "/accounts/avery-cash", "#accountDetailContent"],
  ["budget", "/budget", "#budgetWorkspaceSummary .pulse-panel"],
  ["investments", "/investments", "[data-investment-panel='history']"],
  [
    "payroll",
    "/payroll",
    baseline ? ".payroll-gross-net" : "#payrollChart [role=img]",
  ],
];

function seedReview(directory, stress) {
  const fixture = seedAcceptance(directory, today, stress);
  const { avery, day } = fixture;
  const store = new storage.Store(directory);
  try {
    const db = store.load();
    for (const offset of [-23, -9]) {
      const payDate = day(offset);
      const record = payroll.validatePayroll(
        {
          person: avery,
          employer: "Synthetic Northwind Payroll",
          payDate,
          frequency: 26,
          current: {
            gross: 3200,
            net: 2400,
            deductionsTotal: 800,
            tax: 600,
            pension: 200,
          },
          ytd: { gross: 19200, net: 14400 },
        },
        db,
      );
      db.payrollRecords.push({
        ...record,
        id: `northwind-${offset}`,
        createdAt: payDate,
      });
    }
    const broker = db.accounts.find(({ id }) => id === "broker");
    for (const [offset, change, contributed] of [
      [-90, -1800, 31000],
      [-30, -550, 31700],
      [0, 0, 31700],
    ]) {
      db.investmentSnapshots.push({
        id: `synthetic-broker-${offset}`,
        kind: "account",
        accountId: broker.id,
        date: day(offset),
        valueCAD: broker.balance + change,
        contributions: contributed,
      });
    }
    store.save(db);
  } finally {
    store.close();
  }
}

const browser = await chromium.launch({ channel: "chrome" });
const measurements = [];
const errors = [];
try {
  for (const fixture of ["everyday", "stress"]) {
    const directory = createVerificationDirectory(`review-${fixture}`);
    seedReview(directory, fixture === "stress");
    const server = startVerificationServer(directory, [
      "avery-demo",
      "morgan-demo",
    ]);
    try {
      const baseURL = await verificationServerURL(server);
      const context = await browser.newContext({
        baseURL,
        serviceWorkers: "block",
      });
      const login = await context.request.post("/api/profiles/select", {
        data: { userId: "avery-demo" },
      });
      assert.ok(login.ok());
      const page = await context.newPage();
      page.on("pageerror", (error) => errors.push(error.message));
      const folder = join(output, fixture);
      await mkdir(folder, { recursive: true });
      for (const [workspace, path, selector] of workspaces.filter(
        ([workspace]) => !focus || workspace === focus,
      )) {
        await page.setViewportSize({ width: 1440, height: 960 });
        await page.goto(path);
        try {
          await page.locator(selector).first().waitFor({ timeout: 8000 });
        } catch {
          errors.push(
            `${fixture}: ${workspace} readiness selector ${selector} did not appear`,
          );
          continue;
        }
        for (const width of widths) {
          await page.setViewportSize({ width, height: 960 });
          for (const theme of ["light", "dark"]) {
            const geometry = await page.evaluate(async (theme) => {
              document.documentElement.dataset.theme = theme;
              localStorage.setItem("hf-theme", theme);
              window.scrollTo(0, 0);
              await document.fonts.ready;
              await new Promise((resolve) =>
                requestAnimationFrame(() => requestAnimationFrame(resolve)),
              );
              return {
                scrollWidth: document.documentElement.scrollWidth,
                navWidth: Math.round(
                  document.querySelector(".topbar").getBoundingClientRect()
                    .width,
                ),
                navScrollWidth: document.querySelector(".topbar").scrollWidth,
                directProfiles:
                  document
                    .querySelector(".pulse-profile-segments")
                    .getClientRects().length > 0,
              };
            }, theme);
            const entry = { fixture, workspace, width, theme, ...geometry };
            measurements.push(entry);
            if ([390, 1440].includes(width)) {
              await page.screenshot({
                path: join(folder, `${workspace}-${width}-${theme}.png`),
                fullPage: true,
                animations: "disabled",
              });
            }
            if (fixture === "everyday" && width === 1440 && theme === "light") {
              const audit = await new AxeBuilder({ page })
                .include("main")
                .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
                .analyze();
              entry.accessibility = audit.violations.map(({ id, nodes }) => ({
                id,
                targets: nodes.map(({ target }) => target),
              }));
            }
          }
        }
        console.log(`${fixture} ${workspace} captured`);
      }
      await context.close();
    } finally {
      if (server.exitCode === null && server.signalCode === null) {
        server.kill();
        await once(server, "exit");
      }
      removeVerificationDirectory(directory);
    }
  }
} finally {
  await browser.close();
  await mkdir(output, { recursive: true });
  await writeFile(
    join(output, focus ? `matrix-${focus}.json` : "matrix.json"),
    JSON.stringify({ measurements, errors }, null, 2),
  );
}
