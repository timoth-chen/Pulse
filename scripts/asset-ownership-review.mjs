import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";
import storage from "../backend/src/database/storage.js";
import overview from "../backend/src/modules/accounts/overview.js";
import dates from "../backend/src/modules/forecast/dates.js";
import {
  createVerificationDirectory,
  removeVerificationDirectory,
  startVerificationServer,
  verificationServerURL,
} from "./verification-browser.mjs";

const output = process.argv[2];
assert.ok(output);
await mkdir(output, { recursive: true });
const directory = createVerificationDirectory("asset-ownership-review");
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
const nextMonth = new Date(`${today.slice(0, 7)}-01T12:00:00Z`);
nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
const month = nextMonth.toISOString().slice(0, 7),
  due = `${month}-05`,
  end = `${month}-10`;
const avery = "Avery Demo",
  morgan = "Morgan Demo",
  joint = "Household / Joint";
const db = storage.emptyDb();
db.users = [
  { id: "avery-demo", name: avery, preferences: { defaultView: "everyone" } },
  { id: "morgan-demo", name: morgan, preferences: { defaultView: "everyone" } },
];
db.accounts = [
  {
    id: "avery-cash",
    name: "Avery synthetic chequing",
    type: "checking",
    person: avery,
    balance: 100000,
    balanceAsOf: today,
  },
  {
    id: "morgan-cash",
    name: "Morgan synthetic chequing",
    type: "checking",
    person: morgan,
    balance: 100000,
    balanceAsOf: today,
  },
];
db.fundsSetups.push({
  id: "forecast-setup",
  userId: "avery-demo",
  scope: "",
  accountId: "avery-cash",
  days: 30,
  buffer: 0,
  incomeSource: "manual",
  incomeAmount: 0,
  incomeDate: today,
  incomeFrequency: "monthly",
  extra: [],
  charges: [],
  updatedAt: `${today}T00:00:00Z`,
});
overview.captureBalances(db, `${today}T12:00:00Z`);
const store = new storage.Store(directory);
store.save(db);
store.close();
const server = startVerificationServer(directory, [
  "avery-demo",
  "morgan-demo",
]);
let browser;
const evidence = {
  today,
  month,
  assets: [],
  leases: [],
  scopes: [],
  planning: [],
  planningGeometry: [],
  geometry: [],
  validation: [],
};
const saveEvidence = () =>
  writeFile(join(output, "results.json"), JSON.stringify(evidence, null, 2));
try {
  browser = await chromium.launch({ channel: "chrome" });
  const context = await browser.newContext({
    baseURL: await verificationServerURL(server),
    viewport: { width: 1440, height: 960 },
    serviceWorkers: "block",
  });
  assert.ok(
    (
      await context.request.post("/api/profiles/select", {
        data: { userId: "avery-demo" },
      })
    ).ok(),
  );
  async function request(method, path, data, expected = 200) {
    const response = await context.request.fetch(path, { method, data });
    const body = await response.json();
    assert.equal(
      response.status(),
      expected,
      `${method} ${path} ${JSON.stringify(body)}`,
    );
    return body;
  }
  const get = (path) => request("GET", path);
  const post = (path, data) => request("POST", path, data);
  const scope = (owner) => new URLSearchParams({ scopeOwner: owner });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const split = (first) => ({ [avery]: first, [morgan]: 100 - first });
  async function createAsset(
    name,
    kind,
    price,
    principal,
    ownership,
    monthly,
    paymentShares,
    fromUI = false,
  ) {
    const owners = ownership ? [avery, morgan] : [avery];
    let asset;
    if (fromUI) {
      await page.goto("/accounts");
      await page.locator("#newAccountBtn").click();
      const dialog = page.getByRole("dialog", { name: "Add an account" });
      await dialog.getByLabel("Display name").fill(name);
      await dialog.getByRole("combobox", { name: "Account type" }).click();
      await page
        .getByRole("option", { name: "Other asset", exact: true })
        .click();
      await dialog.getByRole("combobox", { name: "Asset kind" }).click();
      await page.getByRole("option", { name: "Vehicle", exact: true }).click();
      await dialog.getByLabel("Asset identity").fill(name);
      await dialog
        .getByLabel("Balance · CAD", { exact: true })
        .fill(String(price));
      const own = dialog.getByRole("checkbox", { name: avery, exact: true });
      if (!(await own.isChecked())) await own.check();
      await dialog
        .getByLabel("Valuation evidence")
        .fill("Synthetic independent appraisal");
      await dialog.getByRole("button", { name: "Save account" }).click();
      await dialog.waitFor({ state: "hidden" });
      asset = (await get("/api/accounts")).items.find(
        (row) => row.name === name,
      );
      assert.ok(asset);
    } else {
      asset = (
        await post("/api/accounts", {
          name,
          type: "other",
          balance: price,
          balanceAsOf: today,
          owners,
          assetDetails: {
            kind,
            identity: name,
            purchaseDate: dates.addDays(today, -200),
            purchasePrice: price + 2000,
            ...(kind === "property" ? { propertyType: "Townhouse" } : {}),
            valuationEvidence: "Synthetic independent appraisal",
          },
          ...(ownership ? { ownershipShares: split(ownership) } : {}),
        })
      ).item;
    }
    let loan, bill;
    if (principal) {
      loan = (
        await post("/api/loans", {
          name: `${name} financing`,
          type: kind === "property" ? "mortgage" : "auto",
          person: ownership ? joint : avery,
          owners,
          balance: principal,
          originalAmount: principal + 10000,
          balanceAsOf: today,
          apr: 4,
          monthlyPayment: monthly,
          nextDueDate: due,
          payFromAccountId: "avery-cash",
          assetAccountId: asset.id,
          ...(ownership ? { reportingShares: split(ownership) } : {}),
          ...(kind === "property"
            ? {
                amortizationMonths: 300,
                mortgageTermMonths: 60,
                renewalDate: dates.addDays(today, 700),
              }
            : {}),
        })
      ).item;
      bill = (
        await post("/api/bills", {
          name: `${name} payment`,
          kind: "fixed",
          frequency: "monthly",
          amount: monthly,
          nextDueDate: due,
          payFromAccountId: "avery-cash",
          person: avery,
          category: kind === "property" ? "Loan Repayment" : "Auto Payment",
          linkedLoanId: loan.id,
          ...(paymentShares ? { budgetShares: split(paymentShares) } : {}),
        })
      ).item;
    }
    const detail = await get(`/api/account-detail/account/${asset.id}`);
    assert.equal(detail.record.balance, price);
    assert.equal(detail.assetPosition.equity, price - principal);
    assert.equal(detail.assetPosition.outstanding, principal);
    assert.equal(detail.assetPosition.loans.length, principal ? 1 : 0);
    if (fromUI) assert.equal(detail.assetPosition.valuationDate, null);
    if (ownership) {
      for (const [owner, share] of Object.entries(split(ownership))) {
        const personal = await get(
          `/api/account-detail/account/${asset.id}?${scope(owner)}`,
        );
        assert.equal(
          personal.assetPosition.equity,
          ((price - principal) * share) / 100,
        );
      }
    }
    if (loan) {
      const payoff = await get(`/api/account-detail/loan/${loan.id}`);
      assert.equal(payoff.payoff.balance, principal);
      const preview = await post(`/api/loans/${loan.id}/preview`, {
        monthlyPayment: monthly + 500,
        apr: 4,
      });
      assert.equal(preview.principal, principal);
      assert.equal(
        (await get(`/api/account-detail/loan/${loan.id}`)).record.balance,
        principal,
      );
    }
    evidence.assets.push({
      id: asset.id,
      name,
      kind,
      price,
      principal,
      ownership: ownership ? split(ownership) : { [avery]: 100 },
      paymentShares: paymentShares ? split(paymentShares) : { [avery]: 100 },
      monthly,
      billId: bill?.id,
      loanId: loan?.id,
      equity: detail.assetPosition.equity,
    });
    await saveEvidence();
    return { asset, loan, bill };
  }
  const first = await createAsset(
    "Synthetic unfinanced vehicle",
    "vehicle",
    18000,
    0,
    0,
    0,
    0,
    true,
  );
  const financed = await createAsset(
    "Synthetic individual financed vehicle",
    "vehicle",
    28000,
    16000,
    0,
    400,
    0,
  );
  await createAsset(
    "Synthetic joint financed vehicle",
    "vehicle",
    24000,
    12000,
    50,
    350,
    50,
  );
  const unequal = await createAsset(
    "Synthetic unequal payment vehicle",
    "vehicle",
    30000,
    18000,
    50,
    600,
    60,
  );
  const beforeLeases = await get("/api/accounts-overview");
  for (const [name, amount, shared] of [
    ["Synthetic individual lease", 450, false],
    ["Synthetic shared lease", 500, true],
  ]) {
    const lease = (
      await post("/api/bills", {
        name,
        amount,
        kind: "fixed",
        frequency: "monthly",
        category: "Auto Payment",
        nextDueDate: due,
        startDate: due,
        endDate: due,
        payFromAccountId: "avery-cash",
        person: avery,
        lease: {
          provider: "Synthetic Lease Co",
          identity: name,
          lessees: shared ? [avery, morgan] : [avery],
          buyoutAmount: 12000,
        },
        ...(shared ? { budgetShares: split(60) } : {}),
      })
    ).item;
    evidence.leases.push({
      id: lease.id,
      name,
      amount,
      contract: lease.lease,
      paymentShares: lease.budgetShares,
    });
  }
  const afterLeases = await get("/api/accounts-overview");
  assert.equal(afterLeases.netWorth, beforeLeases.netWorth);
  assert.equal(afterLeases.totalLiabilities, beforeLeases.totalLiabilities);
  await createAsset(
    "Synthetic individual property",
    "property",
    400000,
    300000,
    0,
    1800,
    0,
  );
  const property = await createAsset(
    "Synthetic joint property",
    "property",
    600000,
    420000,
    40,
    2200,
    40,
  );
  for (const [owner, assets, liabilities] of [
    ["", 1300000, 766000],
    [avery, 813000, 499000],
    [morgan, 487000, 267000],
  ]) {
    const actual = await get(`/api/accounts-overview?${scope(owner)}`);
    assert.equal(actual.totalAssets, assets);
    assert.equal(actual.totalLiabilities, liabilities);
    assert.equal(actual.netWorth, assets - liabilities);
    evidence.scopes.push({
      owner,
      assets,
      liabilities,
      netWorth: actual.netWorth,
    });
  }
  assert.equal(
    (await get(`/api/accounts?${scope(morgan)}`)).items.some(
      (row) => row.id === first.asset.id,
    ),
    false,
  );
  await request(
    "GET",
    `/api/account-detail/account/${first.asset.id}?${scope(morgan)}`,
    undefined,
    404,
  );
  await request(
    "PUT",
    `/api/loans/${financed.loan.id}?${scope(morgan)}`,
    { monthlyPayment: 1 },
    404,
  );
  await request(
    "PUT",
    `/api/accounts/${property.asset.id}`,
    { ownershipShares: { [avery]: 100 } },
    400,
  );
  await request(
    "POST",
    "/api/bills",
    { ...unequal.bill, id: undefined, name: "Duplicate financing schedule" },
    400,
  );
  await request("DELETE", `/api/accounts/${property.asset.id}`, undefined, 409);
  evidence.validation.push(
    "owner-scoped reads and writes",
    "invalid allocation rejected",
    "duplicate linked schedule rejected",
    "linked asset deletion rejected",
  );
  const agenda = await get(`/api/bills-agenda?date=${due}&days=30`);
  const expected = evidence.assets
    .filter((row) => row.billId)
    .map((row) => [row.billId, row.monthly])
    .concat(evidence.leases.map((row) => [row.id, row.amount]));
  const dueOccurrences = agenda.upcoming.filter((row) => row.date === due);
  assert.equal(dueOccurrences.length, expected.length);
  for (const [id, amount] of expected) {
    const matches = dueOccurrences.filter((row) => row.id === id);
    assert.equal(matches.length, 1);
    assert.equal(matches[0].amount, amount);
  }
  const calendar = await get(`/api/cash-calendar?month=${month}&today=${due}`);
  assert.equal(
    calendar.events.filter(
      (row) =>
        row.date === due && expected.some(([id]) => row.key.includes(id)),
    ).length,
    expected.length,
  );
  const afterMaturity = await get(
    `/api/bills-agenda?date=${dates.addDays(due, 31)}&days=30`,
  );
  assert.ok(
    evidence.leases.every(
      (lease) => !afterMaturity.upcoming.some((row) => row.id === lease.id),
    ),
  );
  evidence.leaseMaturity = {
    date: dates.addDays(due, 31),
    remainingLeaseOccurrences: 0,
  };
  const budget = [];
  for (const [owner, amount] of [
    ["", 6300],
    [avery, 4365],
    [morgan, 1935],
  ]) {
    const sources = await get(
      `/api/budget-workspace/sources?${new URLSearchParams({ month, date: due, scopeOwner: owner })}`,
    );
    const total = sources.items
      .filter((row) => row.budgetType === "expense")
      .reduce((sum, row) => sum + row.amount, 0);
    assert.equal(total, amount, JSON.stringify(sources.items));
    budget.push({ owner, amount: total });
  }
  const cashInput = {
    accountId: "avery-cash",
    start: today,
    end,
    asOf: today,
    opening: 100000,
    buffer: 0,
    amount: 0,
  };
  const cash = await post("/api/funds-check", cashInput);
  assert.equal(cash.endBalance, 93700);
  assert.equal(
    cash.events.filter((row) => row.date === due && row.amount < 0).length,
    expected.length,
  );
  evidence.schedule = {
    expected,
    budget,
    calendar: calendar.events.filter((row) => row.date === due),
    cashEnd: cash.endBalance,
  };
  for (const [name, target, scenarioPrice] of [
    ["Future vehicle", 12000, 32000],
    ["Future property down payment", 100000, 500000],
  ]) {
    const planDate = name.includes("vehicle") ? due : dates.addDays(today, 300);
    const goal = (
      await post("/api/buckets", {
        name,
        targetAmount: target,
        currentAmount: 0,
        monthlyContribution: 500,
        accountId: "avery-cash",
        person: avery,
        targetDate: planDate,
        purchasePlan: {
          kind: name.includes("vehicle") ? "vehicle" : "property",
          expectedPrice: scenarioPrice,
          apr: 4,
          termMonths: name.includes("vehicle") ? 60 : 300,
          monthlyPayment: name.includes("vehicle") ? 400 : 2100,
        },
      })
    ).item;
    const scenario = (
      await post("/api/scenarios", {
        name,
        person: avery,
        start: 0,
        monthly: 500,
        rate: 3,
        years: 5,
      })
    ).item;
    const planInput = { ...cashInput, end: planDate > end ? planDate : end };
    const planBaseline = await post("/api/funds-check", planInput);
    const p = await post("/api/funds-check", {
      ...planInput,
      amount: target,
      purchaseDate: planDate,
      priceIncludesTax: true,
    });
    assert.equal(p.purchaseTotal, target);
    assert.equal(p.endBalance, planBaseline.endBalance - target);
    evidence.planning.push({
      name,
      goalId: goal.id,
      scenarioId: scenario.id,
      target,
      scenarioPrice,
      planDate,
      plan: goal.purchasePlan,
      forecastEnd: p.endBalance,
    });
  }
  await page.goto("/savings");
  for (const scenario of evidence.planning) {
    const goal = page.locator(`#goal-${scenario.goalId}`);
    const panel = goal.getByRole("region", { name: "Future purchase plan" });
    await panel.waitFor();
    for (const theme of ["light", "dark"]) {
      await page.evaluate((theme) => {
        document.documentElement.dataset.theme = theme;
        localStorage.setItem("hf-theme", theme);
      }, theme);
      for (const width of [390, 430, 768, 1024, 1280, 1440, 1920]) {
        await page.setViewportSize({ width, height: 960 });
        await page.mouse.move(2, 2);
        await page.waitForTimeout(180);
        const bounds = await panel.boundingBox();
        assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width + 1);
        const violations = (
          await new AxeBuilder({ page })
            .include(
              `#goal-${scenario.goalId} [aria-label="Future purchase plan"]`,
            )
            .analyze()
        ).violations;
        await panel.screenshot({
          path: join(
            output,
            `planning-${scenario.name.includes("vehicle") ? "vehicle" : "property"}-${theme}-${width}.png`,
          ),
        });
        assert.deepEqual(
          violations.map((row) => ({
            id: row.id,
            nodes: row.nodes.map((node) => ({
              target: node.target,
              summary: node.failureSummary,
            })),
          })),
          [],
        );
        evidence.planningGeometry.push({
          goal: scenario.name,
          theme,
          width,
          bounds,
          violations: [],
        });
      }
    }
    await page.setViewportSize({ width: 1440, height: 960 });
    await goal.getByRole("button", { name: "Edit goal", exact: true }).click();
    const edit = page.getByRole("dialog", { name: "Edit savings goal" });
    await edit
      .getByText("Future vehicle or property purchase", { exact: true })
      .click();
    await edit
      .getByLabel("Estimated monthly payment · CAD", { exact: true })
      .fill(String(scenario.plan.monthlyPayment + 20));
    await page.setViewportSize({ width: 390, height: 844 });
    await edit
      .getByLabel("Estimated monthly payment · CAD", { exact: true })
      .scrollIntoViewIfNeeded();
    await edit.screenshot({
      path: join(
        output,
        `planning-${scenario.name.includes("vehicle") ? "vehicle" : "property"}-editor-mobile.png`,
      ),
    });
    await edit.getByRole("button", { name: "Save goal" }).click();
    await page.setViewportSize({ width: 1440, height: 960 });
    await edit.waitFor({ state: "hidden" });
    const saved = (await get("/api/buckets")).items.find(
      (row) => row.id === scenario.goalId,
    );
    assert.equal(
      saved.purchasePlan.monthlyPayment,
      scenario.plan.monthlyPayment + 20,
    );
    const response = page.waitForResponse(
      (response) =>
        response.url().includes("/api/funds-setup/check") &&
        response
          .request()
          .postDataJSON()
          ?.purchases?.some(
            (purchase) =>
              purchase.amount === scenario.target &&
              purchase.date === scenario.planDate,
          ),
    );
    await goal.getByRole("button", { name: "Simulate down payment" }).click();
    await page.waitForURL("**/funds-check");
    const purchases = page
      .locator("#pulse-forecast")
      .getByRole("region", { name: "Simulate purchases" });
    await purchases.getByText(scenario.name, { exact: true }).waitFor();
    await page.waitForFunction(
      () =>
        document.querySelector("#fcQuickStatus")?.textContent !==
        "Updating forecast…",
    );
    await purchases.screenshot({
      path: join(
        output,
        `cash-preview-${scenario.name.includes("vehicle") ? "vehicle" : "property"}.png`,
      ),
    });
    const previewResponse = await response;
    assert.ok(previewResponse.ok());
    const projection = await previewResponse.json();
    assert.equal(projection.purchaseTotal, scenario.target);
    scenario.cashOutlook = {
      amount: projection.purchaseTotal,
      date: scenario.planDate,
      minimum: projection.minimum,
      endBalance: projection.endBalance,
    };
    scenario.previewed = true;
    scenario.savedMonthlyPayment = saved.purchasePlan.monthlyPayment;
    await purchases.getByRole("button", { name: /Remove purchase/ }).click();
    await page.goto("/savings");
  }
  assert.equal((await get("/api/accounts-overview")).netWorth, 534000);
  assert.equal((await get("/api/transactions?limit=1")).total, 0);
  await saveEvidence();
  await page.goto(`/accounts/${property.asset.id}`);
  await page
    .getByRole("region", { name: "Asset and financing details" })
    .waitFor();
  for (const theme of ["light", "dark"]) {
    await page.evaluate((theme) => {
      document.documentElement.dataset.theme = theme;
      localStorage.setItem("hf-theme", theme);
    }, theme);
    for (const width of [390, 430, 768, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 960 });
      await page.mouse.move(2, 2);
      await page.waitForTimeout(250);
      const panel = page.getByRole("region", {
        name: "Asset and financing details",
      });
      await panel.waitFor();
      const bounds = await panel.boundingBox();
      assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width + 1);
      const violations = (
        await new AxeBuilder({ page })
          .include('[aria-label="Asset and financing details"]')
          .analyze()
      ).violations;
      await panel.screenshot({
        path: join(output, `property-${theme}-${width}.png`),
      });
      assert.deepEqual(
        violations.map((row) => ({
          id: row.id,
          nodes: row.nodes.map((node) => ({
            target: node.target,
            summary: node.failureSummary,
          })),
        })),
        [],
      );
      evidence.geometry.push({ theme, width, bounds, violations: [] });
    }
  }
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.route(
    (url) => url.pathname === `/api/account-detail/loan/${property.loan.id}`,
    async (route) => {
      const response = await route.fetch();
      const data = await response.json();
      data.record.reportedRemainingBalance = { amount: 203.17, date: today };
      data.record.reviewedPaymentHistory = { paymentsRemaining: 6 };
      await route.fulfill({ response, json: data });
    },
  );
  await page.goto(`/accounts/loans/${property.loan.id}`);
  await page
    .getByRole("region", { name: "Asset and financing details" })
    .waitFor();
  await page
    .getByText("Lender-reported remaining balance", { exact: true })
    .waitFor();
  await page.getByText(/203\.17/).waitFor();
  await page.getByText(/6 scheduled payments/).waitFor();
  await page.getByRole("button", { name: "Edit loan" }).click();
  const loanEditor = page.getByRole("dialog", { name: "Edit payoff plan" });
  await loanEditor.getByLabel("Amortization (months)").waitFor();
  await loanEditor.getByLabel("Mortgage term (months)").fill("48");
  await loanEditor.screenshot({ path: join(output, "mortgage-editor.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  await loanEditor
    .getByLabel("Mortgage term (months)")
    .scrollIntoViewIfNeeded();
  await loanEditor.screenshot({
    path: join(output, "mortgage-editor-mobile.png"),
  });
  await loanEditor.getByRole("button", { name: "Save loan" }).click();
  await loanEditor.waitFor({ state: "hidden" });
  assert.equal(
    (await get(`/api/account-detail/loan/${property.loan.id}`)).record
      .mortgageTermMonths,
    48,
  );
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto("/recurring");
  if (Date.parse(due) - Date.parse(today) >= 30 * 86400000) {
    await page.getByRole("button", { name: "Bill filters" }).click();
    await page.locator("#billsDays").selectOption("60");
    await page.keyboard.press("Escape");
  }
  await page
    .getByRole("button", {
      name: "Details for Synthetic shared lease",
      exact: true,
    })
    .click();
  await page.getByRole("button", { name: "Edit bill", exact: true }).click();
  const leaseEditor = page.getByRole("dialog", {
    name: "Edit bill",
    exact: true,
  });
  await leaseEditor
    .getByText("Financing or lease contract", { exact: true })
    .click();
  await leaseEditor
    .getByLabel("Optional buyout · CAD", { exact: true })
    .fill("12500");
  await leaseEditor.screenshot({
    path: join(output, "shared-lease-editor.png"),
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await leaseEditor
    .getByLabel("Optional buyout · CAD", { exact: true })
    .scrollIntoViewIfNeeded();
  await leaseEditor.screenshot({
    path: join(output, "shared-lease-editor-mobile.png"),
  });
  await leaseEditor
    .getByRole("button", { name: "Save bill", exact: true })
    .click();
  await leaseEditor.waitFor({ state: "hidden" });
  const savedLease = (await get("/api/bills")).items.find(
    (row) => row.id === evidence.leases[1].id,
  );
  assert.equal(savedLease.lease.buyoutAmount, 12500);
  assert.equal(savedLease.budgetShares[morgan], 40);
  const incoming = (
    await post("/api/transactions", {
      date: today,
      merchant: "Synthetic contribution for vehicle",
      account: "Avery synthetic chequing",
      accountId: "avery-cash",
      person: avery,
      amount: 240,
      category: "Auto Payment",
    })
  ).transaction;
  await post("/api/budget-workspace/repayment", {
    billId: unequal.bill.id,
    transactionId: incoming.id,
    person: morgan,
    month,
  });
  const storedTransaction = (await get(`/api/transactions/${incoming.id}`))
    .transaction;
  assert.equal(storedTransaction.amount, 240);
  assert.equal(storedTransaction.person, avery);
  const linked = (
    await get(`/api/budget-workspace/repayments/${unequal.bill.id}`)
  ).rows.find((row) => row.id === incoming.id);
  assert.equal(linked.paidBy, morgan);
  assert.equal(linked.budgetMonth, month);
  evidence.contribution = {
    amount: 240,
    receiver: avery,
    sender: morgan,
    billMonth: month,
    transactionId: incoming.id,
  };
  assert.deepEqual(errors, []);
  await saveEvidence();
  console.log(
    JSON.stringify({
      assets: evidence.assets.length,
      leases: evidence.leases.length,
      scopes: evidence.scopes,
      plans: evidence.planning.length,
      geometry: evidence.geometry.length,
    }),
  );
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    server.kill();
    await once(server, "exit");
  }
  removeVerificationDirectory(directory);
}
