import assert from "node:assert/strict";
import { once } from "node:events";
import { chromium } from "playwright";
import storage from "../backend/src/database/storage.js";
import dates from "../backend/src/modules/forecast/dates.js";
import {
  createVerificationDirectory,
  removeVerificationDirectory,
  startVerificationServer,
  verificationServerURL,
} from "./verification-browser.mjs";

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(new Date());
const dueDate = dates.addDays(today, 5);
const names = { owner: "Avery Synthetic", other: "Morgan Synthetic" };
const bank = { id: "demo-cash", name: "Demo Chequing", person: names.owner, type: "checking",
  balance: 500, balanceAsOf: today };
const tx = { id: "demo-settlement", accountId: bank.id, account: bank.name, person: names.owner,
  merchant: "Demo reciprocal settlement", date: today, amount: 75, category: "Transfer" };
const amount = (allocationId, category, amount, settlement) =>
  ({ allocationId, category, amount, person: names.owner, settlement });
tx.splits = [
  amount("demo-1", "Transfer", 100, { type: "scheduled", transferId: "demo-incoming", dueDate }),
  amount("demo-2", "Auto Insurance", -24.95, { type: "scheduled", transferId: "demo-outgoing",
    dueDate: "undated", recognizeExpense: true, expenseMonth: today.slice(0, 7) }),
  amount("demo-3", "Transfer", -.05, { type: "rounding" }),
];
const db = storage.emptyDb();
db.users = [
  { id: "demo-a", name: names.owner, preferences: { defaultView: "everyone" } },
  { id: "demo-b", name: names.other },
];
db.accounts = [bank, { id: "demo-investment", name: "Demo TFSA", type: "investment",
  person: names.owner, balance: 150, balanceAsOf: today }];
db.balanceHistory = [
  { date: dates.addDays(today, -34), balanceCents: 10000 },
  { date: today, balanceCents: 15000 },
].map(({ date, balanceCents }) => ({
  key: "account:demo-investment", person: names.owner, group: "investments",
  at: `${date}T00:00:00Z`, balanceCents,
}));
db.transactions = [tx];
db.scheduledTransfers = [
  { id: "demo-incoming", label: "Demo internet repayment", fromPerson: names.other, toPerson: names.owner,
    toAccountId: bank.id, amount: 100, date: dueDate, category: "Internet & Streaming", frequency: "once" },
  { id: "demo-outgoing", label: "Demo prepaid insurance", fromPerson: names.owner, toPerson: names.other,
    fromAccountId: bank.id, amount: 24.95, date: null, expenseShare: true, category: "Auto Insurance", frequency: "once" },
];
db.bills = [
  { id: "demo-bill", name: "Demo utility", amount: 30, category: "Internet & Streaming",
    person: names.owner, nextDueDate: dueDate, frequency: "monthly", paymentMethod: "direct" },
  { id: "other-bill", name: "Other owner's bill", amount: 99, person: names.other,
    category: "Auto Insurance", nextDueDate: dueDate, frequency: "monthly" },
];
db.fundsSetups = [{ id: "demo-setup", userId: "demo-a", scope: "", accountId: bank.id,
  days: 30, payWith: "checking", incomeSource: "none", buffer: 0 }];

const directory = createVerificationDirectory("targeted-release");
const store = new storage.Store(directory);
store.save(db);
store.close();
const server = startVerificationServer(directory, db.users.map(({ id }) => id));
let browser;
try {
  const baseURL = await verificationServerURL(server);
  const mobile = process.argv.includes("--mobile");
  browser = await chromium.launch({ channel: "chrome" });
  const context = await browser.newContext({ baseURL, serviceWorkers: "block",
    viewport: mobile ? { width: 390, height: 850 } : { width: 1440, height: 960 } });
  assert.ok((await context.request.post("/api/profiles/select", { data: { userId: "demo-a" } })).ok());
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/dashboard");
  if (mobile) await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });

  const accountLink = page.getByRole("link", { name: /Unexplained.*Check Accounts/ });
  await accountLink.click();
  await page.getByText("Demo TFSA · +$50.00 unexplained").waitFor();
  await page.getByText("Reconcile by account", { exact: true }).waitFor();

  await page.goto(`/transactions/${tx.id}`);
  const sheet = page.locator("#transactionDialog");
  const first = sheet.getByRole("region", { name: "Split part 1", exact: true });
  async function chooseCategory(name) {
    await first.getByLabel("Show category for part 1 options", { exact: true }).click();
    await page.getByRole("option", { name, exact: true }).click();
  }
  async function save() {
    const response = page.waitForResponse(row => row.url().includes(`/api/transactions/${tx.id}`) &&
      row.request().method() === "PUT");
    await sheet.getByRole("button", { name: "Save changes" }).click();
    return response;
  }
  await chooseCategory("Auto Insurance");
  await sheet.getByText("Parts match the total.").waitFor();
  assert.equal((await save()).status(), 400);
  const error = sheet.getByRole("alert");
  await sheet.getByText("Choose Transfer or the category of the linked scheduled payment.").waitFor();
  await sheet.locator("[data-transaction-save-error]:focus").waitFor();
  assert.equal(await error.evaluate(node => node === document.activeElement), true);
  await first.getByText("Auto Insurance", { exact: true }).waitFor();
  await chooseCategory("Internet & Streaming");
  const accepted = await save();
  assert.equal(accepted.status(), 200, await accepted.text());
  await sheet.waitFor({ state: "hidden" });
  await page.reload();
  await page.goto(`/transactions/${tx.id}`);
  await first.getByText("Internet & Streaming", { exact: true }).waitFor();
  const { transaction } = await (await context.request.get(`/api/transactions/${tx.id}`)).json();
  assert.equal(transaction.amount, 75);
  assert.deepEqual(transaction.splits.map(({ allocationId, settlement }) => [allocationId, settlement]),
    tx.splits.map(({ allocationId, settlement }) => [allocationId, settlement]));

  await page.goto("/funds-check");
  const forecast = page.locator("#fcQuickResults");
  const gaps = forecast.getByText("Missing payment account · 1 bill", { exact: true });
  await gaps.click();
  await forecast.getByText("Demo utility", { exact: true }).waitFor();
  assert.equal(await page.getByText("Other owner's bill", { exact: true }).count(), 0);
  await page.getByRole("button", { name: "Edit payment account for Demo utility" }).click();
  const billEditor = page.getByRole("dialog", { name: "Edit bill" });
  await billEditor.waitFor();
  const account = billEditor.getByRole("combobox", { name: /Payment account/ });
  await account.selectOption({ label: "Demo Chequing" });
  const updated = page.waitForResponse(row => row.url().includes("/api/bills/demo-bill") && row.request().method() === "PUT");
  await billEditor.getByRole("button", { name: "Save bill", exact: true }).click();
  assert.ok((await updated).ok());
  await billEditor.waitFor({ state: "hidden" });
  await page.goto("/funds-check");
  await forecast.getByText("Projected ending balance", { exact: true }).waitFor();
  assert.equal(await gaps.count(), 0);
  const result = await (await context.request.post("/api/funds-setup/check", { data: { date: today, days: 7 } })).json();
  assert.equal(result.endBalance, 470);
  assert.deepEqual(result.unassignedBillDetails, []);
  assert.deepEqual(errors, []);
  console.log(`Passed ${mobile ? "390 px dark" : "1440 px light"} split rejection, retry and reload, account evidence, and forecast bill edit.`);
} finally {
  await browser?.close();
  if (server.exitCode === null && server.signalCode === null) {
    server.kill();
    await once(server, "exit");
  }
  removeVerificationDirectory(directory);
}
