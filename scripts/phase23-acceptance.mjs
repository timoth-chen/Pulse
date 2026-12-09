import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";

const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const widths = [1920, 1440, 1280, 1024, 768, 430, 390];
const cents = (value) => Math.round(value * 100);
const views = {
  funds: {
    root: "#view-funds",
    ready: "#fcQuickResults .cash-outlook-chart svg",
  },
  bills: { root: "#view-bills", ready: "#bills-root .pulse-bills-summary" },
};

export async function goPhaseView(page, view) {
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.locator(`nav a[data-view="${view}"]`).first().click();
  await page
    .locator(
      views[view]?.ready ?? "#dashboardFundsResults .cash-outlook-chart svg",
    )
    .waitFor();
  if (view === "funds") {
    await page
      .locator("#fcQuickResults[aria-busy=true]")
      .waitFor({ state: "hidden" });
  }
  await page.evaluate(() => document.fonts.ready.then(() => true));
}

async function responsive(page, root) {
  return page.locator(root).evaluate((element) => {
    const { clientWidth, scrollWidth } = document.documentElement;
    const monetary = [
      ...element.querySelectorAll(
        ".forecast-money, .pulse-money, .forecast-metric-value",
      ),
    ].filter(
      (node) =>
        node.getClientRects().length && !node.closest("details:not([open])"),
    );
    const clipped = monetary
      .filter((node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        const bounds = range.getBoundingClientRect();
        return bounds.left < -1 || bounds.right > clientWidth + 1;
      })
      .map((node) => node.textContent.trim());
    return {
      clientWidth,
      scrollWidth,
      clipped,
      currencyNodes: monetary.length,
    };
  });
}

export async function capturePhaseMatrix(page, output, fixture) {
  const measurements = [];
  for (const [view, { root }] of Object.entries(views)) {
    await goPhaseView(page, view);
    if (view === "funds")
      assert.equal(
        await page.locator("#view-funds .cash-purchase-item").count(),
        3,
      );
    const directory = join(
      output,
      "screenshots",
      view === "funds" ? "forecast" : "bills",
      fixture,
    );
    await mkdir(directory, { recursive: true });
    for (const width of widths) {
      await page.mouse.move(300, 2);
      await page.setViewportSize({ width, height: 960 });
      if (width <= 900) {
        await page.waitForFunction(() => {
          const nav = document.getElementById("mainNavigation");
          const backdrop = document.getElementById("sidebarBackdrop");
          return (
            nav.getBoundingClientRect().right <= 1 &&
            getComputedStyle(backdrop).display === "none"
          );
        });
      }
      for (const theme of ["light", "dark"]) {
        await page.evaluate((theme) => {
          document.documentElement.dataset.theme = theme;
          window.scrollTo(0, 0);
          return new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          );
        }, theme);
        const result = await responsive(page, root);
        assert.equal(
          result.scrollWidth,
          result.clientWidth,
          `${fixture} ${view} ${width}px horizontal overflow`,
        );
        assert.deepEqual(
          result.clipped,
          [],
          `${fixture} ${view} ${width}px clipped money`,
        );
        const row = { view, fixture, width, theme, ...result };
        await page.screenshot({
          path: join(directory, `${width}-${theme}.png`),
          fullPage: true,
          animations: "disabled",
        });
        if ([1440, 390].includes(width)) {
          const { violations, incomplete } = await new AxeBuilder({ page })
            .include(root)
            .withTags(tags)
            .analyze();
          row.violations = violations.map(({ id, nodes }) => ({
            id,
            targets: nodes.map(({ target, failureSummary }) => ({
              target,
              failureSummary,
            })),
          }));
          row.manual = incomplete.map(({ id }) => id);
          assert.deepEqual(
            row.violations,
            [],
            `${fixture} ${view} ${width}px ${theme}`,
          );
        }
        measurements.push(row);
      }
    }
  }
  await goPhaseView(page, "dashboard");
  return measurements;
}

export async function phaseViewSmoke(page) {
  for (const [view, { root }] of Object.entries(views)) {
    await goPhaseView(page, view);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 960 });
      await page.waitForFunction(
        () =>
          document.documentElement.scrollWidth ===
          document.documentElement.clientWidth,
      );
      const { clientWidth, scrollWidth, clipped } = await responsive(
        page,
        root,
      );
      assert.equal(scrollWidth, clientWidth, view);
      assert.deepEqual(clipped, []);
    }
  }
  await goPhaseView(page, "dashboard");
  await page.setViewportSize({ width: 390, height: 960 });
}

export async function exercisePhaseWorkflows({
  page,
  send,
  fixture,
  today,
  output,
}) {
  const { request } = page;
  const state = (name) => join(output, "screenshots", "states", name);
  const get = (path) => send(request, "GET", path);
  const interactiveScans = [];
  const scan = async (label, selector) => {
    const { violations, incomplete } = await new AxeBuilder({ page })
      .include(selector)
      .withTags(tags)
      .analyze();
    const row = {
      label,
      violations: violations.map(({ id, nodes }) => ({
        id,
        targets: nodes.map(({ target, failureSummary }) => ({
          target,
          failureSummary,
        })),
      })),
      manual: incomplete.map(({ id }) => id),
    };
    assert.deepEqual(row.violations, [], label);
    interactiveScans.push(row);
  };
  const project = (purchases = []) =>
    send(request, "POST", "/api/funds-setup/check", {
      forecastFromToday: true,
      date: today,
      days: 60,
      purchases,
    });
  const selectPay = async (label, skip) => {
    const action = skip ? "Skip" : "Restore";
    const button = page.locator("#view-funds").getByRole("button", {
      name: `${action} paycheque for ${label}`,
      exact: true,
    });
    const [response] = await Promise.all([
      page.waitForResponse(
        (response) =>
          response.url().includes("/api/funds-setup/payroll-occurrence") &&
          response.request().method() === "PUT",
      ),
      button.press("Enter"),
    ]);
    assert.ok(response.ok(), await response.text());
    await page
      .locator("#view-funds")
      .getByText(skip ? "Paycheque skipped" : "Paycheque restored", {
        exact: true,
      })
      .waitFor();
  };

  await goPhaseView(page, "funds");
  const duration = page.locator("#fcForecastDays");
  await duration.selectOption("custom");
  const forecastEnd = page.getByLabel("Forecast ends", { exact: true });
  await forecastEnd.fill(fixture.day(42));
  await forecastEnd.press("Tab");
  await page
    .getByRole("button", { name: "Forecast ends calendar", exact: true })
    .click();
  await page.locator(".pulse-financial-calendar").getByRole("grid").waitFor();
  await page.screenshot({ path: state("forecast-end-picker.png") });
  await page.keyboard.press("Escape");
  await duration.selectOption("60");
  await page
    .locator("#fcQuickResults[aria-busy=true]")
    .waitFor({ state: "hidden" });
  const base = await project();
  const futureDate = fixture.day(13);
  const followingDate = fixture.day(27);
  const format = (date) =>
    new Intl.DateTimeFormat("en-CA", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${date}T12:00:00Z`));
  const dateLabel = await page.evaluate(
    (date) =>
      new Intl.DateTimeFormat("en-CA", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(new Date(`${date}T12:00:00`)),
    futureDate,
  );
  const disclosure = page
    .locator("#view-funds summary")
    .filter({ hasText: "Individual paycheques" });
  await disclosure.press("Enter");
  await selectPay(dateLabel || format(futureDate), true);
  const skipped = await project();
  const expectedPay = 285000;
  assert.equal(cents(base.endBalance) - cents(skipped.endBalance), expectedPay);
  assert.equal(cents(base.startingBalance), cents(skipped.startingBalance));
  assert.equal(
    skipped.payrollOccurrences.find(({ date }) => date === futureDate)?.status,
    "skipped",
  );
  assert.equal(
    skipped.payrollOccurrences.find(({ date }) => date === followingDate)
      ?.status,
    "scheduled",
  );
  const ledger = base.timeline.map(({ date, balance }, index) => {
    const expected = cents(balance) - (date >= futureDate ? expectedPay : 0);
    const actual = cents(skipped.timeline[index].balance);
    assert.equal(actual, expected, `Payroll exception on ${date}`);
    return {
      date,
      baselineCents: cents(balance),
      expectedCents: expected,
      actualCents: actual,
    };
  });
  await page
    .locator("#view-funds")
    .screenshot({ path: state("forecast-skipped-paycheque.png") });
  await selectPay(dateLabel, false);
  const restored = await project();
  assert.deepEqual(restored.timeline, base.timeline);

  await page.locator("#fcOpenSetup").press("Enter");
  await page
    .getByRole("dialog")
    .screenshot({ path: state("forecast-setup.png") });
  await scan("Forecast setup", "[role=dialog]");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await goPhaseView(page, "bills");
  await page
    .getByRole("button", { name: "Add bill", exact: true })
    .press("Enter");
  await page.getByRole("dialog").screenshot({ path: state("bill-editor.png") });
  await scan("Bill editor", "[role=dialog]");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "Bill filters" }).press("Enter");
  await page.locator("#billsView").waitFor();
  await page.screenshot({ path: state("bills-navbar-filters.png") });
  await page.keyboard.press("Escape");

  const accountsBefore = await get("/api/accounts");
  const transactionsBefore = await get("/api/transactions");
  const foreign = await request.post(
    `/api/bills/hydro/pay?scopeOwner=${encodeURIComponent(fixture.avery)}`,
    {
      data: { amount: 40.25, date: today, dueDate: fixture.day(5) },
    },
  );
  assert.equal(foreign.status(), 404);
  const paymentSection = page.locator("#view-bills section").filter({
    has: page.getByRole("heading", { name: "Cash payments", exact: true }),
  });
  await paymentSection
    .locator("summary")
    .filter({ hasText: "Details for Harbour Hydro" })
    .first()
    .press("Enter");
  await paymentSection
    .getByRole("button", { name: "Mark paid" })
    .press("Enter");
  const dialog = page.getByRole("dialog", { name: "Record bill payment" });
  await dialog.getByLabel("Actual amount paid").fill("40.25");
  await dialog.screenshot({ path: state("record-variable-payment.png") });
  await scan("Bill payment", "[role=dialog]");
  const [payment] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes("/api/bills/hydro/pay") &&
        response.request().method() === "POST",
    ),
    dialog.getByRole("button", { name: "Confirm paid" }).click(),
  ]);
  assert.ok(payment.ok(), await payment.text());
  await dialog.waitFor({ state: "hidden" });
  const agenda = await get(`/api/bills-agenda?date=${today}&days=30`);
  const row = agenda.paid.find(({ billId }) => billId === "hydro");
  assert.equal(cents(row?.amount), 4025);
  assert.equal(row?.dueDate, fixture.day(5));
  assert.equal(row?.transactionId, undefined);
  assert.deepEqual(await get("/api/accounts"), accountsBefore);
  assert.deepEqual(await get("/api/transactions"), transactionsBefore);
  const duplicate = await request.post("/api/bills/hydro/pay", {
    data: { amount: 40.25, date: today, dueDate: fixture.day(5) },
  });
  assert.equal(duplicate.status(), 400);

  const remaining = await project();
  assert.equal(cents(remaining.startingBalance), cents(base.startingBalance));
  await page.getByRole("button", { name: "Bill filters" }).press("Enter");
  await page.locator("#billsView").selectOption("paid");
  await page.keyboard.press("Escape");
  await page.getByRole("heading", { name: "Recorded payments" }).waitFor();
  await page.screenshot({ path: state("recorded-bill-payment.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#activeProfile").press("Enter");
  await page
    .getByRole("menuitemradio", { name: "View Everyone", exact: true })
    .waitFor();
  await page.screenshot({ path: state("mobile-profile-menu.png") });
  await page.keyboard.press("Escape");
  await page.locator("#toggleSidebar").press("Enter");
  await page.locator("#mainNavigation a[data-view=bills]").waitFor();
  await page.screenshot({ path: state("mobile-navigation.png") });
  await page.keyboard.press("Escape");
  await page.waitForFunction(
    () => document.activeElement?.id === "toggleSidebar",
  );
  await scan("Mobile navbar", "body > header");
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.screenshot({ path: state("desktop-navigation.png") });

  await writeFile(
    join(output, "evidence", "phase23-workflows.json"),
    JSON.stringify(
      {
        interactiveScans,
        payroll: {
          skippedDate: futureDate,
          followingDate,
          expectedPayCents: expectedPay,
          endingChangeCents: cents(base.endBalance) - cents(skipped.endBalance),
          restoredTimelineIdentical: true,
          ledger,
        },
        bill: {
          dueDate: row.dueDate,
          amountCents: cents(row.amount),
          createdBankTransaction: false,
          changedBalances: false,
          sameOwnerDuplicateStatus: duplicate.status(),
          foreignOwnerStatus: foreign.status(),
        },
      },
      null,
      2,
    ),
  );
}
