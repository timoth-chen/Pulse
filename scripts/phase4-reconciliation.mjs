import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";
import storage from "../backend/src/database/storage.js";
import dates from "../backend/src/modules/forecast/dates.js";
import { chooseSelect } from "./dashboard-acceptance-fixtures.mjs";
import {
  createVerificationDirectory,
  removeVerificationDirectory,
  startVerificationServer,
  verificationServerURL,
} from "./verification-browser.mjs";

const output = process.env.PULSE_PHASE4_OUTPUT;
const directory = createVerificationDirectory("signed-acceptance");
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
const dueDate = dates.addDays(today, 4);
const openingDate = dates.addDays(today, -1);
const db = storage.emptyDb();
db.users = [
  {
    id: "review-a",
    name: "Avery Synthetic",
    preferences: { defaultView: "everyone" },
  },
  {
    id: "review-b",
    name: "Rebekah Synthetic",
    preferences: { defaultView: "me" },
  },
];
const [avery, rebekah] = db.users.map(({ name }) => name);
db.accounts = [
  {
    id: "synthetic-a",
    type: "checking",
    name: "Avery Cash Test",
    person: avery,
    balance: 500,
    balanceAsOf: openingDate,
  },
  {
    id: "synthetic-b",
    type: "checking",
    name: "Rebekah Cash Test",
    person: rebekah,
    balance: 1000,
    balanceAsOf: openingDate,
  },
];
db.transactions = [
  {
    id: "net-receipt",
    date: today,
    amount: 700,
    merchant: "Synthetic mixed settlement",
    category: "Transfer",
    accountId: "synthetic-a",
    account: "Avery Cash Test",
    person: avery,
  },
  {
    id: "net-sender",
    date: today,
    amount: -700,
    merchant: "Synthetic counterpart",
    category: "Transfer",
    accountId: "synthetic-b",
    account: "Rebekah Cash Test",
    person: rebekah,
  },
];
db.bills = [
  {
    id: "rent",
    name: "Synthetic rent",
    category: "Rent",
    amount: 1000,
    person: avery,
    direction: "incoming",
    frequency: "one-time",
    nextDueDate: dueDate,
    payFromAccountId: "synthetic-a",
  },
  {
    id: "internet",
    name: "Synthetic internet",
    category: "Internet & Streaming",
    amount: 50,
    person: avery,
    direction: "incoming",
    frequency: "one-time",
    nextDueDate: dueDate,
    payFromAccountId: "synthetic-a",
  },
];
db.reimbursements = [
  {
    id: "travel",
    merchant: "Synthetic travel",
    category: "Travel & Vacation",
    amount: 300,
    date: openingDate,
    creditor: rebekah,
    debtor: avery,
    tags: "Synthetic trip",
    source: "outside-account",
    originalAmount: 600,
  },
  {
    id: "dining",
    merchant: "Synthetic dining",
    category: "Restaurants & Eating out",
    amount: 50,
    date: openingDate,
    creditor: rebekah,
    debtor: avery,
    source: "outside-account",
    originalAmount: 100,
  },
];
db.fundsSetups = [
  {
    id: "future",
    userId: "review-a",
    scope: "",
    accountId: "synthetic-a",
    days: 60,
    buffer: 100,
    dailySpend: 0,
    incomeSource: "none",
    payWith: "checking",
    extra: [],
    charges: [],
  },
];
db.transactionRules = [
  {
    id: "review-coffee",
    name: "Synthetic café category",
    enabled: true,
    match: { merchantName: "Synthetic café" },
    set: { category: "Coffee Shops" },
  },
];
const store = new storage.Store(directory);
store.save(db);
store.close();
const server = startVerificationServer(directory, ["review-a", "review-b"]);
let browser;
const checks = [];
async function screenshot(page, name) {
  if (output)
    await page.screenshot({
      path: join(output, `${name}.png`),
      animations: "disabled",
    });
}
async function captureSurface(page, name) {
  if (!output) return;
  const folder = join(output, "matrix", name);
  await mkdir(folder, { recursive: true });
  for (const width of [390, 430, 768, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ["light", "dark"]) {
      await page.evaluate((theme) => {
        document.documentElement.dataset.theme = theme;
        window.scrollTo(0, 0);
      }, theme);
      assert.ok(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth,
        ),
        `${name} ${width} ${theme}`,
      );
      await page.screenshot({
        path: join(folder, `${width}-${theme}.png`),
        animations: "disabled",
      });
    }
  }
  await page.setViewportSize({ width: 1440, height: 960 });
}
try {
  const baseURL = await verificationServerURL(server);
  assert.ok(baseURL);
  browser = await chromium.launch({ channel: "chrome" });
  if (output) await mkdir(output, { recursive: true });
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1440, height: 960 },
    serviceWorkers: "block",
  });
  const other = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 850 },
    serviceWorkers: "block",
  });
  async function request(method, url, data, client = context) {
    const response = await client.request.fetch(url, { method, data });
    assert.ok(
      response.ok(),
      `${method} ${url} ${response.status()} ${await response.text()}`,
    );
    return response.json();
  }
  await request("POST", "/api/profiles/select", { userId: "review-a" });
  await request("POST", "/api/profiles/select", { userId: "review-b" }, other);
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const browserErrors = [];
  page.on("pageerror", (error) => browserErrors.push(error.message));
  const before = await request("POST", "/api/funds-setup/check", {
    date: today,
  });
  assert.equal(before.recordedCash, 1200);
  assert.equal(before.endBalance, 2250);
  assert.equal(before.unscheduledObligations.length, 2);
  await page.goto("/funds-check");
  await page
    .getByRole("heading", { name: /Cash Outlook|Cash Forecast/ })
    .first()
    .waitFor();
  await page.locator(".cash-outlook-chart:visible svg").first().waitFor();
  await screenshot(page, "cash-outlook-before");
  await page.goto("/transactions");
  await page
    .getByRole("button", {
      name: "Open Synthetic mixed settlement",
      exact: true,
    })
    .click();
  const sheet = page.locator("#transactionDialog");
  await sheet.getByRole("button", { name: "Split", exact: true }).click();
  const parts = [
    ["1000.00", "Synthetic rent"],
    ["50.00", "Synthetic internet"],
    ["-300.00", "Synthetic travel"],
    ["-50.00", "Synthetic dining"],
  ];
  for (const [index, [amount, label]] of parts.entries()) {
    await sheet.getByRole("button", { name: "Add part", exact: true }).click();
    const part = sheet.getByRole("region", {
      name: `Split part ${index + 1}`,
      exact: true,
    });
    await part
      .getByRole("textbox", { name: `Amount for part ${index + 1}` })
      .fill(amount);
    await part
      .getByRole("button", { name: "Details and settlement", exact: true })
      .click();
    const select = part.getByLabel("Settle against");
    const option = select.getByRole("option").filter({ hasText: label });
    const value = await option.getAttribute("value");
    assert.ok(value);
    await select.selectOption(value);
    if (index === 2) {
      await part.getByText("Add tags", { exact: true }).click();
      const search = page.getByRole("combobox", {
        name: "Search or create tags",
      });
      await search.fill("Taiwan & Japan 2026");
      await page.getByRole("option", { name: /Taiwan & Japan 2026/ }).click();
      await search.press("Escape");
    }
    await part
      .getByRole("textbox", { name: "Description", exact: true })
      .fill(label);
    await part
      .getByRole("button", { name: "Settlement details", exact: true })
      .click();
  }
  await sheet.getByText("Parts match the total.").waitFor();
  await screenshot(page, "signed-split-desktop");
  await page.setViewportSize({ width: 390, height: 850 });
  await page.evaluate(() => {
    document.documentElement.dataset.theme = "dark";
  });
  await screenshot(page, "signed-split-mobile-dark");
  const save = page.waitForResponse(
    (response) =>
      response.url().includes("/api/transactions/net-receipt") &&
      response.request().method() === "PUT",
  );
  await sheet
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  const saved = await save;
  assert.ok(saved.ok(), await saved.text());
  await sheet.waitFor({ state: "hidden" });
  const { transaction } = await request("GET", "/api/transactions/net-receipt");
  assert.equal(transaction.amount, 700);
  assert.deepEqual(
    transaction.splits.map((p) => p.tags || ""),
    ["", "", "Taiwan & Japan 2026", ""],
  );
  const tagResults = await request(
    "GET",
    "/api/transactions?facets=" +
      encodeURIComponent(JSON.stringify({ tags: ["Taiwan & Japan 2026"] })),
  );
  assert.equal(
    tagResults.transactions.find((t) => t.id === transaction.id).amount,
    -300,
  );
  assert.equal(tagResults.summary.spending, 0);
  assert.deepEqual(
    transaction.splits.map(({ amount }) => amount),
    [1000, 50, -300, -50],
  );
  const after = await request("POST", "/api/funds-setup/check", {
    date: today,
  });
  assert.equal(after.recordedCash, 1200);
  assert.equal(after.endBalance, 1200);
  assert.equal(after.unscheduledObligations.length, 0);
  const { paid } = await request(
    "GET",
    `/api/bills-agenda?date=${today}&days=60`,
  );
  assert.deepEqual(
    paid
      .filter(({ billId }) => ["rent", "internet"].includes(billId))
      .map(({ timing, settlementStatus }) => [timing, settlementStatus]),
    [
      ["early", "paid"],
      ["early", "paid"],
    ],
  );
  assert.equal(
    (
      await context.request.put("/api/transactions/net-receipt/splits", {
        data: { splits: [], splitRevision: "stale" },
      })
    ).status(),
    409,
  );
  const link = await request("POST", "/api/transfer-links", {
    fromTransactionId: "net-sender",
    toTransactionId: "net-receipt",
  });
  assert.equal(link.link.kind, "household-settlement");
  const scoped = await request(
    "GET",
    `/api/transactions/net-sender?scopeOwner=${encodeURIComponent(rebekah)}`,
    undefined,
    other,
  );
  assert.deepEqual(
    scoped.transaction.relatedAccounts.map(({ id }) => id),
    ["synthetic-b"],
  );
  assert.equal(
    (
      await other.request.get(
        `/api/transactions/net-receipt?scopeOwner=${encodeURIComponent(rebekah)}`,
      )
    ).status(),
    404,
  );
  await request("DELETE", `/api/transfer-links/${link.link.id}`);
  const claims = await request("GET", "/api/reimbursements");
  assert.ok(claims.claims.every(({ outstanding }) => outstanding === 0));
  assert.equal(
    claims.claims.find(({ id }) => id === "travel").allocations[0]
      .transactionId,
    "net-receipt",
  );
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto("/recurring");
  await page.getByRole("button", { name: "Bill filters", exact: true }).click();
  await page.locator("#billsView").selectOption("paid");
  await page
    .getByRole("heading", { name: "Completed payments", exact: true })
    .waitFor();
  await page
    .getByText("Synthetic rent", { exact: true })
    .filter({ visible: true })
    .first()
    .waitFor();
  await screenshot(page, "bills-after");
  await page.goto("/funds-check");
  await page
    .getByRole("heading", { name: /Cash Outlook|Cash Forecast/ })
    .first()
    .waitFor();
  await page.locator(".cash-outlook-chart:visible svg").first().waitFor();
  await screenshot(page, "cash-outlook-after");
  await page.goto("/transactions");
  await page
    .getByRole("button", { name: "Manage transactions" })
    .press("Enter");
  await page
    .getByRole("menuitem", { name: "Money owed", exact: true })
    .waitFor();
  await screenshot(page, "manage-menu");
  await page.getByRole("menuitem", { name: "Money owed", exact: true }).click();
  await page
    .getByRole("heading", { name: "Money owed", exact: true })
    .waitFor();
  const travelDetails = page.locator("#transactionTools details").filter({
    has: page.getByText("Details for Synthetic travel", { exact: true }),
  });
  await travelDetails.locator("summary").press("Enter");
  await screenshot(page, "money-owed-linked-allocations");
  assert.equal(await travelDetails.getAttribute("open"), "");
  await travelDetails
    .getByRole("link", { name: "Open linked split" })
    .waitFor();
  await screenshot(page, "money-owed-linked-allocations");
  await page
    .getByRole("button", { name: "Record outside expense", exact: true })
    .click();
  let dialog = page.getByRole("dialog", { name: "Record outside expense" });
  await dialog.getByLabel("Description").fill("Synthetic shared coffee");
  await dialog.getByRole("combobox", { name: "Category", exact: true }).click();
  await page.getByRole("option", { name: "Coffee Shops", exact: true }).click();
  await chooseSelect(
    page,
    dialog.getByRole("combobox", { name: "Person who owes you" }),
    rebekah,
  );
  await dialog
    .getByRole("textbox", { name: "Original expense amount" })
    .fill("20.00");
  await dialog.getByRole("textbox", { name: "Amount owed" }).fill("10.00");
  await dialog
    .getByRole("button", { name: "Record outside expense", exact: true })
    .click();
  await dialog.waitFor({ state: "hidden" });
  await page
    .getByText("Details for Synthetic shared coffee", { exact: true })
    .click();
  await page.getByRole("button", { name: "Credit or waiver" }).click();
  dialog = page.getByRole("dialog", { name: "Record credit or waiver" });
  await dialog
    .getByRole("textbox", { name: "Reason" })
    .fill("Synthetic review waiver");
  await dialog.getByRole("textbox", { name: "Amount to apply" }).fill("4.00");
  await dialog
    .getByRole("button", { name: "Record credit or waiver", exact: true })
    .click();
  await dialog.waitFor({ state: "hidden" });
  await page.getByText("$6.00 remaining", { exact: true }).waitFor();
  const { claim: reciprocal } = await request(
    "POST",
    "/api/reimbursements/outside-expense",
    {
      creditor: rebekah,
      debtor: avery,
      amount: 6,
      originalAmount: 12,
      date: today,
      merchant: "Synthetic reciprocal lunch",
      category: "Restaurants & Eating out",
    },
    other,
  );
  await page.goto("/transactions/shared");
  await page
    .getByText("Details for Synthetic shared coffee", { exact: true })
    .click();
  const cashBeforeOffset = await request("POST", "/api/funds-setup/check", {
    date: today,
  });
  await page
    .getByRole("button", { name: "Offset an obligation", exact: true })
    .click();
  dialog = page.getByRole("dialog", { name: "Propose an offset", exact: true });
  await chooseSelect(
    page,
    dialog.getByRole("combobox", { name: "Reciprocal obligation" }),
    reciprocal.id,
  );
  await dialog
    .getByRole("textbox", { name: "Reason" })
    .fill("Synthetic reciprocal expense review");
  await dialog
    .getByRole("button", { name: "Propose an offset", exact: true })
    .click();
  await dialog.waitFor({ state: "hidden" });
  const pendingOffset = (
    await request("GET", "/api/reimbursements")
  ).claims.find(({ merchant }) => merchant === "Synthetic shared coffee");
  assert.equal(pendingOffset.outstanding, 6);
  assert.equal(pendingOffset.offsets[0].status, "pending");
  const personal = await other.newPage();
  await personal.goto("/transactions/shared");
  await personal
    .getByText("Details for Synthetic shared coffee", { exact: true })
    .click();
  await personal
    .getByRole("button", { name: "Review offset", exact: true })
    .click();
  const offsetReview = personal.getByRole("dialog", {
    name: "Review offset request",
  });
  await screenshot(personal, "confirm-reciprocal-offset");
  await offsetReview
    .getByRole("button", { name: "Confirm offset", exact: true })
    .click();
  await offsetReview.waitFor({ state: "hidden" });
  const settledOffsets = (
    await request("GET", "/api/reimbursements")
  ).claims.filter(({ id }) => [reciprocal.id, pendingOffset.id].includes(id));
  assert.deepEqual(
    settledOffsets.map(({ outstanding }) => outstanding),
    [0, 0],
  );
  assert.ok(
    settledOffsets.every(({ adjustments }) =>
      adjustments.some(({ kind }) => kind === "offset"),
    ),
  );
  const cashAfterOffset = await request("POST", "/api/funds-setup/check", {
    date: today,
  });
  assert.equal(cashAfterOffset.recordedCash, cashBeforeOffset.recordedCash);
  assert.equal(
    cashAfterOffset.reservedForLater,
    cashBeforeOffset.reservedForLater - 6,
  );
  for (const [path, heading] of [
    ["/transactions/categories", "Categories"],
    ["/transactions/rules", "Transaction rules"],
    ["/transactions/shared", "Money owed"],
  ]) {
    await page.goto(path);
    await page.getByRole("heading", { name: heading, exact: true }).waitFor();
    const width = await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    );
    assert.ok(width);
    await screenshot(page, heading.toLowerCase().replaceAll(" ", "-"));
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
      const finite = document
        .getAnimations()
        .filter(
          (animation) => animation.effect?.getTiming().iterations !== Infinity,
        );
      await Promise.allSettled(finite.map((animation) => animation.finished));
    });
    const axe = await new AxeBuilder({ page })
      .include("#transactionTools")
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    assert.deepEqual(
      axe.violations.map(({ id, nodes }) => ({ id, count: nodes.length })),
      [],
    );
    checks.push({ workspace: heading, accessibilityViolations: 0 });
    await captureSurface(page, heading.toLowerCase().replaceAll(" ", "-"));
  }
  await personal.goto("/dashboard");
  await personal.locator('[data-widget="networth"]').waitFor();
  assert.deepEqual(
    await personal
      .locator("[data-widget]:visible")
      .evaluateAll((cards) => cards.map((card) => card.dataset.widget)),
    ["networth", "overview"],
  );
  await personal.locator('[data-widget="networth"] .pulse-chart svg').waitFor();
  await screenshot(personal, "rebekah-default-dashboard");
  await personal
    .getByRole("button", { name: "Dashboard actions", exact: true })
    .press("Enter");
  await personal
    .getByRole("menuitem", { name: "Customize", exact: true })
    .click();
  const editor = personal.getByRole("dialog", { name: "Customize dashboard" });
  await chooseSelect(
    personal,
    editor.getByRole("combobox", { name: "Default net worth account" }),
    "account:synthetic-b",
  );
  await editor
    .getByRole("button", { name: "Save layout", exact: true })
    .click();
  await editor.waitFor({ state: "hidden" });
  const preferences = await request(
    "GET",
    "/api/preferences",
    undefined,
    other,
  );
  assert.equal(
    preferences.dashboardScopes[rebekah].worthAccount,
    "account:synthetic-b",
  );
  assert.equal(preferences.dashboardScopes[avery], undefined);
  await chooseSelect(
    personal,
    personal.getByRole("combobox", { name: "Net worth history", exact: true }),
    "reporting",
  );
  await personal
    .locator("[data-worth-growth]")
    .getByText("Net savings", { exact: true })
    .waitFor();
  if (output)
    await personal.locator("[data-worth-growth]").screenshot({
      path: join(output, "net-worth-growth-and-comparable-coverage.png"),
      animations: "disabled",
    });
  await page.goto("/dashboard");
  await page.locator('[data-widget="funds"]:visible').waitFor();
  await screenshot(page, "detailed-management-dashboard");
  await page.goto("/transactions/categories");
  const coffee = page.getByRole("button", {
    name: "Actions for Coffee Shops",
    exact: true,
  });
  await coffee.click();
  await page
    .getByRole("menuitem", { name: "Edit category", exact: true })
    .click();
  const categoryDialog = page.getByRole("dialog", {
    name: "Edit category",
    exact: true,
  });
  await categoryDialog.getByLabel("Subcategory colour").fill("#86543c");
  await categoryDialog
    .getByRole("button", { name: "Coffee", exact: true })
    .click();
  await categoryDialog
    .getByRole("button", { name: "Save category", exact: true })
    .click();
  await categoryDialog.waitFor({ state: "hidden" });
  await page
    .getByRole("button", { name: "Actions for Food & drink", exact: true })
    .click();
  await page
    .getByRole("menuitem", { name: "Edit parent identity", exact: true })
    .click();
  const parentDialog = page.getByRole("dialog", {
    name: "Edit Food & drink identity",
    exact: true,
  });
  await parentDialog.getByLabel("Parent colour").fill("#576529");
  await parentDialog
    .getByRole("button", { name: "Groceries", exact: true })
    .click();
  await parentDialog
    .getByRole("button", { name: "Save category", exact: true })
    .click();
  await parentDialog.waitFor({ state: "hidden" });
  await page.reload();
  await page
    .getByRole("heading", { name: "Categories", exact: true })
    .waitFor();
  const catalog = (await request("GET", "/api/categories")).categories;
  const food = [
    "Groceries",
    "Restaurants & Eating out",
    "Coffee Shops",
    "Drinks",
    "Desserts",
  ].map((name) => catalog.find((row) => row.name === name));
  assert.equal(new Set(food.map((row) => row.identityColor)).size, 5);
  assert.equal(new Set(food.map((row) => row.resolvedEmoji)).size, 5);
  assert.equal(food[2].identityColor, "#86543c");
  assert.equal(food[2].customEmoji, "☕");
  assert.equal(food[2].groupColor, "#576529");
  assert.equal(food[2].groupEmoji, "🛒");
  await page.evaluate(() => {
    document.documentElement.dataset.theme = "light";
  });
  await screenshot(page, "categories-independent-preferences");
  await page.evaluate(() => {
    document.documentElement.dataset.theme = "dark";
  });
  await screenshot(page, "categories-independent-preferences-dark");

  for (const count of [2, 3, 4, 5, 10, 15]) {
    const categories = [
      "Groceries",
      "Coffee Shops",
      "Restaurants & Eating out",
      "Desserts",
      "Drinks",
      "Rent",
      "Utilities",
      "Parking & Tolls",
      "Phone",
      "Clothing",
      "Pets",
      "Education",
      "Internet & Streaming",
      "Fitness",
      "Subscriptions",
    ];
    const merchant = `Synthetic ${count}-part allocation`;
    const { transaction: entry } = await request("POST", "/api/transactions", {
      date: today,
      merchant,
      displayName: merchant,
      account: "Avery Cash Test",
      accountId: "synthetic-a",
      person: avery,
      amount: -100,
      category: "Groceries",
    });
    assert.ok(entry?.id);
    await page.setViewportSize({ width: count < 5 ? 1440 : 390, height: 850 });
    if (count < 5) {
      await page.goto("/transactions");
      await page
        .getByRole("button", { name: `Open ${merchant}`, exact: true })
        .click();
    } else {
      await page.goto(`/transactions/${entry.id}`);
    }
    await sheet.getByRole("button", { name: "Split", exact: true }).click();
    const signed = [-(100 + count - 1), ...Array(count - 1).fill(1)];
    for (const [index, amount] of signed.entries()) {
      await sheet
        .getByRole("button", { name: "Add part", exact: true })
        .click();
      const part = sheet.getByRole("region", {
        name: `Split part ${index + 1}`,
        exact: true,
      });
      await part
        .getByRole("textbox", { name: `Amount for part ${index + 1}` })
        .fill(String(amount));
      await part
        .getByLabel(`Show category for part ${index + 1} options`, {
          exact: true,
        })
        .click();
      await page
        .getByRole("option", { name: categories[index], exact: true })
        .click();
      if (index === 1) {
        await part
          .getByRole("button", { name: "Details and settlement", exact: true })
          .click();
        await chooseSelect(
          page,
          part.getByRole("combobox", { name: "Owner", exact: true }),
          rebekah,
        );
        await part
          .getByRole("textbox", { name: "Description", exact: true })
          .fill(
            "Synthetic shared spending · long allocation description for review",
          );
        await part
          .getByRole("button", { name: "Details and settlement", exact: true })
          .click();
      }
    }
    await sheet.getByText("Parts match the total.").waitFor();
    const saveButton = sheet.getByRole("button", {
      name: "Save changes",
      exact: true,
    });
    const geometry = await saveButton.boundingBox();
    assert.ok(
      geometry && geometry.y >= 0 && geometry.y + geometry.height <= 850,
    );
    await screenshot(page, `split-${count}-allocations`);
    await saveButton.click();
    await sheet.waitFor({ state: "hidden" });
    const saved = (await request("GET", `/api/transactions/${entry.id}`))
      .transaction;
    assert.equal(saved.amount, -100);
    assert.deepEqual(
      saved.splits.map((part) => part.amount),
      signed,
    );
    assert.equal(saved.splits[1].person, rebekah);
    checks.push({
      workspace: "Split allocations",
      rows: count,
      savedCents: -10000,
      mobile: count >= 5,
    });
  }
  await page.setViewportSize({ width: 1440, height: 960 });
  const { stage: cleanup } = await request("POST", "/api/transaction-imports", {
    filename: "synthetic-exported-cleanup.csv",
    format: "bank",
    csvText: `Date,Merchant,Amount,Account,Owner\n${today},ZZZ SYNTH TEST,\x2d12.13,Avery Cash Test,${avery}`,
    bankOptions: { account: "Avery Cash Test", owner: avery },
  });
  await page.goto("/import");
  await page.getByText("Upload history", { exact: true }).first().click();
  await page
    .getByRole("button", {
      name: "Review synthetic-exported-cleanup.csv",
      exact: true,
    })
    .click();
  await page
    .getByRole("button", { name: "Continue to editing", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Use my ChatGPT", exact: true })
    .click();
  const chat = page.locator(".chatgpt-import-review");
  const promptDownload = page.waitForEvent("download");
  await chat
    .getByRole("button", { name: "Download prompt", exact: true })
    .click();
  assert.equal(
    (await promptDownload).suggestedFilename(),
    "pulse-chatgpt-cleanup.txt",
  );
  const invalid = {
    importId: cleanup.id,
    proposals: [{ rowId: cleanup.rows[0].id, changes: { amount: 99 } }],
  };
  await chat
    .getByRole("textbox", { name: "Paste the complete CSV or JSON response" })
    .fill(JSON.stringify(invalid));
  await chat
    .getByRole("status")
    .filter({ hasText: /only merchant name, category, tags and optional MCC/i })
    .waitFor();
  assert.equal(
    await chat.getByRole("button", { name: "Review suggestions" }).isEnabled(),
    false,
  );
  await chat.getByLabel("Choose response file").setInputFiles({
    name: "synthetic-reply.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        importId: cleanup.id,
        proposals: [
          {
            rowId: cleanup.rows[0].id,
            changes: {
              merchant: "Synthetic cafés",
              category: "Coffee Shops",
            },
            reason: "Browser fixture",
          },
        ],
      }),
    ),
  });
  await chat
    .getByRole("button", { name: "View changes", exact: true })
    .waitFor();
  if (output)
    await page.locator("#pendingProposals").screenshot({
      path: join(output, "exported-cleanup-comparison.png"),
      animations: "disabled",
    });
  await page
    .locator("#pendingProposals")
    .getByRole("button", { name: "Accept", exact: true })
    .click();
  await chat
    .getByRole("button", { name: "Complete final batch", exact: true })
    .click();
  await chat
    .getByText("Cleanup complete. Continue to Review.", { exact: true })
    .waitFor();
  const completed = (
    await request("GET", `/api/transaction-imports/${cleanup.id}`)
  ).stage;
  assert.equal(completed.rows[0].transaction.amount, -12.13);
  assert.equal(completed.rows[0].transaction.merchant, "Synthetic cafés");
  assert.equal(completed.rows[0].cleanupReviewed, true);
  assert.equal(completed.status, "staged");
  assert.deepEqual(browserErrors, []);
  if (output)
    await writeFile(
      join(output, "results.json"),
      JSON.stringify(
        {
          checks,
          before: {
            actualCash: before.recordedCash,
            closing: before.endBalance,
          },
          after: { actualCash: after.recordedCash, closing: after.endBalance },
          paid,
          signedParts: parts,
          twoSidedLink: link.link.kind,
          reciprocalOffset: {
            amount: 6,
            participantsConfirmed: true,
            actualCash: cashAfterOffset.recordedCash,
          },
          exportedCleanup: {
            promptDownloaded: true,
            protectedAmount: -12.13,
            stageStatus: completed.status,
          },
          personalDashboard: {
            cards: ["networth", "overview"],
            savedDailyAccount: "account:synthetic-b",
          },
        },
        null,
        2,
      ),
    );
  console.log(
    "Verified signed splits from two through fifteen parts, independent category preferences, early bill settlement, Cash Outlook parity, scoped reciprocal offsets, personalized Dashboards and exported cleanup review.",
  );
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    server.kill();
    await once(server, "exit");
  }
  removeVerificationDirectory(directory);
}
