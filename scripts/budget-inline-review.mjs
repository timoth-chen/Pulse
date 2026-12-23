import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { chromium, firefox, webkit } from "playwright";
import storage from "../backend/src/database/storage.js";
import { seedAcceptance } from "./dashboard-acceptance-fixtures.mjs";
import {
  createVerificationDirectory, removeVerificationDirectory,
  startVerificationServer, verificationServerURL,
} from "./verification-browser.mjs";

const output = process.argv[2];
const engine = process.argv[3] ?? "chromium";
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(new Date());
const month = today.slice(0, 7);
const directory = createVerificationDirectory("budget-inline-review");
const { avery, morgan } = seedAcceptance(directory, today, false);
const store = new storage.Store(directory);
try {
  const data = store.load();
  data.budgets = [
    { id: "planned-income", category: "Paychecks", monthlyLimit: 6000, person: avery, budgetType: "income", group: "Flexible", startMonth: month },
    { id: "food-pool", category: "Food & drink", monthlyLimit: 800, targetType: "parent", person: avery, budgetType: "expense", group: "Flexible", startMonth: month },
    { id: "plan-groceries", category: "Groceries", monthlyLimit: 500, person: avery, budgetType: "expense", group: "Flexible", startMonth: month },
  ];
  data.bills = [{
    id: "test-parking-bill", name: "Synthetic Parking Pass", amount: 175, person: avery,
    category: "Parking & Tolls", nextDueDate: month + "-26", scheduleAnchorDate: month + "-26",
    frequency: "monthly", budgetShares: { [avery]: 50, [morgan]: 50 },
  }];
  store.save(data);
} finally {
  store.close();
}
const server = startVerificationServer(directory, ["avery-demo", "morgan-demo"]);
let browser;
try {
  await mkdir(output, { recursive: true });
  browser = await { chromium, firefox, webkit }[engine].launch(engine === "chromium" ? { channel: "chrome" } : {});
  const context = await browser.newContext({
    baseURL: await verificationServerURL(server), viewport: { width: 1440, height: 900 }, serviceWorkers: "block",
  });
  assert.ok((await context.request.post("/api/profiles/select", { data: { userId: "avery-demo" } })).ok());
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const capture = (name) => page.screenshot({ path: join(output, name + ".png") });
  const path = (owner = "") => `/api/budget-workspace?month=${month}&date=${today}&scopeOwner=${encodeURIComponent(owner)}`;
  const read = async (url) => {
    const result = await context.request.get(url);
    assert.ok(result.ok(), await result.text());
    return result.json();
  };
  const summary = page.locator("#budgetWorkspaceSummary");
  const plan = page.locator("#budgetWorkspaceTable");
  const before = await read(path());
  const partner = await read(path(morgan));
  await page.goto("/budget");
  await summary.getByText("Expected income").waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileFixed = plan.locator('[data-expense-plan="Fixed"]');
  await plan.getByRole("button", { name: "Fixed section actions" }).click();
  await capture("mobile-section-menu");
  await page.getByRole("menuitem", { name: "Add allocation" }).click();
  const mobileAllocation = mobileFixed.getByRole("form", { name: "Quick allocation" });
  await mobileAllocation.waitFor();
  await capture("mobile-section-allocation");
  const categorySearch = page.getByRole("combobox", { name: "Search category or subcategory" });
  await categorySearch.waitFor();
  await categorySearch.press("Escape");
  await categorySearch.waitFor({ state: "hidden" });
  await mobileAllocation.getByRole("button", { name: "Cancel allocation" }).click();
  await mobileAllocation.waitFor({ state: "hidden" });
  assert.deepEqual((await read(path())).totals, before.totals);
  await mobileFixed.locator("summary").first().click();
  await page.setViewportSize({ width: 1440, height: 900 });
  const edit = (name, category = name) => plan.locator(`[data-budget-category="${category}"]`).getByRole("button", { name: new RegExp(`Edit ${name} planned amount`) });
  async function commit(name, amount, visible) {
    const row = plan.locator(`[data-budget-category="${name}"]`);
    await edit(name).click();
    const input = row.getByRole("textbox");
    await input.fill(amount);
    await input.press("Enter");
    await row.getByRole("button", { name: `Edit ${name} planned amount` }).getByText(visible).waitFor();
  }
  await commit("Paychecks", "6100.25", "$6,100.25");
  const flex = plan.locator('[data-expense-plan="Flexible"]');
  await flex.locator("summary").first().click();
  const grocery = flex.locator('[data-budget-category="Groceries"]');
  await edit("Groceries").click();
  await grocery.getByRole("textbox").fill("520.25");
  await grocery.getByRole("textbox").press("Escape");
  assert.equal(await edit("Groceries").textContent(), "$500.00");

  await page.route("**/api/budget-workspace/allocate-inline*", (route) =>
    route.fulfill({ status: 503, json: { error: "Synthetic write rejection" } }),
  );
  await edit("Groceries").click();
  await grocery.getByRole("textbox").fill("520.25");
  await grocery.getByRole("textbox").press("Enter");
  await grocery.getByRole("alert").getByText("Synthetic write rejection").waitFor();
  assert.equal((await read(path())).totals.plannedExpenses, before.totals.plannedExpenses);
  await capture("inline-mutation-error");
  await page.unroute("**/api/budget-workspace/allocate-inline*");
  await grocery.getByRole("button", { name: "Retry" }).click();
  await edit("Groceries").getByText("$520.25").waitFor();
  await commit("Food & drink", "820.00", "$820.00");

  const fixed = plan.locator('[data-expense-plan="Fixed"]');
  await fixed.locator("summary").first().click();
  const share = fixed.getByRole("button", { name: /Edit split for Synthetic Parking Pass/ });
  await share.click();
  const dialog = page.getByRole("dialog", { name: "Budget split" });
  await dialog.getByRole("button", { name: "60%", exact: true }).click();
  await dialog.getByText("$105.00", { exact: true }).waitFor();
  await capture("inline-share");
  const percent = dialog.getByRole("textbox", { name: avery + " %" });
  await percent.fill("101");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await dialog.getByRole("alert").waitFor();
  await percent.fill("61.25");
  await dialog.getByText("$107.19", { exact: true }).waitFor();
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await dialog.waitFor({ state: "hidden" });
  const [combined, personal, other, dashboard] = await Promise.all([
    read(path()), read(path(avery)), read(path(morgan)), read("/api/dashboard"),
  ]);
  const cents = (number) => Math.round(number * 100);
  assert.equal(cents(combined.totals.plannedIncome - before.totals.plannedIncome), 10025);
  assert.equal(cents(combined.totals.plannedExpenses - before.totals.plannedExpenses), 2000);
  assert.equal(cents(other.totals.plannedExpenses - partner.totals.plannedExpenses), -1969);
  assert.equal(combined.sharedBills[0].amount, 175);
  assert.deepEqual(combined.sharedBills[0].shares, { [avery]: 61.25, [morgan]: 38.75 });
  const parking = personal.families.flatMap((family) => family.children).find((row) => row.category === "Parking & Tolls" && row.planned);
  assert.equal(parking.planned, 107.19);
  assert.equal(dashboard.budgetSummary.overall.planned, combined.totals.plannedExpenses);
  await page.reload();
  await share.getByText(/61\.25/).waitFor();
  const matrix = [];
  for (const theme of ["light", "dark"]) {
    await page.evaluate((theme) => { document.documentElement.dataset.theme = theme; localStorage.setItem("hf-theme", theme); }, theme);
    for (const width of [390, 430, 768, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 960 });
      const issues = await plan.locator("[data-budget-category]:visible").evaluateAll((rows) => rows.flatMap((row) => {
        const bounds = row.getBoundingClientRect();
        return [...row.children].filter((element) => {
          const child = element.getBoundingClientRect();
          return child.right > bounds.right + 1 || child.left < bounds.left - 1;
        }).map(() => row.dataset.budgetCategory);
      }));
      assert.deepEqual(issues, []);
      matrix.push({ theme, width, issues });
      if (width === 390 || width === 1440) await capture(`budget-${width}-${theme}`);
    }
    const axe = await new AxeBuilder({ page }).include("#budgetWorkspaceTable").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    matrix.push({ theme, axe: axe.violations.map(({ id }) => id) });
  }
  assert.deepEqual(errors, []);
  await writeFile(join(output, "budget-verification.json"), JSON.stringify({ matrix, totals: combined.totals, parking: parking.planned }, null, 2));
} finally {
  await browser?.close();
  if (server.exitCode === null) { server.kill(); await once(server, "exit"); }
  removeVerificationDirectory(directory);
}
