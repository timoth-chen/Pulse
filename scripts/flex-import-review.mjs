import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import storageModel from "../backend/src/database/storage.js";
import { seedAcceptance } from "./dashboard-acceptance-fixtures.mjs";
import {
  createVerificationDirectory,
  removeVerificationDirectory,
  startVerificationServer,
  verificationServerURL,
} from "./verification-browser.mjs";

const [output] = process.argv.slice(2);
const directory = createVerificationDirectory("flex-import-review");
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(new Date());
const { avery, morgan, day } = seedAcceptance(directory, today);
const end = day(0).replaceAll("-", "");
const start = day(-10).replaceAll("-", "");
const xml = Buffer.from(`<FlexQueryResponse><FlexStatements>
<FlexStatement accountId="DEMO-OTHER" fromDate="${start}" toDate="${end}"/>
<FlexStatement accountId="DEMO-FLEX" fromDate="${start}" toDate="${end}">
<OpenPositions><OpenPosition accountId="DEMO-FLEX" assetCategory="STK" symbol="EXAMPLE" description="Synthetic stock" currency="USD" conid="11" position="2" markPrice="10" positionValue="20" costBasisMoney="16" costBasisPrice="8" fxRateToBase="1.4" reportDate="${end}" side="Long" levelOfDetail="SUMMARY" listingExchange="NASDAQ"/></OpenPositions>
<CashReport><CashReportCurrency currency="BASE_SUMMARY" endingCash="15" toDate="${end}"/><CashReportCurrency currency="USD" endingCash="5" toDate="${end}"/><CashReportCurrency currency="CAD" endingCash="8" toDate="${end}"/></CashReport>
<Trades/><CashTransactions><CashTransaction transactionID="DEP1" reportDate="${start}" currency="CAD" amount="30" type="Deposits/Withdrawals" levelOfDetail="DETAIL" description="Synthetic contribution"/></CashTransactions>
<Transfers/><CorporateActions/>
<EquitySummaryInBase><EquitySummaryByReportDateInBase currency="CAD" reportDate="${end}" stock="28" cash="15" total="43"/></EquitySummaryInBase>
</FlexStatement></FlexStatements></FlexQueryResponse>`);
const transactionState = (record) => ({
  accounts: record.accounts,
  holdings: record.holdings,
  investments: record.investmentActivities,
  transactions: record.transactions,
});
function read(transform) {
  const store = new storageModel.Store(directory);
  try {
    return transform(store.load(), store);
  } finally {
    store.close();
  }
}
read((db, store) => {
  db.accounts.push({
    id: "flex-demo", name: "IBKR Demo", type: "investment", currency: "CAD",
    institution: "IBKR", person: avery, brokerAccountId: "DEMO-FLEX",
    balance: 11, balanceAsOf: day(-12),
  });
  store.save(db);
});
const server = startVerificationServer(directory, ["avery-demo", "morgan-demo"]);
let browser;
try {
  await mkdir(output, { recursive: true });
  browser = await chromium.launch({ channel: "chrome" });
  const context = await browser.newContext({
    baseURL: await verificationServerURL(server),
    viewport: { width: 390, height: 844 },
  });
  const select = (userId) => context.request.post("/api/profiles/select", { data: { userId } });
  assert.ok((await select("avery-demo")).ok());
  const page = await context.newPage();
  await page.goto("/import?type=investments");
  await page.waitForFunction(() => document.getElementById("uploadKind")?.value === "investments");
  await page.locator("#unifiedUploadFile").setInputFiles({
    name: "synthetic-flex.xml", mimeType: "application/xml", buffer: xml,
  });
  const next = page.locator("#unifiedUploadPreview");
  await next.click();
  await page.waitForFunction(() => document.getElementById("view-import").dataset.uploadStep === "2");
  await page.getByLabel("Investment account", { exact: true }).selectOption("IBKR Demo");
  const before = read(transactionState);
  const staged = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/investments/imports" && response.request().method() === "POST");
  await next.click();
  const response = await staged;
  assert.ok(response.ok(), await response.text());
  const { stage } = await response.json();
  assert.deepEqual(read(transactionState), before);
  const endpoint = `/api/investments/imports/${stage.id}`;
  const original = await context.request.get(`${endpoint}/source`);
  assert.deepEqual(await original.body(), xml);
  assert.match(original.headers()["content-disposition"], /^attachment/);
  assert.equal((await context.request.post(`${endpoint}/commit`, { data: {} })).status(), 400);
  const dialog = page.getByRole("dialog", { name: "Review IBKR Flex report" });
  await dialog.getByText("$43.00 CAD", { exact: true }).waitFor();
  const approve = dialog.getByRole("button", { name: "Save reviewed Flex report" });
  assert.equal(await approve.isDisabled(), true);
  await page.screenshot({ path: join(output, "flex-approval-390.png") });
  await dialog.getByRole("checkbox", { name: /I checked the account/ }).click();
  const approved = page.waitForResponse((result) => new URL(result.url()).pathname === `${endpoint}/commit`);
  await approve.click();
  const applied = await approved;
  assert.ok(applied.ok(), await applied.text());
  await dialog.waitFor({ state: "hidden" });
  const replay = await context.request.post("/api/investments/imports", { data: {
    accountId: "flex-demo", owner: avery, name: "replay.xml", data: xml.toString("base64"),
  } });
  assert.equal(replay.status(), 400);
  assert.match((await replay.json()).error, /already saved/);
  const after = read(transactionState);
  assert.deepEqual(after.transactions, before.transactions);
  assert.deepEqual(after.accounts.filter(({ id }) => id !== "flex-demo"), before.accounts.filter(({ id }) => id !== "flex-demo"));
  const saved = after.accounts.find(({ id }) => id === "flex-demo");
  assert.equal(saved.balance, 43);
  assert.equal(saved.investmentCash.valueCAD, 15);
  const equityCAD = after.holdings.find(({ accountId }) => accountId === "flex-demo").currentValue;
  const activities = after.investments.filter(({ accountId }) => accountId === "flex-demo").length;
  assert.equal(equityCAD, 28);
  assert.equal(activities, 1);
  assert.ok((await select("morgan-demo")).ok());
  assert.equal((await context.request.get(`${endpoint}/source`)).status(), 400);
  const personal = await (await context.request.get(`/api/accounts?scopeOwner=${encodeURIComponent(morgan)}`)).json();
  assert.ok(personal.items.every(({ id }) => id !== "flex-demo"));
  await writeFile(join(output, "flex-import.json"), JSON.stringify({
    browser: "Chromium", originalBytesPreserved: true, approvalRequired: true,
    ownerIsolation: true, duplicateRejected: true,
    expected: { valueCAD: 43, cashCAD: 15, equityCAD: 28, activities: 1 },
    actual: { valueCAD: saved.balance, cashCAD: saved.investmentCash.valueCAD, equityCAD, activities },
    postedLedgerUntouched: true,
  }, null, 2));
} finally {
  await browser?.close();
  if (server.exitCode === null && server.signalCode === null) {
    const exit = once(server, "exit");
    server.kill();
    await exit;
  }
  removeVerificationDirectory(directory);
}
