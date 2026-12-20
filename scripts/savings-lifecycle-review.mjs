import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { seedAcceptance } from "./dashboard-acceptance-fixtures.mjs";
import {
  createVerificationDirectory,
  removeVerificationDirectory,
  startVerificationServer,
  verificationServerURL,
} from "./verification-browser.mjs";

const output = process.argv[2];
if (!output) throw new Error("Supply a synthetic review output directory.");
const directory = createVerificationDirectory("savings-lifecycle-review");
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
const { avery, morgan } = seedAcceptance(directory, today, false);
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
  const get = async (path) => {
    const response = await context.request.get(path);
    assert.ok(response.ok());
    return response.json();
  };
  const goal = async () =>
    (await get("/api/buckets")).items.find((item) => item.id === "emergency");
  const ledger = async (owner) =>
    get(
      `/api/transactions?${new URLSearchParams({ q: "Synthetic allocation purchase", scopeOwner: owner })}`,
    );
  const fundingAccount = async () =>
    (await get("/api/accounts")).items.find(
      (item) => item.id === "morgan-cash",
    );
  const initialCash = (await fundingAccount()).balance;
  assert.equal(initialCash, 5300.66);
  const body = {
    amount: 50,
    accountId: "morgan-cash",
    merchant: "Synthetic allocation purchase",
    category: "Groceries",
    date: today,
  };
  assert.equal(
    (
      await context.request.post(
        `/api/buckets/emergency/spend?scopeOwner=${encodeURIComponent(avery)}`,
        { data: body },
      )
    ).status(),
    404,
  );
  assert.equal(
    (
      await context.request.post("/api/buckets/emergency/spend", {
        data: { ...body, amount: 99999 },
      })
    ).status(),
    400,
  );
  assert.equal((await ledger("")).total, 0);
  assert.equal((await fundingAccount()).balance, initialCash);
  assert.equal((await goal()).currentAmount, 8350);
  await page.goto("/dashboard");
  await page
    .getByRole("button", { name: "Spend from Emergency reserve", exact: true })
    .click();
  const purchase = page.getByRole("dialog", {
    name: "Record a purchase from this goal",
  });
  await purchase.getByText(/Emergency reserve/).waitFor();
  assert.equal(new URL(page.url()).pathname, "/savings");
  await purchase
    .getByLabel("Merchant", { exact: true })
    .fill("Synthetic allocation purchase");
  await purchase.getByLabel("Amount · CAD", { exact: true }).fill("50");
  await purchase
    .getByRole("combobox", { name: "Category", exact: true })
    .click();
  await page.getByRole("option", { name: "Groceries", exact: true }).click();
  await purchase.screenshot({
    path: join(output, "dashboard-purchase-confirmation.png"),
  });
  assert.equal((await ledger("")).total, 0);
  assert.equal((await goal()).currentAmount, 8350);
  await purchase.getByRole("button", { name: "Record purchase" }).click();
  await page.getByText("Purchase recorded.").waitFor();
  assert.equal((await goal()).currentAmount, 8300);
  assert.equal((await fundingAccount()).balance, 5250.66);
  const posted = await ledger(morgan);
  assert.equal(posted.total, 1);
  const transaction = posted.transactions[0];
  assert.equal(transaction.amount, -50);
  assert.equal(transaction.category, "Groceries");
  assert.equal(transaction.accountId, "morgan-cash");
  assert.equal(transaction.person, morgan);
  assert.equal((await ledger(avery)).total, 0);
  const events = async () =>
    (await get("/api/goal-events")).events.filter(
      (row) => row.goalId === "emergency",
    );
  const event = (await events()).find(
    (row) => row.transactionId === transaction.id,
  );
  assert.equal(event.amount, -50);
  assert.equal(event.kind, "purchase");
  const card = page.locator("article").filter({
    has: page.getByRole("heading", {
      name: "Emergency reserve",
      exact: true,
    }),
  });
  for (const [amount, expected] of [
    ["100", 8400],
    ["-20", 8380],
  ]) {
    await card
      .getByRole("button", { name: "Contribute or withdraw", exact: true })
      .click();
    const allocation = page.getByRole("dialog", {
      name: "Contribute or withdraw",
    });
    await allocation.getByLabel("Amount · CAD", { exact: true }).fill(amount);
    await allocation
      .getByRole("button", { name: "Record allocation", exact: true })
      .click();
    await allocation.waitFor({ state: "hidden" });
    assert.equal((await goal()).currentAmount, expected);
    assert.equal((await ledger("")).total, 1);
    assert.equal((await fundingAccount()).balance, 5250.66);
  }
  const history = await events();
  assert.ok(
    history.some(
      (row) =>
        row.kind === "contribution" && row.amount === 100 && !row.transactionId,
    ),
  );
  assert.ok(
    history.some(
      (row) =>
        row.kind === "withdrawal" && row.amount === -20 && !row.transactionId,
    ),
  );
  await card.getByText("Activity", { exact: true }).click();
  await card
    .getByText("Synthetic allocation purchase", { exact: false })
    .first()
    .waitFor();
  await page.screenshot({
    path: join(output, "goal-purchase-and-allocations.png"),
  });
  await card.getByRole("button", { name: "Purchase", exact: true }).click();
  const evidence = page.getByRole("dialog", { name: "Transaction details" });
  await evidence.locator("#editTxMerchant").waitFor();
  assert.equal(
    await evidence.locator("#editTxMerchant").inputValue(),
    "Synthetic allocation purchase",
  );
  await evidence
    .getByRole("button", { name: "Close transaction", exact: true })
    .click();
  await page.locator('#shellNavLinks a[data-view="goals"]').click();
  const cushion = page.locator("#cushionWorkspace");
  const saveCushion = page.waitForResponse(
    (response) =>
      response.url().includes("/api/cushion") &&
      response.request().method() === "PUT",
  );
  await cushion
    .getByRole("button", { name: "Save & calculate", exact: true })
    .click();
  assert.ok((await saveCushion).ok());
  const plan = await get(`/api/cushion?date=${today}`);
  assert.equal(plan.analysis.ready, true);
  assert.ok(plan.analysis.target > 0);
  await cushion
    .getByRole("button", { name: "Track as a goal", exact: true })
    .click();
  await cushion
    .getByText("Emergency cushion saved to Savings goals.", { exact: true })
    .waitFor();
  const cushionGoal = (await get("/api/buckets")).items.find(
    (row) => row.cushionPlanId === plan.plan.id,
  );
  assert.ok(cushionGoal);
  assert.equal(cushionGoal.targetAmount, plan.analysis.target);
  assert.equal((await fundingAccount()).balance, 5250.66);
  assert.equal((await ledger("")).total, 1);
  await cushion.screenshot({ path: join(output, "cushion-goal-tracked.png") });

  await page
    .getByRole("button", { name: `View ${avery}`, exact: true })
    .click();
  await page.locator("#scopeFeedback").waitFor({ state: "hidden" });
  await card.waitFor({ state: "hidden" });
  assert.ok(
    !(
      await get(`/api/buckets?scopeOwner=${encodeURIComponent(avery)}`)
    ).items.some((item) => item.id === "emergency"),
  );
  await page
    .getByRole("button", { name: "View Everyone", exact: true })
    .click();
  await page.locator("#scopeFeedback").waitFor({ state: "hidden" });
  await card.waitFor();
  await page.locator('#shellNavLinks a[data-view="dashboard"]').click();
  await page
    .getByRole("button", { name: "Spend from Emergency reserve", exact: true })
    .waitFor();
  const widget = page.locator('[data-widget="savings"]');
  await widget.getByText("$8,380.00", { exact: true }).waitFor();
  assert.deepEqual(errors, []);
  await writeFile(
    join(output, "verified.json"),
    JSON.stringify(
      {
        today,
        startingAllocation: 8350,
        postedExpense: -50,
        contribution: 100,
        withdrawal: -20,
        finalAllocation: 8380,
        startingCash: initialCash,
        finalCash: 5250.66,
        rejectedOutOfScopeAndExcessPurchase: true,
        postedTransactions: 1,
        dashboardHandoff: true,
        goalEventLinked: true,
        transactionEvidenceOpened: true,
        cushionGoalTracked: true,
        ownerScopeVerified: true,
        errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "Verified Dashboard goal purchase handoff, one posted expense and exact allocation changes, scoped owner evidence and Dashboard refresh.",
  );
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    server.kill();
    await once(server, "exit");
  }
  removeVerificationDirectory(directory);
}
