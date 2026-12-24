import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, firefox, webkit } from "playwright";
import { seedAcceptance } from "./dashboard-acceptance-fixtures.mjs";
import {
  createVerificationDirectory,
  removeVerificationDirectory,
  startVerificationServer,
  verificationServerURL,
} from "./verification-browser.mjs";

const [output, engine = "chromium"] = process.argv.slice(2);
const browser = await { chromium, firefox, webkit }[engine].launch(
  engine === "chromium" ? { channel: "chrome" } : {},
);
const directory = createVerificationDirectory("route-navigation");
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
seedAcceptance(directory, today, process.argv.includes("--stress"));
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
  page.setDefaultTimeout(7000);
  const requests = [];
  const errors = [];
  page.on("request", (request) =>
    requests.push(new URL(request.url()).pathname),
  );
  page.on("pageerror", (error) => {
    errors.push({
      route: new URL(page.url()).pathname,
      message: error.message,
      stack: error.stack,
      recentRequests: requests.slice(-12),
    });
  });
  const count = (path) => requests.filter((request) => request === path).length;
  const go = async (path) => {
    requests.length = 0;
    await page.goto(path);
    await page.waitForLoadState("networkidle");
  };
  await go("/transactions");
  await page.locator("[data-transaction-row]").first().waitFor();
  assert.equal(count("/api/transactions"), 1);
  const navLink = (view) =>
    page.locator(`#shellNavLinks a[data-view="${view}"]`);
  const manifest = JSON.parse(
    await readFile("public/dashboard-assets/precache-manifest.json", "utf8"),
  );
  async function supersedeModule(source, first, second) {
    const asset = manifest[source]?.file;
    assert.ok(asset, `No built route module for ${source}`);
    const pattern = `**/dashboard-assets/${asset}`;
    let finish;
    const delayed = new Promise((resolve) => {
      finish = resolve;
    });
    await page.route(pattern, async (route) => {
      await delayed;
      await route.continue();
    });
    try {
      const requested = page.waitForRequest(pattern);
      await navLink(first).click();
      await requested;
      await navLink(second).click();
    } finally {
      finish();
    }
    await page.waitForLoadState("networkidle");
    await page.unroute(pattern);
  }
  requests.length = 0;
  await supersedeModule(
    "frontend/src/features/bills/main.tsx",
    "bills",
    "transactions",
  );
  assert.equal(await page.locator("#bills-root").locator("*").count(), 0);
  assert.equal(count("/api/bills-agenda"), 0);
  await navLink("bills").click();
  await page.locator(".pulse-bills-summary").waitFor();
  await page.getByRole("button", { name: "Add bill", exact: true }).click();
  await page.getByRole("dialog", { name: "Add bill" }).waitFor();
  await page.keyboard.press("Escape");
  await page
    .getByRole("dialog", { name: "Add bill" })
    .waitFor({ state: "hidden" });
  requests.length = 0;
  await supersedeModule(
    "frontend/src/features/reporting/workspace.tsx",
    "reports",
    "cashflow",
  );
  await page
    .locator("#view-cashflow #reportingRoot")
    .getByRole("region", { name: "Income and spending breakdown" })
    .waitFor();
  assert.equal(count("/api/reports"), 0);
  assert.ok(count("/api/cash-flow") > 0);
  await navLink("reports").click();
  await page
    .locator("#view-reports #reportingRoot")
    .getByRole("button", { name: "Save report", exact: true })
    .waitFor();
  await page.route(
    (url) => url.pathname === "/api/reports",
    (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: "{",
      }),
    { times: 1 },
  );
  await page.goto("/reports");
  const report = page.locator("#view-reports #reportingRoot");
  await report
    .getByRole("alert")
    .getByText("Pulse could not read the server response. Try again.")
    .waitFor();
  await report.getByRole("button", { name: "Retry", exact: true }).click();
  await report.locator("[data-report-metrics]").waitFor();
  await go("/transactions/groceries-0");
  await page.getByRole("button", { name: "More transaction actions" }).click();
  await page
    .getByRole("menuitem", { name: "Create recurring payment" })
    .click();
  await page.getByRole("dialog", { name: "Add bill" }).waitFor();
  assert.equal(new URL(page.url()).pathname, "/recurring");
  assert.ok(await page.getByLabel("Bill name", { exact: true }).inputValue());
  await page.keyboard.press("Escape");
  await page
    .getByRole("dialog", { name: "Add bill" })
    .waitFor({ state: "hidden" });
  await navLink("budgets").click();
  const fixed = page.locator('[data-expense-plan="Fixed"]');
  await fixed.waitFor();
  if ((await fixed.getAttribute("open")) === null)
    await fixed.locator(":scope > summary").click();
  const rentAction = fixed.getByRole("button", {
    name: "Actions for Rent",
    exact: true,
  });
  if (!(await rentAction.isVisible()))
    await fixed
      .locator("details > summary")
      .filter({ hasText: "Home" })
      .first()
      .click();
  await rentAction.click();
  await page.getByRole("menuitem", { name: "Edit bill", exact: true }).click();
  const billEditor = page.getByRole("dialog", { name: "Edit bill" });
  await billEditor.waitFor();
  assert.equal(new URL(page.url()).pathname, "/budget");
  assert.equal(
    await billEditor.getByLabel("Bill name", { exact: true }).inputValue(),
    "Maple Court rent",
  );
  await page.keyboard.press("Escape");
  await billEditor.waitFor({ state: "hidden" });
  async function openBudgetAction(id) {
    const action = page.locator(id);
    if (!(await action.isVisible()))
      await page.locator(".header-actions-menu:not(.hidden) > summary").click();
    await action.click();
  }
  const sourcesRead = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/budget-workspace/sources" &&
      response.request().method() === "GET" &&
      response.ok(),
  );
  await openBudgetAction("#budgetFillSources");
  const sources = page.getByRole("dialog", {
    name: "Review automatic planning sources",
  });
  await sources.waitFor();
  await sourcesRead;
  await mkdir(output, { recursive: true });
  await sources.screenshot({
    path: join(output, "budget-source-review.png"),
    animations: "disabled",
  });
  await page.keyboard.press("Escape");
  await sources.waitFor({ state: "hidden" });
  await openBudgetAction("#budgetReorder");
  const order = page.getByRole("dialog", { name: "Reorder budget groups" });
  await order.waitFor();
  const move = order
    .locator(
      "button[aria-label^='Move '][aria-label$=' down'][aria-disabled='false']",
    )
    .first();
  await move.waitFor();
  await move.click();
  const saveOrder = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/budget-workspace/order" &&
      response.request().method() === "PUT" &&
      response.ok(),
  );
  await order.getByRole("button", { name: "Save order" }).click();
  const savedOrder = await saveOrder;
  assert.ok(savedOrder.request().postDataJSON().order.length > 1);
  await order.waitFor({ state: "hidden" });
  await go("/transactions/categories");
  await page.locator("#transactionTools button").first().waitFor();
  assert.equal(count("/api/transactions"), 0);
  await go("/accounts");
  await page.locator("#accountList [data-open-account]").first().waitFor();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 950 });
    const filters = page.locator("#accountsFilterTrigger");
    await filters.click();
    const panel = page.locator("#accountsFilterPanel");
    await panel.waitFor();
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    const bounds = await panel.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return {
        left: rect.left,
        right: rect.right,
        top: rect.top,
        header: document.querySelector("body > header").getBoundingClientRect()
          .bottom,
        width: innerWidth,
      };
    });
    assert.ok(
      bounds.left >= 0 &&
        bounds.right <= bounds.width &&
        bounds.top >= bounds.header,
    );
    const filtered = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.pathname === "/api/accounts-overview" &&
        url.searchParams.get("q") === "Harbour" &&
        response.ok()
      );
    });
    await panel
      .getByRole("searchbox", { name: "Search accounts" })
      .fill("Harbour");
    await filtered;
    const scoped = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.pathname === "/api/accounts-overview" &&
        url.searchParams.get("group") === "cash" &&
        response.ok()
      );
    });
    await panel.getByLabel("Account type").selectOption("cash");
    await scoped;
    const reset = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.pathname === "/api/accounts-overview" &&
        url.searchParams.get("group") === "" &&
        url.searchParams.get("q") === "" &&
        response.ok()
      );
    });
    await panel.getByRole("button", { name: "Clear filters" }).click();
    await reset;
    await page.screenshot({
      path: join(output, `accounts-filters-${width}.png`),
    });
    await page.keyboard.press("Escape");
    await panel.waitFor({ state: "hidden" });
    assert.equal(
      await filters.evaluate((node) => document.activeElement === node),
      true,
    );
  }
  await page.setViewportSize({ width: 1440, height: 950 });
  await go("/accounts/visa");
  await page.locator("#detailBalanceChart").waitFor();
  assert.equal(count("/api/account-detail/account/visa"), 1);
  assert.equal(count("/api/accounts-overview"), 0);
  assert.equal(await page.locator("#accountHeaderTools").isVisible(), false);
  await page.locator("#accountActivityFilters button").waitFor();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 950 });
    const actions = await page
      .locator("#accountDetailHeaderTools button")
      .evaluateAll((buttons) =>
        buttons.map((button) => {
          const { top, height, left, right } = button.getBoundingClientRect();
          return { centerY: top + height / 2, left, right };
        }),
      );
    assert.equal(actions.length, 3);
    for (const [index, action] of actions.entries()) {
      assert.ok(Math.abs(action.centerY - actions[0].centerY) <= 1, width);
      assert.ok(action.left >= (actions[index - 1]?.right ?? 0), width);
      assert.ok(action.right <= width, width);
    }
  }
  await page.setViewportSize({ width: 1440, height: 950 });
  const overviewTab = page.getByRole("tab", { name: "Overview", exact: true });
  const historyTab = page.getByRole("tab", { name: "History", exact: true });
  await overviewTab.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  assert.equal(await historyTab.getAttribute("aria-selected"), "true");
  const historyPanel = page.getByRole("tabpanel", { name: "History" });
  await historyPanel.waitFor();
  assert.equal(
    await historyTab.getAttribute("aria-controls"),
    await historyPanel.getAttribute("id"),
  );
  assert.equal(
    await historyPanel.getAttribute("aria-labelledby"),
    await historyTab.getAttribute("id"),
  );
  const periodChange = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname === "/api/account-detail/account/visa" &&
      url.searchParams.get("period") === "1m" &&
      response.ok()
    );
  });
  await page.getByLabel("Account chart period").selectOption("1m");
  await periodChange;
  await page.getByRole("tabpanel", { name: "History" }).waitFor();
  await page.screenshot({
    path: join(output, "account-detail-history.png"),
    animations: "disabled",
  });
  await go("/accounts/broker");
  await page
    .locator("[data-clean-investment] [data-evidence-summary] > *")
    .first()
    .waitFor();
  assert.equal(count("/api/account-detail/account/broker"), 1);
  await page.goBack();
  await page.locator("#detailBalanceChart").waitFor();
  await page.goForward();
  await page.locator("[data-clean-investment]").waitFor();
  let release;
  let requested;
  const waiting = new Promise((resolve) => {
    requested = resolve;
  });
  const delayed = new Promise((resolve) => {
    release = resolve;
  });
  await page.route("**/api/transactions/groceries-0", async (route) => {
    requested();
    await delayed;
    await route.continue();
  });
  await page.goto("/transactions/groceries-0", {
    waitUntil: "domcontentloaded",
  });
  await waiting;
  const nav = page.locator("#shellNavLinks a[data-view='dashboard']");
  await nav.waitFor();
  await nav.click();
  await page.locator("#view-dashboard [data-widget]").first().waitFor();
  release();
  await page.waitForLoadState("networkidle");
  assert.equal(new URL(page.url()).pathname, "/dashboard");
  assert.equal(await page.locator("#transactionDialog").isVisible(), false);
  await mkdir(output, { recursive: true });
  await page.screenshot({
    path: join(output, "superseded-deep-link.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.unroute("**/api/transactions/groceries-0");
  await go("/transactions/groceries-0");
  await page.locator("#transactionDialog").waitFor();
  await page.getByRole("button", { name: "Close transaction" }).click();
  assert.equal(new URL(page.url()).pathname, "/transactions");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(
    () => document.getElementById("mainNavigation").inert,
  );
  const menu = page.getByRole("button", { name: "Show navigation" });
  await menu.click();
  await page.waitForFunction(
    () => !document.getElementById("mainNavigation").inert,
  );
  await page.keyboard.press("Escape");
  await page.waitForFunction(
    () => document.getElementById("mainNavigation").inert,
  );
  assert.ok(await menu.evaluate((button) => document.activeElement === button));
  // Payroll can open Imports on the first visit and both actions share the same dialog.
  await page.goto("/payroll");
  const manualPayroll = page.getByRole("dialog", { name: "Add pay statement" });
  await page.getByRole("button", { name: "Add manually" }).click();
  await manualPayroll.waitFor();
  await page.keyboard.press("Escape");
  await manualPayroll.waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "Upload pay stub" }).click();
  await page.waitForURL("**/import?type=payroll");
  await page
    .getByRole("button", { name: "Paste text / enter manually" })
    .click();
  await manualPayroll.waitFor();
  await page.keyboard.press("Escape");
  await manualPayroll.waitFor({ state: "hidden" });
  await page.goto("/budget");
  await page.locator("#budgetWorkspaceTable > *").first().waitFor();
  await page.evaluate(() => {
    const actions = document.getElementById("budgetActions");
    window.pulseBudgetActionHost = actions?.parentElement;
  });
  for (const width of [1920, 1440, 1280]) {
    await page.setViewportSize({ width, height: 950 });
    await page.waitForFunction(() => {
      const owner = document
        .getElementById("ownerSwitcher")
        .getBoundingClientRect();
      const header = document.querySelector(".topbar");
      const topbar = header.getBoundingClientRect();
      const title = document
        .querySelector(".page-heading")
        .getBoundingClientRect();
      const gutter = Number.parseFloat(getComputedStyle(header).paddingRight);
      return (
        Math.abs(owner.right - (topbar.right - gutter)) <= 2 &&
        owner.top < title.bottom &&
        owner.bottom > title.top
      );
    });
    await page
      .getByRole("button", { name: "View Everyone", exact: true })
      .waitFor();
    assert.ok(
      await page
        .locator("#budgetActions")
        .evaluate(
          (actions) => actions.parentElement === window.pulseBudgetActionHost,
        ),
    );
    if (width === 1440) {
      await page.locator("#headerActionsMenu > summary").waitFor();
      await page.locator("#headerActionsMenu > summary").click();
      await page.locator("#budgetCategories").waitFor();
      await page.keyboard.press("Escape");
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const shortcut = page.locator("#quickExpense");
  await shortcut.waitFor();
  assert.ok(
    await shortcut.evaluate(
      (button) =>
        !!button.closest(".topbar") &&
        getComputedStyle(button).position !== "fixed",
    ),
  );
  await shortcut.click();
  await page.getByRole("dialog", { name: "Log expense" }).waitFor();
  await page.keyboard.press("Escape");
  await page
    .getByRole("dialog", { name: "Log expense" })
    .waitFor({ state: "hidden" });
  const categoryAction = page.locator("#budgetCategories");
  await categoryAction.waitFor({ state: "attached" });
  if (!(await categoryAction.isVisible()))
    await page.locator(".header-actions-menu:not(.hidden) > summary").click();
  await categoryAction.click();
  await page.waitForURL("**/transactions/categories");
  await page.goto("/transactions");
  await page.locator("#addActivity").waitFor();
  assert.equal(await page.locator("#quickExpense").count(), 0);
  await page.getByRole("button", { name: "Rules", exact: true }).click();
  await page.waitForURL((url) => url.pathname === "/transactions/rules");
  await page.getByRole("button", { name: "Create rule", exact: true }).click();
  const rule = page.getByRole("dialog", { name: "New rule", exact: true });
  await rule.waitFor();
  await page.goBack();
  await rule.waitFor({ state: "hidden" });
  await page.waitForURL((url) => url.pathname === "/transactions");
  assert.deepEqual(errors, []);
  await writeFile(
    join(output, "verified.json"),
    JSON.stringify(
      {
        engine,
        today,
        ledgerRequests: 1,
        categoryLedgerRequests: 0,
        directAccountDetailRequests: 1,
        directAccountOverviewRequests: 0,
        backForward: true,
        supersededDeepLink: true,
        supersededBillsModule: true,
        supersededReportingModule: true,
        unreadableReportResponseRecovered: true,
        transactionBillHandoff: true,
        budgetBillHandoff: true,
        budgetSourceReview: true,
        budgetOrderSave: true,
        accountFilterBounds: true,
        accountHeaderRouteExit: true,
        sheetClose: true,
        mobileNavigationInert: true,
        desktopBudgetProfileRightmost: true,
        mobileExpenseShortcut: true,
        mobileBudgetCategoryAction: true,
        ruleDialogClosedOnHistory: true,
        errors,
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
  server.kill();
  if (server.exitCode === null) await once(server, "exit");
  removeVerificationDirectory(directory);
}
