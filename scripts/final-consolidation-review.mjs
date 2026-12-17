import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { chromium, firefox, webkit } from "playwright";
import storage from "../lib/storage.js";
import payroll from "../lib/payroll.js";
import { seedAcceptance } from "./dashboard-acceptance-fixtures.mjs";
import {
  createVerificationDirectory,
  removeVerificationDirectory,
  startVerificationServer,
  verificationServerURL,
} from "./verification-browser.mjs";

const output = process.argv[2];
const engine = process.argv[3] ?? "chromium";
const browser = await { chromium, firefox, webkit }[engine].launch(
  engine === "chromium" ? { channel: "chrome" } : {},
);
const directory = createVerificationDirectory("final-consolidation");
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
const { avery, morgan, day } = seedAcceptance(directory, today, true);
const statement = `NORTH MARKET ORIGINAL   ${"VERIFIEDSYNTHETICBANKDESCRIPTION".repeat(7)}`;
const due = day(Number(today.slice(-2)) < 27 ? 1 : -1);
const store = new storage.Store(directory);
try {
  const db = store.load();
  const first = db.transactions.find(({ id }) => id === "groceries-0");
  Object.assign(first, { originalStatement: statement, tags: "First tag" });
  db.transactions.find(({ id }) => id === "groceries-1").tags = "Existing tag";
  db.transactions.find(({ id }) => id === "pay-b").tags = "Other owner only";
  db.transactions.push({
    ...first,
    id: "parking-credit",
    merchant: "Parking credit",
    amount: 72.5,
    category: "Parking & Tolls",
    originalStatement: "SYNTHETIC PARKING CREDIT",
  });
  const chartAccount = "Synthetic composition account";
  db.accounts.push({id: "composition-account", name: chartAccount, type: "checking", person: avery, balance: 1000, balanceAsOf: today});
  for (const [id, category, amount] of [
    ["gross-health", "Healthcare", -158.20],
    ["credit-health", "Healthcare", 140],
    ["gross-groceries", "Groceries", -205.64],
    ["credit-parking", "Parking & Tolls", 87.50],
  ]) {
    db.transactions.push({id, date: today, person: avery, account: chartAccount, accountId: "composition-account", merchant: id, category, amount});
  }
  db.accounts.find(({ id }) => id === "morgan-cash").includeInOverview = false;
  for (const index of [1, 2, 3, 4]) {
    db.bills.push({
      id: `dense-calendar-${index}`,
      name: `Synthetic long title for household services and maintenance ${index}`,
      category: "Utilities",
      amount: index * 11.11,
      person: avery,
      nextDueDate: due,
      scheduleAnchorDate: due,
      frequency: "one-time",
      payFromAccountId: "cash",
    });
  }
  db.payrollRecords.push({
    ...payroll.validatePayroll({person:avery,employer:"Synthetic match company",payDate:today,frequency:26,
      current:{gross:1600,net:1234.50,deductionsTotal:365.50},ytd:{gross:1600,net:1234.50}},db),
    id:"synthetic-payroll-for-link",createdAt:today,
  });
  db.transactions.push({id:"synthetic-pay-deposit",date:today,person:avery,account:"Juniper Chequing",accountId:"avery-cash",merchant:"Synthetic matching deposit",category:"Paychecks",amount:1234.50});
  store.save(db);
} finally {
  store.close();
}
const server = startVerificationServer(directory, ["avery-demo", "morgan-demo"]);
const events = [];
try {
  await mkdir(output, { recursive: true });
  const context = await browser.newContext({
    baseURL: await verificationServerURL(server),
    viewport: { width: 1440, height: 950 },
    serviceWorkers: "block",
  });
  assert.ok((await context.request.post("/api/profiles/select", {
    data: { userId: "avery-demo" },
  })).ok());
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  const capture = (name) => page.screenshot({ path: join(output, `${name}.png`) });
  const sheet = page.locator("#transactionDialog");
  const open = async () => {
    await page.goto("/transactions/groceries-0");
    await sheet.waitFor();
  };
  await open();
  assert.equal(await sheet.getByText(statement, { exact: true }).textContent(), statement);
  if (engine === "chromium") {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await sheet.getByRole("button", { name: "Copy original statement" }).click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), statement);
  }
  await capture("statement-visible");
  const before = await context.request.get("/api/transactions/groceries-0");
  const stored = await before.json();
  const picker = sheet.getByText("Add tags", { exact: true });
  const search = page.getByRole("combobox", { name: "Search or create tags" });
  await picker.click();
  await search.fill("Existing");
  await page.getByRole("option", { name: "Existing tag", exact: true }).click();
  await sheet.getByRole("button", { name: "Remove tag Existing tag" }).waitFor();
  if (!(await search.isVisible())) await picker.click();
  await search.fill("Travel Review");
  await search.press("ArrowDown");
  await search.press("Enter");
  await sheet.getByRole("button", { name: "Remove tag Travel Review" }).waitFor();
  if (!(await search.isVisible())) await picker.click();
  await search.fill("travel review");
  assert.equal(await page.getByRole("option", { name: /Create/ }).count(), 0);
  await capture("tags-selected");
  await search.press("Escape");
  await sheet.getByRole("button", { name: "Remove tag First tag" }).click();
  await sheet.locator("#editTxMerchant").fill("Reviewed synthetic market");
  await page.route("**/api/transactions/groceries-0?*", async (route) => {
    if (route.request().method() !== "PUT") return route.continue();
    await route.fulfill({ status: 503, json: { error: "Synthetic save rejection" } });
  });
  await sheet.getByRole("button", { name: "Save changes" }).click();
  await sheet.getByText("Synthetic save rejection", { exact: true }).waitFor();
  const afterReject = await (await context.request.get("/api/transactions/groceries-0")).json();
  assert.deepEqual(afterReject, stored);
  await capture("tags-rejected");
  await page.unroute("**/api/transactions/groceries-0?*");
  await sheet.getByRole("button", { name: "Save changes" }).click();
  await sheet.waitFor({ state: "hidden" });
  await open();
  await sheet.getByRole("button", { name: "Remove tag Travel Review" }).waitFor();
  await sheet.getByRole("button", { name: "Remove tag Existing tag" }).waitFor();
  assert.equal(await sheet.getByRole("button", { name: "Remove tag First tag" }).count(), 0);
  assert.equal(await sheet.getByText(statement, { exact: true }).textContent(), statement);
  const filtered = await (await context.request.get(`/api/transactions?facets=${encodeURIComponent(JSON.stringify({ tags: ["Travel Review"] }))}`)).json();
  assert.equal(filtered.total, 1);
  const [own, other] = await Promise.all(
    [avery, morgan].map(async (owner) => {
      const route = `/api/transaction-tags?scopeOwner=${encodeURIComponent(owner)}`;
      return (await (await context.request.get(route)).json()).tags;
    }),
  );
  assert.ok(own.includes("Travel Review") && !own.includes("Other owner only"));
  assert.ok(other.includes("Other owner only") && !other.includes("Travel Review"));
  const tags = await context.request.get("/api/transactions/groceries-0");
  events.push({ workflow: "Editor existing, new, multiple, remove, rejection, retry, refresh and scope", tagsStatus: tags.status() });

  await page.goto("/accounts/visa");
  await page
    .locator('[data-transaction-row="groceries-0"]')
    .getByRole("button", { name: "Open Reviewed synthetic market" })
    .click();
  await sheet.getByRole("button", { name: "Remove tag Travel Review" }).waitFor();
  await sheet.getByText("Add tags", { exact: true }).click();
  await search.fill("Account detail review");
  await page.getByRole("option", { name: "Create “Account detail review”" }).click();
  if (await search.isVisible()) await search.press("Escape");
  await sheet.getByRole("button", { name: "Save changes" }).click();
  await sheet.waitFor({ state: "hidden" });
  await open();
  await sheet.getByRole("button", { name: "Remove tag Account detail review" }).waitFor();
  await capture("tags-from-account-detail");
  events.push({ workflow: "Account Detail tag write visible in Transactions after navigation" });

  for (const theme of ["light", "dark"]) {
    await page.evaluate((theme) => {
      document.documentElement.dataset.theme = theme;
      localStorage.setItem("hf-theme", theme);
    }, theme);
    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({width,height:950});
      await page.goto("/transactions");
      const day = page.locator("[data-ledger-day]").first();
      await day.waitFor();
      assert.ok(await day.evaluate((row) => {
        const [date,total] = row.querySelector("th").firstElementChild.children;
        const bounds = row.getBoundingClientRect();
        return date.getBoundingClientRect().left - bounds.left <= 12 && bounds.right - total.getBoundingClientRect().right <= 12;
      }));
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await open();
    assert.equal(await sheet.locator("#saveTransaction").evaluate((button) => {
      const bounds = button.getBoundingClientRect();
      return bounds.top >= 0 && bounds.bottom <= innerHeight;
    }), true);
    await capture(`statement-mobile-${theme}`);
    await page.goto("/accounts/avery-cash");
    await page.locator("#accountDetailContent").waitFor();
    await page.goto("/calendar");
    await page.locator(`[data-calendar-date="${due}"]`).waitFor();
    for (const width of [390, 430, 768, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 950 });
      const geometry = await page.locator("[data-calendar-date]").evaluateAll((cells) => {
        const failures = [];
        const bounds = (element) => element.getBoundingClientRect();
        for (const cell of cells) {
          const row = bounds(cell);
          const date = bounds(cell.querySelector("[data-calendar-day-number]"));
          if (date.top < row.top || date.bottom > row.bottom + 0.5) failures.push(cell.dataset.calendarDate);
          let last = date.bottom;
          for (const chip of cell.querySelectorAll("[data-calendar-chip]")) {
            if (!chip.getClientRects().length) continue;
            const position = bounds(chip);
            if (position.top + 0.5 < last || position.bottom > row.bottom + 0.5 || position.right > row.right + 0.5) failures.push(cell.dataset.calendarDate);
            last = position.bottom;
          }
        }
        return { failures, count: cells.length, minimum: Math.min(...cells.map((cell) => bounds(cell).height)) };
      });
      assert.deepEqual(geometry.failures, [], `Calendar ${engine} ${theme} @ ${width}`);
      events.push({ width, theme, calendar: geometry });
    }
    await page.setViewportSize({ width: 1440, height: 950 });
    const dense = page.locator(`[data-calendar-date="${due}"]`);
    await dense.getByText(/\+\d+ more/).waitFor();
    await dense.click();
    await page.getByRole("heading", { name: /Agenda for/ }).waitFor();
    assert.equal(await page.locator("[data-calendar-section]").count(), 1);
    await capture(`calendar-selected-${theme}`);
    await page.getByRole("button", { name: "Show month" }).click();
    await page.getByRole("heading", { name: "Month agenda" }).waitFor();
    const calendarAxe = await new AxeBuilder({ page }).include("#cashCalendarDays").analyze();
    events.push({ theme, calendarAxe: calendarAxe.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) })) });
    await page.goto("/cash-flow");
    const flow = page.locator("#flowBreakdown");
    if (await page.locator("#flowView").inputValue() === "sankey") {
      await page.locator("#flowView").selectOption("bars");
    }
    async function verifyComposition(host, accountSelect) {
      const select = page.locator(accountSelect);
      await select.locator('option[value="Synthetic composition account"], option:text-is("Synthetic composition account")').first().waitFor({state:"attached"});
      const disclosure = select.locator("xpath=ancestor::details[1]/summary");
      const openFilter = !(await select.isVisible()) && (await disclosure.count()) === 1;
      if (openFilter) await disclosure.click();
      await select.selectOption({ label: "Synthetic composition account" });
      if (openFilter) await disclosure.click();
      await host.getByText("$363.84", {exact:true}).waitFor();
      await host.getByText("$227.50", {exact:true}).waitFor();
      const row = host.getByRole("button", {name:/Healthcare/});
      await row.getByText("$158.20",{exact:true}).waitFor();
      await row.getByText("43.5%",{exact:true}).waitFor();
      const fill = await row.locator("[data-gross-bar]").evaluate((bar)=>parseFloat(bar.style.width));
      assert.ok(Math.abs(fill - (158.20 / 363.84 * 100)) < 0.001);
      assert.equal(await row.getByText("$18.20",{exact:true}).count(),0);
      await host.getByText("Expense credits by category",{exact:true}).click();
      const credit = host.getByRole("button",{name:/Healthcare/}).filter({hasText:"$140.00"});
      await credit.waitFor();
    }
    await verifyComposition(flow, "#flowAccount");
    await capture(`cash-flow-${theme}`);
    await page.goto("/reports");
    await verifyComposition(page.locator("#reportBreakdown"), "#reportAccount");
    await capture(`reports-${theme}`);
    await page.goto("/accounts");
    const hidden = page.locator('[data-overview-visible="false"]').first();
    await hidden.waitFor();
    assert.equal(await hidden.getByRole("switch").getAttribute("aria-checked"), "false");
    await capture(`accounts-${theme}`);
  }
  await page.goto("/payroll");
  const originalDeposit = await (await context.request.get("/api/transactions/synthetic-pay-deposit")).json();
  await page.getByRole("button", {name:"Match bank deposit"}).click();
  const match = page.getByRole("dialog", {name:"Match the bank deposit"});
  await match.getByRole("button", {name:/Synthetic matching deposit/}).click();
  await match.waitFor({state:"hidden"});
  await page.getByRole("button", {name:"View deposit link"}).click();
  await match.getByRole("link", {name:"View linked transaction"}).waitFor();
  await capture("payroll-matched-deposit");
  await match.getByRole("button", {name:"Remove deposit link"}).click();
  await match.waitFor({state:"hidden"});
  await page.getByRole("button", {name:"Match bank deposit"}).waitFor();
  assert.deepEqual(await (await context.request.get("/api/transactions/synthetic-pay-deposit")).json(),originalDeposit);
  events.push({workflow:"Payroll deposit linked and removed with bank record unchanged"});
  assert.deepEqual(pageErrors, []);
  await writeFile(join(output, "verified.json"), JSON.stringify(events, null, 2));
} finally {
  await browser.close();
  server.kill();
  if (server.exitCode === null) await once(server, "exit");
  removeVerificationDirectory(directory);
}
