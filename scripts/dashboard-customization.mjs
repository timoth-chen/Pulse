import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

export async function customizeFixture({
  page,
  fixture,
  output,
  send,
  ready,
  reflow,
  captureMatrix,
  addPurchases,
  today,
  purchaseDay,
}) {
  const request = page.request;
  const preferences = () => send(request, "GET", "/api/preferences");
  const readRecords = () =>
    Promise.all([
      send(request, "GET", "/api/accounts"),
      send(request, "GET", "/api/transactions"),
      send(request, "GET", "/api/bills"),
      send(request, "GET", "/api/funds-setup"),
      send(request, "GET", "/api/dashboard"),
    ]);
  const baseline = await readRecords();
  const start = await preferences();
  const widget = (id) => page.locator(`#dashboard-root [data-widget="${id}"]`);
  const draft = page.getByRole("dialog", { name: "Customize dashboard" });
  const button = (name) => draft.getByRole("button", { name, exact: true });
  const show = async (name, checked) => {
    const checkbox = draft.getByRole("checkbox", { name, exact: true });
    if ((await checkbox.isChecked()) !== checked) await checkbox.press("Space");
    assert.equal(await checkbox.isChecked(), checked);
  };
  const width = (name, value) =>
    draft.getByLabel(`${name} width`, { exact: true }).selectOption(value);
  const entries = () => draft.locator("ol > li label").allTextContents();
  const saved = () => button("Save layout");
  const save = async () => {
    await saved().click();
    await draft.waitFor({ state: "hidden" });
  };
  const open = async () => {
    await page.setViewportSize({ width: 1440, height: 960 });
    const options = page.getByRole("button", { name: "Dashboard actions" });
    if (await options.isVisible()) {
      await options.click();
      await page
        .getByRole("menuitem", { name: "Customize", exact: true })
        .click();
    } else
      await page
        .getByRole("button", { name: "Customize", exact: true })
        .click();
    await draft.waitFor();
  };
  const directory = join(output, "screenshots", "custom-states", fixture);
  await mkdir(directory, { recursive: true });

  await open();
  const order = await entries();
  await button("Move Net worth up").press("Enter");
  assert.equal((await entries())[0], "Net worth");
  await button("Cancel").press("Enter");
  await draft.waitFor({ state: "hidden" });
  assert.deepEqual(await preferences(), start);

  await open();
  const drag = button("Drag Income & spending");
  await drag.press("ArrowDown");
  assert.equal((await entries())[0]?.trim(), "Net worth");
  assert.notDeepEqual(await entries(), order);
  const a = button("Drag Income & spending");
  const b = button("Drag Net worth");
  await a.scrollIntoViewIfNeeded();
  const aBox = await a.boundingBox();
  const bBox = await b.boundingBox();
  assert.ok(aBox && bBox);
  const center = ({ x, y, width, height }) => [x + width / 2, y + height / 2];
  const beforeDrag = await entries();
  await page.mouse.move(...center(aBox));
  await page.mouse.down();
  const [x, y] = center(bBox);
  await page.mouse.move(x, y, { steps: 10 });
  await page.mouse.up();
  await page.waitForFunction(
    (first) =>
      document.querySelector('[role="dialog"] ol > li label')?.textContent !==
      first,
    beforeDrag[0],
  );
  // The pointer sensor suppresses the click immediately after a drop.
  await page.waitForTimeout(75);

  assert.equal(
    await draft.getByLabel("Cash Outlook width", { exact: true }).count(),
    0,
  );
  await show("Cash Outlook", false);
  await show("Getting started", true);
  await show("Largest expenses", true);
  await show("By person & account", true);
  await show("Follow the money", true);
  for (const name of [
    "Income & spending",
    "Net worth",
    "Recent activity",
    "Spending mix",
    "Investments",
    "Savings",
    "Largest expenses",
    "Getting started",
  ])
    await width(name, "narrow");
  await width("Budget", "wide");
  await width("By person & account", "normal");
  await width("Spending pace and outlook", "normal");
  await width("Income & spending over time", "normal");
  await width("Action Centre", "narrow");
  await width("Upcoming bills", "narrow");
  await draft
    .getByLabel("Upcoming bills detail", { exact: true })
    .selectOption("compact");
  assert.equal(
    await draft
      .getByRole("checkbox", { name: "Cash Outlook", exact: true })
      .isChecked(),
    false,
  );
  assert.equal(
    await draft
      .getByRole("checkbox", { name: "Largest expenses", exact: true })
      .isChecked(),
    true,
  );
  await draft.screenshot({ path: join(directory, "layout-editor.png") });
  await save();
  const hidden = await preferences();
  assert.ok(
    hidden.layout.dashboard.hidden.includes("funds"),
    JSON.stringify(hidden.layout.dashboard),
  );
  await widget("funds").waitFor({ state: "hidden" });
  await widget("flow").waitFor({ state: "visible" });
  await page.screenshot({
    path: join(directory, "cash-outlook-hidden.png"),
    fullPage: true,
  });
  assert.equal(hidden.layout.dashboard.sizes.spending, "narrow");
  assert.deepEqual(hidden.layout.sidebar, start.layout.sidebar);

  await open();
  await show("Cash Outlook", true);
  await save();
  await page
    .locator("#dashboardFundsResults .cash-outlook-chart svg")
    .waitFor();
  assert.equal(await widget("funds").locator(".cash-purchase-item").count(), 3);
  await widget("funds")
    .getByText("Before purchases", { exact: true })
    .first()
    .waitFor();
  const restored = await preferences();
  assert.deepEqual(await readRecords(), baseline);

  const getProjection = () =>
    send(request, "POST", "/api/funds-setup/check", {
      forecastFromToday: true,
      date: today,
      days: 60,
    });
  const compact = await getProjection();
  await page.reload();
  await ready(page);
  assert.deepEqual(await preferences(), restored);
  assert.equal(await widget("bills").getAttribute("data-compact"), "true");
  assert.equal(await widget("funds").getAttribute("data-width"), "wide");
  assert.deepEqual(await getProjection(), compact);
  await addPurchases(page, purchaseDay, fixture === "stress");
  await widget("breakdown")
    .locator("summary")
    .filter({ hasText: "Transaction volume by account" })
    .click();
  await reflow(page);
  await captureMatrix(page, `custom-${fixture}`);

  await open();
  await button("Reset defaults").click();
  await button("Cancel").click();
  await draft.waitFor({ state: "hidden" });
  assert.deepEqual(await preferences(), restored);
  await open();
  await button("Reset defaults").click();
  await save();
  assert.deepEqual(await preferences(), start);
  assert.deepEqual(await readRecords(), baseline);
  assert.equal(await widget("funds").locator(".cash-purchase-item").count(), 3);
  return {
    fixture,
    customLayout: restored.layout.dashboard,
    forecastScenarioSurvivedHideRestore: true,
    resetPersisted: true,
    financeRecordsIdentical: true,
    ranges: [390, 430, 768, 1024, 1280, 1440, 1920],
  };
}
