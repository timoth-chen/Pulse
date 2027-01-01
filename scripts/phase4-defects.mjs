import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { chromium, firefox, webkit } from "playwright";
import storage from "../backend/src/database/storage.js";
import investment from "../backend/src/modules/investments/investment-history.js";
import payroll from "../backend/src/modules/payroll/payroll.js";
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
if (output) await mkdir(output, { recursive: true });
const date = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
const directory = createVerificationDirectory("phase4-defects");
const fixture = seedAcceptance(directory, date, true);
const provider = "Synth Utility Statement";
const unbroken =
  "HarbourWorldEliteVisaUnlimitedNorthernTravellersHomeExpensesProtection";
const syntheticOwner = "Rebekah Synthetic";
const due = fixture.day(5);
const labels = {};
const { Store } = storage;
const store = new Store(directory);
try {
  const data = store.load();
  const hydro = data.bills.find(({ id }) => id === "hydro");
  hydro.name = provider;
  delete hydro.statementDate;
  const priorityBill = "Synthetic priority payment";
  data.bills.push({
    id: "priority-today",
    name: priorityBill,
    amount: 7.19,
    category: "Utilities",
    nextDueDate: date,
    scheduleAnchorDate: date,
    frequency: "once",
    person: fixture.avery,
  });
  data.bills.push({
    id: "priority-needs-confirmation",
    name: "Synthetic unverified payment",
    amount: 18.35,
    category: "Utilities",
    nextDueDate: fixture.day(-2),
    scheduleAnchorDate: fixture.day(-2),
    frequency: "one-time",
    person: fixture.avery,
    payFromAccountId: "cash",
  });
  data.accounts.push({
    id: "priority-card",
    name: "Synthetic statement card",
    type: "credit",
    person: fixture.avery,
    balance: 125,
    balanceAsOf: fixture.day(-2),
    statementCloseDate: fixture.day(-5),
    statementBalanceAsOf: fixture.day(-2),
    statementBalance: 125,
    paymentDueDate: fixture.day(10),
    payFromAccountId: "cash",
  });
  data.categories.push(
    {
      id: "household-style-medical",
      name: "Healthcare",
      group: "Health & wellbeing",
      type: "expense",
      identityColor: "#e11768",
      lucideIcon: "RetiredMedicalIcon",
    },
    {
      id: "household-style-parking",
      name: "Parking & Tolls",
      group: "Transport",
      type: "expense",
      identityColor: "#1186dc",
      icon: "🅿️",
    },
  );
  const card = data.accounts.find(({ id }) => id === "visa");
  card.name = `Northern Harbour Rewards Visa ${unbroken}`;
  const account = data.accounts.find(({ id }) => id === "cash");
  for (const [id, merchant, category, amount, linked] of [
    [
      "long-linked",
      "Synthetic linked Visa payment",
      "Credit Card Payment",
      50,
      true,
    ],
    [
      "long-ordinary",
      "Synthetic ordinary Visa payment",
      "Credit Card Payment",
      51,
      false,
    ],
    [
      "long-expense",
      "Synthetic long-account expense",
      "Groceries",
      -4.5,
      false,
    ],
    ["identity-health", "Synthetic medical refund", "Healthcare", 10, false],
    ["identity-parking", "Synthetic parking", "Parking & Tolls", -10, false],
  ]) {
    data.transactions.push({
      id,
      date,
      merchant,
      category,
      amount,
      accountId: card.id,
      account: card.name,
      person: fixture.avery,
      ...(linked && { transferLinkId: "synthetic-review-link" }),
    });
    labels[id] = merchant;
  }
  for (const [id, merchant, metadata] of [
    ["geometry-pending", "Synthetic pending authorization", { pending: true }],
    [
      "geometry-split",
      "Synthetic split transaction",
      {
        splits: [
          { category: "Shopping", amount: -3 },
          { category: "Miscellaneous", amount: -2, person: fixture.morgan },
        ],
        notes: "Synthetic receipt pending",
        tags: "review",
      },
    ],
    [
      "geometry-transfer",
      "Synthetic account transfer",
      { category: "Transfer", manualTransfer: true },
    ],
  ]) {
    data.transactions.push({
      id,
      merchant,
      ...metadata,
      date,
      amount: -5,
      category: metadata.category || "Shopping",
      accountId: card.id,
      account: card.name,
      person: fixture.avery,
    });
    labels[id] = merchant;
  }
  data.transferLinks.push({
    id: "synthetic-review-link",
    kind: "card-payment",
    fromAccountId: account.id,
    toAccountId: card.id,
  });
  data.users.push({
    id: "rebekah-closure",
    name: syntheticOwner,
    preferences: { defaultView: "me" },
  });
  const portfolio = {
    id: "complete-investment",
    name: "Synthetic Complete Portfolio",
    type: "investment",
    person: syntheticOwner,
    balance: 1190,
    balanceAsOf: date,
    investmentActivityBaseline: { openingCash: 1000 },
  };
  data.accounts.push(portfolio, {
    id: "coverage-new",
    name: "Synthetic newly tracked savings",
    type: "savings",
    person: syntheticOwner,
    balance: 20,
    balanceAsOf: date,
  });
  const personalCash = {
    id: "synthetic-salary-cash",
    name: "Synthetic Personal Chequing",
    type: "checking",
    person: syntheticOwner,
    balance: 1080,
    balanceAsOf: date,
  };
  data.accounts.push(personalCash);
  for (const [id, merchant, offset, amount, category] of [
    ["synthetic-salary", "Synthetic Paycheque", -3, 800, "Paychecks"],
    ["synthetic-groceries", "Synthetic Groceries", -2, -120, "Groceries"],
  ]) {
    data.transactions.push({
      id,
      merchant,
      date: fixture.day(offset),
      amount,
      category,
      account: personalCash.name,
      accountId: personalCash.id,
      person: syntheticOwner,
    });
  }
  for (const [offset, linked] of [
    [-17, false],
    [-3, true],
  ]) {
    const payDate = fixture.day(offset);
    const record = payroll.validatePayroll(
      {
        person: syntheticOwner,
        employer: "Synthetic Payroll Co",
        payDate,
        current: {
          gross: 1000,
          net: 800,
          deductionsTotal: 200,
          tax: 150,
          pension: 50,
        },
        ytd: { gross: linked ? 2000 : 1000, net: linked ? 1600 : 800 },
        frequency: 26,
      },
      data,
    );
    data.payrollRecords.push({
      ...record,
      id: `synthetic-statement-${offset}`,
      createdAt: payDate,
      ...(linked ? { transactionId: "synthetic-salary" } : {}),
    });
  }
  const activity = (offset, activityType, netCashAmount, symbol, quantity) => ({
    id: `investment-${offset}-${symbol || activityType}`,
    accountId: portfolio.id,
    date: fixture.day(offset),
    activityType,
    netCashAmount,
    currency: "CAD",
    raw: symbol ? { symbol, quantity } : {},
  });
  data.investmentActivities.push(
    activity(-45, "Buy", -200, "FIRST", 2),
    activity(-44, "Buy", -160, "SECOND", 2),
    activity(-19, "Sell", 170, "FIRST", -1),
    activity(-18, "Sell", 60, "SECOND", -1),
    activity(-17, "Buy", -50, "THIRD", 1),
    activity(-16, "Deposit", 100),
    activity(-15, "Withdrawal", -45),
    activity(-14, "Dividend", 9),
    activity(-13, "Interest", 6),
  );
  for (const [symbol, points] of [
    [
      "FIRST",
      [
        { date: fixture.day(-34), close: 150 },
        { date, close: 180 },
      ],
    ],
    [
      "SECOND",
      [
        { date: fixture.day(-34), close: 70 },
        { date, close: 65 },
      ],
    ],
    ["THIRD", [{ date, close: 55 }]],
  ]) {
    investment.storeSeries(data, {
      providerSymbol: symbol,
      currency: "CAD",
      points,
    });
  }
  // Seven calendar days of opening price coverage, independent of month length.
  for (const series of data.historicalSeries) {
    if (series.providerSymbol !== "THIRD") {
      for (const offset of [-33, -32, -31, -30, -29]) {
        series.points.splice(series.points.length - 1, 0, {
          date: fixture.day(offset),
          close: series.points[0].close,
        });
      }
    }
  }
  data.investmentHistoryRuns.push(
    investment.build(
      data,
      portfolio.id,
      {
        end: date,
        mappings: ["FIRST", "SECOND", "THIRD"].map((symbol) => ({
          symbol,
          providerSymbol: symbol,
          currency: "CAD",
        })),
      },
      { today: date },
    ),
  );
  data.balanceHistory.push(
    {
      key: `account:${personalCash.id}`,
      at: `${fixture.day(-36)}T00:00:00Z`,
      balanceCents: 40000,
      group: "cash",
      person: syntheticOwner,
    },
    {
      key: `account:${personalCash.id}`,
      at: `${date}T00:00:00Z`,
      balanceCents: 108000,
      group: "cash",
      person: syntheticOwner,
    },
    {
      key: "account:complete-investment",
      at: `${fixture.day(-36)}T00:00:00Z`,
      balanceCents: 108000,
      group: "investments",
      person: syntheticOwner,
    },
    {
      key: "account:complete-investment",
      at: `${date}T00:00:00Z`,
      balanceCents: 119000,
      group: "investments",
      person: syntheticOwner,
    },
    {
      key: "account:coverage-new",
      at: `${date}T00:00:00Z`,
      balanceCents: 2000,
      group: "cash",
      person: syntheticOwner,
    },
  );
  data.reimbursements.push({
    id: "synthetic-history-claim",
    date: fixture.day(-5),
    creditor: syntheticOwner,
    debtor: fixture.avery,
    amount: 25,
    merchant: "Synthetic shared groceries",
    category: "Groceries",
  });
  store.save(data);
} finally {
  store.close();
}

const server = startVerificationServer(directory, [
  "avery-demo",
  "morgan-demo",
  "rebekah-closure",
]);
let browser;
const screenshots = [];
async function request(context, method, path, data) {
  const response = await context.request.fetch(path, { method, data });
  assert.ok(
    response.ok(),
    `${method} ${path}: ${response.status()} ${await response.text()}`,
  );
  return response.json();
}
async function capture(page, name) {
  if (!output) return;
  const path = join(output, `${name}.png`);
  await page.screenshot({ path, animations: "disabled", timeout: 30000 });
  screenshots.push(name);
}

try {
  const baseURL = await verificationServerURL(server);
  const engine = process.env.PULSE_PHASE4_ENGINE || "chrome";
  browser =
    engine === "webkit"
      ? await webkit.launch()
      : engine === "firefox"
        ? await firefox.launch()
        : await chromium.launch({ channel: "chrome" });
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1440, height: 960 },
    serviceWorkers: "block",
  });
  await request(context, "POST", "/api/profiles/select", {
    userId: "avery-demo",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (error) => {
    errors.push(error.message);
    console.error(
      `Browser error at ${new URL(page.url()).pathname}`,
      error.stack,
    );
  });
  const cashPlanForDate = () =>
    request(context, "POST", "/api/funds-setup/check", { date, days: 60 });
  const billEvent = (result) =>
    result.timeline
      .find(({ date }) => date === due)
      ?.events.find((event) => event.label === provider);

  const seededAgenda = await request(
    context,
    "GET",
    `/api/bills-agenda?date=${date}&days=30`,
  );
  assert.ok(
    seededAgenda.upcoming.some((bill) => bill.name === provider),
    JSON.stringify(seededAgenda.inactive.map((bill) => bill.name)),
  );
  assert.equal(
    seededAgenda.prioritized.find(({ id }) => id === "priority-today").priority
      .state,
    "due-today",
  );
  await page.goto("/recurring");
  const urgent = page.getByRole("heading", {
    name: "Past payments to confirm",
  });
  await urgent.waitFor().catch(async (error) => {
    console.error(
      "Bills startup",
      page.url(),
      ((await page.locator("body").textContent()) ?? "")
        .replace(/\s+/g, " ")
        .slice(0, 2000),
    );
    throw error;
  });
  await page
    .getByRole("listitem")
    .filter({ hasText: "Synthetic unverified payment" })
    .getByRole("button", {
      name: "Confirm payment for Synthetic unverified payment",
    })
    .waitFor();
  await page
    .getByRole("listitem")
    .filter({ hasText: "Synthetic priority payment" })
    .getByRole("button", { name: "Mark paid for Synthetic priority payment" })
    .waitFor();
  await capture(page, "bills-priority");
  const editor = page.getByRole("button", {
    name: `Check amount for ${provider}`,
    exact: true,
  });
  try {
    await editor.click();
  } catch (error) {
    console.error(
      JSON.stringify({
        url: page.url(),
        errors,
        body: (await page.locator("body").textContent())
          .replace(/\s+/g, " ")
          .slice(0, 7000),
      }),
    );
    await capture(page, "bill-workflow-startup");
    throw error;
  }
  await capture(page, "bill-estimated-amount-editor");
  await page
    .getByRole("textbox", { name: "Bill amount", exact: true })
    .fill("191.24");
  await page.getByRole("button", { name: "Save amount", exact: true }).click();
  await page
    .getByText("Bill amount updated in Bills, Calendar and Cash Outlook.")
    .waitFor();
  assert.equal(
    billEvent(
      await request(context, "POST", "/api/funds-setup/check", {
        date,
        days: 60,
      }),
    ).amount,
    -191.24,
  );

  await page.goto("/calendar");
  const previousCalendarMonth =
    date.slice(0, 7) !== fixture.day(-2).slice(0, 7);
  if (previousCalendarMonth)
    await page.getByRole("button", { name: "Previous month" }).click();
  await page
    .locator("[data-calendar-event]")
    .filter({ hasText: "Synthetic unverified payment" })
    .getByText("Needs confirmation", { exact: true })
    .waitFor();
  if (previousCalendarMonth)
    await page.getByRole("button", { name: "Next month" }).click();
  await page
    .locator("[data-calendar-event]")
    .filter({ hasText: "Synthetic priority payment" })
    .getByText("Due today", { exact: true })
    .waitFor();
  await capture(page, "calendar-priority");
  if (date.slice(0, 7) !== due.slice(0, 7))
    await page.getByRole("button", { name: "Next month" }).click();
  const calendarBill = page
    .locator("[data-calendar-event]")
    .filter({ hasText: provider });
  await calendarBill.getByText("Estimated", { exact: true }).waitFor();
  assert.match(await calendarBill.textContent(), /191\.24/);
  await capture(page, "calendar-estimated-amount");
  await calendarBill
    .getByRole("button", { name: `Check amount for ${provider}` })
    .click();
  await page
    .getByRole("textbox", { name: "Bill amount", exact: true })
    .fill("198.76");
  await chooseSelect(
    page,
    page.getByRole("combobox", { name: "Apply amount to" }),
    "occurrence",
  );
  await page.getByRole("button", { name: "Save amount", exact: true }).click();
  await calendarBill.getByText(/198\.76/).waitFor();
  assert.equal(billEvent(await cashPlanForDate()).amount, -198.76);

  await calendarBill.getByRole("button", { name: /^Mark paid for/ }).click();
  const payment = page.getByRole("dialog", { name: "Record bill payment" });
  await payment.waitFor();
  await capture(page, "calendar-record-payment");
  await payment.getByRole("button", { name: "Confirm paid" }).click();
  await payment.waitFor({ state: "hidden" });
  assert.equal(
    billEvent(
      await request(context, "POST", "/api/funds-setup/check", {
        date,
        days: 60,
      }),
    ),
    undefined,
  );

  const pastName = "Synthetic unverified payment";
  const dashboardURL = `/api/dashboard?date=${date}&range=rolling-month`;
  const cashPlan = () =>
    request(context, "POST", "/api/funds-setup/check", { date, days: 60 });
  const expectedPayment = (plan) =>
    plan.openingEstimates.find(({ label }) => label === pastName);
  const baseline = await request(context, "GET", dashboardURL);
  const homeBefore = await request(context, "GET", "/api/dashboard/home");
  const forecastBefore = await cashPlan();
  assert.equal(expectedPayment(forecastBefore)?.amount, -18.35);
  assert.ok(homeBefore.upcoming.some(({ name }) => name === pastName));
  await page.goto("/recurring");
  const pendingBill = page.getByRole("listitem").filter({ hasText: pastName });
  await pendingBill.getByRole("button", { name: /Confirm payment/ }).click();
  const pastPayment = page.getByRole("dialog", { name: "Record bill payment" });
  await pastPayment.waitFor();
  await capture(page, "bill-direct-past-confirmation");
  await pastPayment.getByRole("button", { name: "Confirm paid" }).click();
  await page
    .getByText(
      `${pastName} marked paid. The recorded confirmation is in Completed payments.`,
    )
    .waitFor();
  await pendingBill.waitFor({ state: "hidden" });
  await page
    .locator("summary")
    .filter({ hasText: /^Completed payments/ })
    .click();
  await pendingBill.getByText("Awaiting bank match", { exact: true }).waitFor();
  await capture(page, "bill-past-confirmation-completed");

  const homeAfter = await request(context, "GET", "/api/dashboard/home");
  assert.ok(!homeAfter.upcoming.some(({ name }) => name === pastName));
  const after = await request(context, "GET", dashboardURL);
  assert.equal(
    after.attention.billsNeedingConfirmation,
    baseline.attention.billsNeedingConfirmation - 1,
  );
  assert.equal(expectedPayment(await cashPlan())?.amount, -18.35);
  await page.goto("/calendar");
  if (previousCalendarMonth)
    await page.getByRole("button", { name: "Previous month" }).click();
  await page
    .locator("[data-calendar-event]")
    .filter({ hasText: pastName })
    .getByText("Awaiting bank match", { exact: true })
    .waitFor();
  await capture(page, "calendar-awaiting-bank-match");
  await page.goto("/recurring");

  await page.getByRole("button", { name: "Add e-transfer" }).click();
  const transfer = page.getByRole("dialog", { name: "Add e-transfer" });
  await transfer.getByLabel("For what?").fill("Synthetic one-time transfer");
  await transfer.getByLabel("Amount (CAD)").fill("35.25");
  await chooseSelect(
    page,
    transfer.getByRole("combobox", { name: "Recipient’s account" }),
    "morgan-cash",
  );
  await transfer.getByLabel("Payment date unknown").uncheck();
  await transfer.getByLabel("Due date", { exact: true }).fill(date);
  await transfer.getByLabel("Due date", { exact: true }).press("Tab");
  await capture(page, "one-time-transfer-editor");
  await transfer.getByRole("button", { name: "Schedule transfer" }).click();
  await transfer.waitFor({ state: "hidden" });
  const scheduled = page
    .getByRole("listitem")
    .filter({ hasText: "Synthetic one-time transfer" });
  await scheduled.getByText(/One-time/).waitFor();
  await capture(page, "e-transfers-outstanding");
  await scheduled
    .getByRole("button", { name: "Edit Synthetic one-time transfer" })
    .click();
  const editTransfer = page.getByRole("dialog", { name: "Edit transfer" });
  const scheduledDate = fixture.day(1);
  await editTransfer.getByLabel("Amount (CAD)").fill("39.87");
  await editTransfer
    .getByLabel("Due date", { exact: true })
    .fill(scheduledDate);
  await editTransfer.getByLabel("Due date", { exact: true }).press("Tab");
  const [savedTransfer] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.startsWith(
          "/api/cash-calendar/transfers/",
        ) && response.request().method() === "PUT",
    ),
    editTransfer
      .getByRole("button", { name: "Save changes", exact: true })
      .click(),
  ]);
  assert.ok(savedTransfer.ok());
  const { item: edited } = await savedTransfer.json();
  assert.equal(edited.amount, 39.87);
  assert.equal(edited.date, scheduledDate);

  const wide = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/calendar");
  const showScheduledMonth = async () => {
    if (scheduledDate.slice(0, 7) !== date.slice(0, 7))
      await page.getByRole("button", { name: "Next month" }).click();
  };
  await showScheduledMonth();
  const calendarTransfer = page
    .locator("[data-calendar-event]")
    .filter({ hasText: "Synthetic one-time transfer" });
  await calendarTransfer.getByText(/39\.87/).waitFor();
  await calendarTransfer
    .getByRole("button", { name: "Mark paid", exact: true })
    .press("Enter");
  await calendarTransfer
    .getByRole("button", { name: "Paid · undo", exact: true })
    .waitFor();
  await page.reload();
  await showScheduledMonth();
  await calendarTransfer
    .getByRole("button", { name: "Paid · undo", exact: true })
    .waitFor();
  await capture(page, "calendar-transfer-paid-mobile");
  await calendarTransfer
    .getByRole("button", { name: "Paid · undo", exact: true })
    .press("Enter");
  await calendarTransfer
    .getByRole("button", { name: "Mark paid", exact: true })
    .waitFor();
  await page.setViewportSize(wide);
  await page.goto("/recurring");
  await scheduled
    .getByRole("button", { name: "Edit Synthetic one-time transfer" })
    .click();
  const cancelTransfer = page.getByRole("dialog", { name: "Edit transfer" });
  await cancelTransfer
    .getByRole("button", { name: "Cancel transfer", exact: true })
    .click();
  await cancelTransfer
    .getByRole("button", { name: "Confirm cancellation", exact: true })
    .click();
  await cancelTransfer.waitFor({ state: "hidden" });
  await chooseSelect(
    page,
    page.getByRole("combobox", { name: "Show e-transfers" }),
    "history",
  );
  await scheduled.getByText("Cancelled", { exact: true }).waitFor();

  await page.goto("/recurring");
  const cardName = "Synthetic statement card";
  const cardRow = page.getByRole("listitem").filter({ hasText: cardName });
  await cardRow
    .getByText("Statement balance remaining", { exact: false })
    .waitFor();
  const reviewCard = cardRow.getByRole("link", {
    name: `Review card payment for ${cardName}`,
  });
  assert.equal(
    await reviewCard.getAttribute("href"),
    "/accounts/priority-card",
  );
  await capture(page, "bills-review-card-payment");
  await reviewCard.click();
  await page.waitForURL("**/accounts/priority-card");
  await page.getByLabel("Card payment cycles", { exact: true }).waitFor();
  const cardPayment = await request(context, "POST", "/api/transactions", {
    date,
    bankPostedDate: date,
    amount: 125,
    category: "Credit Card Payment",
    person: fixture.avery,
    merchant: "Synthetic posted card credit",
    account: cardName,
    accountId: "priority-card",
  });
  assert.ok(cardPayment.transaction.id);
  await page.goto("/recurring");
  const billFilters = page.getByRole("button", { name: "Bill filters" });
  const cardActions = page.locator("#headerActionsMenu summary");
  if (!(await billFilters.isVisible()) && (await cardActions.isVisible()))
    await cardActions.click();
  await billFilters.click();
  await page.locator("#billsView").selectOption("paid");
  await page.keyboard.press("Escape");
  const matched = await cardRow
    .getByRole("link", { name: `View matched payment for ${cardName}` })
    .getAttribute("href");
  assert.equal(matched, `/transactions/${cardPayment.transaction.id}`);
  assert.equal(
    await cardRow
      .getByRole("link", { name: `Review card payment for ${cardName}` })
      .count(),
    0,
  );
  await capture(page, "bills-posted-card-payment");

  await page.goto("/calendar");
  await page.getByRole("button", { name: "Next month" }).waitFor();
  await page.locator("[data-calendar-date]").first().waitFor();
  const planned = "Synthetic undated transfer";
  const personalCashPlan = () =>
    request(
      context,
      "POST",
      `/api/funds-setup/check?scopeOwner=${encodeURIComponent(fixture.avery)}`,
      { date, days: 60 },
    );

  await page.getByRole("button", { name: "Add e-transfer" }).click();
  const unscheduledEditor = page.getByRole("dialog", {
    name: "Add e-transfer",
  });
  await unscheduledEditor.getByLabel("For what?").fill(planned);
  await unscheduledEditor.getByLabel("Amount (CAD)").fill("26.50");
  await chooseSelect(
    page,
    unscheduledEditor.getByRole("combobox", { name: "Payer’s account" }),
    "avery-cash",
  );
  await chooseSelect(
    page,
    unscheduledEditor.getByRole("combobox", { name: "Recipient’s account" }),
    "morgan-cash",
  );
  await unscheduledEditor.getByLabel("Payment date unknown").check();
  await unscheduledEditor
    .getByRole("button", { name: "Save without date" })
    .click();
  await unscheduledEditor.waitFor({ state: "hidden" });
  const undatedRow = page
    .getByRole("region", { name: "Unscheduled transfers" })
    .locator("[data-calendar-event]")
    .filter({ hasText: planned });
  await undatedRow.waitFor();
  assert.ok(
    !(await personalCashPlan()).timeline
      .flatMap(({ events }) => events)
      .some(({ label }) => label === planned),
  );
  await page.setViewportSize({ width: 390, height: 900 });
  await undatedRow
    .getByRole("button", { name: "Set date", exact: true })
    .click();
  const scheduledEditor = page.getByRole("dialog", { name: "Edit transfer" });
  const scheduledInput = scheduledEditor.getByLabel("Due date", {
    exact: true,
  });
  assert.equal(await scheduledInput.inputValue(), "");
  await scheduledInput.fill(date);
  await scheduledInput.press("Tab");
  await chooseSelect(
    page,
    scheduledEditor.getByRole("combobox", { name: "Repeat", exact: true }),
    "monthly",
  );
  await capture(page, "calendar-recurring-transfer-editor-mobile");
  await scheduledEditor
    .getByRole("button", { name: "Schedule transfer" })
    .click();
  await scheduledEditor.waitFor({ state: "hidden" });
  // A 60-day window can contain three monthly dates near the end of February.
  // Derive the expected dates independently of the forecast recurrence helper.
  const anchor = new Date(`${date}T12:00:00Z`);
  const expectedPayments = [];
  for (let month = 0; month < 3; month++) {
    const year = anchor.getUTCFullYear();
    const index = anchor.getUTCMonth() + month;
    const last = new Date(Date.UTC(year, index + 1, 0)).getUTCDate();
    const next = new Date(
      Date.UTC(year, index, Math.min(last, anchor.getUTCDate()), 12),
    );
    if (next.getTime() - anchor.getTime() <= 60 * 86400000)
      expectedPayments.push([next.toISOString().slice(0, 10), -26.5]);
  }
  const scheduledPayments = (await personalCashPlan()).timeline.flatMap(
    ({ date, events }) =>
      events
        .filter(({ label }) => label === planned)
        .map(({ amount }) => [date, amount]),
  );
  assert.deepEqual(scheduledPayments, expectedPayments);
  const installment = "Synthetic reimbursement from a relative";
  const pageActions = page.locator("#headerActionsMenu summary");
  if (
    (await pageActions.isVisible()) &&
    !(await page.getByRole("button", { name: "Add e-transfer" }).isVisible())
  )
    await pageActions.click();
  await page.getByRole("button", { name: "Add e-transfer" }).click();
  const monthly = page.getByRole("dialog", { name: "Add e-transfer" });
  await monthly.getByLabel("For what?").fill(installment);
  await monthly.getByLabel("Amount (CAD)").fill("66.33");
  await chooseSelect(
    page,
    monthly.getByRole("combobox", { name: "Transfer type" }),
    "outside",
  );
  await chooseSelect(
    page,
    monthly.getByRole("combobox", { name: "Direction" }),
    "in",
  );
  await monthly.getByLabel("Contact name").fill("Synthetic Relative");
  await chooseSelect(
    page,
    monthly.getByRole("combobox", { name: "Recipient’s account" }),
    "avery-cash",
  );
  await monthly.getByLabel("Payment date unknown").check();
  await chooseSelect(
    page,
    monthly.getByRole("combobox", { name: "Repeat", exact: true }),
    "monthly",
  );
  await monthly.getByLabel("Arrangement begins", { exact: true }).fill(date);
  await capture(page, "undated-monthly-reimbursement-editor");
  await monthly.getByRole("button", { name: "Save without date" }).click();
  await monthly.waitFor({ state: "hidden" });
  await page
    .getByRole("region", { name: "Unscheduled transfers" })
    .getByText(installment, { exact: true })
    .waitFor();
  assert.ok(
    !(await personalCashPlan()).timeline
      .flatMap((day) => day.events)
      .some((event) => event.label === installment),
  );
  await page.goto("/recurring");
  await page.getByRole("heading", { name: "Expected e-transfers" }).waitFor();
  const billsInstallment = page.getByText(installment, { exact: true });
  if (!(await billsInstallment.isVisible())) {
    const agenda = await request(
      context,
      "GET",
      `/api/bills-agenda?date=${date}`,
    );
    assert.ok(
      agenda.sharedTransfers.some(
        (row) => row.label === installment && !row.paid,
      ),
      "The undated reimbursement must be returned in the Bills agenda.",
    );
  }
  await billsInstallment.waitFor();
  await capture(page, "undated-monthly-reimbursement-bills");
  await page.goto("/calendar");
  await page.locator("[data-calendar-date]").first().waitFor();
  for (const width of [390, 430, 768, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ["light", "dark"]) {
      await page.evaluate((theme) => {
        document.documentElement.dataset.theme = theme;
      }, theme);
      const calendar = await page
        .locator("#view-calendar")
        .evaluate((element) => ({
          content: element.clientWidth,
          scroll: element.scrollWidth,
          cells: [...element.querySelectorAll("[data-calendar-date]")].map(
            (day) => day.getBoundingClientRect().width,
          ),
        }));
      assert.ok(
        calendar.scroll <= calendar.content + 1,
        `Calendar overflows at ${width} ${theme}.`,
      );
      assert.ok(
        calendar.cells.every((width) => width >= 32),
        `Calendar buttons became too narrow at ${width} ${theme}.`,
      );
      await capture(page, `calendar-${width}-${theme}`);
    }
  }
  await page.setViewportSize({ width: 1440, height: 960 });

  await page.goto("/transactions");
  await page
    .getByRole("button", { name: "Add transaction", exact: true })
    .click();
  await page.getByRole("button", { name: "Full transaction form" }).click();
  const entry = page.getByRole("dialog", { name: "Add a transaction" });
  await entry.getByLabel("Merchant").fill("Synthetic direct entry");
  await entry
    .getByRole("combobox", { name: "Category", exact: true })
    .fill("Groceries");
  await entry.getByRole("option", { name: "Groceries", exact: true }).click();
  await entry.getByLabel("Amount (negative = spending)").fill("-14.32");
  await entry.getByRole("combobox", { name: "Account", exact: true }).click();
  await page.getByRole("option", { name: /^Juniper Chequing\b/ }).click();
  const saved = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/transactions" &&
      response.request().method() === "POST" &&
      response.ok(),
  );
  await entry.getByRole("button", { name: "Add transaction" }).click();
  await saved;
  await entry.waitFor({ state: "hidden" });
  const added = page
    .getByRole("row")
    .filter({ hasText: "Synthetic direct entry" });
  const addedId = await added.getAttribute("data-transaction-row");
  await page.goto(`/transactions/${addedId}`);
  await page.getByRole("dialog", { name: "Transaction details" }).waitFor();
  await page.getByRole("button", { name: "Close transaction" }).click();
  await page.waitForURL("**/transactions");

  await page.goto("/accounts");
  await page
    .getByLabel("Chart view", { exact: true })
    .selectOption("breakdown");
  await page
    .getByRole("img", { name: "Assets, liabilities and net worth by period" })
    .waitFor();
  await page
    .getByRole("combobox", { name: "Inspect account period" })
    .waitFor();
  await capture(page, "accounts-breakdown");
  await page
    .getByLabel("Chart view", { exact: true })
    .selectOption("allocation");
  await page
    .getByRole("img", { name: "Assets by account type", exact: true })
    .waitFor();
  await page
    .getByRole("button", {
      name: "Filter accounts to Cash & savings",
      exact: true,
    })
    .first()
    .click();
  await capture(page, "accounts-allocation");
  await page.locator("#accountsFilterTrigger").click();
  assert.equal(await page.locator("#accountsGroup").inputValue(), "cash");
  await page.locator("#resetAccountFilters").click();
  assert.equal(await page.locator("#accountsGroup").inputValue(), "");
  await page
    .getByLabel("Chart view", { exact: true })
    .selectOption("performance");
  const overviewEntry = page
    .getByRole("button", { name: /Juniper Chequing/ })
    .first();
  await overviewEntry.waitFor();
  const visibility = page.getByRole("switch", {
    name: "Include Juniper Chequing in overview",
    exact: true,
  });
  assert.equal(await visibility.getAttribute("aria-checked"), "true");
  await visibility.click();
  await page.waitForFunction(
    () =>
      document
        .querySelector('[aria-label="Include Juniper Chequing in overview"]')
        ?.getAttribute("aria-checked") === "false",
  );
  await visibility.click();
  await page.waitForFunction(
    () =>
      document
        .querySelector('[aria-label="Include Juniper Chequing in overview"]')
        ?.getAttribute("aria-checked") === "true",
  );
  await capture(page, "accounts-overview");
  await overviewEntry.click();
  const accountActivity = page.getByRole("table", {
    name: "Account transactions",
    exact: true,
  });
  await accountActivity.waitFor();
  const accountRow = accountActivity
    .getByRole("row")
    .filter({ hasText: "Synthetic direct entry" });
  await accountRow
    .getByRole("combobox", { name: "Edit category for Synthetic direct entry" })
    .click();
  await page.getByRole("option", { name: "Utilities", exact: true }).click();
  await accountRow.getByText("Utilities", { exact: true }).waitFor();
  await page
    .locator("#accountActivityNotice")
    .getByText("Transaction updated.", { exact: true })
    .waitFor();
  assert.equal(
    (await request(context, "GET", `/api/transactions/${addedId}`)).transaction
      .category,
    "Utilities",
  );
  await page
    .getByRole("button", { name: "Account filters", exact: true })
    .click();
  await page
    .getByRole("searchbox", { name: "Search", exact: true })
    .fill("Synthetic direct entry");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  assert.equal(
    await accountActivity.locator("[data-transaction-row]").count(),
    1,
  );
  await page.getByRole("heading", { name: "Filtered activity" }).waitFor();
  await capture(page, "account-detail-filtered-activity");
  for (const width of [390, 430, 768, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ["light", "dark"]) {
      await page.evaluate((theme) => {
        document.documentElement.dataset.theme = theme;
      }, theme);
      const bounds = await accountRow.evaluate((row) => {
        const amount = row.querySelector(".tx-money").getBoundingClientRect();
        const action = row
          .querySelector(".tx-open button")
          .getBoundingClientRect();
        return {
          width: document.documentElement.scrollWidth,
          amount: amount.right,
          actionLeft: action.left,
          actionRight: action.right,
        };
      });
      assert.ok(
        bounds.width <= width + 1,
        `Account activity page overflows at ${width} ${theme}.`,
      );
      assert.ok(
        bounds.actionRight <= width && bounds.amount <= bounds.actionLeft + 1,
        `Account activity actions overlap at ${width} ${theme}: ${JSON.stringify(bounds)}.`,
      );
      await capture(page, `account-detail-${width}-${theme}`);
    }
  }
  await page.setViewportSize({ width: 1440, height: 960 });
  await accountRow
    .getByRole("button", { name: "Open Synthetic direct entry" })
    .click();
  await page.getByRole("dialog", { name: "Transaction details" }).waitFor();
  await page.getByRole("button", { name: "Close transaction" }).click();
  await page.waitForURL("**/accounts/avery-cash");
  await page.goto("/transactions");

  await page.locator('[data-transaction-row="geometry-split"]').waitFor();
  await request(
    context,
    "POST",
    "/api/transactions/geometry-split/attachments",
    {
      name: "Synthetic attachment.pdf",
      data: Buffer.from("%PDF-1.4\nSynthetic attachment").toString("base64"),
    },
  );
  const attachmentScope = `scopeOwner=${encodeURIComponent(fixture.morgan)}`;
  const partialLedger = await request(
    context,
    "GET",
    `/api/transactions?matchingId=geometry-split&${attachmentScope}`,
  );
  assert.equal(partialLedger.transaction.scopePartial, true);
  assert.equal(partialLedger.transaction.attachmentCount, 0);
  const restrictedAttachment = await context.request.get(
    `/api/transactions/geometry-split/attachments?${attachmentScope}`,
  );
  assert.equal(restrictedAttachment.status(), 404);
  await page.reload();
  await page
    .locator('[data-transaction-row="geometry-split"]')
    .getByRole("img", { name: "1 attachment" })
    .waitFor();

  const geometries = [];
  for (const width of [390, 430, 768, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ["light", "dark"]) {
      await page.evaluate((theme) => {
        document.documentElement.dataset.theme = theme;
      }, theme);
      const rows = [];
      for (const id of Object.keys(labels)) {
        const row = page.locator(`[data-transaction-row="${id}"]`);
        await row.waitFor();
        rows.push(
          await row.evaluate((element) => {
            const box = (sel) =>
              element.querySelector(sel)?.getBoundingClientRect().toJSON();
            const textBox = (selector) => {
              const range = document.createRange();
              range.selectNodeContents(element.querySelector(selector));
              return range.getBoundingClientRect().toJSON();
            };
            const label = textBox(
              '[data-slot="account-label"] span:last-child',
            );
            const account = box(".tx-account");
            const nameNode = element.querySelector(
              '[data-slot="ledger-merchant-name"]',
            );
            const range = document.createRange();
            range.selectNodeContents(nameNode);
            const merchant = range.getBoundingClientRect().toJSON();
            const merchantCell = box(".tx-merchant");
            const owner = box(".tx-owner");
            const amount = box(".tx-money");
            const details = box(".tx-open");
            return {
              label,
              account,
              merchant,
              merchantCell,
              owner,
              amount,
              details,
              alignment: [
                box('.tx-merchant [data-slot="ledger-merchant-name"]').left,
                box('[data-financial-avatar="merchant"]').left,
                box('.tx-category [data-slot="badge"]').left,
                box('.tx-account [data-slot="account-label"] > span').left,
                label.left,
                box('.tx-owner [role="img"]').left +
                  box('.tx-owner [role="img"]').width / 2,
                textBox('[data-slot="ledger-amount"]').right,
                box(".tx-open button").left,
              ],
              table: getComputedStyle(element.closest("table")).tableLayout,
            };
          }),
        );
      }
      await page
        .locator('[data-transaction-row="long-linked"]')
        .scrollIntoViewIfNeeded();
      await capture(page, `ledger-${width}-${theme}`);
      for (const {
        label,
        account,
        owner,
        amount,
        merchant,
        merchantCell,
        table,
      } of rows) {
        assert.equal(table, "fixed");
        assert.ok(
          label.left >= account.left - 1 && label.right <= account.right + 1,
          `Account text spills at ${width} ${theme} ${JSON.stringify({ label, account, owner, amount })}`,
        );
        assert.ok(
          merchant.right <= merchantCell.right + 1,
          `Merchant name spills at ${width} ${theme} ${JSON.stringify({ merchant, merchantCell })}`,
        );
        for (const other of [owner, amount]) {
          const overlaps =
            label.right > other.left + 1 &&
            label.left < other.right - 1 &&
            label.bottom > other.top + 1 &&
            label.top < other.bottom - 1;
          assert.equal(
            overlaps,
            false,
            `Ledger columns collide at ${width} ${theme} ${JSON.stringify({ label, account, owner, amount, other })}`,
          );
        }
      }
      for (let column = 0; column < rows[0].alignment.length; column++) {
        const values = rows.map(({ alignment }) => alignment[column]);
        assert.ok(
          Math.max(...values) - Math.min(...values) <= 1,
          `Ledger alignment at ${width} ${theme}, metric ${column}: ${values}`,
        );
      }
      const readIcon = (id) =>
        page
          .locator(
            `[data-transaction-row="${id}"] .tx-category [data-slot="category-emoji"]`,
          )
          .first()
          .textContent();
      assert.equal(
        await readIcon("long-linked"),
        await readIcon("long-ordinary"),
      );
      const identities = [
        ["long-linked", "💳"],
        ["identity-health", "🩺"],
        ["identity-parking", "🅿️"],
      ];
      const colours = [];
      for (const [id, icon] of identities) {
        assert.equal(await readIcon(id), icon);
        const tinted = page.locator(
          `[data-transaction-row="${id}"] .tx-category [data-slot="badge"]`,
        );
        const colour = await tinted.evaluate((element) => {
          const { color, backgroundColor } = getComputedStyle(element);
          const context = document.createElement("canvas").getContext("2d");
          const luminance = (paint) => {
            context.fillStyle = paint;
            context.fillRect(0, 0, 1, 1);
            const pixel = context.getImageData(0, 0, 1, 1).data;
            const [red, green, blue] = Array.from(pixel).map((value) => {
              const channel = value / 255;
              return channel <= 0.04045
                ? channel / 12.92
                : ((channel + 0.055) / 1.055) ** 2.4;
            });
            return red * 0.2126 + green * 0.7152 + blue * 0.0722;
          };
          const foreground = luminance(color);
          const background = luminance(backgroundColor);
          return {
            color,
            backgroundColor,
            contrast:
              (Math.max(foreground, background) + 0.05) /
              (Math.min(foreground, background) + 0.05),
          };
        });
        assert.ok(colour.contrast >= 4.5, JSON.stringify(colour));
        colours.push(colour);
      }
      assert.equal(
        new Set(colours.map(({ backgroundColor }) => backgroundColor)).size,
        3,
      );
      const amountColours = [];
      for (const id of [
        "long-ordinary",
        "identity-health",
        "identity-parking",
      ]) {
        amountColours.push(
          await page
            .locator(
              `[data-transaction-row="${id}"] .tx-money [data-slot="ledger-amount"]`,
            )
            .evaluate((element) => getComputedStyle(element).color),
        );
      }
      assert.equal(new Set(amountColours).size, 3);
      if (width === 1440) {
        const audit = await new AxeBuilder({ page })
          .include("#txTable")
          .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
          .analyze();
        assert.deepEqual(
          audit.violations.map(({ id }) => id),
          [],
        );
      }
      geometries.push({ width, theme, rows, colours, amountColours });
    }
  }
  const axe = await new AxeBuilder({ page })
    .include("#txTable")
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  assert.equal(
    axe.violations.length,
    0,
    JSON.stringify(
      axe.violations.map(({ id, nodes }) => ({
        id,
        nodes: nodes.map(({ target, failureSummary }) => ({
          target,
          failureSummary,
        })),
      })),
    ),
  );

  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto("/budget");
  const budgetHealth = page.locator(
    '#budgetWorkspaceTable [data-budget-category="Healthcare"] [data-slot="category-emoji"]',
  );
  await budgetHealth.first().waitFor({ state: "attached" });
  const expenseGroup = page
    .locator("details[data-expense-plan]")
    .filter({
      has: page.locator(
        '[data-budget-category="Healthcare"] [data-slot="category-emoji"]',
      ),
    })
    .first();
  await expenseGroup.locator(":scope > summary").click();
  const healthIcon = budgetHealth.first();
  await healthIcon.waitFor();
  assert.equal(await healthIcon.textContent(), "🩺");
  const budgetIdentity = [];
  for (const theme of ["light", "dark"]) {
    await page.evaluate((value) => {
      document.documentElement.dataset.theme = value;
    }, theme);
    const appearance = await healthIcon.evaluate((icon) => {
      const label = icon.closest('[data-category-presentation="plain"]');
      const indicator = label.querySelector('[data-slot="category-indicator"]');
      const probe = document.createElement("span");
      probe.style.backgroundColor =
        "oklch(from #e11768 var(--category-bar-lightness) clamp(0, calc(c * 1.1), 0.24) h)";
      label.append(probe);
      const expected = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return {
        foreground: getComputedStyle(icon).color,
        background: getComputedStyle(label).backgroundColor,
        indicator: getComputedStyle(indicator).backgroundColor,
        expected,
      };
    });
    assert.equal(appearance.background, "rgba(0, 0, 0, 0)");
    assert.equal(appearance.indicator, appearance.expected);
    budgetIdentity.push({ theme, icon: "🩺", ...appearance });
    await capture(page, `budget-identity-${theme}`);
  }
  const currentMonth = date.slice(0, 7);
  const budgetUrl = (owner) =>
    `/api/budget-workspace?month=${currentMonth}&date=${date}&scopeOwner=${encodeURIComponent(owner)}`;
  const householdPlan = await request(context, "GET", budgetUrl(""));
  const partnerPlan = await request(context, "GET", budgetUrl(fixture.morgan));
  const groceryEdit = page
    .locator("#budgetWorkspaceTable")
    .getByRole("button", {
      name: /^Edit Groceries planned amount, /,
    });
  const flexSection = page.locator('details[data-expense-plan="Flexible"]');
  if ((await flexSection.getAttribute("open")) === null)
    await flexSection.locator(":scope > summary").click();
  await page.setViewportSize({ width: 390, height: 900 });
  await groceryEdit.click();
  const plannedAmount = page.getByRole("textbox", {
    name: `${fixture.avery} planned amount`,
    exact: true,
  });
  assert.match(await plannedAmount.inputValue(), /^560(?:\.00)?$/);
  await plannedAmount.fill("-0.01");
  await plannedAmount.press("Enter");
  await page
    .getByRole("alert")
    .filter({ hasText: "Enter a nonnegative planned amount." })
    .waitFor();
  await capture(page, "budget-inline-allocation-invalid");
  await plannedAmount.fill("600.55");
  await capture(page, "budget-inline-allocation-mobile");
  await plannedAmount.press("Enter");
  await page.setViewportSize({ width: 1440, height: 960 });
  await groceryEdit.getByText("$600.55", { exact: true }).waitFor();
  const updatedPlan = await request(context, "GET", budgetUrl(""));
  assert.equal(
    Math.round(
      (updatedPlan.totals.plannedExpenses -
        householdPlan.totals.plannedExpenses) *
        100,
    ),
    4055,
  );
  const personalPlan = await request(context, "GET", budgetUrl(fixture.avery));
  assert.ok(
    personalPlan.families
      .flatMap(({ children }) => children)
      .some((item) => item.category === "Groceries" && item.planned === 600.55),
  );
  assert.deepEqual(
    (await request(context, "GET", budgetUrl(fixture.morgan))).totals,
    partnerPlan.totals,
  );
  if (!(await page.locator("#budgetAddAllocation").isVisible()))
    await page.getByLabel("Page actions", { exact: true }).click();
  await page.locator("#budgetAddAllocation").click();
  const quickAllocation = page.getByRole("form", { name: "Quick allocation" });
  await quickAllocation.waitFor();
  await page
    .getByRole("option", { name: "Miscellaneous", exact: true })
    .click();
  await quickAllocation
    .getByRole("textbox", { name: "Planned amount" })
    .fill("23.45");
  await capture(page, "budget-quick-allocation");
  await quickAllocation
    .getByRole("button", { name: "Add", exact: true })
    .click();
  await quickAllocation.waitFor({ state: "hidden" });
  const quickPlan = await request(context, "GET", budgetUrl(""));
  assert.ok(
    quickPlan.families
      .flatMap(({ children }) => children)
      .some(
        ({ category, planned }) =>
          category === "Miscellaneous" && planned === 23.45,
      ),
  );
  await page.getByRole("button", { name: "Next month", exact: true }).click();
  const next = new Date(`${currentMonth}-01T12:00:00Z`);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const nextMonth = next.toISOString().slice(0, 7);
  await page.waitForFunction(
    (month) => document.getElementById("budgetMonth")?.value === month,
    nextMonth,
  );
  await page.getByRole("button", { name: "This month", exact: true }).click();
  await groceryEdit.getByText("$600.55", { exact: true }).waitFor();
  await page.locator("#budgetYearReview > summary").click();
  const year = page.getByRole("table", {
    name: "Planned versus actual budget by month",
  });
  await year.waitFor();
  assert.equal(await year.locator("[data-budget-history]").count(), 12);
  await capture(page, "budget-year-review");
  await page.locator("#budgetYearReview > summary").click();
  for (const width of [390, 430, 768, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ["light", "dark"]) {
      await page.evaluate((theme) => {
        document.documentElement.dataset.theme = theme;
        window.scrollTo(0, 0);
      }, theme);
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      );
      const overflow = await page.evaluate(() => {
        const excess = document.documentElement.scrollWidth - innerWidth;
        if (excess <= 1) return null;
        const offenders = [
          ...document.querySelectorAll("#view-budgets *, body > header *"),
        ]
          .filter(
            (element) => element.getBoundingClientRect().right > innerWidth + 1,
          )
          .slice(0, 15)
          .map((element) => `${element.tagName}.${element.className}`);
        return { excess, offenders };
      });
      assert.equal(
        overflow,
        null,
        `Budget overflows at ${width} ${theme}: ${JSON.stringify(overflow)}.`,
      );
      await capture(page, `budget-${width}-${theme}`);
    }
  }
  await page.setViewportSize({ width: 1440, height: 960 });

  const catalog = await request(context, "GET", "/api/categories");
  const medical = catalog.categories.find(
    ({ id }) => id === "household-style-medical",
  );
  assert.equal(medical.identityColor, "#e11768");
  assert.equal(medical.lucideIcon, "RetiredMedicalIcon");
  const manageCategories = page.locator("#budgetCategories");
  await manageCategories.waitFor({ state: "attached" });
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  if (!(await manageCategories.isVisible()))
    await page.locator(".header-actions-menu:not(.hidden) > summary").click();
  await manageCategories.click();
  await page.waitForURL("**/transactions/categories");
  await page
    .getByRole("button", {
      name: "Actions for Health & wellbeing",
      exact: true,
    })
    .click();
  await page
    .getByRole("menuitem", { name: "Rename or merge", exact: true })
    .click();
  const move = page.getByRole("dialog", {
    name: "Rename or merge Health & wellbeing",
  });
  await move.getByLabel("Parent name").fill("Synthetic care group");
  await capture(page, "category-parent-confirmation");
  await move.getByRole("button", { name: "Confirm parent change" }).click();
  await move.waitFor({ state: "hidden" });
  const moved = await request(context, "GET", "/api/categories");
  const afterMove = moved.categories.find(({ id }) => id === medical.id);
  assert.equal(afterMove.group, "Synthetic care group");
  assert.equal(afterMove.identityColor, medical.identityColor);

  const personal = await browser.newContext({
    baseURL,
    viewport: { width: 1440, height: 960 },
    serviceWorkers: "block",
  });
  await request(personal, "POST", "/api/profiles/select", {
    userId: "rebekah-closure",
  });
  const worth = await request(
    personal,
    "GET",
    `/api/accounts-overview?period=1m&scopeOwner=${encodeURIComponent(syntheticOwner)}`,
  );
  const totals = Object.fromEntries(
    worth.attribution.rows.map((row) => [row.kind, row.amount]),
  );
  assert.deepEqual(totals, {
    employment: 800,
    expenses: -120,
    realized: 50,
    unrealized: -10,
    dividends: 9,
    interest: 6,
    boundary: 55,
    coverage: 20,
  });
  assert.equal(worth.attribution.change, 810);
  assert.equal(worth.attribution.unexplained, 0);
  assert.equal(worth.attribution.shared.closing.receivables, 25);
  const dashboard = await personal.newPage();
  await dashboard.goto("/dashboard");
  await dashboard
    .locator("[data-worth-growth]")
    .getByText("Net savings", { exact: true })
    .waitFor();
  await dashboard
    .getByRole("img", { name: "Net worth for the selected history period" })
    .waitFor();
  assert.match(
    await dashboard.locator('[data-widget="networth"]').textContent(),
    /\+\$50\.00/,
  );
  await capture(dashboard, "two-card-complete-investment");
  await chooseSelect(
    dashboard,
    dashboard.getByRole("combobox", { name: "Net worth account" }),
    "account:complete-investment",
  );
  await dashboard
    .locator('[data-widget="networth"]')
    .getByText("Net savings", { exact: true })
    .waitFor();
  await dashboard.goto("/investments");
  await dashboard
    .getByRole("heading", { name: "Portfolio value", exact: true })
    .waitFor();
  await dashboard
    .getByRole("img", { name: "Portfolio value history", exact: true })
    .waitFor();
  await chooseSelect(
    dashboard,
    dashboard.getByRole("combobox", { name: "Portfolio value chart type" }),
    "bars",
  );
  await dashboard
    .getByRole("img", {
      name: "Portfolio value changes between recorded values",
    })
    .waitFor();
  await chooseSelect(
    dashboard,
    dashboard.getByRole("combobox", { name: "Portfolio value chart type" }),
    "area",
  );
  assert.equal(await dashboard.locator("#invMarketStatus").textContent(), "");
  await capture(dashboard, "investments-history");
  await dashboard
    .getByRole("tab", { name: "Allocation", exact: true })
    .first()
    .click();
  await capture(dashboard, "investments-allocation");

  await dashboard.goto("/payroll");
  const expectedPay = dashboard.getByRole("region").filter({
    has: dashboard.getByRole("heading", { name: "Next expected pay" }),
  });
  await dashboard.getByRole("heading", { name: "Next expected pay" }).waitFor();
  const payRuns = await request(
    personal,
    "GET",
    `/api/payroll/schedule?date=${date}&scopeOwner=${encodeURIComponent(syntheticOwner)}`,
  );
  const nextRun = payRuns.schedules.find(
    ({ employer }) => employer === "Synthetic Payroll Co",
  );
  assert.equal(nextRun.nextDate, fixture.day(11));
  assert.equal(nextRun.amount, 800);
  const payScope = encodeURIComponent(syntheticOwner);
  await request(personal, "PUT", `/api/funds-setup?scopeOwner=${payScope}`, {
    accountId: "synthetic-salary-cash",
    incomeSource: "payroll",
    payrollOwner: syntheticOwner,
    payrollEmployer: "Synthetic Payroll Co",
    days: 30,
  });
  const payrollForecast = await request(
    personal,
    "POST",
    `/api/funds-setup/check?scopeOwner=${payScope}`,
    { date },
  );
  assert.equal(payrollForecast.payrollPrediction.amount, nextRun.amount);
  assert.equal(payrollForecast.payrollPrediction.nextDate, nextRun.nextDate);

  await dashboard.getByRole("link", { name: "View posted deposit" }).waitFor();
  assert.match(
    (await expectedPay.count())
      ? await expectedPay.first().textContent()
      : await dashboard.locator("#payrollInsights").textContent(),
    /\$800\.00/,
  );
  await dashboard
    .getByRole("img", { name: "Gross and take-home pay by statement" })
    .waitFor();
  await capture(dashboard, "payroll-overview");
  await dashboard.goto("/accounts");
  await dashboard.locator("#accountsRange").selectOption("1m");
  await dashboard.getByText("What changed net worth", { exact: true }).click();
  await dashboard
    .getByText("Investment valuation coverage", { exact: true })
    .click();
  await dashboard
    .getByText(/Verified activity, basis and boundary prices/)
    .waitFor();
  await dashboard
    .getByRole("link", { name: "Synthetic Complete Portfolio", exact: true })
    .scrollIntoViewIfNeeded();
  await capture(dashboard, "accounts-valuation-evidence");

  await dashboard.goto("/dashboard");
  await chooseSelect(
    dashboard,
    dashboard.getByRole("combobox", { name: "Net worth history" }),
    "3m",
  );
  const valuations = dashboard.locator("[data-worth-growth]");
  await valuations
    .getByText(/Partial return|Unavailable/)
    .first()
    .waitFor();
  await capture(dashboard, "net-worth-incomplete-evidence");
  assert.deepEqual(errors, []);
  if (output)
    await writeFile(
      join(output, "evidence.json"),
      JSON.stringify(
        {
          engine,
          geometries,
          budgetIdentity,
          screenshots,
          investing: totals,
          axeViolations: axe.violations.length,
        },
        null,
        2,
      ),
    );
  console.log(
    "Verified isolated bill amounts, Calendar payment, e-transfer creation, ledger geometry and complete investment attribution.",
  );
} finally {
  await browser?.close();
  if (server.exitCode === null && server.signalCode === null) {
    server.kill();
    await once(server, "exit");
  }
  removeVerificationDirectory(directory);
}
