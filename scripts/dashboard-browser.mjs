import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";
import { chooseSelect } from "./dashboard-acceptance-fixtures.mjs";
import {
  createVerificationDirectory,
  removeVerificationDirectory,
  startVerificationServer,
  verificationServerURL,
} from "./verification-browser.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const fixture = createVerificationDirectory("dashboard-browser");
const output = join(root, "outputs/dashboard-modernization");
await mkdir(output, { recursive: true });
const server = startVerificationServer(fixture, []);
let browser;
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
const offsetDay = (date, offset) => {
  const day = new Date(`${date}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + offset);
  return day.toISOString().slice(0, 10);
};

async function json(request, method, path, data) {
  const response = await request.fetch(path, { method, data });
  assert.ok(
    response.ok(),
    `${method} ${path}: ${response.status()} ${await response.text()}`,
  );
  return response.json();
}

async function chooseOwner(page, name) {
  const direct = page.getByRole("button", {
    name: `View ${name}`,
    exact: true,
  });
  if (await direct.isVisible()) {
    await direct.click();
    assert.equal(await direct.getAttribute("aria-pressed"), "true");
    return;
  }
  await page.locator("#activeProfile").click();
  await page
    .getByRole("menuitemradio", { name: `View ${name}`, exact: true })
    .click();
}

async function customizeDashboard(page) {
  const overflow = page.getByRole("button", { name: "Dashboard actions" });
  if (await overflow.isVisible()) {
    await overflow.click();
    await page
      .getByRole("menuitem", { name: "Customize", exact: true })
      .click();
  } else {
    await page.getByRole("button", { name: "Customize", exact: true }).click();
  }
}

async function checkOwnerTransitions(page, cash, ownCash) {
  const feedback = page.locator("#scopeFeedback");
  const dashboardAccount = page.locator("#dashboardFundsAccount");
  const dashboardChart = page.locator(
    "#dashboardFundsResults .cash-outlook-chart svg",
  );
  const fullResults = page.locator("#fcQuickResults");
  const choose = (name) => chooseOwner(page, name);
  const isScope = (request, scope) =>
    new URL(request.url()).searchParams.get("scopeOwner") === scope;

  const assertCleared = async () => {
    assert.equal(
      await page
        .locator(
          '#dashboardFundsAccount:not([data-selected-value=""]), #fcPurchaseAccount:not([data-selected-value=""])',
        )
        .count(),
      0,
    );
    assert.equal(
      await page
        .locator("#dashboardFundsResults .dashboard-funds-metrics")
        .count(),
      0,
    );
    assert.equal(
      await fullResults.locator(".dashboard-funds-metrics").count(),
      0,
    );
  };

  const slowAccounts = /\/api\/accounts\?scopeOwner=Timothy$/;
  const slow = Promise.withResolvers();
  await page.route(slowAccounts, async (route) => {
    await slow.promise;
    await route.continue();
  });
  try {
    await choose("Timothy");
    await feedback.getByText(/Loading Timothy/).waitFor();
    assert.equal(await page.locator("#view-dashboard").isVisible(), false);
    await assertCleared();
  } finally {
    slow.resolve();
    await page.unrouteAll({ behavior: "wait" });
  }
  await dashboardChart.waitFor();
  assert.equal(
    await dashboardAccount.getAttribute("data-selected-value"),
    ownCash.id,
  );
  await page
    .locator("#dashboardFundsResults")
    .getByText("$2,100.00", { exact: true })
    .first()
    .waitFor();

  await choose("Everyone");
  await dashboardChart.waitFor();
  assert.equal(
    await dashboardAccount.getAttribute("data-selected-value"),
    cash.id,
  );
  const householdIncome = page
    .locator('[data-widget="overview"] .pulse-summary dd')
    .first();
  await householdIncome.waitFor();
  const expectedHouseholdIncome = await householdIncome.textContent();

  const forecast = /\/api\/funds-setup\/check(?:\?|$)/;
  const held = Promise.withResolvers();
  const release = Promise.withResolvers();
  const delivered = Promise.withResolvers();
  await page.route(forecast, async (route) => {
    if (isScope(route.request(), "Timothy")) {
      const response = await route.fetch();
      held.resolve();
      await release.promise;
      await route.fulfill({ response });
      delivered.resolve();
    } else {
      await route.continue();
    }
  });
  try {
    await choose("Timothy");
    await held.promise;
    assert.equal(await page.locator("#view-dashboard").isVisible(), false);
    assert.equal(
      await dashboardAccount.getAttribute("data-selected-value"),
      ownCash.id,
    );
    assert.equal(
      await page
        .locator("#dashboardFundsResults .dashboard-funds-metrics")
        .count(),
      0,
    );
    await choose("Everyone");
    await dashboardChart.waitFor();
    assert.equal(
      await dashboardAccount.getAttribute("data-selected-value"),
      cash.id,
    );
    release.resolve();
    await delivered.promise;
    assert.equal(
      await dashboardAccount.getAttribute("data-selected-value"),
      cash.id,
    );
    await page
      .locator("#dashboardFundsResults")
      .getByText("$5,300.00", { exact: true })
      .first()
      .waitFor();
    await householdIncome.waitFor();
    assert.equal(await householdIncome.textContent(), expectedHouseholdIncome);
  } finally {
    release.resolve();
    await page.unrouteAll({ behavior: "wait" });
  }

  const failedAccounts = /\/api\/accounts\?scopeOwner=Partner$/;
  await page.route(failedAccounts, (route) =>
    route.fulfill({ status: 503, json: { error: "Synthetic owner failure" } }),
  );
  try {
    await choose("Partner");
    await feedback.getByText(/Synthetic owner failure/).waitFor();
    assert.equal(await page.locator("#view-dashboard").isVisible(), false);
    await assertCleared();
  } finally {
    await page.unrouteAll({ behavior: "wait" });
  }
  await page.getByRole("button", { name: "Retry owner view" }).click();
  await page
    .getByText("Complete Advanced setup to see your forecast.")
    .waitFor();
  await assertCleared();

  await page.locator("#dashboardFundsAdvanced").click();
  await fullResults
    .getByRole("heading", { name: "Complete the cash-flow setup" })
    .waitFor();
  await choose("Timothy");
  await fullResults.locator(".cash-outlook-chart svg").waitFor();
  assert.equal(
    await page
      .locator("#fcPurchaseAccount")
      .getAttribute("data-selected-value"),
    ownCash.id,
  );
  const dedicated = await fullResults
    .locator(".dashboard-funds-metrics")
    .textContent();
  await page.locator('nav [data-view="dashboard"]').click();
  await dashboardChart.waitFor();
  assert.equal(
    await page
      .locator("#dashboardFundsResults .dashboard-funds-metrics")
      .textContent(),
    dedicated,
  );

  await choose("Everyone");
  await dashboardChart.waitFor();
  assert.equal(
    await dashboardAccount.getAttribute("data-selected-value"),
    cash.id,
  );
  await page.locator("#dashboardFundsAdvanced").click();
  await fullResults.locator(".cash-outlook-chart svg").waitFor();
  const slowDedicated = /\/api\/accounts\?scopeOwner=Partner$/;
  const dedicatedGate = Promise.withResolvers();
  await page.route(slowDedicated, async (route) => {
    await dedicatedGate.promise;
    await route.continue();
  });
  try {
    await choose("Partner");
    await feedback.getByText(/Loading Partner/).waitFor();
    assert.equal(await fullResults.isVisible(), false);
    assert.equal(await page.locator("#fcAccount option").count(), 0);
    await assertCleared();
  } finally {
    dedicatedGate.resolve();
    await page.unrouteAll({ behavior: "wait" });
  }
  await fullResults
    .getByRole("heading", { name: "Complete the cash-flow setup" })
    .waitFor();
  await page.locator('nav [data-view="dashboard"]').click();
  await choose("Everyone");
  await dashboardChart.waitFor();
  console.log(
    "Verified masked owner transitions with slow, superseded, failed, cached and missing-setup responses.",
  );
}

try {
  const baseURL = await verificationServerURL(server);
  assert.ok(baseURL, "Isolated Pulse server started");
  browser = await chromium.launch({
    channel: process.env.PULSE_CHROME_CHANNEL || "chrome",
  });
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1440, height: 1040 },
    timezoneId: "America/Toronto",
    serviceWorkers: "block",
  });
  const request = context.request;
  assert.equal((await request.get("/api/dashboard/home")).status(), 401);
  const { user } = await json(request, "POST", "/api/profiles", {
    name: "Timothy",
  });
  await json(request, "POST", "/api/profiles/select", { userId: user.id });
  await json(request, "PUT", "/api/preferences", { defaultView: "everyone" });
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  const uncaught = [];
  page.on("pageerror", (error) => uncaught.push(error.message));

  await page.goto("/dashboard");
  await page.getByText("No financial data yet").waitFor();
  await page
    .getByText("Complete Advanced setup to see your forecast.")
    .waitFor();
  await page.getByRole("button", { name: "Load sample data" }).click();
  await page
    .getByText("Investment account balances", { exact: false })
    .waitFor();
  await page
    .locator("[data-widget=investments] .pulse-headline")
    .getByText("$12,400.00", { exact: true })
    .waitFor();
  assert.equal(await page.getByText("No financial data yet").count(), 0);

  const historyUrl = "/api/dashboard?range=month&date=2026-10-07";
  const baseline = await json(request, "GET", historyUrl);
  assert.deepEqual(
    [baseline.income, baseline.spending, baseline.net, baseline.savingsRate],
    [5800, 2665.59, 3134.41, 54],
  );
  assert.equal(
    baseline.spendingGroups.find((group) => group.label === "Food & drink")
      .total,
    359.51,
  );
  const accounts = await json(request, "GET", "/api/accounts-overview?days=30");
  assert.equal(baseline.netWorthSummary.value, accounts.netWorth);
  const march = await json(
    request,
    "GET",
    "/api/dashboard?range=month&date=2026-03-31",
  );
  assert.equal(march.prevAnchor, "2026-02-01");
  assert.equal(march.nextAnchor, "2026-04-01");
  assert.equal(
    (
      await request.get(
        "/api/dashboard?range=custom&from=2026-02-31&to=2026-03-08",
      )
    ).status(),
    400,
  );
  const priorPayloads = await Promise.all(
    [
      "/api/transactions",
      `/api/bills-agenda?days=30&date=${today}`,
      "/api/buckets",
      "/api/holdings",
      "/api/loans",
    ].map(async (path) => (await (await request.get(path)).body()).length),
  );
  const homeBytes = (await (await request.get("/api/dashboard/home")).body())
    .length;
  console.log(
    `Household widget payload: ${priorPayloads.reduce((total, size) => total + size, 0)} bytes across 5 requests → ${homeBytes} bytes in 1 request`,
  );

  await page.locator(".pulse-chart svg").first().waitFor();
  await page.screenshot({
    path: join(output, "after-desktop.png"),
    fullPage: true,
  });

  const currentMonth = today.slice(0, 7);
  const pastMonth = currentMonth === "2026-10" ? "2026-09" : "2026-10";
  await json(request, "POST", "/api/budget-workspace/allocate", {
    month: currentMonth,
    apply: "month",
    targetType: "category",
    category: "Groceries",
    budgetType: "expense",
    group: "Flexible",
    amount: 1700,
  });
  const current = await json(
    request,
    "GET",
    `/api/dashboard?range=month&date=${today}`,
  );
  const past = await json(
    request,
    "GET",
    `/api/dashboard?range=month&date=${pastMonth}-01`,
  );
  const pastBudget = past.budgets.reduce(
    (sum, row) => sum + Math.max(0, row.monthlyLimit),
    0,
  );
  assert.equal(
    past.monthlyOutlook.budgetTarget,
    current.monthlyOutlook.budgetTarget,
  );
  assert.equal(past.monthlyOutlook.budgetTarget, pastBudget);
  assert.equal(past.budgetMonth, today.slice(0, 7));
  const selectedBudget = await json(
    request,
    "GET",
    `/api/dashboard?budgetMonth=${pastMonth}&worthPeriod=6m`,
  );
  assert.equal(selectedBudget.budgetMonth, pastMonth);
  assert.equal(selectedBudget.netWorthSummary.period, "6m");
  assert.equal(
    selectedBudget.netWorthSummary.value,
    current.netWorthSummary.value,
  );

  const { items } = await json(request, "GET", "/api/accounts");
  const cash = items.find(({ type }) => type === "checking");
  const visa = items.find(({ type }) => type === "credit");
  await json(request, "PUT", `/api/accounts/${cash.id}`, {
    balance: 5300,
    balanceAsOf: today,
  });
  await json(request, "PUT", `/api/accounts/${visa.id}`, {
    balanceAsOf: today,
    statementCloseDate: offsetDay(today, 12),
    statementIssueDate: offsetDay(today, 12),
    paymentDueDate: offsetDay(today, 33),
    statementBalance: 0,
  });
  const { items: loans } = await json(request, "GET", "/api/loans");
  await json(request, "PUT", `/api/loans/${loans[0].id}`, {
    balance: loans[0].balance - 50,
    balanceAsOf: offsetDay(today, -5),
  });
  const { item: otherCard } = await json(request, "POST", "/api/accounts", {
    name: "Second credit card",
    type: "credit",
    person: "Timothy",
    balance: 0,
    payFromAccountId: cash.id,
    balanceAsOf: today,
    statementCloseDate: offsetDay(today, 15),
    statementIssueDate: offsetDay(today, 15),
    paymentDueDate: offsetDay(today, 36),
    statementBalance: 0,
  });
  await json(request, "PUT", "/api/funds-setup", {
    accountId: cash.id,
    days: 60,
    incomeSource: "none",
    buffer: 300,
  });
  const { item: ownCash } = await json(request, "POST", "/api/accounts", {
    name: "Owner-only Chequing",
    type: "checking",
    person: "Timothy",
    balance: 2100,
    balanceAsOf: today,
  });
  await json(request, "PUT", "/api/funds-setup?scopeOwner=Timothy", {
    accountId: ownCash.id,
    days: 60,
    incomeSource: "none",
    buffer: 150,
  });
  if (today.slice(-2) !== "31") {
    const future = offsetDay(today, 1);
    if (
      future.slice(0, 7) === today.slice(0, 7) &&
      !future.startsWith("2026-10")
    ) {
      await json(request, "POST", "/api/transactions", {
        date: future,
        merchant: "Future synthetic pay",
        amount: 1000,
        category: "Paychecks",
        account: cash.name,
        person: "Timothy",
      });
      const { monthlyOutlook } = await json(
        request,
        "GET",
        `/api/dashboard?range=day&date=${today}`,
      );
      assert.equal(
        monthlyOutlook.actualIncome,
        0,
        "Future-dated income must stay outside recorded month-to-date",
      );
    }
  }

  const dates = page.getByRole("button", { name: "Reporting period" });
  await page.reload();
  await page
    .locator("#dashboardFundsResults .cash-outlook-chart svg")
    .waitFor();
  assert.equal(await page.locator("#dashboardFundsDays").inputValue(), "60");
  for (const days of ["30", "180", "60"]) {
    const [response] = await Promise.all([
      page.waitForResponse(
        (result) =>
          result.url().includes("/api/funds-setup/check") &&
          result.request().postDataJSON()?.days === Number(days),
      ),
      page.locator("#dashboardFundsDays").selectOption(days),
    ]);
    assert.equal((await response.json()).end, offsetDay(today, Number(days)));
  }
  await page
    .locator("#dashboardFundsResults[aria-busy]")
    .waitFor({ state: "hidden" });
  const beforeDates = await page
    .locator("#dashboardFundsResults .cash-forecast-range")
    .textContent();
  let forecastPosts = 0;
  page.on("request", (item) => {
    if (
      item.method() === "POST" &&
      item.url().includes("/api/funds-setup/check")
    )
      forecastPosts++;
  });
  const selectOctober = async () => {
    await dates.focus();
    await page.keyboard.press("Enter");
    await page.getByLabel("Period", { exact: true }).selectOption("custom");
    await page.getByLabel("From", { exact: true }).fill("2026-10-01");
    await page.getByLabel("To", { exact: true }).fill("2026-10-31");
    await page.getByRole("button", { name: "Apply dates" }).click();
  };
  await selectOctober();
  await page.getByText("$5,800.00", { exact: true }).first().waitFor();
  await page.getByText("$2,665.59", { exact: true }).first().waitFor();
  assert.equal(
    forecastPosts,
    0,
    "Historical selection never requests a new forecast",
  );
  assert.equal(
    await page
      .locator("#dashboardFundsResults .cash-forecast-range")
      .textContent(),
    beforeDates,
  );
  await dates.click();
  await page.getByRole("button", { name: "Previous period" }).click();
  await page.getByRole("button", { name: "Next period" }).click();
  await page.keyboard.press("Escape");
  await page.getByText("$5,800.00", { exact: true }).first().waitFor();

  await chooseOwner(page, "Timothy");
  await page.waitForFunction(
    () =>
      document.querySelector("#appView")?.getAttribute("aria-busy") === "false",
  );
  const scoped = await json(request, "GET", `${historyUrl}&scopeOwner=Timothy`);
  assert.notEqual(scoped.income, baseline.income);
  await selectOctober();
  await page
    .getByText(
      new Intl.NumberFormat("en-CA", {
        style: "currency",
        currency: "CAD",
      }).format(scoped.income),
      { exact: true },
    )
    .first()
    .waitFor();
  await chooseOwner(page, "Everyone");
  await page.waitForFunction(
    () =>
      document.querySelector("#appView")?.getAttribute("aria-busy") === "false",
  );
  await selectOctober();
  await page.getByText("$5,800.00", { exact: true }).first().waitFor();
  await page
    .locator("#dashboardFundsResults .cash-outlook-chart svg")
    .waitFor();

  await checkOwnerTransitions(page, cash, ownCash);

  const funds = page.locator(".dashboard-funds");
  const forecastDate = offsetDay(today, 1);
  await funds.locator("#dashboardFundsDays").selectOption("90");
  await funds.locator("#quickAmount").fill("125.25");
  await funds.locator("#dashboardFundsDate").fill(forecastDate);
  await chooseSelect(page, funds.locator("#dashboardFundsAccount"), cash.id);
  await funds.getByRole("button", { name: "+ Add purchase" }).click();
  await funds.locator("#quickAmount").fill("250");
  await funds.locator("#dashboardFundsDate").fill(forecastDate);
  await chooseSelect(page, funds.locator("#dashboardFundsAccount"), visa.id);
  await funds.getByRole("button", { name: "+ Add purchase" }).click();
  await funds.locator("#quickAmount").fill("425.50");
  await funds.locator("#dashboardFundsDate").fill(forecastDate);
  await chooseSelect(
    page,
    funds.locator("#dashboardFundsAccount"),
    otherCard.id,
  );
  await funds.getByRole("button", { name: "+ Add purchase" }).click();
  await funds
    .locator("#dashboardFundsResults.is-stale")
    .waitFor({ state: "hidden" });
  await funds.locator(".cash-outlook-chart svg").waitFor();
  const chart = funds.getByRole("slider");
  await chart.focus();
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowRight");
  assert.match(await chart.getAttribute("aria-valuetext"), /After purchases/i);
  await page.keyboard.press("Home");
  await page.keyboard.press("PageDown");
  assert.match(
    await chart.getAttribute("aria-valuetext"),
    /Joint Chequing.*125\.25/,
  );
  assert.equal(
    await funds
      .locator(".cash-outlook-chart svg text")
      .filter({ hasText: /\$125\.25/ })
      .count(),
    0,
  );
  const refresh = funds.getByRole("button", { name: "Refresh forecast" });
  assert.equal(await refresh.locator('svg[aria-hidden="true"]').count(), 1);
  await funds
    .getByRole("button", { name: /Edit purchase/ })
    .first()
    .click();
  const purchaseEditor = funds.locator(
    ".cash-purchase-list .pulse-purchase-form",
  );
  await purchaseEditor.locator('input[inputmode="decimal"]').fill("135.25");
  await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes("/api/funds-setup/check") && response.ok(),
    ),
    purchaseEditor.getByRole("button", { name: "Save", exact: true }).click(),
  ]);
  await funds
    .locator("#dashboardFundsResults[aria-busy]")
    .waitFor({ state: "hidden" });
  await funds.locator(".cash-outlook-chart svg").waitFor();
  const displayed = await funds
    .locator(".dashboard-funds-metrics")
    .textContent();
  const dashboardForecast = await json(
    request,
    "POST",
    "/api/funds-setup/check",
    {
      date: today,
      purchaseDate: today,
      forecastFromToday: true,
      days: 90,
      amount: 0,
      purchases: [
        { amount: 135.25, date: forecastDate, purchaseAccountId: cash.id },
        { amount: 250, date: forecastDate, purchaseAccountId: visa.id },
        { amount: 425.5, date: forecastDate, purchaseAccountId: otherCard.id },
      ],
    },
  );
  assert.equal(dashboardForecast.purchaseImpacts.length, 3);
  assert.ok(
    dashboardForecast.purchaseImpacts.some(
      (purchase) => purchase.date !== forecastDate,
    ),
  );
  await funds.locator("#dashboardFundsAdvanced").click();
  const full = page.locator("#fcQuickResults");
  await full.locator(".cash-outlook-chart svg").waitFor();
  assert.equal(
    await full.locator(".dashboard-funds-metrics").textContent(),
    displayed,
  );
  assert.equal(await page.locator("#fcForecastDays").inputValue(), "90");
  const fullRefresh = page
    .locator("#view-funds")
    .getByRole("button", { name: "Refresh forecast" });
  assert.equal(await fullRefresh.locator('svg[aria-hidden="true"]').count(), 1);
  await fullRefresh.focus();
  await Promise.all([
    page.waitForResponse(
      (response) =>
        response.ok() && response.url().includes("/api/funds-setup/check"),
    ),
    page.keyboard.press("Enter"),
  ]);

  const awaitProjection = () =>
    page.waitForResponse(
      (response) =>
        response.url().includes("/api/funds-setup/check") &&
        response.ok() &&
        response.request().postDataJSON()?.purchases?.length === 3,
    );
  const [anchorResponse] = await Promise.all([
    awaitProjection(),
    page.evaluate(
      ({ id, cutoff }) =>
        window.api(`/api/accounts/${id}`, {
          method: "PUT",
          body: JSON.stringify({ balance: 5300, balanceAsOf: cutoff }),
        }),
      { id: cash.id, cutoff: offsetDay(today, -1) },
    ),
  ]);
  const anchored = await anchorResponse.json();
  await page
    .locator("#fcQuickResults[aria-busy=true]")
    .waitFor({ state: "hidden" });
  const captured = Promise.withResolvers();
  const release = Promise.withResolvers();
  await page.route(
    "**/api/funds-setup/check",
    async (route) => {
      try {
        const previous = await route.fetch();
        captured.resolve();
        await release.promise;
        await route.fulfill({ response: previous });
      } catch (error) {
        captured.reject(error);
      }
    },
    { times: 1 },
  );
  await fullRefresh.press("Enter");
  await captured.promise;
  const [updatedResponse, expenseRecord] = await Promise.all([
    page.waitForResponse(
      async (response) =>
        response.url().includes("/api/funds-setup/check") &&
        response.ok() &&
        (await response.json()).startingBalance ===
          anchored.startingBalance - 200,
    ),
    page
      .evaluate(
        async ({ date, account }) => {
          const saved = await window.api("/api/transactions", {
            method: "POST",
            body: JSON.stringify({
              date,
              account,
              amount: -200,
              merchant: "Synthetic unexpected chequing expense",
              category: "Groceries",
            }),
          });
          await new Promise((resolve) => setTimeout(resolve, 0));
          return saved;
        },
        { date: today, account: cash.name },
      )
      .finally(() => release.resolve()),
  ]);
  const updated = await updatedResponse.json();
  assert.equal(updated.startingBalance, anchored.startingBalance - 200);
  assert.equal(updated.minimum, anchored.minimum - 200);
  assert.equal(updated.endBalance, anchored.endBalance - 200);
  assert.deepEqual(updated.purchaseImpacts, anchored.purchaseImpacts);
  const [compactUpdate] = await Promise.all([
    awaitProjection(),
    page.locator('nav [data-view="dashboard"]').click(),
  ]);
  assert.equal((await compactUpdate.json()).endBalance, updated.endBalance);
  const [restoredResponse] = await Promise.all([
    awaitProjection(),
    page.evaluate(
      (id) => window.api(`/api/transactions/${id}`, { method: "DELETE" }),
      expenseRecord.transaction.id,
    ),
  ]);
  assert.equal((await restoredResponse.json()).endBalance, anchored.endBalance);
  console.log(
    "Verified a live transaction write during an in-flight forecast, shared scenario preservation and compact/full parity.",
  );

  await page.locator('nav [data-view="dashboard"]').click();
  await funds
    .getByRole("button", { name: /Remove purchase/ })
    .first()
    .click();
  await customizeDashboard(page);
  const layout = page.getByRole("dialog", { name: "Customize dashboard" });
  await layout.waitFor();
  await layout
    .getByRole("button", { name: "Move Action Centre up" })
    .press("Enter");
  const dragHandle = layout.getByRole("button", {
    name: "Drag Action Centre",
  });
  await dragHandle.press("ArrowDown");
  await layout.getByLabel("Upcoming bills detail").selectOption("compact");
  await layout.getByLabel("Investments width").selectOption("wide");
  for (const name of [
    "Follow the money",
    "Largest expenses",
    "By person & account",
    "Getting started",
    "Spending pace and outlook",
  ]) {
    await layout.getByRole("checkbox", { name, exact: true }).check();
  }
  await layout.getByRole("button", { name: "Save layout" }).click();
  await layout.waitFor({ state: "hidden" });
  for (const id of [
    "overview",
    "networth",
    "funds",
    "budgets",
    "attention",
    "bills",
    "activity",
    "outlook",
    "trend",
    "spending",
    "investments",
    "savings",
    "largest",
    "breakdown",
    "flow",
    "recap",
  ]) {
    assert.ok(
      await page.locator(`[data-widget="${id}"]`).isVisible(),
      `visible ${id}`,
    );
  }
  const preferences = await json(request, "GET", "/api/preferences");
  const dashboard = preferences.dashboardScopes[""];
  assert.ok(
    dashboard,
    "The visible Everyone layout is saved for its owner view",
  );
  assert.deepEqual(
    await page
      .locator("#dashboard-root [data-widget]:not([hidden])")
      .evaluateAll((nodes) => nodes.map((node) => node.dataset.widget)),
    dashboard.order.filter((id) => !dashboard.hidden.includes(id)),
  );
  assert.equal(dashboard.views.bills, "compact");
  assert.equal(dashboard.sizes.investments, "wide");
  await page.locator('[data-widget="networth"] .pulse-chart svg').waitFor();
  await page.getByText("Recorded net worth by date", { exact: true }).click();
  await page.locator('[data-widget="networth"] table').waitFor();
  await page.getByText("Recorded net worth by date", { exact: true }).click();
  await page.getByRole("button", { name: /Spend from Emergency fund/ }).click();
  const goalPurchase = page.getByRole("dialog", {
    name: "Record a purchase from this goal",
  });
  await goalPurchase.getByText(/Emergency fund/).waitFor();
  assert.equal(new URL(page.url()).pathname, "/savings");
  await goalPurchase
    .getByRole("button", { name: "Cancel", exact: true })
    .click();
  await goalPurchase.waitFor({ state: "hidden" });
  await page.locator('nav [data-view="dashboard"]').click();
  await selectOctober();
  await page.locator('[data-widget="flow"] .pulse-chart svg').waitFor();
  await page.locator('[data-widget="spending"] .pulse-chart svg').waitFor();
  await page.screenshot({
    path: join(output, "after-cash-outlook.png"),
    fullPage: true,
  });
  const axe = await new AxeBuilder({ page })
    .include("#view-dashboard")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  assert.deepEqual(
    axe.violations.map(({ id, nodes }) => ({
      id,
      nodes: nodes.map((node) => node.target),
    })),
    [],
  );

  for (const width of [1440, 1024, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ["light", "dark"]) {
      await page.evaluate((value) => {
        document.documentElement.dataset.theme = value;
      }, theme);
      const overflow = await page
        .locator("#dashboard-root")
        .evaluate((node) => node.scrollWidth - node.clientWidth);
      assert.ok(
        overflow <= 1,
        `${width}px ${theme} dashboard overflows by ${overflow}px`,
      );
    }
  }
  await page.evaluate(() => {
    document.documentElement.dataset.theme = "light";
  });
  await page.screenshot({
    path: join(output, "after-mobile.png"),
    fullPage: true,
  });

  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({ path: join(output, "after-mobile-top.png") });
  const mobileAxe = await new AxeBuilder({ page })
    .include("#view-dashboard")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  assert.deepEqual(
    mobileAxe.violations.map(({ id, nodes }) => ({
      id,
      nodes: nodes.map((node) => node.target),
    })),
    [],
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page
    .locator('[data-widget="spending"]')
    .getByRole("button", { name: /Food & drink/ })
    .click();
  await page.locator("#view-transactions").waitFor();
  await page.locator('nav [data-view="dashboard"]').click();
  await funds.getByRole("button", { name: "Reset all", exact: true }).click();
  await funds
    .getByRole("button", { name: /Remove purchase/ })
    .first()
    .waitFor({ state: "hidden" });
  const mobile = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    timezoneId: "America/Los_Angeles",
    isMobile: true,
    hasTouch: true,
    serviceWorkers: "block",
    storageState: await context.storageState(),
  });
  const touch = await mobile.newPage();
  touch.setDefaultTimeout(12_000);
  await touch.goto("/dashboard");
  await touch.getByRole("button", { name: "Reporting period" }).tap();
  await touch.getByRole("dialog").waitFor();
  await touch.getByLabel("Period", { exact: true }).selectOption("last-30");
  await customizeDashboard(touch);
  await touch.getByRole("dialog", { name: "Customize dashboard" }).waitFor();
  await touch.getByRole("button", { name: "Cancel", exact: true }).tap();
  const jump = touch
    .locator("#dashboardReportingAction")
    .getByRole("link", { name: "Cash Outlook", exact: true });
  await jump.tap();
  const forecastTop = await touch
    .locator("#dashboard-cash-outlook")
    .boundingBox();
  assert.ok(forecastTop.y >= 0 && forecastTop.y <= 150);
  await mobile.close();

  for (const [width, height] of [
    [1024, 40],
    [768, 40],
    [390, 44],
  ]) {
    await page.setViewportSize({ width, height: 900 });
    for (const control of [
      dates,
      page.getByRole("button", { name: "Dashboard actions", exact: true }),
      funds.locator("#dashboardFundsDays"),
    ]) {
      assert.equal(Math.round((await control.boundingBox()).height), height);
    }
  }
  assert.equal(
    await page
      .getByRole("button", { name: "Log an expense", exact: true })
      .count(),
    1,
  );
  await page
    .getByRole("button", { name: "Log an expense", exact: true })
    .click();
  const expense = page.getByRole("dialog");
  await expense.waitFor();
  await page.keyboard.press("Escape");
  await expense.waitFor({ state: "hidden" });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Calendar", exact: true }).click();
  await page.locator("#view-calendar").waitFor();
  for (const name of [
    "accounts",
    "transactions",
    "reports",
    "budgets",
    "investments",
    "bills",
    "goals",
    "settings",
  ]) {
    await page.locator(`nav [data-view="${name}"]`).click();
    await page.locator(`#view-${name}`).waitFor();
  }

  let failReporting = true;
  await page.route(/\/api\/dashboard\?/, async (route) => {
    if (failReporting) {
      await new Promise((resolve) => setTimeout(resolve, 650));
      await route.fulfill({
        status: 503,
        json: { error: "Synthetic test failure" },
      });
    } else await route.continue();
  });
  await page.goto("/dashboard");
  await page.getByText("Loading dashboard figures…").waitFor();
  await page.getByText(/Synthetic test failure/).waitFor();
  failReporting = false;
  await page.getByRole("button", { name: "Retry figures" }).click();
  await page.getByRole("heading", { name: "Net worth", exact: true }).waitFor();
  const beforeSidebar = (await json(request, "GET", "/api/preferences")).layout;
  const toggle = page.locator("#toggleSidebar");
  if ((await toggle.getAttribute("aria-expanded")) === "false")
    await toggle.press("Enter");
  const openSidebar = page.getByRole("button", {
    name: "Customize sidebar",
    exact: true,
  });
  await openSidebar.press("Enter");
  const sidebar = page.getByRole("dialog", { name: "Customize sidebar" });
  await sidebar
    .getByRole("button", { name: "Move Bills up", exact: true })
    .press("Enter");
  await sidebar
    .getByRole("button", { name: "Save layout", exact: true })
    .press("Enter");
  await sidebar.waitFor({ state: "hidden" });
  const afterSidebar = (await json(request, "GET", "/api/preferences")).layout;
  assert.equal(
    afterSidebar.sidebar.order.indexOf("bills"),
    beforeSidebar.sidebar.order.indexOf("bills") - 1,
  );
  assert.deepEqual(afterSidebar.dashboard, beforeSidebar.dashboard);
  await page.reload();
  await page.getByRole("heading", { name: "Net worth", exact: true }).waitFor();
  const renderedSidebar = await page
    .locator("#shellNavLinks a[data-view]:not([hidden])")
    .evaluateAll((anchors) => anchors.map((anchor) => anchor.dataset.view));
  assert.deepEqual(
    renderedSidebar,
    afterSidebar.sidebar.order.filter(
      (id) => !afterSidebar.sidebar.hidden.includes(id),
    ),
  );
  assert.deepEqual(uncaught, []);
  console.log(
    "Browser verified Dashboard workflows, forecast parity, legacy navigation, loading/error recovery and Dashboard axe checks.",
  );
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    server.kill("SIGTERM");
    await once(server, "exit");
  }
  removeVerificationDirectory(fixture);
}
