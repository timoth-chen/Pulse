import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { chromium, firefox, webkit } from "playwright";
import {
  chooseSelect,
  seedAcceptance,
} from "./dashboard-acceptance-fixtures.mjs";
import {
  createVerificationDirectory,
  removeVerificationDirectory,
  startVerificationServer,
  verificationServerURL,
} from "./verification-browser.mjs";

const output = process.env.PULSE_PHASE4_OUTPUT;
const stress = process.env.PULSE_PHASE4_STRESS === "1";
const engine = process.env.PULSE_PHASE4_ENGINE ?? "chrome";
const measurements = [];
const data = createVerificationDirectory("phase4-fixture");
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
const fixture = seedAcceptance(data, today, stress);
const server = startVerificationServer(data, ["avery-demo", "morgan-demo"]);
let browser;

async function checkTableWidths(page, name, selector) {
  if (!output || process.env.PULSE_PHASE4_MATRIX !== "1") return;
  const folder = join(output, "matrix", name);
  await mkdir(folder, { recursive: true });
  for (const width of [1920, 1440, 1280, 1024, 768, 430, 390]) {
    await page.mouse.move(300, 2);
    await page.setViewportSize({ width, height: 960 });
    for (const theme of ["light", "dark"]) {
      await page.evaluate((value) => {
        document.documentElement.dataset.theme = value;
        window.scrollTo(0, 0);
      }, theme);
      await page.locator(selector).waitFor();
      await page.screenshot({
        path: join(folder, `${width}-${theme}.png`),
        fullPage: false,
        animations: "disabled",
      });
      const measurement = await page.locator(selector).evaluate((element) => {
        const { clientWidth, scrollWidth } = document.documentElement;
        const previous = element.scrollLeft;
        element.scrollLeft = element.scrollWidth;
        const scrollEnd = element.scrollLeft;
        element.scrollLeft = previous;
        return {
          clientWidth,
          scrollWidth,
          tableWidth: element.clientWidth,
          tableScrollWidth: element.scrollWidth,
          scrollEnd,
        };
      });
      if (measurement.scrollWidth > measurement.clientWidth) {
        console.log(
          measurement,
          await page.evaluate(() =>
            Array.from(document.querySelectorAll("body *"))
              .filter(
                (node) =>
                  node.getBoundingClientRect().right >
                  document.documentElement.clientWidth + 2,
              )
              .slice(0, 12)
              .map((node) => [
                node.id || node.className,
                Math.round(node.getBoundingClientRect().right),
              ]),
          ),
        );
      }
      assert.equal(
        measurement.scrollWidth,
        measurement.clientWidth,
        `${name} page overflow at ${width}px ${theme}`,
      );
      assert.ok(
        Math.abs(
          measurement.scrollEnd -
            (measurement.tableScrollWidth - measurement.tableWidth),
        ) < 1,
        `${name} can reach its last column within CSS pixel rounding`,
      );
      if (name === "ledger" && width <= 430) {
        const exportButton = page.getByRole("button", {
          name: "Export CSV",
          exact: true,
        });
        assert.equal(await exportButton.locator("span").isVisible(), false);
        assert.equal(await exportButton.locator("svg").isVisible(), true);
      }
      measurements.push({ name, width, theme, ...measurement });
    }
  }
  await page.setViewportSize({ width: 1440, height: 960 });
}

try {
  const baseURL = await verificationServerURL(server);
  assert.ok(baseURL);
  browser =
    engine === "firefox"
      ? await firefox.launch()
      : engine === "webkit"
        ? await webkit.launch()
        : await chromium.launch({ channel: "chrome" });
  const main = await browser.newContext({
    baseURL,
    viewport: { width: 1440, height: 960 },
    serviceWorkers: "block",
  });
  const other = await browser.newContext({ baseURL, serviceWorkers: "block" });
  async function fetch(context, method, url, data) {
    const response = await context.request.fetch(url, { method, data });
    assert.ok(
      response.ok(),
      `${method} ${url} ${response.status()} ${await response.text()}`,
    );
    return response.json();
  }
  await Promise.all([
    fetch(main, "POST", "/api/profiles/select", { userId: "avery-demo" }),
    fetch(other, "POST", "/api/profiles/select", { userId: "morgan-demo" }),
  ]);
  const unchanged = await fetch(other, "GET", "/api/preferences");
  const { layout } = await fetch(main, "GET", "/api/preferences");
  layout.dashboard.sizes.activity = "narrow";
  layout.dashboard.hidden.push("funds");
  await fetch(main, "PUT", "/api/preferences/layout", {
    section: "dashboard",
    layout,
  });
  const page = await main.newPage();
  page.setDefaultTimeout(12_000);
  const inFlight = new Set();
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/"))
      inFlight.add(request);
  });
  for (const event of ["requestfinished", "requestfailed"])
    page.on(event, (request) => inFlight.delete(request));

  async function navigate(path) {
    const deadline = performance.now() + 5000;
    while (inFlight.size && performance.now() < deadline)
      await new Promise((resolve) => setTimeout(resolve, 25));
    assert.equal(
      inFlight.size,
      0,
      "Wait for refreshes before replacing the document",
    );
    await page.goto(path, { waitUntil: "networkidle" });
  }

  const errors = [];
  page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
  await navigate("/dashboard");
  await page.locator("[data-widget=spending] .pulse-chart svg").waitFor();
  assert.equal(await page.locator("[data-widget=funds]").isVisible(), false);
  await page
    .getByRole("button", { name: `View ${fixture.avery}`, exact: true })
    .press("Enter");
  await page.locator("[data-widget=activity][data-width=narrow]").waitFor();
  assert.equal(await page.locator("[data-widget=funds]").isVisible(), false);
  assert.deepEqual(await fetch(other, "GET", "/api/preferences"), unchanged);
  const { transaction: chexy } = await fetch(
    main,
    "POST",
    "/api/transactions",
    {
      date: today,
      merchant: "Parking via Chexy",
      originalStatement: "Synthetic parking Chexy",
      amount: -178.06,
      category: "Parking & Tolls",
      account: "Juniper Chequing",
      person: fixture.avery,
    },
  );
  const previewUrl = `/api/transactions/${chexy.id}/chexy-split-preview?amount=-178.06&rate=1.75&category=Parking%20%26%20Tolls`;
  const deniedPreview = await other.request.get(
    `${previewUrl}&scopeOwner=${encodeURIComponent(fixture.morgan)}`,
  );
  assert.equal(deniedPreview.status(), 404);
  const positivePreview = await fetch(
    main,
    "GET",
    previewUrl.replace("amount=-178.06", "amount=178.06"),
  );
  assert.deepEqual(
    positivePreview.splits.map(({ amount }) => amount),
    [175, 3.06],
  );
  await navigate("/transactions");
  await page
    .getByRole("button", { name: "Open Parking via Chexy", exact: true })
    .press("Enter");
  const chexyDrawer = page.locator("#transactionDialog");
  await chexyDrawer
    .getByRole("button", { name: "Apply Chexy preset (1.75%)", exact: true })
    .click();
  await chexyDrawer.getByText(/Parts match the total/).waitFor();
  assert.equal(
    await chexyDrawer.evaluate((drawer) => {
      const breakdown = drawer.querySelector("#inlineSplitPanel");
      const notes = drawer.querySelector("#editTxNotes");
      return Boolean(
        breakdown.compareDocumentPosition(notes) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      );
    }),
    true,
  );
  assert.equal(
    await chexyDrawer
      .getByRole("textbox", { name: "Amount for part 1" })
      .inputValue(),
    "-175.00",
  );
  assert.equal(
    await chexyDrawer
      .getByRole("textbox", { name: "Amount for part 2" })
      .inputValue(),
    "-3.06",
  );
  if (output) {
    await mkdir(output, { recursive: true });
    await chexyDrawer.screenshot({
      path: join(output, "chexy-split-sidebar.png"),
    });
    await chexyDrawer
      .getByLabel("Show category for part 1 options", { exact: true })
      .click();
    await page
      .getByRole("dialog", { name: "Transaction details" })
      .getByRole("listbox")
      .waitFor();
    await page.screenshot({ path: join(output, "chexy-category-open.png") });
    await page.keyboard.press("Escape");
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await chexyDrawer.getByText(/Parts match the total/).scrollIntoViewIfNeeded();
  const drawerGeometry = await chexyDrawer
    .locator("#transactionDetail")
    .evaluate((body) => {
      const save = document.getElementById("saveTransaction");
      const bounds = save?.getBoundingClientRect();
      return {
        width: body.clientWidth,
        requiredWidth: body.scrollWidth,
        saveVisible:
          !!bounds &&
          bounds.top >= 0 &&
          bounds.bottom <= innerHeight &&
          !!save?.checkVisibility(),
      };
    });
  assert.ok(drawerGeometry.requiredWidth - drawerGeometry.width <= 1);
  assert.equal(drawerGeometry.saveVisible, true);
  if (output)
    await page.screenshot({ path: join(output, "chexy-split-mobile.png") });
  await page.setViewportSize({ width: 1440, height: 960 });
  await chexyDrawer
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await chexyDrawer.waitFor({ state: "hidden" });
  const savedChexy = await fetch(main, "GET", `/api/transactions/${chexy.id}`);
  assert.deepEqual(
    savedChexy.transaction.splits.map(({ amount, category }) => [
      amount,
      category,
    ]),
    [
      [-175, "Parking & Tolls"],
      [-3.06, "Financial Fees"],
    ],
  );
  assert.equal(savedChexy.transaction.amount, -178.06);
  await fetch(main, "DELETE", `/api/transactions/${chexy.id}`);
  const body = {
    filename: "synthetic-cafe.csv",
    format: "bank",
    csvText: `Date,Merchant,Amount,Account,Owner\n${today},Demo Café,\x2d19.44,Juniper Chequing,${fixture.avery}`,
    bankOptions: { account: "Juniper Chequing", owner: fixture.avery },
  };
  const { stage } = await fetch(main, "POST", "/api/transaction-imports", body);
  assert.equal(stage.rows[0].transaction.amount, -19.44);
  assert.equal(stage.rows[0].include, true);
  assert.equal(
    (await fetch(other, "GET", "/api/transaction-imports")).imports.length,
    0,
  );
  const before = await fetch(
    main,
    "GET",
    "/api/transactions?q=Demo%20Caf%C3%A9",
  );
  assert.equal(before.total, 0);
  await page.locator('nav a[data-view="import"]').click();
  await page.getByText("Upload history", { exact: true }).first().click();
  const history = page.locator("#unifiedImportHistory");
  const draft = history.getByRole("button", {
    name: "Review synthetic-cafe.csv",
    exact: true,
  });
  await draft.waitFor();
  await draft.press("Enter");
  await page
    .locator("#importCleanupGuide")
    .getByRole("heading", { name: "Resolve duplicates" })
    .waitFor();
  await page
    .getByRole("button", { name: "Continue to editing", exact: true })
    .click();
  const importPreview = page.getByRole("table", { name: "Import preview" });
  await importPreview
    .getByRole("combobox", { name: "Edit merchant name" })
    .waitFor();
  assert.equal(
    await importPreview
      .getByRole("checkbox", { name: /Include Demo Café/ })
      .isChecked(),
    true,
  );
  if (output) {
    await mkdir(output, { recursive: true });
    await history.screenshot({
      path: join(output, "upload-history-draft.png"),
    });
    await importPreview.screenshot({
      path: join(output, "staged-import-preview.png"),
    });
  }
  const { result } = await fetch(
    main,
    "POST",
    `/api/transaction-imports/${stage.id}/commit`,
    {},
  );
  assert.equal(result.imported, 1);
  await history.getByRole("button", { name: "Refresh history" }).click();
  await history
    .getByRole("button", { name: "View synthetic-cafe.csv", exact: true })
    .waitFor();
  const posted = await fetch(
    main,
    "GET",
    `/api/transactions?q=Demo%20Caf%C3%A9&scopeOwner=${encodeURIComponent(fixture.avery)}`,
  );
  assert.equal(posted.total, 1);
  assert.equal(posted.transactions[0].amount, -19.44);
  const hidden = await fetch(
    main,
    "GET",
    `/api/transactions?q=Demo%20Caf%C3%A9&scopeOwner=${encodeURIComponent(fixture.morgan)}`,
  );
  assert.equal(hidden.total, 0);
  const retry = await fetch(main, "POST", "/api/transaction-imports", body);
  assert.equal(retry.stage.rows[0].duplicate, true);
  const { violations } = await new AxeBuilder({ page })
    .include("#unifiedImportHistory")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  assert.deepEqual(
    violations.map(({ id }) => id),
    [],
  );
  const { stage: matchStage } = await fetch(
    main,
    "POST",
    "/api/transaction-imports",
    {
      ...body,
      filename: "synthetic-match.csv",
      csvText: body.csvText.replace("Demo Café", "Demo Café bank alias"),
    },
  );
  assert.equal(matchStage.rows[0].existingReviewRequired, true);
  await navigate("/import");
  await page.getByText("Upload history", { exact: true }).first().click();
  await page
    .getByRole("button", { name: "Review synthetic-match.csv", exact: true })
    .click();
  const matches = page.locator(".provider-match-review");
  await matches.getByText("Already in Pulse", { exact: true }).waitFor();
  await matches
    .getByLabel("Decision for this transaction")
    .selectOption("match:0");
  if (output)
    await matches.screenshot({ path: join(output, "duplicate-decision.png") });
  await matches
    .getByRole("button", { name: "Confirm choices", exact: true })
    .click();
  await matches
    .getByText("All matching decisions confirmed.", { exact: true })
    .waitFor({ state: "attached" });
  const matched = await fetch(
    main,
    "GET",
    `/api/transaction-imports/${matchStage.id}`,
  );
  assert.equal(matched.stage.rows[0].existingDecision, "match");
  assert.deepEqual(matched.stage.rows[0].matchedExistingIds, [
    posted.transactions[0].id,
  ]);
  const stageStatement = async (filename, description, amount, state) =>
    (
      await fetch(main, "POST", "/api/transaction-imports", {
        ...body,
        filename,
        csvText: `Date,Description,Amount,Status,Posted Date\n${today},${description},${amount},${state},${state === "Posted" ? today : ""}`,
      })
    ).stage;
  const authorization = await stageStatement(
    "synthetic-authorization.csv",
    "Synthetic restaurant hold",
    -50,
    "Pending",
  );
  const approval = (id) => `/api/transaction-imports/${id}/commit`;
  assert.equal(
    (await fetch(main, "POST", approval(authorization.id), {})).result.imported,
    1,
  );
  const postedCharge = await stageStatement(
    "synthetic-final-charge.csv",
    "Synthetic restaurant with tip",
    -61,
    "Posted",
  );
  await navigate("/import");
  await page.getByText("Upload history", { exact: true }).first().click();
  await page
    .getByRole("button", {
      name: "Review synthetic-final-charge.csv",
      exact: true,
    })
    .click();
  const charge = matches.locator("[data-match-row]").first();
  await charge
    .getByRole("heading", { name: "Pending authorization" })
    .waitFor();
  await charge.getByRole("heading", { name: "Final posted charge" }).waitFor();
  await charge.getByText(/Amount change/).waitFor();
  assert.ok(
    await charge
      .getByText("Synthetic restaurant hold", { exact: true })
      .count(),
  );
  await charge
    .getByLabel("Decision for this transaction")
    .selectOption("match:0");
  if (output)
    await charge.screenshot({ path: join(output, "pending-replacement.png") });
  await matches
    .getByRole("button", { name: "Confirm choices", exact: true })
    .click();
  await matches
    .getByText("All matching decisions confirmed.", { exact: true })
    .waitFor({ state: "attached" });
  const beforePosting = await fetch(
    main,
    "GET",
    "/api/transactions?q=Synthetic%20restaurant%20hold",
  );
  assert.equal(beforePosting.transactions[0].amount, -50);
  assert.equal(beforePosting.transactions[0].pending, true);
  const postedResult = await fetch(main, "POST", approval(postedCharge.id), {});
  assert.equal(postedResult.result.imported, 0);
  assert.equal(postedResult.result.statusUpdated, 1);
  const settled = await fetch(
    main,
    "GET",
    `/api/transactions/${beforePosting.transactions[0].id}`,
  );
  assert.equal(settled.transaction.amount, -61);
  assert.equal(settled.transaction.pending, false);
  assert.equal(
    settled.transaction.originalStatement,
    "Synthetic restaurant hold",
  );
  assert.equal(
    settled.transaction.bankOriginalStatement,
    "Synthetic restaurant with tip",
  );
  await navigate("/transactions/rules");
  await page.getByRole("button", { name: "Create rule", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "New rule" });
  await editor
    .getByRole("textbox", { name: "Rule name" })
    .fill("Demo café rule");
  await editor
    .getByRole("switch", { name: "Original statement", exact: true })
    .check();
  await editor
    .getByRole("textbox", { name: "Original statement", exact: true })
    .fill("Demo Café");
  await editor
    .getByRole("switch", { name: "Update category", exact: true })
    .check();
  await editor
    .getByRole("combobox", { name: "Update category", exact: true })
    .fill("Coffee Shops");
  await editor
    .getByRole("option", { name: "Coffee Shops", exact: true })
    .click();
  await editor.getByRole("tab", { name: "Preview changes" }).click();
  await editor
    .getByText("1 matched · 1 would change · 0 already up to date", {
      exact: true,
    })
    .waitFor();
  if (output)
    await editor.screenshot({ path: join(output, "rule-draft-preview.png") });
  await editor.getByRole("button", { name: "Save rule", exact: true }).click();
  const rulePreview = page.getByRole("dialog", {
    name: "Rule saved",
    exact: true,
  });
  await rulePreview
    .getByText("1 matched · 1 would change · 0 already up to date", {
      exact: true,
    })
    .waitFor();
  if (output)
    await rulePreview.screenshot({
      path: join(output, "rule-existing-preview.png"),
    });
  await page
    .getByRole("button", {
      name: "Apply to 1 existing transaction",
      exact: true,
    })
    .click();
  await page.getByText("1 transaction updated.", { exact: true }).waitFor();
  const updated = await fetch(
    main,
    "GET",
    `/api/transactions/${posted.transactions[0].id}`,
  );
  assert.equal(updated.transaction.category, "Coffee Shops");
  assert.equal(updated.transaction.amount, -19.44);
  await navigate("/transactions");
  for (const [field, option] of [
    ["merchant", "Demo Café"],
    ["category", "Coffee Shops"],
    ["account", "Juniper Chequing"],
  ]) {
    await page
      .getByRole("combobox", {
        name: `Edit ${field} for Demo Café`,
        exact: true,
      })
      .click();
    await page.getByRole("option", { name: option }).first().waitFor();
    if (output)
      await page.screenshot({ path: join(output, `ledger-${field}-open.png`) });
    await page.keyboard.press("Escape");
  }
  const demoRow = page.locator(
    `[data-transaction-row="${updated.transaction.id}"]`,
  );
  const categoryCell = demoRow.getByRole("combobox", {
    name: "Edit category for Demo Café",
  });
  const selectionBox = demoRow.getByRole("checkbox", {
    name: "Select Demo Café",
  });
  await selectionBox.check();
  const startEdit = performance.now();
  await categoryCell.click();
  const parkingChoice = page.getByRole("option", {
    name: "Parking & Tolls",
    exact: true,
  });
  await parkingChoice.waitFor();
  const opened = performance.now();
  await parkingChoice.click();
  await categoryCell.getByText("Parking & Tolls", { exact: true }).waitFor();
  const visible = performance.now();
  await page.getByText("Transaction updated.", { exact: true }).waitFor();
  assert.equal(await selectionBox.isChecked(), true);
  const selectedOption = await fetch(
    main,
    "GET",
    `/api/transactions/${updated.transaction.id}`,
  );
  assert.equal(selectedOption.transaction.category, "Parking & Tolls");
  const ruleNotice = page.getByRole("button", {
    name: "Dismiss rule suggestion",
    exact: true,
  });
  const noticeTitle = page.getByText("Category updated", { exact: true });
  await noticeTitle.waitFor();
  await noticeTitle.hover();
  await ruleNotice.waitFor();
  if (output)
    await page.screenshot({
      path: join(output, "transaction-rule-notice.png"),
    });
  await ruleNotice.click();
  assert.equal(
    selectedOption.transaction.originalStatement,
    updated.transaction.originalStatement,
  );
  if (output)
    await writeFile(
      join(output, "inline-timings.json"),
      JSON.stringify(
        {
          openMilliseconds: Math.round(opened - startEdit),
          visibleMilliseconds: Math.round(visible - opened),
          confirmedMilliseconds: Math.round(performance.now() - opened),
        },
        null,
        2,
      ),
    );
  await categoryCell.click();
  await page.getByRole("option", { name: "Coffee Shops", exact: true }).click();
  await categoryCell.getByText("Coffee Shops", { exact: true }).waitFor();
  await page.getByText("Transaction updated.", { exact: true }).waitFor();
  const transactionId = updated.transaction.id;
  const transactionURL = `/api/transactions/${transactionId}`;
  await categoryCell.getByText("Coffee Shops", { exact: true }).waitFor();
  await page.route(`**${transactionURL}*`, async (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    await route.fulfill({
      status: 503,
      json: { error: "Synthetic transaction update failed" },
    });
  });
  const yBeforeFailure = await page.evaluate(() => scrollY);
  await categoryCell.click();
  await page.getByRole("option", { name: "Groceries", exact: true }).click();
  const failure = demoRow.getByRole("alert");
  await failure
    .filter({ hasText: "Synthetic transaction update failed" })
    .waitFor();
  await categoryCell.getByText("Coffee Shops", { exact: true }).waitFor();
  assert.equal(await selectionBox.isChecked(), true);
  assert.ok(
    Math.abs((await page.evaluate(() => scrollY)) - yBeforeFailure) < 10,
  );
  if (output)
    await page.screenshot({ path: join(output, "ledger-inline-rollback.png") });
  await page.unroute(`**${transactionURL}*`);
  const waitForReconciliation = () =>
    page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.pathname === "/api/transactions" &&
        url.searchParams.get("matchingId") === transactionId &&
        response.ok()
      );
    });
  const retried = waitForReconciliation();
  await failure.getByRole("button", { name: "Retry", exact: true }).click();
  await retried;
  await categoryCell.getByText("Groceries", { exact: true }).waitFor();
  const restoreCategory = waitForReconciliation();
  await categoryCell.click();
  await page.getByRole("option", { name: "Coffee Shops", exact: true }).click();
  await restoreCategory;
  const selectedCard = (await fetch(main, "GET", "/api/accounts")).items.find(
    ({ id }) => id === "visa",
  ).name;
  for (const [field, name, expected] of [
    ["account", selectedCard, selectedCard],
    ["account", "Juniper Chequing", "Juniper Chequing"],
    ["owner", fixture.morgan, fixture.morgan],
    ["owner", fixture.avery, fixture.avery],
  ]) {
    const confirmed = waitForReconciliation();
    await demoRow
      .getByRole("combobox", { name: `Edit ${field} for Demo Café` })
      .click();
    await page
      .getByRole("option", { name: new RegExp(`^${name}(?:$| )`) })
      .click();
    await confirmed;
    const { transaction } = await fetch(main, "GET", transactionURL);
    assert.equal(
      transaction[field === "owner" ? "person" : "account"],
      expected,
    );
    assert.equal(transaction.amount, -19.44);
  }
  const foreignScope = `?scopeOwner=${encodeURIComponent(fixture.morgan)}`;
  const bulkDenied = await main.request.post(
    `/api/transactions/bulk-edit${foreignScope}`,
    {
      data: { ids: [transactionId], changes: { tags: "Wrong scope" } },
    },
  );
  assert.equal(bulkDenied.status(), 400);
  for (const [method, path, data] of [
    ["PUT", transactionURL + foreignScope, { tags: "Wrong scope" }],
    [
      "PUT",
      `${transactionURL}/splits${foreignScope}`,
      { splits: [{ amount: -10 }, { amount: -9.44 }] },
    ],
    ["DELETE", transactionURL + foreignScope],
  ]) {
    const response = await main.request.fetch(path, { method, data });
    assert.equal(response.status(), 404);
  }
  const invalidEdit = await main.request.put(transactionURL, {
    data: { displayName: "Rejected change", purchaseDetails: {} },
  });
  assert.equal(invalidEdit.status(), 400);
  assert.equal(
    (await fetch(main, "GET", transactionURL)).transaction.displayName,
    "Demo Café",
  );
  const { transaction: split } = await fetch(
    main,
    "POST",
    "/api/transactions",
    {
      date: today,
      merchant: "Shared synthetic receipt",
      amount: -50,
      account: "Juniper Chequing",
      person: fixture.avery,
      category: "Groceries",
    },
  );
  await fetch(main, "PUT", `/api/transactions/${split.id}/splits`, {
    splits: [
      { person: fixture.avery, category: "Groceries", amount: -25 },
      { person: fixture.morgan, category: "Groceries", amount: -25 },
    ],
  });
  const partial = await main.request.put(
    `/api/transactions/${split.id}?scopeOwner=${encodeURIComponent(fixture.avery)}`,
    { data: { amount: -60 } },
  );
  assert.equal(partial.status(), 400);
  assert.equal(
    (await fetch(main, "GET", `/api/transactions/${split.id}`)).transaction
      .amount,
    -50,
  );
  await fetch(main, "DELETE", `/api/transactions/${split.id}`);

  await navigate("/transactions");
  const ledgerSummary = page.locator("#transactionStats");
  await ledgerSummary
    .getByText("Matching transactions", { exact: true })
    .waitFor();
  await checkTableWidths(
    page,
    "ledger",
    "#view-transactions .transaction-table-wrap",
  );
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.locator("#openTransactionDates").press("Enter");
  await page.getByRole("button", { name: "This month", exact: true }).click();
  assert.match(
    await page.getByLabel("From", { exact: true }).inputValue(),
    /[A-Za-z]{3} 1, \d{4}/,
  );
  if (output)
    await page
      .locator(".pulse-transaction-date-filter")
      .screenshot({ path: join(output, "transaction-date-filter.png") });
  await page.getByRole("button", { name: "Apply dates", exact: true }).click();
  await page
    .locator("#activeTxFilters")
    .getByRole("button", { name: /From:/ })
    .waitFor();
  await page.locator("#clearAllTxFilters").click();
  await page.getByRole("button", { name: /^Filters/ }).press("Enter");
  const facets = page.getByRole("dialog", { name: "Transaction filters" });
  await facets.getByRole("button", { name: "Amount", exact: true }).click();
  await facets.getByLabel("Minimum amount", { exact: true }).fill("15.00");
  if (output)
    await facets.screenshot({
      path: join(output, "transaction-facet-filter.png"),
    });
  await facets
    .getByRole("button", { name: "Apply filters", exact: true })
    .click();
  await page
    .locator("#activeTxFilters")
    .getByRole("button", { name: /Minimum:/ })
    .waitFor();
  const savedViews = page.getByRole("dialog", {
    name: "Saved transaction views",
  });
  const showSavedViews = async () => {
    await page.getByRole("button", { name: /^Filters/ }).click();
    await facets.getByRole("button", { name: "Other", exact: true }).click();
    await facets
      .getByRole("button", { name: "Saved views", exact: true })
      .click();
    await savedViews.waitFor();
  };
  await showSavedViews();
  await savedViews.getByLabel("View name").fill("Synthetic minimum");
  await savedViews
    .getByRole("button", { name: "Save current view", exact: true })
    .click();
  await savedViews
    .getByRole("button", { name: "Synthetic minimum", exact: true })
    .waitFor();
  if (output)
    await savedViews.screenshot({
      path: join(output, "ledger-saved-views.png"),
    });
  await savedViews.getByRole("button", { name: "Close", exact: true }).click();
  await page.locator("#clearAllTxFilters").click();
  await showSavedViews();
  await savedViews
    .getByRole("button", { name: "Synthetic minimum", exact: true })
    .click();
  await page
    .locator("#activeTxFilters")
    .getByRole("button", { name: /Minimum:/ })
    .waitFor();
  await showSavedViews();
  await savedViews
    .getByRole("button", {
      name: "Delete saved view Synthetic minimum",
      exact: true,
    })
    .click();
  await savedViews.getByText("You have no saved views.").waitFor();
  await savedViews.getByRole("button", { name: "Close", exact: true }).click();
  await page.locator("#clearAllTxFilters").click();
  const selectScope = (name) =>
    page.getByRole("button", { name: `View ${name}`, exact: true });
  await selectScope(fixture.avery).click();
  const row = page.locator(`[data-transaction-row="${transactionId}"]`);
  await row.waitFor();
  await page.locator("#searchBox").fill("Demo Café");
  await page.waitForFunction(() => {
    const summary = document.querySelector("#transactionStats");
    return (
      summary?.querySelector("[data-matching-transactions]")?.textContent ===
        "1" &&
      [...summary.querySelectorAll("dd")].filter(
        (el) => el.textContent === "$19.44",
      ).length >= 2
    );
  });
  await row
    .getByRole("checkbox", { name: "Select Demo Café", exact: true })
    .check();
  await page
    .getByRole("button", { name: "Edit selected", exact: true })
    .click();
  const bulk = page.getByRole("dialog", { name: "Edit selected transactions" });
  await bulk.getByText("1 transaction selected.", { exact: true }).waitFor();
  assert.equal(
    await bulk.getByRole("button", { name: "Apply changes" }).isDisabled(),
    true,
  );
  await bulk.getByLabel("Tags", { exact: true }).fill("Phase4Browser");
  await bulk
    .getByRole("checkbox", { name: "Apply these changes to all 1 transaction" })
    .check();
  if (output)
    await bulk.screenshot({
      path: join(output, "bulk-action-confirmation.png"),
    });
  await bulk.getByRole("button", { name: "Apply changes" }).click();
  await bulk.waitFor({ state: "hidden" });
  assert.equal(
    (await fetch(main, "GET", `/api/transactions/${transactionId}`)).transaction
      .tags,
    "Phase4Browser",
  );
  await row
    .getByRole("button", { name: "Open Demo Café", exact: true })
    .press("Enter");
  await page.locator("#transactionDialog[open]").waitFor();
  const drawer = page.locator("#transactionDialog");
  await drawer.getByLabel("Transaction date", { exact: true }).waitFor();
  await drawer
    .getByRole("button", { name: "Show category options", exact: true })
    .click();
  await page
    .getByRole("option", { name: "Coffee Shops", exact: true })
    .waitFor();
  if (output)
    await page.screenshot({ path: join(output, "drawer-category-open.png") });
  await page.keyboard.press("Escape");
  if (output) {
    await drawer.screenshot({ path: join(output, "transaction-editor.png") });
    await page.screenshot({
      path: join(output, "transaction-sheet-desktop.png"),
    });
    await page.setViewportSize({ width: 390, height: 844 });
    const footer = drawer.getByRole("button", {
      name: "Save changes",
      exact: true,
    });
    await footer.waitFor();
    assert.ok(
      await footer.evaluate((button) => {
        const { top, bottom, left } = button.getBoundingClientRect();
        const hit = document.elementFromPoint(left + 10, (top + bottom) / 2);
        return top > 0 && bottom <= innerHeight && button.contains(hit);
      }),
      "The Sheet footer remains visible and actionable at 390px",
    );
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    await page.screenshot({
      path: join(output, "transaction-sheet-mobile.png"),
      animations: "disabled",
    });
    await page.setViewportSize({ width: 1440, height: 960 });
    await drawer
      .getByRole("button", { name: "Transaction date calendar" })
      .click();
    await page.locator(".pulse-financial-calendar").getByRole("grid").waitFor();
    await page.screenshot({
      path: join(output, "transaction-date-picker.png"),
    });
    await page.keyboard.press("Escape");
    await drawer.waitFor();
  }
  await drawer
    .getByLabel("Notes", { exact: true })
    .fill("Verified synthetic drawer edit.");
  page.once("dialog", (message) => message.dismiss());
  await drawer.getByRole("button", { name: "Close transaction" }).click();
  assert.equal(
    await drawer.getByLabel("Notes", { exact: true }).inputValue(),
    "Verified synthetic drawer edit.",
  );
  await drawer.getByRole("button", { name: "Save changes" }).click();
  await drawer.waitFor({ state: "hidden" });
  const savedDrawer = (await fetch(main, "GET", transactionURL)).transaction;
  assert.equal(savedDrawer.notes, "Verified synthetic drawer edit.");
  assert.equal(
    savedDrawer.originalStatement,
    updated.transaction.originalStatement,
  );
  await row
    .getByRole("button", { name: "Open Demo Café", exact: true })
    .press("Enter");
  await drawer.waitFor();
  await page.getByRole("button", { name: "Close transaction" }).press("Enter");
  await page.locator("#transactionDialog[open]").waitFor({ state: "hidden" });
  if (output) {
    await row.screenshot({ path: join(output, "filtered-ledger-row.png") });
    await page.locator(".transaction-statistics").screenshot({
      path: join(output, "transaction-summary-desktop.png"),
    });
  }
  const summaryAxe = await new AxeBuilder({ page })
    .include(".transaction-statistics")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  assert.deepEqual(
    summaryAxe.violations.map(({ id }) => id),
    [],
  );
  await selectScope(fixture.morgan).click();
  await row.waitFor({ state: "detached" });
  await page.waitForFunction(
    () =>
      document.querySelector("#transactionStats [data-matching-transactions]")
        ?.textContent === "0",
  );
  await selectScope(fixture.avery).click();
  await row.waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  if (
    (await page.locator("#toggleSidebar").getAttribute("aria-expanded")) ===
    "true"
  )
    await page.keyboard.press("Escape");
  await page.waitForFunction(
    () =>
      document.getElementById("mainNavigation").getBoundingClientRect().right <=
      1,
  );
  const summaryBounds = await ledgerSummary.evaluate((element) => {
    const width = element.getBoundingClientRect().width;
    return { width, scrollWidth: element.scrollWidth };
  });
  assert.ok(summaryBounds.scrollWidth <= Math.ceil(summaryBounds.width));
  if (output) {
    await page.locator(".transaction-statistics").screenshot({
      path: join(output, "transaction-summary-mobile.png"),
    });
  }
  const following = await fetch(main, "POST", "/api/transaction-imports", {
    ...body,
    filename: "another-synthetic-cafe.csv",
    csvText: body.csvText.replace("19.44", "20.44"),
  });
  assert.equal(following.stage.rows[0].transaction.category, "Coffee Shops");
  assert.equal(following.stage.rows[0].matchedRules.length, 1);

  await page.setViewportSize({ width: 1440, height: 960 });
  await navigate("/dashboard");
  const expenseAction = page
    .locator("#dashboardHeaderActions")
    .getByRole("button", { name: "Log an expense", exact: true });
  try {
    await expenseAction.click();
  } catch (error) {
    if (output)
      await page.screenshot({ path: join(output, "expense-action-error.png") });
    console.log(
      "Expense navigation failed",
      await page.locator("#dashboardHeaderActions").evaluate((host) => ({
        view: document.body.dataset.activeView,
        display: getComputedStyle(host).display,
        inert: host.inert,
        actions: host.querySelectorAll("button").length,
      })),
      errors,
    );
    throw error;
  }
  const expense = page.getByRole("dialog", { name: "Log expense" });
  await expense.getByLabel("What was it for?").fill("Synthetic capture kiosk");
  await expense.getByLabel("Amount (CAD)").fill("19.04");
  await expense.getByRole("combobox", { name: "Paid with" }).click();
  await page
    .getByRole("option", { name: "Juniper Chequing", exact: true })
    .click();
  await expense
    .getByRole("combobox", { name: "Category", exact: true })
    .fill("Coffee Shops");
  await page.getByRole("option", { name: "Coffee Shops", exact: true }).click();
  if (output)
    await expense.screenshot({ path: join(output, "manual-expense.png") });
  await expense.getByRole("button", { name: "Save expense" }).click();
  await page.getByText("Expense saved · $19.04", { exact: true }).waitFor();
  const capture = await fetch(
    main,
    "GET",
    "/api/transactions?q=Synthetic%20capture%20kiosk",
  );
  assert.equal(capture.total, 1);

  await navigate("/import");
  await page.locator("#uploadPerson").selectOption(fixture.avery);
  await page.getByLabel("Choose an import file").setInputFiles({
    name: "synthetic-browser-upload.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      `Date,Merchant,Amount,Account,Category\n${today},Synthetic UI merchant,-41.27,Juniper Chequing,Coffee Shops`,
    ),
  });
  await page.route(
    "**/api/import-inspect?*",
    async (route) => {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ error: "Synthetic file inspection failure" }),
      });
    },
    { times: 1 },
  );
  await page.locator("#unifiedUploadPreview").click();
  await page.getByText(/Choose Continue to retry/).waitFor();
  if (output)
    await page.screenshot({
      path: join(output, "upload-inspection-retry.png"),
    });
  await page.locator("#unifiedUploadPreview").click();
  await page.getByText("Check the details below.", { exact: true }).waitFor();
  if (output)
    await page.screenshot({
      path: join(output, "upload-mapping-step.png"),
    });
  await page.locator("#unifiedUploadPreview").click();
  await page.getByRole("button", { name: "Continue to editing" }).click();
  await page
    .getByRole("table", { name: "Import preview" })
    .getByText("Synthetic UI merchant", { exact: true })
    .waitFor();
  await checkTableWidths(page, "import-review", ".import-preview-scroll");
  await page.setViewportSize({ width: 1440, height: 960 });
  const stagedTable = page.getByRole("table", { name: "Import preview" });
  await stagedTable
    .getByRole("button", { name: "Edit date", exact: true })
    .press("Enter");
  const stagedDate = stagedTable.getByRole("textbox", {
    name: "Edit date",
    exact: true,
  });
  assert.match(await stagedDate.inputValue(), /[A-Za-z]{3} \d{1,2}, \d{4}/);
  if (output)
    await stagedTable
      .locator(".pulse-import-inline")
      .screenshot({ path: join(output, "import-date-editor.png") });
  await stagedDate.press("Escape");
  await page.waitForFunction(() =>
    document.activeElement?.matches('[data-edit-field="date"]'),
  );
  await stagedTable
    .getByRole("combobox", { name: "Edit merchant name", exact: true })
    .press("Enter");
  const stagedMerchant = page.getByRole("combobox", {
    name: "Search merchants",
    exact: true,
  });
  await stagedMerchant.fill("Synthetic UI merchant reviewed");
  await page
    .getByRole("option", {
      name: /Create merchant.*Synthetic UI merchant reviewed/,
    })
    .click();
  await page
    .getByText("Draft row updated. Nothing has been submitted.", {
      exact: true,
    })
    .waitFor();
  await stagedTable
    .getByText("Synthetic UI merchant reviewed", { exact: true })
    .waitFor();
  await stagedTable
    .getByRole("combobox", { name: "Edit category", exact: true })
    .press("Enter");
  const parkingCategory = page.getByRole("option", {
    name: "Parking & Tolls",
    exact: true,
  });
  await parkingCategory.waitFor();
  if (output)
    await page.screenshot({ path: join(output, "import-category-open.png") });
  await parkingCategory.click();
  await stagedTable.getByText("Parking & Tolls", { exact: true }).waitFor();
  assert.equal(
    (await fetch(main, "GET", "/api/transactions?q=Synthetic%20UI%20merchant"))
      .total,
    0,
  );
  await page
    .getByRole("button", { name: "Review import", exact: true })
    .click();
  await page.route(
    "**/api/transaction-imports/*/commit",
    (route) =>
      route.fulfill({
        status: 503,
        json: { error: "Synthetic submit failure. Try again." },
      }),
    { times: 1 },
  );
  await page
    .getByRole("button", { name: "Submit import", exact: true })
    .click();
  await page
    .getByRole("alert")
    .filter({ hasText: "Synthetic submit failure" })
    .waitFor();
  assert.equal(
    (await fetch(main, "GET", "/api/transactions?q=Synthetic%20UI%20merchant"))
      .total,
    0,
  );
  if (output)
    await page.screenshot({ path: join(output, "upload-submit-retry.png") });
  let committedBeforeLostReply = false;
  await page.route(
    "**/api/transaction-imports/*/commit",
    async (route) => {
      const response = await route.fetch();
      committedBeforeLostReply = response.ok();
      await route.abort("failed");
    },
    { times: 1 },
  );
  await page
    .getByRole("button", { name: "Submit import", exact: true })
    .click();
  await page.locator("#importSavedNotice").waitFor();
  if (output)
    await page.screenshot({ path: join(output, "upload-commit.png") });
  const submitted = await fetch(
    main,
    "GET",
    "/api/transactions?q=Synthetic%20UI%20merchant",
  );
  assert.equal(committedBeforeLostReply, true);
  assert.equal(submitted.total, 1);
  assert.equal(submitted.transactions[0].category, "Parking & Tolls");

  const { stage: cleanup } = await fetch(
    main,
    "POST",
    "/api/transaction-imports",
    {
      ...body,
      filename: "synthetic-cleanup.csv",
      csvText: body.csvText
        .replace("Demo Café", "SYNTHETIC LABEL 124")
        .replace("19.44", "11.34"),
    },
  );
  const cleanupUrl = `/api/transaction-imports/${cleanup.id}`;
  await fetch(main, "GET", `${cleanupUrl}/chatgpt-prompt`);
  const response = await fetch(main, "POST", `${cleanupUrl}/cleanup-response`, {
    text: JSON.stringify({
      importId: cleanup.id,
      proposals: [
        {
          rowId: cleanup.rows[0].id,
          changes: { merchant: "Synthetic Label", category: "Coffee Shops" },
          reason: "Synthetic cleanup example",
        },
      ],
    }),
  });
  assert.equal(response.count, 1);
  await navigate("/import");
  await page.getByText("Upload history", { exact: true }).first().click();
  await page
    .getByRole("button", { name: "Review synthetic-cleanup.csv", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Continue to editing", exact: true })
    .click();
  const proposal = page
    .locator(".import-proposal")
    .filter({ hasText: "Synthetic cleanup example" });
  await proposal.getByText("SYNTHETIC LABEL 124", { exact: true }).waitFor();
  assert.equal(
    await proposal.getByText("Coffee Shops", { exact: false }).isVisible(),
    true,
  );
  if (output)
    await proposal.screenshot({ path: join(output, "cleanup-proposal.png") });
  // The review table and proposal list have separate interactive roots.
  // Hold a saved amount response while the user confirms a proposal.
  const patchRoute = `**/api/transaction-imports/${cleanup.id}/rows/*`;
  let patchRequests = 0;
  let releasePatch;
  let firstPatchSaved;
  const heldPatch = new Promise((resolve) => {
    releasePatch = resolve;
  });
  const savedPatch = new Promise((resolve) => {
    firstPatchSaved = resolve;
  });
  await page.route(patchRoute, async (route) => {
    patchRequests++;
    if (patchRequests === 1) {
      const response = await route.fetch();
      firstPatchSaved();
      await heldPatch;
      await route.fulfill({ response });
      return;
    }
    await route.continue();
  });
  const cleanupTable = page.getByRole("table", { name: "Import preview" });
  await cleanupTable
    .getByRole("button", { name: "Edit amount", exact: true })
    .click();
  await cleanupTable
    .getByRole("textbox", { name: "Edit amount", exact: true })
    .fill("-12.34");
  await cleanupTable
    .locator(".pulse-import-inline")
    .getByRole("button", { name: "Save", exact: true })
    .click();
  await savedPatch;
  await proposal.getByRole("button", { name: "Accept", exact: true }).click();
  await page.waitForTimeout(150);
  assert.equal(
    patchRequests,
    1,
    "The proposal waits for the complete staged snapshot from the previous row patch.",
  );
  releasePatch();
  await page
    .getByText("Suggestion accepted. Draft row updated.", { exact: true })
    .waitFor();
  assert.equal(patchRequests, 2);
  await page.unroute(patchRoute);
  const { stage: simultaneous } = await fetch(main, "GET", cleanupUrl);
  assert.equal(simultaneous.rows[0].transaction.amount, -12.34);
  assert.equal(simultaneous.rows[0].transaction.merchant, "Synthetic Label");
  assert.equal(simultaneous.rows[0].transaction.category, "Coffee Shops");
  if (output)
    await writeFile(
      join(output, "staged-patch-order.json"),
      JSON.stringify(
        {
          queuedUntilFirstSnapshot: true,
          postedBeforeCommit: 0,
          amount: simultaneous.rows[0].transaction.amount,
          merchant: simultaneous.rows[0].transaction.merchant,
          category: simultaneous.rows[0].transaction.category,
        },
        null,
        2,
      ),
    );
  assert.equal(
    (await fetch(main, "GET", "/api/transactions?q=Synthetic%20Label")).total,
    0,
  );
  await navigate(`/transactions/${transactionId}`);
  const receiptBytes = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l48AAAAASUVORK5CYII=",
    "base64",
  );
  await page.getByLabel("Choose receipt file").setInputFiles({
    name: "synthetic-receipt.png",
    mimeType: "image/png",
    buffer: receiptBytes,
  });
  const attach = page.getByRole("button", { name: "Attach file", exact: true });
  await attach.waitFor();
  if (output)
    await page.screenshot({ path: join(output, "receipt-review.png") });
  await attach.click();
  await page.getByText(/Document attached/).waitFor();
  const { attachments } = await fetch(
    main,
    "GET",
    `${transactionURL}/attachments`,
  );
  assert.equal(attachments.length, 1);
  const receipt = await main.request.get(
    `/api/attachments/${attachments[0].id}`,
  );
  assert.deepEqual(await receipt.body(), receiptBytes);
  assert.equal(
    (await fetch(main, "GET", transactionURL)).transaction.amount,
    -19.44,
  );
  await navigate("/transactions/transfers");
  await page
    .getByRole("button", { name: "Record transfer", exact: true })
    .click();
  const transfer = page.getByRole("dialog", {
    name: "Record transfer",
    exact: true,
  });
  await transfer.getByLabel("Transfer date", { exact: true }).fill(today);
  const openingBalances = await fetch(main, "GET", "/api/accounts");
  for (const [label, account] of [
    ["From account", "Juniper Chequing"],
    ["To account", "Harbour Chequing"],
  ]) {
    const record = openingBalances.items.find(({ name }) => name === account);
    assert.ok(record);
    await chooseSelect(
      page,
      transfer.getByRole("combobox", { name: label, exact: true }),
      record.id,
    );
  }
  await transfer
    .getByRole("textbox", { name: "Amount", exact: true })
    .fill("25.00");
  const pendingTransfer = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/transfers" &&
      response.request().method() === "POST",
  );
  await transfer
    .getByRole("button", { name: "Record transfer", exact: true })
    .click();
  const transferResult = await pendingTransfer;
  const recordedTransfer = await transferResult.json();
  assert.ok(transferResult.ok(), JSON.stringify(recordedTransfer));
  assert.equal(recordedTransfer.item.amount, 25);
  assert.equal(recordedTransfer.item.updateBalances, false);
  assert.equal(recordedTransfer.item.date, today);
  const transferRow = page
    .locator("#transactionTools li")
    .filter({ hasText: "Juniper Chequing → Harbour Chequing" });
  await transferRow.waitFor();
  assert.match(
    (await transferRow.textContent()) ?? "",
    /Juniper Chequing → Harbour Chequing/,
  );
  const balances = await fetch(main, "GET", "/api/accounts");
  const openingById = new Map(
    openingBalances.items.map((account) => [account.id, account]),
  );
  for (const account of balances.items) {
    const opening = openingById.get(account.id);
    const delta =
      account.id === recordedTransfer.item.fromAccountId
        ? -2500
        : account.id === recordedTransfer.item.toAccountId
          ? 2500
          : 0;
    assert.equal(
      Math.round(account.balance * 100) - Math.round(opening.balance * 100),
      delta,
    );
    assert.equal(account.balanceAsOf, opening.balanceAsOf);
    assert.equal(
      account.transactionBalanceAnchor?.balanceCents,
      opening.transactionBalanceAnchor?.balanceCents,
    );
  }
  if (output)
    await page.screenshot({ path: join(output, "manual-transfer.png") });
  const { transaction: outgoing } = await fetch(
    main,
    "POST",
    "/api/transactions",
    {
      date: today,
      merchant: "Synthetic linked card debit",
      account: "Juniper Chequing",
      category: "Uncategorized",
      person: fixture.avery,
      amount: -63.41,
    },
  );
  const { transaction: incoming } = await fetch(
    main,
    "POST",
    "/api/transactions",
    {
      date: today,
      merchant: "Synthetic linked card credit",
      account: selectedCard,
      category: "Uncategorized",
      person: fixture.avery,
      amount: 63.41,
    },
  );
  await navigate(`/transactions/${outgoing.id}`);
  const transactionSheet = page.getByRole("dialog", {
    name: "Transaction details",
  });
  await transactionSheet
    .getByRole("button", { name: "More transaction actions", exact: true })
    .click();
  await transactionSheet
    .getByRole("menuitem", {
      name: "Transfer between my accounts",
      exact: true,
    })
    .click();
  await transactionSheet
    .getByRole("combobox", { name: "Other account entry", exact: true })
    .click();
  await transactionSheet
    .getByRole("option", { name: /Synthetic linked card credit/ })
    .click();
  if (output)
    await transactionSheet.screenshot({
      path: join(output, "transaction-link-confirmation.png"),
    });
  const linkResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/transfer-links" &&
      response.request().method() === "POST",
  );
  await transactionSheet
    .getByRole("button", { name: "Confirm transfer", exact: true })
    .click();
  assert.ok((await linkResponse).ok());
  await transactionSheet
    .getByRole("button", { name: "Close transaction", exact: true })
    .click();
  for (const [transaction, account] of [
    [outgoing, "Juniper Chequing"],
    [incoming, selectedCard],
  ]) {
    const linked = page.locator(`[data-transaction-row="${transaction.id}"]`);
    await linked
      .getByRole("img", { name: "Verified linked payment", exact: true })
      .waitFor();
    assert.equal(await linked.locator(".tx-account").textContent(), account);
    assert.equal(
      await linked.getByRole("combobox", { name: /^Edit account/ }).count(),
      0,
    );
  }
  if (output)
    await page.screenshot({ path: join(output, "ledger-linked-accounts.png") });
  const largeCount = 611;
  const largeRows = Array.from(
    { length: largeCount },
    (_, index) =>
      `${today},Synthetic volume row ${index + 1},-${index + 301}.42,Juniper Chequing,Coffee Shops`,
  );
  const { stage: large } = await fetch(
    main,
    "POST",
    "/api/transaction-imports",
    {
      ...body,
      filename: "synthetic-volume.csv",
      csvText: ["Date,Merchant,Amount,Account,Category", ...largeRows].join(
        "\n",
      ),
    },
  );
  assert.equal(large.rows.length, largeCount);
  await navigate("/import");
  await page.getByText("Upload history", { exact: true }).first().click();
  await page
    .getByRole("button", { name: "Review synthetic-volume.csv", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Continue to editing", exact: true })
    .click();
  const connectedPath = `**/api/transaction-imports/${large.id}/ai-cleanup`;
  await page.route("**/api/import-ai/status", (route) =>
    route.fulfill({ json: { configured: true, model: "synthetic" } }),
  );
  await page.route(connectedPath, (route) => {
    assert.deepEqual(route.request().postDataJSON(), {
      consent: true,
      webLookup: false,
    });
    return route.fulfill({
      status: 503,
      json: { error: "Synthetic connected cleanup interruption" },
    });
  });
  await page
    .getByRole("button", { name: "Use connected AI", exact: true })
    .click();
  const connected = page.getByRole("region", {
    name: "Connected AI cleanup",
    exact: true,
  });
  const reviewNames = connected.getByRole("button", {
    name: "Review unrecognized rows",
    exact: true,
  });
  assert.equal(await reviewNames.isDisabled(), true);
  await connected.getByLabel(/Send eligible names/).check();
  await connected
    .getByLabel("Look up unfamiliar merchant names online")
    .uncheck();
  await reviewNames.click();
  await page
    .getByRole("alert")
    .filter({ hasText: "Synthetic connected cleanup interruption" })
    .waitFor();
  if (output)
    await connected.screenshot({
      path: join(output, "import-connected-ai-consent.png"),
    });
  await page.unroute(connectedPath);
  await page.unroute("**/api/import-ai/status");
  await page
    .getByRole("button", {
      name: /Continue without AI|Skip remaining AI review/,
    })
    .click();
  const previewPage = page.getByLabel("Import review page", { exact: true });
  await previewPage.selectOption("6");
  const largeTable = page.getByRole("table", { name: "Import preview" });
  const beyondLimit = largeTable
    .getByRole("row")
    .filter({ hasText: "Synthetic volume row 501" });
  await beyondLimit
    .getByRole("combobox", { name: "Edit category", exact: true })
    .click();
  await page
    .getByRole("option", { name: "Parking & Tolls", exact: true })
    .click();
  await beyondLimit.getByText("Parking & Tolls", { exact: true }).waitFor();
  const { stage: savedLarge } = await fetch(
    main,
    "GET",
    `/api/transaction-imports/${large.id}`,
  );
  assert.equal(savedLarge.rows[500].transaction.category, "Parking & Tolls");
  await previewPage.selectOption("7");
  await largeTable
    .getByText("Synthetic volume row 611", { exact: true })
    .waitFor();
  assert.equal(
    (await fetch(main, "GET", "/api/transactions?q=Synthetic%20volume%20row"))
      .total,
    0,
  );
  if (output)
    await page.screenshot({ path: join(output, "staged-import-row-611.png") });
  assert.deepEqual(errors, []);
  if (measurements.length) {
    await writeFile(
      join(output, "matrix", "measurements.json"),
      JSON.stringify(measurements, null, 2),
    );
    console.log(
      `Verified ${measurements.length} two-theme ledger and import review states for the ${stress ? "stress" : "everyday"} fixture in ${engine}.`,
    );
  }
  console.log(
    "Verified direct Chexy split, ledger mutation rollback and retry, account and owner changes, drawer cancel and save, receipt attachment, upload inspection retry and CSV commit, staged category and merchant editing with 611 rows, manual expense capture, local cleanup, duplicates, rules, scoped writes, an account transfer with unchanged balance snapshots, and ledger and Upload History keyboard, geometry and Axe checks.",
  );
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    server.kill("SIGTERM");
    await once(server, "exit");
  }
  removeVerificationDirectory(data);
}
