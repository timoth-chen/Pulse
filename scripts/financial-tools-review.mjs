import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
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

const output = process.argv[2];
if (!output) throw new Error("Supply a synthetic review output directory.");
const directory = createVerificationDirectory("financial-tools-review");
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
const { avery } = seedAcceptance(directory, today, false);
const store = new storage.Store(directory);
try {
  const db = store.load();
  db.payrollRecords.push({
    ...payroll.validatePayroll(
      {
        person: avery,
        employer: "Synthetic payroll source",
        payDate: "2026-10-09",
        frequency: 26,
        current: {
          gross: 3200,
          net: 2400,
          deductionsTotal: 800,
          tax: 600,
          pension: 200,
        },
        ytd: { cpp: 1800, cpp2: 0, ei: 400, pensionableEarnings: 30000 },
      },
      db,
    ),
    id: "calculator-payroll",
    createdAt: "2026-10-09",
  });
  store.save(db);
} finally {
  store.close();
}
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
  const nav = (tool) => page.locator(`[data-financial-tool="${tool}"]`);
  const get = async (path) => {
    const response = await context.request.get(path);
    assert.ok(response.ok());
    return response.json();
  };
  await page.goto("/tools");
  await page.getByRole("heading", { name: "Income and tax" }).waitFor();
  await nav("saving").click();
  const price = page.getByLabel("Purchase price · CAD");
  await price.fill("1200");
  await page.getByLabel("Already saved · CAD").fill("300");
  await page.getByLabel("Months to save").fill("3");
  await page.getByText("$300.00", { exact: true }).first().waitFor();
  await nav("salary").click();
  await page.getByRole("heading", { name: "Income and tax" }).waitFor();
  await nav("saving").click();
  assert.equal(Number((await price.inputValue()).replaceAll(",", "")), 1200);
  await page.getByRole("button", { name: "Use as a savings goal" }).click();
  const goal = page.getByRole("dialog");
  await goal.getByLabel("Goal name").fill("Synthetic purchase goal");
  await goal.getByRole("button", { name: "Create goal" }).click();
  await page.getByText("Goal added to Savings.").waitFor();
  const record = (await get("/api/buckets")).items.find(
    (item) => item.name === "Synthetic purchase goal",
  );
  assert.equal(record.targetAmount, 1200);
  assert.equal(record.currentAmount, 300);
  assert.equal(record.monthlyContribution, 300);
  assert.equal(record.person, "Household / Joint");
  await page.screenshot({
    path: join(output, "purchase-savings-populated.png"),
  });
  await page
    .getByRole("button", { name: `View ${avery}`, exact: true })
    .click();
  await page.locator("#scopeFeedback").waitFor({ state: "hidden" });
  await price.waitFor();
  assert.equal(await price.inputValue(), "");
  await page
    .getByRole("button", { name: "View Everyone", exact: true })
    .click();
  await page.locator("#scopeFeedback").waitFor({ state: "hidden" });

  await page.goto("/forecast");
  const start = page.getByLabel("Starting savings · CAD");
  await start.fill("5000");
  await page.getByLabel("Monthly contribution · CAD").fill("250");
  await page.getByLabel("Annual growth assumption (%)").fill("4");
  await page
    .getByRole("button", { name: "Financial tools", exact: false })
    .click();
  await nav("forecast").click();
  await page.locator("#financialTool-forecast #savingsForecastRoot").waitFor();
  assert.equal(Number((await start.inputValue()).replaceAll(",", "")), 5000);
  await page.getByLabel("Scenario name").fill("Synthetic saved scenario");
  await page.getByRole("button", { name: "Save scenario" }).click();
  await page.getByText("Scenario saved.", { exact: true }).waitFor();
  const scenario = (await get("/api/scenarios")).items.find(
    (row) => row.name === "Synthetic saved scenario",
  );
  assert.ok(scenario);
  assert.equal(scenario.start, 5000);
  assert.equal(scenario.monthly, 250);
  assert.equal(scenario.rate, 4);
  await page.screenshot({
    path: join(output, "inline-forecast-populated.png"),
  });
  await page.goBack();
  await page.locator("#view-forecast #savingsForecastRoot").waitFor();
  assert.equal(Number((await start.inputValue()).replaceAll(",", "")), 5000);

  await page.goto("/payroll");
  await page.getByText("More statement actions", { exact: true }).click();
  await page.getByRole("button", { name: "Use in CPP tracker" }).click();
  await page.getByText(/Copied from Synthetic payroll source/).waitFor();
  assert.equal(new URL(page.url()).pathname, "/tools");
  assert.equal(await nav("cpp").getAttribute("aria-pressed"), "true");
  await page
    .locator('#shellNavLinks a[data-view="tools"][aria-current="page"]')
    .waitFor();
  const nextPayDate = page.getByLabel("Next pay date", { exact: true });
  assert.equal(await nextPayDate.inputValue(), "");
  assert.equal(await nextPayDate.getAttribute("placeholder"), "YYYY-MM-DD");
  await nextPayDate.fill("2026-12-24");
  await page
    .getByText(/remaining/, { exact: false })
    .first()
    .waitFor();
  await page.screenshot({ path: join(output, "cpp-from-payroll.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  await nav("salary").focus();
  await page.keyboard.press("Space");
  await page.getByRole("heading", { name: "Income and tax" }).waitFor();
  assert.equal(await nav("salary").getAttribute("aria-pressed"), "true");
  assert.deepEqual(errors, []);
  await writeFile(
    join(output, "verified.json"),
    JSON.stringify(
      {
        today,
        purchaseGoalAmount: 1200,
        purchaseGoalSaved: 300,
        monthlyContribution: 300,
        purchaseDraftPreserved: true,
        ownerDraftIsolated: true,
        inlineAndDedicatedForecastSameState: true,
        savedScenario: true,
        cppPayrollHandoff: true,
        keyboardSelection: true,
        errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "Verified calculator keyboard selection, purchase goal creation and owner isolation, saved and inline forecast parity, and payroll CPP handoff.",
  );
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    server.kill();
    await once(server, "exit");
  }
  removeVerificationDirectory(directory);
}
