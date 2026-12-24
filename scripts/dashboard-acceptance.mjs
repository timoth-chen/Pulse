import assert from "node:assert/strict";
import { once } from "node:events";
import { copyFile, mkdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { chromium, firefox, webkit } from "playwright";
import {
  chooseSelect,
  seedAcceptance,
} from "./dashboard-acceptance-fixtures.mjs";
import { customizeFixture } from "./dashboard-customization.mjs";
import {
  capturePhaseMatrix,
  exercisePhaseWorkflows,
  goPhaseView,
  phaseViewSmoke,
} from "./phase23-acceptance.mjs";
import {
  createVerificationDirectory,
  removeVerificationDirectory,
  startVerificationServer,
  verificationServerURL,
} from "./verification-browser.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = resolve(
  root,
  process.env.PULSE_ACCEPTANCE_OUTPUT || "outputs/dashboard-final-acceptance",
);
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
const widths = [1920, 1440, 1280, 1024, 768, 430, 390];
const themes = ["light", "dark"];
const metrics = [];
const accessibility = [];
const crossBrowser = [];
const phaseMeasurements = [];
const customLayouts = [];
const extended = process.env.PULSE_REVIEW_PHASE23 === "1";
const states = join(output, "screenshots/states");
const cardCaptureStyle = "body > header { visibility: hidden !important; }";
const evidence = join(output, "evidence");
const video = join(output, "video");
for (const folder of [states, evidence, video])
  await mkdir(folder, { recursive: true });

function reflow(page) {
  return page.waitForFunction(
    () =>
      document.documentElement.scrollWidth <=
      document.documentElement.clientWidth + 1,
  );
}

async function send(request, method, path, data) {
  const response = await request.fetch(path, { method, data });
  assert.ok(
    response.ok(),
    `${method} ${path} ${response.status()} ${await response.text()}`,
  );
  return response.json();
}

async function openDashboard(browser, baseURL, userId, options) {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1440, height: 960 },
    timezoneId: "America/Toronto",
    serviceWorkers: "block",
    ...options,
  });
  await send(context.request, "POST", "/api/profiles/select", { userId });
  const page = await context.newPage();
  page.setDefaultTimeout(8_000);
  const assets = new Set();
  page.on("response", (response) => {
    const { pathname } = new URL(response.url());
    if (response.ok() && pathname.startsWith("/dashboard-assets/"))
      assets.add(pathname);
  });
  await page.goto("/dashboard");
  await ready(page);
  return { context, page, assets };
}

async function ready(page) {
  await page
    .locator("#dashboardFundsResults .cash-outlook-chart svg")
    .waitFor();
  await page.locator('[data-widget="spending"] .pulse-chart svg').waitFor();
  await page.evaluate(() => document.fonts.ready.then(() => true));
}

async function selectOwner(page, name) {
  const direct = page.getByRole("button", {
    name: `View ${name}`,
    exact: true,
  });
  if (await direct.isVisible()) {
    await direct.press("Enter");
  } else {
    await page.locator("#activeProfile").press("Enter");
    await page
      .getByRole("menuitemradio", { name: `View ${name}`, exact: true })
      .press("Enter");
  }
  await page.locator("#view-dashboard").waitFor();
  await page.locator('[data-widget="attention"]').waitFor();
}

async function addPurchases(page, date, stress) {
  const purchases = [
    [stress ? "1234567.89" : "125.25", "cash"],
    ["250", "visa"],
    ["425.50", "mastercard"],
  ];
  for (const [index, [amount, account]] of purchases.entries()) {
    const input = page.locator("#quickAmount");
    await input.fill(amount);
    await page.locator("#dashboardFundsDate").fill(date);
    await chooseSelect(page, page.locator("#dashboardFundsAccount"), account);
    const [projection] = await Promise.all([
      page.waitForResponse(
        (response) =>
          response.ok() &&
          response.url().includes("/api/funds-setup/check") &&
          response.request().postDataJSON()?.purchases?.length === index + 1,
      ),
      page.getByRole("button", { name: "+ Add purchase", exact: true }).click(),
    ]);
    assert.equal((await projection.json()).purchaseImpacts.length, index + 1);
  }
  assert.equal(
    await page.locator(".dashboard-funds .cash-purchase-item").count(),
    3,
  );
  await page
    .locator("#dashboardFundsResults[aria-busy]")
    .waitFor({ state: "hidden" });
  const metrics = page.locator(
    "#dashboardFundsResults .dashboard-funds-metrics",
  );
  await metrics
    .getByText("Before purchases", { exact: true })
    .first()
    .waitFor();
  await metrics.getByText("After purchases", { exact: true }).first().waitFor();
  await metrics.getByText("Difference", { exact: true }).first().waitFor();
}

async function geometry(page) {
  return page.evaluate(() => {
    const root = document.documentElement;
    const inside = (rect, bound) =>
      rect.left >= bound.left - 1 && rect.right <= bound.right + 1;
    const amountIssues = [];
    const amounts = document.querySelectorAll(
      "#dashboard-root .pulse-money, #dashboard-root .dashboard-funds-metrics strong, #dashboard-root .forecast-money",
    );
    for (const amount of amounts) {
      const box = amount
        .closest(".pulse-panel, .cash-forecast-surface")
        ?.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(amount);
      const fragments = [...range.getClientRects()].filter(
        (rect) => rect.width > 0,
      );
      if (!fragments.length || !box) continue;
      if (
        new Set(fragments.map(({ top }) => Math.round(top))).size !== 1 ||
        fragments.some((rect) => !inside(rect, box))
      )
        amountIssues.push(amount.textContent);
    }
    const rows = [];
    for (const item of document.querySelectorAll(
      "#dashboard-root [data-widget]:not([hidden])",
    )) {
      const rect = item.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      let row = rows.find(({ top }) => Math.abs(top - rect.top) < 1);
      if (!row) {
        row = { top: rect.top, cards: [] };
        rows.push(row);
      }
      row.cards.push({
        id: item.dataset.widget,
        height: rect.height,
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
      });
    }
    const profile = document.querySelector(".pulse-profile-control");
    const profileRect = profile.getBoundingClientRect();
    const actionRects = [
      ...document.querySelectorAll("#dashboardHeaderActions button"),
    ]
      .map((button) => button.getBoundingClientRect())
      .filter(({ width }) => width > 0);
    const overlappingRows = [
      ...document.querySelectorAll("#dashboard-root .pulse-financial-row"),
    ]
      .filter((row) => {
        const label = row.querySelector(".pulse-financial-labels");
        const value = row.querySelector(".pulse-financial-value");
        if (!label || !value || !row.getBoundingClientRect().width)
          return false;
        const a = label.getBoundingClientRect();
        const b = value.getBoundingClientRect();
        return (
          Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
        );
      })
      .map((row) => row.textContent);
    const formIssues = [
      ...document.querySelectorAll("#dashboard-root .pulse-purchase-form"),
    ]
      .filter((form) => form.getBoundingClientRect().width)
      .flatMap((form) => {
        const select = form.querySelector(".pulse-field-select");
        const option = form.querySelector(".pulse-field-select-value");
        const amount = form.querySelector(".pulse-currency-input input");
        const prefix = form.querySelector(".pulse-currency-input > span");
        const issues = [];
        if (select && option) {
          const boundary = select.getBoundingClientRect();
          const text = option.getBoundingClientRect();
          if (
            !inside(text, boundary) ||
            text.top < boundary.top ||
            text.bottom > boundary.bottom
          )
            issues.push("Account text extends outside the control");
        }
        if (
          amount &&
          prefix &&
          prefix.getBoundingClientRect().right >
            amount.getBoundingClientRect().left
        )
          issues.push("Currency prefix overlaps the numeric input");
        return issues;
      });
    return {
      overflow: root.scrollWidth - root.clientWidth,
      height: root.scrollHeight,
      amountIssues,
      formIssues,
      overlappingRows,
      rows: rows.map(({ cards }) => cards),
      profile:
        profile.querySelector(".pulse-profile-trigger").getBoundingClientRect()
          .width > 0
          ? "menu"
          : "direct",
      profileRightmost: actionRects.every(
        (rect) => rect.right <= profileRect.left + 1,
      ),
    };
  });
}

function verifyGeometry(result, label) {
  assert.ok(result.overflow <= 1, `${label} page overflow ${result.overflow}`);
  assert.deepEqual(
    result.amountIssues,
    [],
    `${label} split or clipped amounts`,
  );
  assert.deepEqual(
    result.overlappingRows,
    [],
    `${label} overlapping financial rows`,
  );
  assert.deepEqual(result.formIssues, [], `${label} financial form overlap`);
  assert.equal(result.profileRightmost, true, `${label} profile at right`);
  const cards = result.rows.flat();
  for (const [index, card] of cards.entries()) {
    assert.ok(
      cards
        .slice(index + 1)
        .every(
          (other) =>
            Math.min(card.right, other.right) -
              Math.max(card.left, other.left) <=
              1 ||
            Math.min(card.bottom, other.bottom) -
              Math.max(card.top, other.top) <=
              1,
        ),
      `${label} overlapping widget ${card.id}`,
    );
  }
}

async function captureMatrix(page, fixture) {
  const directory = join(output, "screenshots", fixture);
  await mkdir(directory, { recursive: true });
  for (const width of widths) {
    await page.setViewportSize({ width, height: 960 });
    for (const theme of themes) {
      await page.evaluate((theme) => {
        document.documentElement.dataset.theme = theme;
        window.scrollTo(0, 0);
        return new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
      }, theme);
      await page.screenshot({
        path: join(directory, `${width}-${theme}.png`),
        fullPage: true,
        animations: "disabled",
      });
      const result = await geometry(page);
      verifyGeometry(result, `${fixture} ${width}px ${theme}`);
      assert.equal(result.profile, width >= 768 ? "direct" : "menu");
      metrics.push({ fixture, width, theme, ...result });
      if ([1440, 390].includes(width)) {
        const { violations, incomplete } = await new AxeBuilder({ page })
          .include("#view-dashboard")
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        accessibility.push({
          fixture,
          width,
          theme,
          violations: violations.map(({ id }) => id),
          manual: incomplete.map(({ id, nodes }) => ({
            id,
            targets: nodes.map(({ target }) => target),
          })),
        });
        assert.deepEqual(
          violations.map(({ id, nodes }) => ({
            id,
            nodes: nodes.map(({ target }) => target),
          })),
          [],
        );
      }
    }
  }
}

async function reviewActions(page, baseURL, fixture) {
  const request = page.request;
  const card = page.locator('[data-widget="attention"]');
  const budget = page.locator('[data-widget="budgets"]');
  const getReport = () => send(request, "GET", "/api/dashboard");
  const baseline = await getReport();
  const month = today.slice(0, 7);
  // The fixture uses relative due dates, which can fall into the next month.
  const scheduledCents =
    (fixture.day(5).startsWith(month) ? 14278 : 0) +
    (fixture.day(9).startsWith(month) ? 8500 : 0);
  const planned = (267000 + scheduledCents) / 100;
  assert.deepEqual(baseline.budgetSummary.overall, {
    planned,
    available: planned,
    actual: 2542,
    remaining: (12800 + scheduledCents) / 100,
  });
  assert.equal(baseline.budgetSummary.unallocatedSpending, 44);
  assert.equal(baseline.budgetSummary.configuredAllocation, 2670);
  assert.equal(
    baseline.budgetSummary.scheduledBillAllocation,
    scheduledCents / 100,
  );
  assert.deepEqual(
    baseline.budgetSummary.other.map(({ kind, actual, planned }) => [
      kind,
      actual,
      planned,
    ]),
    [
      ["Flexible", 767, (72000 + scheduledCents) / 100],
      ["Non-monthly", 125, 250],
    ],
  );
  const forecastBody = {
    forecastFromToday: true,
    date: today,
    days: 60,
    purchases: [
      ["cash", 125.25],
      ["visa", 250],
      ["mastercard", 425.5],
    ].map(([purchaseAccountId, amount]) => ({
      purchaseAccountId,
      amount,
      date: fixture.day(1),
    })),
  };
  const forecast = await send(
    request,
    "POST",
    "/api/funds-setup/check",
    forecastBody,
  );
  assert.equal(forecast.estimatedIncome, 2850);
  assert.equal(forecast.purchaseImpacts.length, 3);
  assert.ok(
    forecast.events.some(
      ({ label, date }) => /pay/i.test(label) && date > today,
    ),
  );
  await page.setViewportSize({ width: 1440, height: 960 });
  await budget
    .locator("summary")
    .filter({ hasText: /Spending by category/ })
    .press("Enter");
  await writeFile(
    join(evidence, "budget-accessible-tree.yml"),
    await budget.ariaSnapshot(),
  );
  await budget.screenshot({
    path: join(states, "budget-expanded.png"),
    style: cardCaptureStyle,
  });
  await budget
    .locator("summary")
    .filter({ hasText: /Spending by category/ })
    .press("Enter");
  await card
    .locator("summary")
    .filter({ hasText: /Balance reminders/ })
    .press("Enter");
  await writeFile(
    join(evidence, "action-centre-accessible-tree.yml"),
    await card.ariaSnapshot(),
  );
  await card.screenshot({
    path: join(states, "open-actions.png"),
    style: cardCaptureStyle,
  });
  assert.equal(
    await card.getByText("Optional expense outliers", { exact: true }).count(),
    0,
  );
  assert.equal(
    await card.getByRole("button", { name: /Looks right/ }).count(),
    0,
  );
  const { key, condition } = baseline.attention.unusual[0].state;
  await send(request, "PUT", "/api/dashboard/alert-state", {
    key,
    condition,
    action: "acknowledge",
  });
  await card
    .getByRole("button", { name: /Snooze 7 days · Juniper Chequing/ })
    .press("Enter");
  await card
    .getByText("Balance reminder snoozed for 7 days", { exact: true })
    .waitFor();

  const persisted = await getReport();
  assert.deepEqual(persisted.budgetSummary, baseline.budgetSummary);
  assert.deepEqual(
    await send(request, "POST", "/api/funds-setup/check", forecastBody),
    forecast,
  );
  assert.equal(persisted.attention.unusual[0].state.status, "reviewed");
  assert.equal(persisted.attention.staleAccounts[0].state.status, "snoozed");
  assert.equal(persisted.attention.statementReviews.length, 1);
  const { context: freshSession, page: other } = await openDashboard(
    page.context().browser(),
    baseURL,
    "morgan-demo",
  );
  try {
    const report = await send(other.request, "GET", "/api/dashboard");
    assert.equal(report.attention.unusual[0].state.status, "active");
    assert.equal(
      await other
        .getByText("Optional expense outliers", { exact: true })
        .count(),
      0,
    );
  } finally {
    await freshSession.close();
  }
  const { context: newAverySession, page: sameAvery } = await openDashboard(
    page.context().browser(),
    baseURL,
    "avery-demo",
  );
  try {
    await sameAvery.getByText(/Snoozed balances · 1/).waitFor();
  } finally {
    await newAverySession.close();
  }

  await page.reload();
  await ready(page);
  await card
    .locator("summary")
    .filter({ hasText: /Snoozed balances · 1/ })
    .press("Enter");
  await card.getByText(/Snoozed until/).waitFor();
  await card.screenshot({
    path: join(states, "snoozed-balances.png"),
    style: cardCaptureStyle,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#activeProfile").press("Enter");
  await page
    .getByRole("menuitemradio", { name: `View ${fixture.avery}`, exact: true })
    .waitFor();
  await page.screenshot({ path: join(states, "mobile-profile-fallback.png") });
  await page.keyboard.press("Escape");
  await page.waitForFunction(
    () => document.activeElement?.id === "activeProfile",
  );
  await selectOwner(page, fixture.avery);
  assert.equal(
    await card.getByRole("button", { name: /Looks right/ }).count(),
    0,
  );
  const { state } = persisted.attention.unusual[0];
  const foreignWrite = await request.put(
    `/api/dashboard/alert-state?scopeOwner=${encodeURIComponent(fixture.morgan)}`,
    {
      data: {
        key: state.key,
        condition: state.condition,
        action: "acknowledge",
      },
    },
  );
  assert.equal(foreignWrite.status(), 409);
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: join(states, "selected-desktop-profile.png") });
  await selectOwner(page, "Everyone");

  await card
    .getByRole("button", { name: /Harbour Hydro Confirm/ })
    .press("Enter");
  const confirmation = page.locator('[data-confirm-statement="hydro"]');
  await confirmation.waitFor();
  await page.waitForFunction(
    () =>
      document.activeElement?.getAttribute("data-review-statement") === "hydro",
  );
  await confirmation.click();
  await page
    .getByRole("button", { name: "Confirm unchanged amount", exact: true })
    .click();
  await confirmation.waitFor({ state: "hidden" });
  await page.goto("/dashboard");
  await card
    .getByRole("button", { name: /transaction needs review/ })
    .press("Enter");
  await page.locator("#view-transactions").waitFor();
  assert.equal(await page.locator("#txReview").inputValue(), "needs-review");
  await send(request, "POST", "/api/transactions/review", {
    ids: ["flagged"],
    reviewed: true,
  });
  await page.goto("/dashboard");
  await ready(page);
  const balanceDisclosure = card.locator("summary").filter({
    hasText: /^(Balance reminders|Snoozed balances)/,
  });
  await balanceDisclosure.click();
  await card
    .getByRole("button", {
      name: "Update balance · Juniper Chequing",
      exact: true,
    })
    .press("Enter");
  const accountForm = page.getByRole("dialog", {
    name: "Update balance · Juniper Chequing",
  });
  await accountForm.waitFor();
  const observationDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(`${today}T12:00:00Z`));
  assert.equal(
    await accountForm
      .getByRole("textbox", { name: "Balance as of" })
      .inputValue(),
    observationDate,
  );
  const balance = accountForm.getByRole("textbox", {
    name: "Observed balance · CAD",
  });
  assert.equal(await balance.inputValue(), "");
  await accountForm.screenshot({ path: join(states, "update-balance.png") });
  await balance.fill("1842.19");
  await accountForm
    .getByRole("button", { name: "Save observed balance" })
    .click();
  await accountForm.waitFor({ state: "hidden" });
  const resolved = await getReport();
  const remaining = baseline.attention.billsNeedingConfirmation;
  assert.equal(resolved.attention.billsNeedingConfirmation, remaining);
  if (remaining) {
    await card
      .getByRole("button", { name: /^\d+ bills? needs? confirmation/ })
      .waitFor();
  } else {
    await card.getByText("No open actions").waitFor();
  }
  assert.equal(resolved.attention.statementReviews.length, 0);
  assert.equal(resolved.attention.reviewTransactions, 0);
  assert.equal(resolved.attention.staleAccounts.length, 0);
  await card.screenshot({
    path: join(
      states,
      remaining ? "remaining-bill-confirmations.png" : "no-open-actions.png",
    ),
    style: cardCaptureStyle,
  });
  await writeFile(
    join(evidence, "lifecycle.json"),
    JSON.stringify(
      {
        budget: baseline.budgetSummary,
        projectedIncome: forecast.estimatedIncome,
        forecastExactlyEqualAfterPresentationUpdates: true,
        reviewedAndSnoozed: persisted.attention,
        afterSourceResolution: resolved.attention,
        isolation:
          "Separate sign-in session, owner scope and invalid foreign-scope write verified",
      },
      null,
      2,
    ),
  );
}

async function captureReportingStates(page) {
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.getByRole("button", { name: /^Reporting period/ }).click();
  await page.getByLabel("Period", { exact: true }).selectOption("custom");
  await page.getByRole("button", { name: "From calendar" }).click();
  const calendar = page.locator(".pulse-financial-calendar");
  await calendar.getByRole("grid").waitFor();
  await page.screenshot({ path: join(states, "reporting-calendar.png") });
  const { violations } = await new AxeBuilder({ page })
    .include(".pulse-financial-calendar")
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  assert.deepEqual(
    violations.map(({ id }) => id),
    [],
  );
  await page.keyboard.press("Escape");
  await calendar.waitFor({ state: "hidden" });
  await page
    .getByLabel("From", { exact: true })
    .fill(`${Number(today.slice(0, 4)) - 1}-01-01`);
  await page.getByLabel("To", { exact: true }).fill(today);
  await page.getByRole("button", { name: "Apply dates" }).click();
  const trend = page.locator('[data-widget="trend"]');
  await trend
    .getByRole("combobox", { name: "Group income and spending by" })
    .getByText("Auto · quarterly")
    .waitFor({ state: "attached" });
  await trend.screenshot({
    path: join(states, "reporting-quarterly-trend.png"),
    style: cardCaptureStyle,
  });
  const worth = page.locator('[data-widget="networth"]');
  await chooseSelect(
    page,
    worth.getByRole("combobox", { name: "Net worth history" }),
    "6m",
  );
  await worth.screenshot({
    path: join(states, "net-worth-six-months.png"),
    style: cardCaptureStyle,
  });
  const investments = page.locator('[data-widget="investments"]');
  await investments
    .locator("summary")
    .filter({ hasText: "Portfolio value history" })
    .click();
  await chooseSelect(
    page,
    investments.getByRole("combobox", { name: "Portfolio history" }),
    "6m",
  );
  await investments
    .getByText(/Loading recorded values/)
    .waitFor({ state: "hidden" });
  await investments.locator("svg text").first().waitFor();
  const ticks = (
    await investments.locator("svg text").allTextContents()
  ).filter((text) => text.includes("$"));
  assert.ok(ticks.length > 1);
  assert.equal(new Set(ticks).size, ticks.length);
  await investments.screenshot({
    path: join(states, "investment-history.png"),
    style: cardCaptureStyle,
  });
  const cash = page.locator('[data-widget="funds"]');
  const chart = cash.getByRole("slider");
  await chart.scrollIntoViewIfNeeded();
  await chart.press("Home");
  const tooltip = cash.locator(".cash-outlook-tooltip");
  for (let index = 0; index < 31; index++) {
    if (
      (await tooltip.isVisible()) &&
      (await tooltip.textContent())?.includes("Opening balance")
    )
      break;
    await chart.press("ArrowRight");
  }
  await tooltip.waitFor();
  await page.screenshot({ path: join(states, "cash-day-tooltip.png") });
  await chart.press("Escape");
  const opening = cash.getByRole("button", {
    name: "Opening balance breakdown",
    exact: true,
  });
  const daily = cash.getByRole("button", {
    name: "Daily balances",
    exact: true,
  });
  const assumptions = cash.getByRole("button", {
    name: "Forecast assumptions",
    exact: true,
  });
  const controls = [opening, daily, assumptions];
  const coordinates = () =>
    Promise.all(
      controls.map((button) =>
        button.evaluate((node) => ({ x: node.offsetLeft, y: node.offsetTop })),
      ),
    );
  const initialPositions = await coordinates();
  await opening.click();
  assert.deepEqual(await coordinates(), initialPositions);
  await cash
    .getByText("Estimated cash at forecast start", { exact: true })
    .waitFor();
  await cash.screenshot({
    path: join(states, "cash-opening-balance.png"),
    style: cardCaptureStyle,
  });
  await daily.click();
  assert.deepEqual(await coordinates(), initialPositions);
  await cash
    .getByRole("region", { name: "Daily balances", exact: true })
    .getByText(/^(Baseline )?Opening balance$/i)
    .waitFor();
  await cash.screenshot({
    path: join(states, "cash-daily-balances.png"),
    style: cardCaptureStyle,
  });
  const purchaseForm = cash.locator(".pulse-purchase-form").last();
  const amount = purchaseForm.getByRole("textbox", { name: "Amount" });
  await amount.fill("");
  await amount.blur();
  await purchaseForm.screenshot({
    path: join(states, "purchase-form-empty.png"),
  });
  await amount.fill("1,234,567.89");
  await purchaseForm.screenshot({
    path: join(states, "purchase-form-focused.png"),
  });
  await amount.fill("1.234");
  await purchaseForm.getByRole("button", { name: "+ Add purchase" }).click();
  await cash
    .getByRole("alert")
    .getByText(/up to two decimal places/)
    .waitFor();
  await cash.screenshot({
    path: join(states, "purchase-form-invalid.png"),
    style: cardCaptureStyle,
  });
  await purchaseForm
    .getByRole("button", { name: "Purchase date calendar" })
    .click();
  await page.getByRole("grid").waitFor();
  await page.screenshot({ path: join(states, "purchase-form-calendar.png") });
  await page.keyboard.press("Escape");
  await purchaseForm.getByRole("combobox", { name: "Pay with" }).press("Enter");
  await page.getByRole("listbox").waitFor();
  await page.screenshot({ path: join(states, "purchase-form-accounts.png") });
  await page.keyboard.press("Escape");
  const budgetMonth = page.getByRole("button", { name: /^Budget month,/ });
  await budgetMonth.click();
  await page
    .locator(".pulse-financial-month")
    .screenshot({ path: join(states, "budget-month-picker.png") });
  await page.keyboard.press("Escape");
  await page.reload();
  await ready(page);
}

async function captureWalkthrough(browser, baseURL) {
  const { context, page } = await openDashboard(
    browser,
    baseURL,
    "avery-demo",
    {
      recordVideo: { dir: video, size: { width: 1440, height: 960 } },
    },
  );
  const recording = page.video();
  await page.waitForTimeout(1300);
  for (const widget of ["funds", "budgets", "attention"]) {
    const card = page.locator(`[data-widget="${widget}"]`);
    await card.locator("h2, h3").first().scrollIntoViewIfNeeded();
    if (widget === "budgets")
      await card.getByText(/Spending by category/).click();
    if (widget === "attention")
      await card.getByText(/Balance reminders/).click();
    await page.waitForTimeout(1800);
  }
  await context.close();
  const raw = await recording.path();
  await copyFile(raw, join(video, "dashboard-walkthrough.webm"));
  await rm(raw);
}

async function captureFinanceWalkthrough(browser, baseURL) {
  const { context, page } = await openDashboard(
    browser,
    baseURL,
    "avery-demo",
    {
      recordVideo: { dir: video, size: { width: 1440, height: 960 } },
    },
  );
  const recording = page.video();
  await goPhaseView(page, "funds");
  await page
    .locator("#view-funds summary")
    .filter({ hasText: "Cash timeline" })
    .click();
  await page.waitForTimeout(1500);
  await goPhaseView(page, "bills");
  await page
    .getByRole("button", { name: "Add bill", exact: true })
    .press("Enter");
  await page.waitForTimeout(1500);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Bill filters" }).press("Enter");
  await page.locator("#billsView").selectOption("paid");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(1500);
  await context.close();
  const raw = await recording.path();
  await copyFile(raw, join(video, "forecast-and-bills-walkthrough.webm"));
  await rm(raw);
}

async function browserSmoke(baseURL) {
  if (process.env.PULSE_REVIEW_CROSS_BROWSER !== "1") return;
  for (const engine of [firefox, webkit]) {
    let browser;
    try {
      browser = await engine.launch();
      const { context, page } = await openDashboard(
        browser,
        baseURL,
        "avery-demo",
      );
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 960 });
        await reflow(page);
        verifyGeometry(await geometry(page), `${engine.name()} ${width}`);
      }
      if (extended) await phaseViewSmoke(page);
      await page.locator("#activeProfile").press("Enter");
      await page
        .getByRole("menuitemradio", { name: "View Everyone", exact: true })
        .waitFor();
      await page.keyboard.press("Escape");
      await context.close();
      crossBrowser.push({
        browser: engine.name(),
        version: browser.version(),
        status: extended
          ? "passed Dashboard, Forecast and Bills geometry at 1440px and 390px and Dashboard keyboard smoke"
          : "passed 1440px and 390px geometry and keyboard smoke",
      });
    } catch (error) {
      crossBrowser.push({
        browser: engine.name(),
        status: browser ? "failed" : "unavailable",
        detail: error.message.split("\n")[0],
      });
    } finally {
      await browser?.close();
    }
  }
}

const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const stress of [false, true]) {
    const fixture = stress ? "stress" : "everyday";
    const directory = createVerificationDirectory(`acceptance-${fixture}`);
    let server;
    try {
      const seed = seedAcceptance(directory, today, stress);
      server = startVerificationServer(directory, [
        "avery-demo",
        "morgan-demo",
      ]);
      const baseURL = await verificationServerURL(server);
      assert.ok(baseURL);
      const { context, page, assets } = await openDashboard(
        browser,
        baseURL,
        "avery-demo",
      );
      if (!stress) {
        await writeFile(
          join(evidence, "default-dashboard-assets.json"),
          JSON.stringify([...assets].sort(), null, 2),
        );
      }
      const pageErrors = [];
      page.on("pageerror", (error) => pageErrors.push(error.message));
      await addPurchases(page, seed.day(1), stress);
      if (process.env.PULSE_REVIEW_CUSTOM_LAYOUT === "1") {
        customLayouts.push(
          await customizeFixture({
            page,
            fixture,
            output,
            send,
            ready,
            reflow,
            captureMatrix,
            addPurchases,
            today,
            purchaseDay: seed.day(1),
          }),
        );
      }
      await captureMatrix(page, fixture);
      if (extended) {
        phaseMeasurements.push(
          ...(await capturePhaseMatrix(page, output, fixture)),
        );
        if (!stress) {
          await writeFile(
            join(evidence, "modernized-route-assets.json"),
            JSON.stringify([...assets].sort(), null, 2),
          );
        }
      }
      if (stress) {
        await page.setViewportSize({ width: 720, height: 600 });
        await reflow(page);
        verifyGeometry(await geometry(page), "stress 200% equivalent reflow");
        await page.screenshot({
          path: join(states, "stress-200-percent-equivalent.png"),
          fullPage: true,
        });
        await page.setViewportSize({ width: 390, height: 844 });
        await reflow(page);
        for (const id of [
          "funds",
          "budgets",
          "investments",
          "savings",
          "overview",
          "networth",
        ]) {
          await page.locator(`[data-widget="${id}"]`).screenshot({
            path: join(states, `stress-mobile-${id}.png`),
            style: cardCaptureStyle,
          });
        }
        await browserSmoke(baseURL);
      } else {
        await captureWalkthrough(browser, baseURL);
        await captureReportingStates(page);
        await reviewActions(page, baseURL, seed);
        if (extended) {
          await exercisePhaseWorkflows({
            page,
            send,
            fixture: seed,
            today,
            output,
          });
          await captureFinanceWalkthrough(browser, baseURL);
        }
      }
      assert.deepEqual(pageErrors, []);
      await context.close();
      console.log(
        `Verified ${fixture} household at seven widths in both themes.`,
      );
    } finally {
      if (server && server.exitCode === null) {
        server.kill("SIGTERM");
        await once(server, "exit");
      }
      removeVerificationDirectory(directory);
    }
  }
  await writeFile(
    join(evidence, "viewport-and-accessibility.json"),
    JSON.stringify(
      {
        today,
        chrome: browser.version(),
        metrics,
        accessibility,
        crossBrowser,
        phaseMeasurements,
        customLayouts,
      },
      null,
      2,
    ),
  );
  assert.ok(
    crossBrowser.every(({ status }) => status.startsWith("passed")),
    JSON.stringify(crossBrowser),
  );
  console.log(
    "Verified Dashboard geometry, Axe, financial fixtures, Action Centre lifecycle and scope isolation.",
  );
} finally {
  await browser.close();
}
