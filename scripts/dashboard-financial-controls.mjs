import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import storage from "../lib/storage.js";

const directory = await mkdtemp(join(tmpdir(), "pulse-financial-controls-"));
const output = process.env.PULSE_CONTROL_OUTPUT;
if (output) await mkdir(output, { recursive: true });
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
const owner = "Household / Joint";
const account = {
  id: "cash",
  name: "Demo Chequing",
  type: "checking",
  person: owner,
  balance: 146.66,
  balanceAsOf: today,
};
const setup = {
  id: "setup",
  userId: "demo",
  scope: "",
  accountId: account.id,
  days: 60,
  incomeSource: "none",
  extra: [],
  charges: [],
};
const store = new storage.Store(directory);
try {
  store.save({
    ...storage.emptyDb(),
    users: [
      {
        id: "demo",
        name: "Demo Owner",
        preferences: { defaultView: "everyone" },
      },
      { id: "demo-sender", name: "Demo Sender" },
    ],
    accounts: [account],
    fundsSetups: [setup],
    budgets: [
      {
        id: "rent",
        person: owner,
        group: "Fixed",
        category: "Rent",
        monthlyLimit: 2736.83,
        startMonth: today.slice(0, 7),
      },
    ],
    transactions: [
      {
        id: "credit",
        date: today,
        person: owner,
        account: account.name,
        merchant: "Synthetic rent credit",
        category: "Rent",
        amount: 87.5,
      },
    ],
  });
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
  const [message] = await once(child.stdout, "data");
  const baseURL = String(message).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
  assert.ok(baseURL);
  browser = await chromium.launch({ channel: "chrome" });
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1440, height: 960 },
    serviceWorkers: "block",
  });
  async function send(method, url, data) {
    const response = await context.request.fetch(url, { method, data });
    assert.ok(response.ok(), `${method} ${url}: ${await response.text()}`);
    return response.json();
  }
  await send("POST", "/api/profiles/select", { userId: "demo" });
  const assets = new Set();
  const page = await context.newPage();
  page.on("response", (response) => {
    const path = new URL(response.url()).pathname;
    if (response.ok() && path.startsWith("/dashboard-assets/"))
      assets.add(path);
  });
  await page.goto("/dashboard");
  const budget = page.locator('[data-widget="budgets"]');
  await budget.getByText("$2,824.33", { exact: true }).first().waitFor();
  await budget
    .getByText("Net spending credit", { exact: true })
    .first()
    .waitFor();
  const report = await send("GET", "/api/dashboard");
  assert.deepEqual(report.budgetSummary.fixed, {
    kind: "Fixed",
    planned: 2736.83,
    available: 2736.83,
    actual: -87.5,
    remaining: 2824.33,
  });
  const fixed = budget.locator("section.pulse-budget-progress").filter({
    has: page.getByRole("heading", { name: "Fixed expenses", exact: true }),
  });
  const track = fixed.getByRole("progressbar", {
    name: "Fixed expenses progress",
  });
  assert.equal(await track.getAttribute("value"), "0");
  assert.match(
    await track.getAttribute("aria-valuetext"),
    /net spending credit/,
  );
  if (output)
    await budget.screenshot({ path: join(output, "budget-net-credit.png") });

  const cash = page.locator('[data-widget="funds"]');
  const setupFailure = "**/api/funds-setup";
  await page.route(setupFailure, (route) =>
    route.fulfill({
      status: 503,
      json: { error: "Synthetic setup unavailable." },
    }),
  );
  await page.reload();
  await cash
    .getByText("Synthetic setup unavailable.", { exact: true })
    .waitFor();
  await budget.getByText("$2,824.33", { exact: true }).first().waitFor();
  if (output)
    await cash.screenshot({ path: join(output, "cash-setup-error.png") });
  await page.unroute(setupFailure);
  await cash.getByRole("button", { name: "Retry forecast" }).click();
  await cash.getByText("Above buffer", { exact: true }).waitFor();

  const oldProjection = "**/api/funds-setup/check";
  await page.route(oldProjection, async (route) => {
    const response = await route.fetch();
    const result = await response.json();
    delete result.bufferStatus;
    await route.fulfill({ response, json: result });
  });
  await cash.getByRole("button", { name: "Refresh forecast" }).click();
  await cash
    .getByText("Cash buffer status unavailable", { exact: true })
    .waitFor();
  await cash.getByText("$146.66", { exact: true }).first().waitFor();
  await page.unroute(oldProjection);
  await cash.getByRole("button", { name: "Refresh forecast" }).click();
  await cash.getByText("Above buffer", { exact: true }).waitFor();
  const cases = [
    {
      buffer: undefined,
      minimum: 146.66,
      label: "Above buffer",
      status: "above",
      difference: 146.66,
    },
    {
      buffer: 146.66,
      minimum: 146.66,
      label: "At buffer",
      status: "at",
      difference: 0,
    },
    {
      buffer: 150,
      minimum: 146.66,
      label: "Below buffer",
      status: "below",
      difference: -3.34,
    },
  ];
  for (const test of cases) {
    if (test.buffer !== undefined) {
      await send("PUT", "/api/funds-setup", { ...setup, buffer: test.buffer });
      await page.reload();
    }
    const result = await send("POST", "/api/funds-setup/check", {
      forecastFromToday: true,
      days: 60,
    });
    assert.equal(result.minimum, test.minimum);
    assert.deepEqual(result.bufferStatus, {
      status: test.status,
      difference: test.difference,
    });
    const badge = cash.getByText(test.label, { exact: true });
    await badge.waitFor();
    if (output)
      await cash
        .locator(".cash-buffer-heading")
        .screenshot({ path: join(output, `cash-buffer-${test.status}.png`) });
  }
  await send("PUT", "/api/funds-setup", { ...setup, buffer: 0 });
  await page.reload();
  await cash.getByText("Above buffer", { exact: true }).waitFor();
  await cash.getByRole("textbox", { name: "Amount" }).fill("146.67");
  await cash.getByRole("button", { name: "+ Add purchase" }).click();
  await cash.getByText("Negative balance", { exact: true }).waitFor();
  await cash
    .locator(".cash-buffer-heading")
    .getByText("After purchases", { exact: true })
    .waitFor();
  if (output) {
    await cash
      .locator(".cash-buffer-heading")
      .screenshot({ path: join(output, "cash-buffer-negative.png") });
    await writeFile(
      join(output, "default-route-assets.json"),
      JSON.stringify([...assets].sort(), null, 2),
    );
  }
  await send("DELETE", "/api/transactions/credit");
  const due = new Date(`${today}T12:00:00Z`);
  due.setUTCMonth(due.getUTCMonth() + 1, 8);
  const nextDueDate = due.toISOString().slice(0, 10);
  const { item: bill } = await send("POST", "/api/bills", {
    name: "Synthetic shared rent",
    person: "Demo Owner",
    amount: 175,
    category: "Rent",
    frequency: "monthly",
    kind: "fixed",
    nextDueDate,
    budgetShares: { "Demo Owner": 50, "Demo Sender": 50 },
  });
  const { transaction: advance } = await send("POST", "/api/transactions", {
    date: today,
    person: "Demo Owner",
    account: account.name,
    merchant: "Synthetic e-transfer",
    category: "Rent",
    amount: 87.5,
  });
  await page.goto(`/transactions/${advance.id}`);
  const sheet = page.getByRole("dialog", { name: "Transaction details" });
  await sheet.getByRole("button", { name: "Link shared contribution" }).click();
  await sheet.getByLabel("Shared bill").selectOption(bill.id);
  await sheet.getByLabel("Sent by").selectOption("Demo Sender");
  await sheet
    .getByLabel("Bill month", { exact: true })
    .fill(nextDueDate.slice(0, 7));
  if (output)
    await sheet.screenshot({
      path: join(output, "shared-contribution-confirmation.png"),
    });
  await sheet.getByRole("button", { name: "Confirm contribution" }).click();
  await sheet.getByText(/\$87.50 linked to Synthetic shared rent/).waitFor();
  const linked = await send(
    "GET",
    `/api/budget-workspace/shared-bills/${bill.id}`,
  );
  assert.ok(
    linked.bill.budgetRepayments.some(
      (row) =>
        row.transactionId === advance.id &&
        row.person === "Demo Sender" &&
        row.month === nextDueDate.slice(0, 7),
    ),
  );
  await page.goto("/");
  await budget.getByText(/in unapplied shared contributions/).waitFor();
  assert.equal(await track.getAttribute("value"), "0");
  assert.equal(
    await budget.getByText("Net spending credit", { exact: true }).count(),
    0,
  );
  const advanceReport = await send("GET", "/api/dashboard");
  assert.equal(advanceReport.budgetSummary.fixed.actual, 0);
  assert.equal(advanceReport.budgetSummary.fixed.remaining, 2736.83);
  assert.equal(advanceReport.budgetSummary.unappliedContributions, 87.5);
  assert.equal(
    (await send("GET", `/api/transactions/${advance.id}`)).transaction.amount,
    87.5,
  );
  if (output)
    await budget.screenshot({
      path: join(output, "budget-shared-advance.png"),
    });
  console.log(
    "Browser verified Cash Outlook setup retry and older responses, positive, exact, below and negative cash-buffer states, fixed spending credit and a linked $87.50 advance with zero fixed spending and a visible progress track.",
  );
} finally {
  await browser?.close();
  if (child.exitCode === null) {
    child.kill("SIGTERM");
    await once(child, "exit");
  }
  await rm(directory, { recursive: true, force: true });
}
