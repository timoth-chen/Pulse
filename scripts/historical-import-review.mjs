import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, firefox, webkit } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import storageModel from "../backend/src/database/storage.js";
import { seedAcceptance } from "./dashboard-acceptance-fixtures.mjs";
import {
  createVerificationDirectory,
  removeVerificationDirectory,
  startVerificationServer,
  verificationServerURL,
} from "./verification-browser.mjs";

const [output, ...selected] = process.argv.slice(2);
const engine = process.env.PULSE_IMPORT_REVIEW_ENGINE || "chromium";
if (!output) throw Error("Choose an output directory for the synthetic review.");
const directory = createVerificationDirectory("historical-import-review");
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
const { avery, morgan, day } = seedAcceptance(directory, today);
const { Store } = storageModel;
function read(select) {
  const store = new Store(directory);
  try {
    return select(store.load(), store);
  } finally {
    store.close();
  }
}

read((db, store) => {
  for (const [id, name, person, institution] of [
    ["history-holdings", "Synthetic Brokerage", avery, "Demo Brokerage"],
    ["history-ibkr", "Synthetic IBKR", avery, "Interactive Brokers"],
    ["history-fx-retry", "Synthetic FX Retry", avery, "Demo Brokerage"],
    ["history-statement", "Synthetic Group RRSP", morgan, "Sun Life"],
    ["history-fhsa", "Synthetic FHSA", avery, "Wealthsimple"],
    ["history-tfsa", "Synthetic TFSA", morgan, "Wealthsimple"],
  ]) {
    db.accounts.push({
      id, name, person, institution, type: "investment", currency: "CAD",
      balance: 1000, balanceAsOf: day(0),
    });
  }
  Object.assign(db.accounts.find(({ id }) => id === "history-fx-retry"), {
    investmentValuationMode: "holdings", investmentCash: { date: day(-12), valueCAD: 10 },
    balance: 10, balanceAsOf: day(-12),
  });
  db.transactions.push({
    id: "history-parent", accountId: "avery-cash", account: "Juniper Chequing",
    person: avery, date: day(-6), amount: -101.75, category: "Groceries",
    merchant: "Synthetic Market", displayName: "Synthetic Market",
    originalStatement: "SYNTHETIC MARKET 123", dedupeKey: "history-parent",
    source: "manual",
  });
  db.transactions.push({
    id: "history-pay-deposit", accountId: "avery-cash", account: "Juniper Chequing",
    person: avery, date: "2026-11-06", amount: 2498.82, category: "Paychecks",
    merchant: "Synthetic Payroll", originalStatement: "SYNTHETIC PAYROLL", source: "manual",
  });
  store.save(db);
});

const useSyntheticProvider = !selected.length || selected.some((name) => ["screenshots", "cleanup"].includes(name));
const server = startVerificationServer(directory, ["avery-demo", "morgan-demo"], useSyntheticProvider
  ? ["--require", fileURLToPath(new URL("./historical-import-provider.cjs", import.meta.url))]
  : []);
let browser;
let page;
const evidence = {};
const csvFile = (name, text) => ({ name, mimeType: "text/csv", buffer: Buffer.from(text) });
const fin = ({ accounts, holdings, investmentActivities, investmentSnapshots, transactions }) => ({
  accounts, holdings, investmentActivities, investmentSnapshots, transactions,
});
const next = () => page.locator("#unifiedUploadPreview");
function responseFor(path, timeout = 10000) {
  const pending = page.waitForResponse((response) =>
    new URL(response.url()).pathname === path && response.request().method() === "POST", { timeout },
  );
  pending.catch(() => {});
  return pending;
}
async function payload(response) {
  assert.ok(response.ok(), await response.text());
  return response.json();
}
async function setup(kind, file, person = avery) {
  await page.goto(`/import?type=${kind}`);
  await page.waitForFunction((destination) =>
    document.getElementById("uploadKind")?.value === destination &&
    !document.getElementById("uploadPerson")?.disabled, kind);
  await page.locator("#uploadPerson").selectOption(person);
  await page.locator("#unifiedUploadFile").setInputFiles(file);
  await next().click();
  await page.waitForFunction(() =>
    document.getElementById("view-import")?.dataset.uploadStep === "2");
}
async function stageInvestment(file, account, acceptError = false, person = avery) {
  await setup("investments", file, person);
  await page.getByLabel("Investment account", { exact: true }).selectOption(account);
  const pending = responseFor("/api/investments/imports");
  await next().click();
  const response = await pending;
  return acceptError ? response : (await payload(response)).stage;
}
async function auditSource(path, file) {
  const response = await page.request.get(path);
  assert.ok(response.ok(), await response.text());
  assert.deepEqual(await response.body(), file.buffer);
}
async function approveInvestment(stage, kind, complete) {
  const dialog = page.getByRole("dialog", { name: `Review ${kind}` });
  const endpoint = `/api/investments/imports/${stage.id}/commit`;
  const button = dialog.getByRole("button", { name: /Save reviewed/ });
  await button.waitFor();
  assert.equal(await button.isDisabled(), true);
  assert.equal((await page.request.post(endpoint, { data: {} })).status(), 400);
  await dialog.getByLabel("Statement date", { exact: true }).fill(day(-5));
  await complete(dialog);
  await dialog.getByRole("checkbox", { name: /I checked the account/ }).click();
  const pending = responseFor(endpoint);
  await button.click();
  await payload(await pending);
  await dialog.waitFor({ state: "hidden" });
}
async function verifyHoldings(id, account, file, expected, fxRate) {
  const before = read(fin);
  const stage = await stageInvestment(file, account);
  assert.equal(stage.accountId, id);
  assert.equal(stage.owner, avery);
  assert.deepEqual(read(fin), before);
  await auditSource(`/api/investments/imports/${stage.id}/source`, file);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("dialog", { name: "Review investment positions" }).waitFor({ state: "hidden" });
  assert.deepEqual(read(fin), before);

  const approved = await stageInvestment(file, account);
  await approveInvestment(approved, "investment positions", async (dialog) => {
    if (fxRate) await dialog.getByLabel(/CAD per USD/).fill(fxRate);
  });
  const after = read(fin);
  const actual = after.holdings.filter((holding) => holding.accountId === id)
    .map(({ symbol, shares, currency, nativeValue, currentValue, costBasis, asOf }) =>
      ({ symbol, shares, currency, nativeValue, currentValue, costBasis, asOf }));
  assert.deepEqual(actual, expected.map((row) => ({ ...row, asOf: day(-5) })));
  assert.deepEqual(after.transactions, before.transactions);
  assert.deepEqual(after.accounts, before.accounts);
  const stagedReplay = await page.request.post(`/api/investments/imports/${stage.id}/commit`, {
    data: { date: day(-5), verified: true },
  });
  assert.equal(stagedReplay.status(), 400);
  assert.match((await stagedReplay.json()).error, /already saved/);
  const replay = await stageInvestment(file, account, true);
  assert.equal(replay.status(), 400);
  assert.match((await replay.json()).error, /already saved/);
  assert.deepEqual(read(fin), after);
  evidence[id] = { expected, actual, originalBytes: true, approval: true, cancel: true, replay: true };
}

const ibkrHeader = "Open Positions,Header,DataDiscriminator,Asset Category,Currency,Symbol,Quantity,Mult,Cost Price,Cost Basis,Close Price,Value,Unrealized P/L,Code";
const ibkrCSV = [
  "Statement,Header,Field Name,Field Value",
  "Statement,Data,BrokerName,Interactive Brokers",
  "Account Information,Header,Field Name,Field Value",
  "Account Information,Data,Account,DEMO-ONE",
  ibkrHeader,
  "Open Positions,Data,Summary,Stocks,USD,DEMO,2,1,7,14,10,20,6,",
  "Open Positions,Total,,Stocks,USD,,,,,,,20,6,",
].join("\n");

async function stageTransaction(file, configure = async () => {}, person = avery) {
  await setup("transactions", file, person);
  await configure();
  const pending = responseFor("/api/transaction-imports");
  await next().click();
  const stage = (await payload(await pending)).stage;
  await page.waitForFunction(() => Number(document.getElementById("view-import")?.dataset.uploadStep) >= 3);
  return stage;
}

async function editTransactionDraft() {
  const continueEditing = page.getByRole("button", { name: "Continue to editing", exact: true });
  if (await page.locator("#view-import").getAttribute("data-upload-step") === "3") {
    await continueEditing.click();
    await page.waitForFunction(() => Number(document.getElementById("view-import")?.dataset.uploadStep) >= 4);
  }
}

async function submitTransaction(stage, { failOnce = false } = {}) {
  await editTransactionDraft();
  const review = page.getByRole("button", { name: "Review import", exact: true });
  if (await review.isVisible()) await review.click();
  const submit = page.getByRole("button", { name: "Submit import", exact: true });
  const path = `/api/transaction-imports/${stage.id}/commit`;
  if (failOnce) {
    const before = read(fin);
    const url = (candidate) => candidate.pathname === path;
    await page.route(url, (route) => route.fulfill({ status: 409, json: { error: "Synthetic approval failure" } }), { times: 1 });
    const rejected = responseFor(path);
    await submit.click();
    assert.equal((await rejected).status(), 409);
    await page.getByText("Synthetic approval failure", { exact: true }).waitFor();
    assert.deepEqual(read(fin), before);
  }
  const pending = responseFor(path);
  await submit.click();
  return (await payload(await pending)).result;
}

const workflows = {
  async holdings() {
    await verifyHoldings("history-holdings", "Synthetic Brokerage",
      csvFile("generic-positions.csv", "Account,Symbol,Quantity,Currency,Price,Cost Basis CAD\nDEMO,CADX,3,CAD,12,21\nDEMO,USDX,2,USD,10,"),
      [
        { symbol: "CADX", shares: 3, currency: "CAD", nativeValue: 36, currentValue: 36, costBasis: 21 },
        { symbol: "USDX", shares: 2, currency: "USD", nativeValue: 20, currentValue: 28, costBasis: null },
      ], "1.4");
    const before = read(fin);
    const mixed = await stageInvestment(
      csvFile("mixed-accounts.csv", "Account,Symbol,Quantity,Currency,Price\nA,A,1,CAD,10\nB,B,1,USD,20"),
      "Synthetic Brokerage", true,
    );
    assert.equal(mixed.status(), 400);
    assert.match((await mixed.json()).error, /multiple accounts/);
    assert.deepEqual(read(fin), before);
    evidence["history-holdings"].mixedAccountRejected = true;
    await verifyHoldings("history-ibkr", "Synthetic IBKR",
      csvFile("ibkr-open-positions.csv", ibkrCSV),
      [{ symbol: "DEMO", shares: 2, currency: "USD", nativeValue: 20, currentValue: null, costBasis: null }],
      "");
    const combined = [ibkrCSV, "Account Information,Data,Account,DEMO-TWO", ibkrHeader,
      "Open Positions,Data,Summary,Stocks,CAD,OTHER,1,1,4,4,5,5,1,"].join("\n");
    const ibkrMixed = await stageInvestment(csvFile("ibkr-combined.csv", combined), "Synthetic IBKR", true);
    assert.equal(ibkrMixed.status(), 400);
    assert.match((await ibkrMixed.json()).error, /multiple accounts/);
    evidence["history-ibkr"].mixedAccountRejected = true;
    const file = csvFile("holding-needs-fx.csv", "Symbol,Quantity,Currency,Price\nDEMO,2,USD,10");
    const initial = read(fin);
    const stage = await stageInvestment(file, "Synthetic FX Retry");
    const dialog = page.getByRole("dialog", { name: "Review investment positions" });
    await dialog.getByLabel("Statement date", { exact: true }).fill(day(-5));
    await dialog.getByRole("checkbox", { name: /I checked the account/ }).click();
    const endpoint = `/api/investments/imports/${stage.id}/commit`;
    const rejected = responseFor(endpoint);
    await dialog.getByRole("button", { name: /Save reviewed/ }).click();
    assert.equal((await rejected).status(), 400);
    await dialog.getByRole("alert").getByText(/price every holding/).waitFor();
    const portfolio = await payload(await page.request.get("/api/investments/portfolio"));
    assert.ok(portfolio.holdings.every(({ accountId }) => accountId !== "history-fx-retry"));
    assert.deepEqual(read(fin), initial);
    await dialog.getByLabel(/CAD per USD/).fill("1.4");
    const accepted = responseFor(endpoint);
    await dialog.getByRole("button", { name: /Save reviewed/ }).click();
    await payload(await accepted);
    assert.equal(read(({ accounts }) => accounts.find(({ id }) => id === "history-fx-retry").balance), 38);
    evidence.holdingsRetry = { rejectedWithNoMutation: true, approvedWithFX: true, expectedCAD: 38, actualCAD: 38 };
  },
  async statement() {
    const generator = await page.context().newPage();
    const text = [
      "Sun Life",
      "Group retirement services · Your account statement",
      `Statement period ${day(-35)} to ${day(-5)}`,
      "Account: Synthetic Group RRSP",
      "Member: Morgan Demo",
      "Your account at a glance",
      "Opening balance    $800.00",
      "Contributions      $125.00",
      "Withdrawals        ($25.00)",
      "Closing market value   $975.00",
      "Your investments and transactions",
    ].join("\n");
    await generator.setContent(`<meta charset="utf-8"><pre>${text}</pre>`);
    const file = { name: "sun-life-structure-matched.pdf", mimeType: "application/pdf", buffer: await generator.pdf() };
    await generator.close();
    const before = read(fin);
    const stage = await stageInvestment(file, "Synthetic Group RRSP", false, morgan);
    assert.equal(stage.accountId, "history-statement");
    assert.equal(stage.owner, morgan);
    assert.match(stage.text, /Closing market value\s+\$975\.00/);
    assert.match(stage.text, /Morgan Demo/);
    assert.deepEqual(read(fin), before);
    await auditSource(`/api/investments/imports/${stage.id}/source`, file);
    await approveInvestment(stage, "investment account snapshot", async (dialog) => {
      await dialog.getByLabel(/Account value/).fill("975.00");
      await dialog.getByLabel(/Net contributions/).fill("100.00");
    });
    const after = read(fin);
    const observation = after.investmentSnapshots.find((item) => item.importId === stage.id);
    assert.equal(observation.date, day(-5));
    assert.equal(observation.person, morgan);
    assert.equal(observation.valueCAD, 975);
    assert.equal(observation.contributions, 100);
    assert.deepEqual(after.accounts, before.accounts);
    assert.deepEqual(after.transactions, before.transactions);
    assert.deepEqual(after.holdings, before.holdings);
    const historyURL = `/api/accounts-overview?period=all&account=account%3Ahistory-statement`;
    const reconciled = [];
    for (const person of [morgan, "", avery]) {
      const overview = await payload(await page.request.get(`${historyURL}&owner=${encodeURIComponent(person)}`));
      const point = overview.history.find(({ date }) => date === day(-5));
      const expected = person === avery ? null : 975;
      assert.equal(point?.value ?? null, expected);
      assert.equal(overview.netWorth, person === avery ? 0 : 1000);
      reconciled.push({ owner: person || "Everyone", statementValueCAD: point?.value ?? null, currentCAD: overview.netWorth });
    }
    const portfolio = await payload(await page.request.get(`/api/investments/portfolio?scopeOwner=${encodeURIComponent(morgan)}`));
    assert.equal(portfolio.snapshots.find(({ importId }) => importId === stage.id)?.valueCAD, 975);
    const replay = await stageInvestment(file, "Synthetic Group RRSP", true, morgan);
    assert.equal(replay.status(), 400);
    assert.match((await replay.json()).error, /already saved/);
    evidence["sun-life"] = {
      engine: stage.engine, originalBytes: true, approval: true, replay: true, reconciled,
      expected: { valueCAD: 975, netContributions: 125 - 25, anchorCAD: 1000 },
      actual: { valueCAD: observation.valueCAD, netContributions: observation.contributions,
        anchorCAD: after.accounts.find(({ id }) => id === "history-statement").balance },
    };
  },
  async wealthsimple() {
    const rows = [
      ["A", "FHSA", "MoneyMovement", "EFT", "Deposit", "CAD", "", "", "", "1000"],
      ["A", "FHSA", "Trade", "BUY", "Bought VFV", "CAD", "VFV", "5", "100", "-500"],
      ["A", "FHSA", "Trade", "SELL", "Sold VFV", "CAD", "VFV", "-2", "110", "220"],
      ["A", "FHSA", "Dividend", "", "Cash dividend", "CAD", "VFV", "", "", "6.12"],
      ["A", "FHSA", "Fee", "", "Service fee", "CAD", "", "", "", "-1.25"],
      ["A", "FHSA", "MoneyMovement", "EFT", "Withdrawal", "CAD", "", "", "", "-80"],
      ["B", "TFSA", "OptionExpiry", "", "Expired option", "USD", "DEMO", "-1", "", ""],
      ["B", "TFSA", "SecurityTransfer", "", "In-kind transfer", "USD", "DEMO", "2", "", ""],
      ["B", "TFSA", "NonCashDistribution", "", "Noncash distribution", "", "DEMO", "1", "", ""],
    ];
    const header = "effective_date,account_id,account_type,activity_type,activity_sub_type,description,currency,symbol,quantity,unit_price,net_cash_amount";
    const file = csvFile("wealthsimple-invest-activity.csv", [
      header, ...rows.map((row, index) => [day(index - 16), ...row].join(",")),
    ].join("\n"));
    const configure = async () => {
      await page.locator('[data-provider-account="A"]').selectOption("history-fhsa");
      await page.locator('[data-provider-account="B"]').selectOption("history-tfsa");
    };
    const before = read(fin);
    const stage = await stageTransaction(file, configure, "__everyone__");
    assert.equal(stage.providerKind, "investment");
    assert.deepEqual(read(fin), before);
    const expected = rows.map(([source, , type, , description, currency, , , , cash]) => ({
      accountId: source === "A" ? "history-fhsa" : "history-tfsa",
      person: source === "A" ? avery : morgan, type, description,
      currency: currency || null, cash: cash ? Number(cash) : null,
    }));
    const result = await submitTransaction(stage);
    assert.equal(result.investmentActivities, rows.length);
    assert.equal(result.imported, 0);
    const after = read(fin);
    const actual = after.investmentActivities.filter((row) => row.importId === stage.id)
      .map((row) => ({
        accountId: row.accountId, person: row.person, type: row.activityType,
        description: row.raw.description, currency: row.currency, cash: row.netCashAmount,
      }));
    assert.deepEqual(actual, expected);
    for (const key of ["transactions", "holdings", "investmentSnapshots"]) assert.deepEqual(after[key], before[key]);
    assert.deepEqual(after.accounts.map(({ id, balance }) => ({ id, balance })),
      before.accounts.map(({ id, balance }) => ({ id, balance })));
    const replay = await stageTransaction(file, configure, "__everyone__");
    assert.equal(replay.rows.filter(({ include }) => include).length, 0);
    assert.deepEqual(read(fin), after);
    const portfolio = (owner) => page.request.get(`/api/investments/portfolio?scopeOwner=${encodeURIComponent(owner)}`).then(payload);
    const household = await portfolio("");
    const review = household.summaries.find(({ accountId }) => accountId === "history-fhsa").review;
    assert.equal(review.netContributions, 920);
    assert.equal(review.cashMovement, 644.87);
    assert.ok((await portfolio(avery)).activities.every(({ accountId }) => accountId !== "history-tfsa"));
    assert.ok((await portfolio(morgan)).activities.every(({ accountId }) => accountId !== "history-fhsa"));
    evidence.wealthsimpleInvest = { expected, actual, approved: true, replay: true, recordedValuesPreserved: true,
      ownerIsolation: true, netContributionsCAD: review.netContributions, cashMovementCAD: review.cashMovement };
  },
  async prices() {
    if (!read((db) => db.investmentActivities.some(({ accountId }) => accountId === "history-fhsa"))) {
      await workflows.wealthsimple();
    }
    const path = "/api/investments/accounts/history-fhsa/history/price-csv";
    await page.goto("/investments");
    const account = page.locator('[data-investment-account-group="history-fhsa"]');
    await account.locator("summary").click();
    await page.getByRole("button", { name: "Manage Synthetic FHSA" }).click();
    await page.getByRole("menuitem", { name: "Update price history" }).click();
    const dialog = page.getByRole("dialog", { name: "Investment price history" });
    await dialog.getByRole("button", { name: "Ticker and price settings" }).click();
    await dialog.getByLabel("Historical ticker for VFV").fill("VFV.TRT");
    await dialog.getByRole("combobox", { name: "Quote currency" }).click();
    await page.getByRole("option", { name: "CAD", exact: true }).click();
    await dialog.getByText("Import historical prices", { exact: true }).click();
    await dialog.getByRole("combobox", { name: "Quote series" }).click();
    await page.getByRole("option", { name: "VFV.TRT · CAD", exact: true }).click();
    const file = csvFile("unadjusted-prices.csv", `Date,Close,Adj Close\n${day(-15)},100,80\n${day(-14)},110,88`);
    const before = read(fin);
    const priceFile = dialog.getByLabel("Price CSV", { exact: true });
    async function importPrices() {
      await priceFile.setInputFiles(file);
      const button = dialog.getByRole("button", { name: "Cache price CSV" });
      assert.equal(await button.isDisabled(), true);
      await dialog.getByRole("checkbox", { name: /unadjusted, as-traded closing prices/ }).click();
      const pending = responseFor(path);
      await button.click();
      await payload(await pending);
      await dialog.getByText(/Cached 2 prices/).waitFor();
    }
    assert.equal((await page.request.post(path, { data: {
      mappings: [{ symbol: "VFV", providerSymbol: "VFV.TRT", currency: "CAD" }],
      end: today, providerSymbol: "VFV.TRT", currency: "CAD", csvText: file.buffer.toString(),
      unadjusted: false,
    } })).status(), 400);
    await importPrices();
    const series = () => read((db) => db.historicalSeries.find(({ id }) => id === "VFV.TRT|CAD"));
    const record = series();
    const expected = [{ date: day(-15), close: 100 }, { date: day(-14), close: 110 }];
    assert.deepEqual(record.points, expected);
    await importPrices();
    assert.equal(series().revision, record.revision);
    assert.deepEqual(series().points, expected);
    const after = read(fin);
    for (const key of ["transactions", "holdings", "investmentSnapshots"]) assert.deepEqual(after[key], before[key]);
    assert.deepEqual(after.accounts.map(({ id, balance }) => ({ id, balance })),
      before.accounts.map(({ id, balance }) => ({ id, balance })));
    evidence.prices = { expected, actual: record.points, source: record.source, approval: true, replay: true, recordedValuesPreserved: true };
  },
  async payroll() {
    const source = await readFile(new URL("../tests/payroll-workday.test.js", import.meta.url), "utf8");
    const workday = source.split("=>`")[1].split("${override}")[0].trim();
    const generic = (date) => [
      "Employer: Synthetic Payroll Company",
      `Pay date: ${date}`,
      "Gross Pay 1000.00",
      "Federal Tax 100.00",
      "Canada Pension Plan 30.00",
      "Employment Insurance 15.00",
      "Total Deductions 145.00",
      "Net Pay 855.00",
    ].join("\n");
    const renderer = await page.context().newPage();
    await renderer.setContent(`<meta charset="utf-8"><pre>${workday}</pre>`);
    const workdayPDF = await renderer.pdf();
    async function raster(text, type) {
      return renderer.evaluate(({ text, type }) => {
        const canvas = document.createElement("canvas");
        canvas.width = 1024;
        canvas.height = 480;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, 1024, 480);
        ctx.fillStyle = "#000";
        ctx.font = "32px monospace";
        text.split("\n").forEach((line, i) => ctx.fillText(line, 20, 55 + i * 45));
        return canvas.toDataURL(`image/${type}`, 0.96);
      }, { text, type });
    }
    const scan = await raster(generic("2026-11-12"), "png");
    await renderer.setContent(`<meta charset="utf-8"><img width="680" src="${scan}">`);
    const scannedPDF = await renderer.pdf();
    const png = await raster(generic("2026-11-13"), "png");
    const jpeg = await raster(generic("2026-11-14"), "jpeg");
    await renderer.close();
    const fixtures = [
      { name: "workday-single-page.pdf", mimeType: "application/pdf", buffer: workdayPDF },
      { name: "generic-scanned-payroll.pdf", mimeType: "application/pdf", buffer: scannedPDF },
      { name: "generic-payroll.png", mimeType: "image/png", buffer: Buffer.from(png.split(",")[1], "base64") },
      { name: "generic-payroll.jpeg", mimeType: "image/jpeg", buffer: Buffer.from(jpeg.split(",")[1], "base64") },
    ];
    if (selected.includes("payroll")) {
      for (const file of fixtures) await writeFile(join(output, file.name), file.buffer);
    }
    const transactions = read((db) => db.transactions);
    const count = () => read((db) => db.payrollRecords.length);
    const prepare = async (file) => {
      await setup("payroll", file);
      const pending = responseFor("/api/payroll/imports", 100000);
      await next().click();
      return (await payload(await pending)).stage;
    };
    evidence.payroll = [];
    for (const [index, file] of fixtures.entries()) {
      const before = count();
      const stage = await prepare(file);
      assert.equal(count(), before);
      const workdayExpected = { gross: 3832.28, net: 2498.82, pension: 286.60, employerPension: 361.12, cpp: 220.31, ei: 62.47 };
      const expected = index === 0 ? workdayExpected : { gross: 1000, net: 855, cpp: 30, ei: 15 };
      const original = Object.fromEntries(Object.keys(expected).map((key) => [key, stage.draft.current[key]]));
      assert.deepEqual(original, expected);
      assert.equal(stage.draft.person, avery);
      if (index === 0) {
        assert.equal(stage.draft.ytd.gross, 62606.72);
        assert.equal(stage.draft.ytd.net, 41565.19);
      }
      await auditSource(`/api/payroll/imports/${stage.id}/source`, file);
      const dialog = page.getByRole("dialog", { name: "Review extracted pay statement" });
      const save = dialog.getByRole("button", { name: "Save pay statement" });
      await save.waitFor();
      assert.equal(await save.isDisabled(), true);
      await dialog.getByRole("checkbox", { name: /checked these figures/ }).click();
      const pending = responseFor(`/api/payroll/imports/${stage.id}/commit`);
      await save.click();
      const { record } = await payload(await pending);
      assert.equal(count(), before + 1);
      assert.equal(record.payDate, stage.draft.payDate);
      assert.equal(record.employer, stage.draft.employer);
      assert.equal(record.person, avery);
      if (index === 0) {
        const matches = await page.request.get(`/api/payroll/${record.id}/matches?scopeOwner=${encodeURIComponent(avery)}`);
        assert.deepEqual((await payload(matches)).matches.map(({ id }) => id), ["history-pay-deposit"]);
      }
      const replay = await prepare(file);
      const duplicate = await page.request.post(`/api/payroll/imports/${replay.id}/commit`, {
        data: { verified: true, record: replay.draft },
      });
      assert.equal(duplicate.status(), 400);
      assert.match((await duplicate.json()).error, /already saved/);
      assert.equal(count(), before + 1);
      evidence.payroll.push({ file: file.name, engine: stage.engine, expected, actual: original,
        approval: true, originalBytes: true, replay: true });
    }
    await page.goto("/payroll");
    await page.getByRole("button", { name: "Add manually" }).click();
    await page.getByLabel("Pay-stub text").fill(generic("2026-11-15"));
    const prepared = responseFor("/api/payroll/imports");
    await page.getByRole("button", { name: "Review fields" }).click();
    const { stage } = await payload(await prepared);
    assert.equal(stage.draft.current.net, 855);
    const dialog = page.getByRole("dialog", { name: /pay statement/i });
    await dialog.getByRole("checkbox", { name: /checked these figures/ }).click();
    const approved = responseFor(`/api/payroll/imports/${stage.id}/commit`);
    await dialog.getByRole("button", { name: "Save pay statement" }).click();
    assert.equal((await payload(await approved)).record.current.net, 855);
    assert.deepEqual(read((db) => db.transactions), transactions);
    evidence.payroll.push({ file: "pasted payroll text", expectedNetCAD: 855, actualNetCAD: 855, approval: true });
  },
  async revisions() {
    const parent = () => read((db) => db.transactions.find(({ id }) => id === "history-parent"));
    const original = parent();
    const header = "Pulse Transaction ID,Date,Merchant,Category,Account,Amount,Original Statement,Notes";
    const revision = csvFile("pulse-revision.csv",
      `${header}\n${original.id},${original.date},Cleaned Market,Groceries,${original.account},-101.75,${original.originalStatement},Reviewed fixture`);
    let stage = await stageTransaction(revision);
    assert.deepEqual(parent(), original);
    await editTransactionDraft();
    await page.getByRole("button", { name: /Reject all/ }).click();
    await page.getByRole("button", { name: /Accept all/ }).waitFor({ state: "hidden" });
    assert.deepEqual(parent(), original);
    stage = await stageTransaction(revision);
    await editTransactionDraft();
    await page.getByRole("button", { name: /Accept all/ }).click();
    await page.getByRole("button", { name: /Accept all/ }).waitFor({ state: "hidden" });
    assert.equal((await submitTransaction(stage, { failOnce: true })).updated, 1);
    const updated = parent();
    assert.equal(updated.displayName || updated.merchant, "Cleaned Market");
    assert.equal(updated.notes, "Reviewed fixture");
    for (const field of ["originalStatement", "date", "account", "amount", "person", "dedupeKey"]) {
      assert.equal(updated[field], original[field]);
    }
    const replay = await stageTransaction(revision);
    assert.equal(replay.rows.filter(({ include }) => include).length, 0);
    const split = csvFile("pulse-split.csv", [
      header + ",Split Number,Split Category,Split Amount,Split Owner,Split Note",
      ...[["Groceries", -100, avery], ["Financial Fees", -1.75, morgan]].map(([category, amount, owner], index) =>
        [updated.id, updated.date, "Cleaned Market", "Groceries", updated.account, updated.amount,
          updated.originalStatement, updated.notes, index + 1, category, amount, owner, "Synthetic allocation"].join(",")),
    ].join("\n"));
    stage = await stageTransaction(split, undefined, "__everyone__");
    assert.equal(stage.rows.length, 1);
    assert.deepEqual(parent(), updated);
    await editTransactionDraft();
    await page.getByRole("button", { name: /Accept all/ }).click();
    await page.getByRole("button", { name: /Accept all/ }).waitFor({ state: "hidden" });
    assert.equal((await submitTransaction(stage)).updated, 1);
    const parts = parent().splits.map(({ amount, person }) => ({ amount, person }));
    assert.equal(parts.reduce((sum, part) => sum + part.amount, 0), original.amount);
    assert.deepEqual(parts, [{ amount: -100, person: avery }, { amount: -1.75, person: morgan }]);
    assert.equal(parent().originalStatement, original.originalStatement);
    const splitReplay = await stageTransaction(split, undefined, "__everyone__");
    assert.equal(splitReplay.rows.filter(({ include }) => include).length, 0);
    const spending = [];
    for (const [person, expected] of [[avery, 100], [morgan, 1.75], ["", 101.75]]) {
      const scopeOwner = encodeURIComponent(person);
      const period = `from=${original.date}&to=${original.date}&account=Juniper%20Chequing&scopeOwner=${scopeOwner}`;
      const report = await payload(await page.request.get(`/api/reports?${period}`));
      const cashFlow = await payload(await page.request.get(`/api/cash-flow?${period}`));
      assert.equal(report.summary.spending, expected);
      assert.equal(cashFlow.selected.spending, expected);
      const allocations = [];
      for (const category of ["Groceries", "Financial Fees"]) {
        const budget = await payload(await page.request.get(
          `/api/budget-workspace/transactions?month=${original.date.slice(0, 7)}&scopeOwner=${scopeOwner}&category=${encodeURIComponent(category)}`,
        ));
        allocations.push(...budget.rows.filter(({ id }) => id === original.id));
      }
      assert.equal(allocations.reduce((sum, { amount }) => sum - amount, 0), expected);
      spending.push({ person: person || "Everyone", expected, reports: report.summary.spending,
        cashFlow: cashFlow.selected.spending, budget: allocations.map(({ amount }) => amount) });
    }
    evidence.revisions = { revision: true, split: true, failedApprovalRetried: true, rejection: true, replay: true, parts, spending };
  },
  async bank() {
    const inputs = [
      {
        file: csvFile("debit-credit-dmy.csv",
          "Transaction Date;Posting Date;Description;Debit;Credit;Account;Status;Id\n06/12/2026;07/12/2026;SYNTHETIC DMY DEBIT;12.34;;Juniper Chequing;Posted;A1\n09/12/2026;10/12/2026;SYNTHETIC DMY CREDIT;;3.21;Juniper Chequing;Posted;B1"),
        expected: [
          { originalStatement: "SYNTHETIC DMY DEBIT", amount: -12.34, date: "2026-12-06", bankPostedDate: "2026-12-07" },
          { originalStatement: "SYNTHETIC DMY CREDIT", amount: 3.21, date: "2026-12-09", bankPostedDate: "2026-12-10" },
        ],
        async configure() {
          await page.getByRole("button", { name: /Date & amount settings/ }).click();
          await page.getByLabel("Date format", { exact: true }).selectOption("dmy");
        },
      },
      {
        file: csvFile("positional-tab-mdy.csv", "12/06/2026\tSYNTHETIC TAB PURCHASE\t22.19\n12/06/2026\tSYNTHETIC TAB PURCHASE\t22.19"),
        expected: Array.from({ length: 2 }, () => ({
          originalStatement: "SYNTHETIC TAB PURCHASE", amount: -22.19, date: "2026-12-06",
        })),
        async configure() {
          await page.getByRole("checkbox", { name: /CSV has a header row/ }).click();
          await page.getByRole("button", { name: /Date & amount settings/ }).click();
          await page.getByLabel("Date format", { exact: true }).selectOption("mdy");
          await page.getByLabel("Amount direction", { exact: true }).selectOption("inverted");
          for (const [key, number] of [["date", 1], ["merchant", 2], ["amount", 3]]) {
            await page.locator(`[data-bank-column="${key}"]`).selectOption(`Column ${number}`);
          }
          await page.locator("#bankImportAccount").selectOption("Juniper Chequing");
        },
      },
    ];
    evidence.bank = [];
    for (const { file, configure, expected } of inputs) {
      const before = read(fin);
      const stage = await stageTransaction(file, configure);
      assert.deepEqual(read(fin), before);
      const result = await submitTransaction(stage);
      assert.equal(result.imported, expected.length);
      const after = read(fin);
      const ids = new Set(before.transactions.map(({ id }) => id));
      const actual = after.transactions.filter(({ id }) => !ids.has(id)).map((row) => {
        assert.equal(row.account, "Juniper Chequing");
        assert.equal(row.person, avery);
        const { originalStatement, amount, date, bankPostedDate } = row;
        return { originalStatement, amount, date, ...(bankPostedDate && { bankPostedDate }) };
      });
      assert.deepEqual(actual, expected);
      const replay = await stageTransaction(file, configure);
      assert.equal(replay.rows.filter(({ include }) => include).length, 0);
      assert.deepEqual(read(fin), after);
      evidence.bank.push({ source: file.name, expected, actual, approval: true, replay: true });
    }
  },
  async rogers() {
    const file = csvFile("rogers-statement-shape.csv",
      "Transaction Date,Posting Date,Merchant Name,Amount,Reference Number\n12/06/2026,12/07/2026,SYNTHETIC ROGERS PURCHASE,42.10,DEMO-001");
    async function configure() {
      await page.getByRole("button", { name: /Date & amount settings/ }).click();
      await page.getByLabel("Date format", { exact: true }).selectOption("mdy");
      await page.getByLabel("Amount direction", { exact: true }).selectOption("inverted");
      await page.locator('[data-bank-column="merchant"]').selectOption("Merchant Name");
      await page.locator('[data-bank-column="id"]').selectOption("Reference Number");
      await page.locator("#bankImportAccount").selectOption("Harbour Visa");
    }
    const before = read(fin);
    const accessibility = [];
    const initialDrafts = read(db => db.transactionImports.length);
    await page.goto("/import");
    await page.waitForLoadState("networkidle");
    const widths = [390, 430, 768, 1024, 1280, 1440, 1920];
    const viewports = widths.flatMap(width => ["dark", "light"].map(theme => ({ width, theme })));
    for (const { width, theme } of viewports) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate((mode) => localStorage.setItem("hf-theme", mode), theme);
      await setup("transactions", file);
      const started = performance.now();
      await configure();
      const preview = page.getByRole("region", { name: "Mapping preview" });
      await preview.getByText("-$42.10", { exact: true }).waitFor();
      await preview.getByText("Money out", { exact: true }).waitFor();
      await preview.getByText("Dec 6, 2026", { exact: true }).waitFor();
      const mappingToPreviewMs = Math.round(performance.now() - started);
      assert.deepEqual(read(fin), before);
      assert.equal(read(db => db.transactionImports.length), initialDrafts);
      if (width === 390 && theme === "dark") {
        const direction = page.getByLabel("Amount direction", { exact: true });
        const first = page.waitForRequest(request => request.url().includes("/api/import-mapping-preview") && request.postDataJSON()?.bankOptions?.amountSign === "signed");
        let release;
        const delayed = new Promise(resolve => { release = resolve; });
        const matcher = "**/api/import-mapping-preview?*";
        const hold = async route => {
          if (route.request().postDataJSON()?.bankOptions?.amountSign === "signed") {
            await delayed;
            await route.continue().catch(() => {});
          } else await route.continue();
        };
        await page.route(matcher, hold);
        try {
          await direction.selectOption("signed");
          await first;
          await preview.getByText("Checking your mappings…", { exact: true }).waitFor();
          await direction.selectOption("inverted");
          await preview.getByText("-$42.10", { exact: true }).waitFor();
        } finally {
          release();
          await page.unroute(matcher, hold);
        }
        await direction.selectOption("signed");
        await preview.getByText("+$42.10", { exact: true }).waitFor();
        await preview.getByText("Money in", { exact: true }).waitFor();
        await direction.selectOption("inverted");
        await preview.getByText("-$42.10", { exact: true }).waitFor();
        const amountColumn = page.locator('[data-bank-column="amount"]');
        await amountColumn.selectOption("Merchant Name");
        await preview.getByText("Invalid date or amount", { exact: true }).waitFor();
        await amountColumn.selectOption("Amount");
        await preview.getByText("-$42.10", { exact: true }).waitFor();
      }
      assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
      const mappingScopes = [
        "#importFileSettings", "#bankColumnMapping", "#bankMappingPreview", "#view-import .pulse-import-setup",
      ];
      let violations;
      let contrast;
      if (engine === "firefox") {
        // Axe's frame traversal also crashed when scoped and run without color-contrast.
        // Verify the accessible structure and rendered colours without the Axe renderer.
        const mappingTree = await page.locator("#bankColumnMapping").ariaSnapshot();
        assert.match(mappingTree, /combobox "Date"/);
        assert.match(mappingTree, /combobox "Description"/);
        assert.match(mappingTree, /combobox "Amount"/);
        const previewTree = await preview.ariaSnapshot();
        assert.match(previewTree, /Money out/);
        violations = null;
        contrast = await page.evaluate((selectors) => {
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = 1;
          const paint = canvas.getContext("2d", { willReadFrequently: true });
          const rgb = value => {
            paint.clearRect(0, 0, 1, 1);
            paint.fillStyle = value;
            paint.fillRect(0, 0, 1, 1);
            const [r, g, b, a] = paint.getImageData(0, 0, 1, 1).data;
            return [r, g, b, a / 255];
          };
          const compose = (front, behind) => front.slice(0, 3).map((n, i) => n * front[3] + behind[i] * (1 - front[3]));
          const luminance = color => color.slice(0, 3).reduce((total, value, index) => {
            const channel = value / 255;
            return total + [0.2126, 0.7152, 0.0722][index] *
              (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
          }, 0);
          const checked = [];
          for (const element of document.querySelectorAll(selectors.map(s => s + " *").join(","))) {
            if (!element.getClientRects().length || element.matches("option") ||
                !element.matches("select,button,input,th,td") &&
                !Array.from(element.childNodes).some(node => node.nodeType === 3 && node.textContent.trim())) continue;
            const style = getComputedStyle(element);
            if (style.visibility !== "visible" || ["checkbox", "radio", "file"].includes(element.type)) continue;
            let parent = element;
            const backgrounds = [];
            let gradient = false;
            while (parent) {
              const computed = getComputedStyle(parent);
              if (computed.backgroundImage !== "none") gradient = true;
              const color = rgb(computed.backgroundColor);
              backgrounds.push(color);
              if (color[3] === 1) break;
              parent = parent.parentElement;
            }
            const background = backgrounds.reverse().reduce((behind, front) => compose(front, behind), [255, 255, 255]);
            const foreground = compose(rgb(style.color), background);
            const tones = [luminance(background), luminance(foreground)];
            const ratio = (Math.max(...tones) + 0.05) / (Math.min(...tones) + 0.05);
            const size = Number.parseFloat(style.fontSize);
            const minimum = size >= 24 || size >= 18.66 && Number(style.fontWeight) >= 700 ? 3 : 4.5;
            checked.push({ element: element.tagName, text: (element.getAttribute("aria-label") || element.textContent).trim().slice(0, 40),
              ratio: Number(ratio.toFixed(2)), minimum, gradient, disabled: element.matches(":disabled"), passed: ratio >= minimum });
          }
          return checked;
        }, mappingScopes);
        assert.ok(contrast.length > 20, "Computed contrast must include the full visible mapping");
        assert.deepEqual(contrast.filter(row => !row.disabled && !row.gradient && !row.passed), []);
      } else {
        violations = (await new AxeBuilder({ page }).include("#view-import").analyze()).violations;
      }
      if (violations) assert.deepEqual(violations.map(({ id }) => id), []);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
      const mapping = page.locator("#bankColumnMapping");
      await mapping.screenshot({ path: join(output, `bank-mapping-${width}-${theme}.png`) });
      await preview.screenshot({ path: join(output, `bank-preview-${width}-${theme}.png`) });
      const clipped = await mapping.locator("select").evaluateAll((selects) => {
        const measure = document.createElement("canvas").getContext("2d");
        return selects.flatMap((select) => {
          const style = getComputedStyle(select);
          const text = select.selectedOptions[0].label;
          measure.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
          const available = select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
          return measure.measureText(text).width > available + 1 ? [text] : [];
        });
      });
      assert.deepEqual(clipped, [], `Selected CSV column names must fit at ${width}px in ${theme}`);
      accessibility.push({ width, theme, axeViolations: violations?.length ?? null, clipped, mappingToPreviewMs, contrast });
    }
    const stage = await stageTransaction(file, configure);
    assert.deepEqual(read(fin), before);
    assert.equal(stage.rows[0].transaction.monarchId, "bank:Harbour Visa:DEMO-001");
    assert.equal((await submitTransaction(stage)).imported, 1);
    const after = read(fin);
    await page.waitForLoadState("networkidle");
    const replay = await stageTransaction(file, async () => {
      await page.getByText("Saved column mapping", { exact: true }).waitFor();
      assert.equal(await page.locator('[data-bank-column="id"]').inputValue(), "Reference Number");
      await page.locator("#bankImportAccount").selectOption("Harbour Visa");
    });
    assert.equal(replay.rows.filter(({ include }) => include).length, 0);
    const saved = after.transactions.find(({ monarchId }) => monarchId === "bank:Harbour Visa:DEMO-001");
    assert.equal(saved.amount, -42.1);
    assert.equal(saved.originalStatement, "SYNTHETIC ROGERS PURCHASE");
    assert.equal(saved.bankPostedDate, "2026-12-07");
    assert.equal(saved.person, avery);
    assert.deepEqual(read(fin), after);
    evidence.rogers = { engine, expectedCAD: -42.1, actualCAD: saved.amount, livePreviewCAD: -42.1, supersededMappingDiscarded: true, previewCreatedNoDrafts: true, approval: true,
      sourceReference: saved.monarchId, savedMapping: true, replay: true, accessibility };
  },
  async receipts() {
    const renderer = await page.context().newPage();
    await renderer.setContent('<meta charset="utf-8"><pre>SYNTHETIC MARKET RECEIPT · CAD 101.75</pre>');
    const pdf = await renderer.pdf();
    const images = await renderer.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = 200;
      const context = canvas.getContext("2d");
      context.fillStyle = "white";
      context.fillRect(0, 0, 640, 200);
      context.fillStyle = "black";
      context.font = "28px sans-serif";
      context.fillText("Synthetic receipt · CAD 101.75", 20, 80);
      return ["png", "jpeg", "webp"].map((type) => canvas.toDataURL(`image/${type}`).split(",")[1]);
    });
    await renderer.close();
    const files = [
      { name: "receipt.pdf", mimeType: "application/pdf", buffer: pdf },
      ...images.map((data, index) => {
        const type = ["png", "jpeg", "webp"][index];
        return { name: `receipt.${type}`, mimeType: `image/${type}`, buffer: Buffer.from(data, "base64") };
      }),
    ];
    const before = read(fin);
    const endpoint = "/api/transactions/groceries-0/attachments";
    evidence.receipts = [];
    for (const file of files) {
      await setup("receipt", file);
      await page.locator("#receiptTransactionSelect").selectOption("groceries-0");
      await next().click();
      const dialog = page.getByRole("dialog", { name: "Review attachment" });
      await dialog.waitFor();
      const actualCount = read((db) => db.transactionAttachments.length);
      const pending = responseFor(endpoint);
      await dialog.getByRole("button", { name: "Attach to this transaction" }).click();
      const { attachment } = await payload(await pending);
      await dialog.waitFor({ state: "hidden" });
      assert.equal(attachment.mime, file.mimeType);
      assert.equal(attachment.transactionId, "groceries-0");
      assert.equal(read((db) => db.transactionAttachments.length), actualCount + 1);
      await auditSource(`/api/attachments/${attachment.id}`, file);
      assert.equal((await page.request.get(`/api/attachments/${attachment.id}?scopeOwner=${encodeURIComponent(morgan)}`)).status(), 404);
      evidence.receipts.push({ file: file.name, originalBytes: true, scopedToParent: true, approval: true });
    }
    assert.deepEqual(read(fin), before);
  },
  async screenshots() {
    const generator = await page.context().newPage();
    const files = await generator.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 720;
      canvas.height = 180;
      const context = canvas.getContext("2d");
      return [["png", -12.13], ["jpeg", -23.24], ["webp", -34.35]].map(([type, amount]) => {
        context.fillStyle = "white";
        context.fillRect(0, 0, 720, 180);
        context.fillStyle = "black";
        context.font = "26px sans-serif";
        context.fillText(`2026-12-03 SYNTHETIC SCREENSHOT ${type} ${amount}`, 15, 70);
        return { type, amount, data: canvas.toDataURL(`image/${type}`).split(",")[1] };
      });
    });
    await generator.close();
    evidence.screenshots = [];
    for (const { type, amount, data } of files) {
      const before = read(fin);
      const filename = `screenshot-${type}.${type}`;
      const file = { name: filename, mimeType: `image/${type}`, buffer: Buffer.from(data, "base64") };
      await setup("screenshot", file);
      await page.locator("#bankImportAccount").selectOption("Juniper Chequing");
      const button = page.getByRole("button", { name: "Extract to preview" });
      await button.click();
      await page.getByText("Confirm sending this image to OpenAI.").waitFor();
      await page.getByRole("checkbox", { name: /Send this transaction screenshot/ }).click();
      if (type === "png") {
        const failed = responseFor("/api/screenshot-imports");
        await button.click();
        assert.equal((await failed).status(), 400);
        await page.getByText(/OpenAI request failed \(503\)/).waitFor();
        assert.deepEqual(read(fin), before);
      }
      const pending = responseFor("/api/screenshot-imports");
      await button.click();
      const { stage } = await payload(await pending);
      assert.equal(stage.rows[0].transaction.amount, amount);
      assert.deepEqual(read(fin), before);
      const endpoint = `/api/transaction-imports/${stage.id}`;
      await auditSource(`${endpoint}/source-image`, file);
      assert.equal((await page.request.post(`${endpoint}/commit`, { data: {} })).status(), 400);
      await editTransactionDraft();
      const verified = responseFor(`${endpoint}/verify`);
      await page.getByRole("checkbox", { name: /checked the included dates, signs and amounts/ }).click();
      await payload(await verified);
      assert.equal((await submitTransaction(stage)).imported, 1);
      const after = read(fin);
      const actual = after.transactions.find((row) => row.originalStatement === `SYNTHETIC SCREENSHOT ${type}`);
      assert.equal(actual.amount, amount);
      assert.equal(actual.person, avery);
      const replay = await page.request.post("/api/screenshot-imports", { data: {
        account: "Juniper Chequing", owner: avery, filename, consent: true,
        image: `data:image/${type};base64,${data}`,
      } });
      const repeated = (await payload(replay)).stage;
      assert.ok(repeated.rows.every(({ duplicate, include }) => duplicate && !include));
      assert.deepEqual(read(fin), after);
      evidence.screenshots.push({ file: filename, expectedCAD: amount, actualCAD: actual.amount,
        optedIn: true, compared: true, originalBytes: true, approval: true, replay: true, provider: "synthetic reply" });
    }
  },
  async personalCleanup() {
    evidence.personalCleanup = [];
    for (const format of ["csv", "json"]) {
      const amount = format === "csv" ? -70.11 : -71.12;
      const label = `SYNTHETIC PERSONAL CLEANUP ${format}`;
      const file = csvFile(`personal-input-${format}.csv`,
        `Date,Description,Amount,Account,Id\n${day(-8)},${label},${amount},Juniper Chequing,DEMO-PERSONAL-${format}`);
      const before = read(fin);
      const stage = await stageTransaction(file);
      await editTransactionDraft();
      await page.getByRole("button", { name: "Use my ChatGPT", exact: true }).click();
      await page.getByLabel("Return format").selectOption(format);
      const downloaded = page.waitForEvent("download");
      await page.getByRole("button", { name: "Download prompt" }).click();
      await (await downloaded).delete();
      const rowId = stage.rows[0].id;
      const original = `/api/transaction-imports/${stage.id}/cleanup-response`;
      const bad = await page.request.post(`${original}/preview`, { data: { text: JSON.stringify({
        importId: stage.id, proposals: [{ rowId, changes: { amount: 1 }, reason: "Invalid fixture amendment" }],
      }) } });
      assert.equal(bad.status(), 400);
      const text = format === "csv"
        ? `importId,rowId,merchant,category,tags,mcc,reason\n${stage.id},${rowId},Synthetic Cleaned Merchant,,,,Fixture label`
        : JSON.stringify({ importId: stage.id, proposals: [
          { rowId, changes: { merchant: "Synthetic Cleaned Merchant" }, reason: "Fixture label" },
        ] });
      const pending = responseFor(original);
      await page.getByLabel("Choose response file").setInputFiles({
        name: `review.${format}`, mimeType: format === "csv" ? "text/csv" : "application/json", buffer: Buffer.from(text),
      });
      await payload(await pending);
      const decision = page.getByRole("button", { name: format === "csv" ? /Accept all/ : /Reject all/ });
      await decision.click();
      await decision.waitFor({ state: "hidden" });
      await page.getByRole("button", { name: "Complete final batch" }).click();
      assert.deepEqual(read(fin), before);
      assert.equal((await submitTransaction(stage)).imported, 1);
      const actual = read((db) => db.transactions.find((row) => row.originalStatement === label));
      assert.equal(actual.amount, amount);
      assert.equal(actual.person, avery);
      assert.equal(actual.account, "Juniper Chequing");
      assert.equal(actual.displayName || actual.merchant, format === "csv" ? "Synthetic Cleaned Merchant" : label);
      evidence.personalCleanup.push({ format, approved: true, invalidAmountProposalRejected: true,
        accepted: format === "csv", originalStatementPreserved: true });
    }
  },
  async cleanup() {
    evidence.cleanup = [];
    for (const lookup of [false, true]) {
      const label = lookup ? "SYNTHETIC CONNECTED LOOKUP ABC" : "SYNTHETIC CONNECTED PLAIN XYZ";
      const file = csvFile(`cleanup-${lookup}.csv`,
        `Date,Description,Amount,Account,Id\n${day(-8)},${label},-61.73,Juniper Chequing,DEMO-CLEANUP-${lookup}`);
      const before = read(fin);
      const stage = await stageTransaction(file);
      if (lookup) {
        const decision = page.locator("[data-provider-choice]");
        await decision.selectOption("new");
        await page.locator("[data-confirm-provider]").click();
        await decision.waitFor({ state: "hidden" });
      }
      await editTransactionDraft();
      await page.getByRole("button", { name: "Use connected AI", exact: true }).click();
      const block = page.getByRole("region", { name: "Connected AI cleanup" });
      const button = block.getByRole("button", { name: "Review unrecognized rows" });
      const mode = block.getByRole("checkbox", { name: /Look up unfamiliar merchant names/ });
      await mode.setChecked(lookup);
      await block.getByRole("checkbox", { name: /Send eligible names/ }).check();
      const endpoint = `/api/transaction-imports/${stage.id}/ai-cleanup`;
      if (!lookup) {
        for (const error of [/OpenAI request failed/, /may suggest only merchant/]) {
          const rejected = responseFor(endpoint);
          await button.click();
          assert.equal((await rejected).status(), 400);
          await page.getByText(error).waitFor();
          assert.deepEqual(read(fin), before);
        }
      }
      const pending = responseFor(endpoint);
      await button.click();
      const { stage: proposed } = await payload(await pending);
      assert.equal(proposed.rows[0].proposals.filter(({ status }) => status === "pending").length, 1);
      assert.equal(proposed.aiReview.webLookup, lookup);
      assert.equal(proposed.aiReview.sources.length, lookup ? 1 : 0);
      const decision = page.getByRole("button", { name: lookup ? /Reject all/ : /Accept all/ });
      await decision.click();
      await decision.waitFor({ state: "hidden" });
      assert.deepEqual(read(fin), before);
      assert.equal((await submitTransaction(stage)).imported, 1);
      const actual = read((db) => db.transactions.find((row) => row.originalStatement === label));
      assert.equal(actual.amount, -61.73);
      assert.equal(actual.person, avery);
      assert.equal(actual.account, "Juniper Chequing");
      assert.equal(actual.displayName || actual.merchant, lookup ? label : "Synthetic Normalized Merchant");
      evidence.cleanup.push({ merchantLookup: lookup, decision: lookup ? "rejected" : "accepted",
        approval: true, protectedFieldsPreserved: true, provider: "synthetic reply" });
    }
  },
  async balances() {
    const file = csvFile("account-history.csv",
      `Date,Balance,Account\n${day(-30)},321.09,Juniper Chequing\n`);
    async function stageBalance() {
      await setup("balances", file);
      const pending = responseFor("/api/balance-imports");
      await next().click();
      return (await payload(await pending)).item;
    }
    const before = read(({ accounts, transactions, balanceHistory }) => ({ accounts, transactions, balanceHistory }));
    const stage = await stageBalance();
    assert.deepEqual(read(({ accounts, transactions, balanceHistory }) => ({ accounts, transactions, balanceHistory })), before);
    const approve = page.getByRole("button", { name: "Import reviewed balances" });
    await approve.waitFor();
    assert.equal(await approve.isDisabled(), true);
    for (const name of [/All exported amounts/, /I reviewed account types/, /Keep the last known balance/]) {
      const checkbox = page.getByRole("checkbox", { name });
      if (await checkbox.isVisible()) await checkbox.click();
    }
    const pending = responseFor(`/api/balance-imports/${stage.id}/commit`);
    await approve.click();
    const result = (await payload(await pending)).result;
    assert.equal(result.snapshotsAdded, 1);
    const actual = read(({ accounts, transactions, balanceHistory }) => ({ accounts, transactions, balanceHistory }));
    assert.deepEqual(actual.transactions, before.transactions);
    assert.deepEqual(actual.accounts, before.accounts);
    const observation = actual.balanceHistory.find((row) =>
      row.importId === stage.id && row.at.startsWith(day(-30)));
    assert.equal(observation?.balanceCents, 32109);
    assert.equal(observation.person, avery);
    const replay = await stageBalance();
    assert.equal(replay.id, stage.id);
    assert.equal(replay.status, "imported");
    assert.deepEqual(read(({ balanceHistory }) => balanceHistory), actual.balanceHistory);
    evidence.balances = { expectedCAD: 321.09, observation, approval: true, replay: true, newerAnchorPreserved: true };
  },
};

try {
  await mkdir(output, { recursive: true });
  browser = await { chromium, firefox, webkit }[engine].launch(
    engine === "chromium" ? { channel: "chrome" } : {},
  );
  const context = await browser.newContext({
    baseURL: await verificationServerURL(server),
    viewport: { width: 1440, height: 950 }, serviceWorkers: "block",
  });
  assert.ok((await context.request.post("/api/profiles/select", {
    data: { userId: "avery-demo" },
  })).ok());
  const failures = [];
  for (const [name, verify] of Object.entries(workflows)) {
    if (selected.length && !selected.includes(name)) continue;
    page = await context.newPage();
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    try {
      await verify();
      assert.deepEqual(errors, []);
      console.log(`Passed ${name}`);
    } catch (error) {
      failures.push(name);
      console.error(name, error);
      await page.screenshot({ path: join(output, `${name}-failure.png`) }).catch(() => {});
    } finally {
      await page.close();
      await writeFile(join(output, "historical-import-results.json"), JSON.stringify(evidence, null, 2));
    }
  }
  assert.deepEqual(failures, []);
} finally {
  await browser?.close();
  if (server.exitCode === null && server.signalCode === null) {
    const exited = once(server, "exit");
    server.kill();
    await exited;
  }
  removeVerificationDirectory(directory);
}
