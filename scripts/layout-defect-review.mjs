import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, firefox, webkit } from "playwright";
import storage from "../backend/src/database/storage.js";
import { seedAcceptance } from "./dashboard-acceptance-fixtures.mjs";
import {
  createVerificationDirectory,
  removeVerificationDirectory,
  startVerificationServer,
  verificationServerURL,
} from "./verification-browser.mjs";

const [output, mode = "candidate", engine = "chromium"] = process.argv.slice(2);
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
const widths =
  engine === "chromium" ? [1920, 1440, 1280, 1024, 768, 430, 390] : [1440, 390];
const cents = (amount) => Math.round(amount * 100);
const browser = await { chromium, firefox, webkit }[engine].launch(
  engine === "chromium" ? { channel: "chrome" } : {},
);
const results = [];
try {
  for (const stress of [false, true]) {
    const fixture = stress ? "stress" : "everyday";
    const directory = createVerificationDirectory("product-review");
    const folder = join(output, fixture);
    await mkdir(folder, { recursive: true });
    let server;
    try {
      const { avery, morgan, day } = seedAcceptance(directory, today, stress);
      const store = new storage.Store(directory);
      try {
        const db = store.load();
        const setup = db.fundsSetups.find(
          (row) => row.userId === "avery-demo" && !row.scope,
        );
        const short = ["Incoming savings transfer", "Insurance payment"];
        const long = [
          "Northern Shore Household Reconciliation and Monthly Contribution Account",
          "Regional Cooperative Equipment and Property Maintenance Insurance Payment",
        ];
        setup.extra = [
          ...[125.45, -83.21].map((amount, index) => ({
            id: `ordinary-${index}`,
            label: (stress ? long : short)[index],
            date: day(2),
            amount,
            frequency: "once",
          })),
          ...Array.from({ length: 9 }, (_, index) => ({
            id: `dense-${index}`,
            label: `${stress ? long[index % 2] : "Synthetic movement"} ${index + 1}`,
            date: day(3),
            amount: index === 0 ? 280 : -49.15 - index,
            frequency: "once",
          })),
        ];
        db.budgets.push(
          ...[avery, morgan].flatMap((owner, index) =>
            ["Paychecks", "Interest", "Cashback", "Other Income"].map(
              (category, row) => ({
                id: `income-${index}-${row}`,
                category,
                person: owner,
                monthlyLimit: row ? 30 + row : 3000,
                budgetType: "income",
                group: "Flexible",
                startMonth: today.slice(0, 7),
              }),
            ),
          ),
        );
        store.save(db);
      } finally {
        store.close();
      }
      server = startVerificationServer(directory, [
        "avery-demo",
        "morgan-demo",
      ]);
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
      const response = page.waitForResponse(
        (r) => r.url().includes("/api/funds-setup/check") && r.ok(),
      );
      await page.goto("/funds-check");
      const projection = await (await response).json();
      const chart = page.getByRole("slider", { name: /Forecast date/ });
      const tip = page.locator(".cash-outlook-tooltip");
      await chart.waitFor();
      for (const theme of ["light", "dark"]) {
        await page.evaluate((theme) => {
          document.documentElement.dataset.theme = theme;
          localStorage.setItem("hf-theme", theme);
        }, theme);
        for (const width of widths) {
          await page.setViewportSize({
            width,
            height: width < 500 ? 844 : 950,
          });
          for (const offset of [2, 3]) {
            const source = projection.timeline.find(
              (row) => row.date === day(offset),
            );
            assert.equal(
              cents(source.netChange),
              source.events.reduce(
                (sum, event) => sum + cents(event.amount),
                0,
              ),
            );
            assert.equal(
              cents(source.openingBalance) + cents(source.netChange),
              cents(source.balance),
            );
            await chart.scrollIntoViewIfNeeded();
            await chart.press("Home");
            for (let index = 0; index < offset; index++)
              await chart.press("ArrowRight");
            await tip.waitFor();
            const geometry = await tip.evaluate((node) => {
              const rect = node.getBoundingClientRect();
              const host =
                node.closest(".cash-outlook-chart") ||
                document.querySelector(".cash-outlook-chart");
              const chart = host.getBoundingClientRect();
              const bounds = {
                left: rect.left,
                right: rect.right,
                top: rect.top,
                bottom: rect.bottom,
              };
              const money = [...node.querySelectorAll("[data-tip-amount]")].map(
                (value) => {
                  const text = document.createRange();
                  text.selectNodeContents(value);
                  const r = text.getBoundingClientRect();
                  const label =
                    value.previousElementSibling.getBoundingClientRect();
                  return {
                    value: value.textContent,
                    width: r.width,
                    clipped: r.left < rect.left - 1 || r.right > rect.right + 1,
                    overlap: r.left < label.right - 1,
                    lines: text.getClientRects().length,
                  };
                },
              );
              return {
                bounds,
                chart: {
                  left: chart.left,
                  right: chart.right,
                  top: chart.top,
                  bottom: chart.bottom,
                },
                horizontalOverflow: node.scrollWidth - node.clientWidth,
                verticalOverflow: node.scrollHeight - node.clientHeight,
                viewport: innerWidth,
                money,
                text: node.textContent,
              };
            });
            results.push({
              fixture,
              theme,
              width,
              offset,
              source: {
                date: source.date,
                opening: source.openingBalance,
                incoming: source.incoming,
                outgoing: source.outgoing,
                closing: source.balance,
                events: source.events.length,
              },
              tooltip: geometry,
            });
            if ([390, 1440].includes(width))
              await page.screenshot({
                path: join(folder, `tooltip-${offset}-${theme}-${width}.png`),
              });
            if (mode === "candidate") {
              assert.ok(
                geometry.horizontalOverflow <= 1 &&
                  geometry.verticalOverflow <= 1,
                JSON.stringify(geometry),
              );
              assert.ok(
                geometry.bounds.left >= geometry.chart.left - 1 &&
                  geometry.bounds.right <= geometry.chart.right + 1 &&
                  geometry.bounds.top >= geometry.chart.top - 1 &&
                  geometry.bounds.bottom <= geometry.chart.bottom + 1,
                JSON.stringify(geometry),
              );
              assert.ok(
                geometry.money.length >= 5 &&
                  geometry.money.every(
                    (row) => !row.clipped && !row.overlap && row.lines === 1,
                  ),
                JSON.stringify(geometry),
              );
              assert.ok(
                geometry.text.includes("Opening balance") &&
                  geometry.text.includes("Closing balance"),
              );
              if (offset === 3)
                assert.ok(geometry.text.includes("View day details"));
            }
            await chart.press("Escape");
          }
        }
      }
      if (mode === "candidate") {
        await page.setViewportSize({ width: 390, height: 844 });
        await chart.press("Home");
        for (let index = 0; index < 3; index++) await chart.press("ArrowRight");
        await tip
          .getByRole("button", { name: "View day details", exact: true })
          .click();
        const daily = page.getByRole("region", {
          name: "Daily balances",
          exact: true,
        });
        await daily.waitFor();
        assert.equal(
          await daily
            .getByRole("combobox", { name: "Forecast date" })
            .getAttribute("data-selected-value"),
          day(3),
        );
        const denseDay = projection.timeline.find((row) => row.date === day(3));
        const hasIntradayLow =
          denseDay.intradayLow <
          Math.min(denseDay.openingBalance, denseDay.balance);
        assert.equal(
          await daily.locator("dl > div").count(),
          denseDay.events.length + 5 + Number(hasIntradayLow),
        );
        await chart.press("Home");
        await chart.press("ArrowRight");
        await chart.press("ArrowRight");
        await chart.press("Enter");
        assert.equal(
          await daily
            .getByRole("combobox", { name: "Forecast date" })
            .getAttribute("data-selected-value"),
          day(2),
        );
        await page.screenshot({
          path: join(folder, "dense-day-details.png"),
          fullPage: true,
        });
        await page.locator("#fcQuickAmount").fill("125.50");
        await page.locator("#fcQuickPurchaseDate").fill(day(3));
        const simulatedResponse = page.waitForResponse(
          (response) =>
            response.ok() &&
            response.url().includes("/api/funds-setup/check") &&
            response.request().postDataJSON()?.purchases?.length === 1,
        );
        await page
          .getByRole("button", { name: "+ Add purchase", exact: true })
          .click();
        const simulated = await (await simulatedResponse).json();
        assert.equal(simulated.purchaseImpacts.length, 1);
        for (const width of [390, 1440]) {
          await page.setViewportSize({
            width,
            height: width === 390 ? 844 : 950,
          });
          await chart.scrollIntoViewIfNeeded();
          await chart.press("Home");
          for (let index = 0; index < 3; index++)
            await chart.press("ArrowRight");
          await tip
            .getByText("Simulated closing balance", { exact: true })
            .waitFor();
          await page.evaluate(
            () =>
              new Promise((resolve) =>
                requestAnimationFrame(() => requestAnimationFrame(resolve)),
              ),
          );
          const compareBounds = await tip.evaluate((node) => {
            const r = node.getBoundingClientRect();
            const c = node
              .closest(".cash-outlook-chart")
              .getBoundingClientRect();
            return {
              within:
                r.left >= c.left - 1 &&
                r.right <= c.right + 1 &&
                r.top >= c.top - 1 &&
                r.bottom <= c.bottom + 1,
              horizontal: node.scrollWidth - node.clientWidth,
              vertical: node.scrollHeight - node.clientHeight,
              bounds: {
                left: r.left,
                right: r.right,
                top: r.top,
                bottom: r.bottom,
              },
              chart: {
                left: c.left,
                right: c.right,
                top: c.top,
                bottom: c.bottom,
              },
            };
          });
          await page.screenshot({
            path: join(folder, `tooltip-comparison-${width}.png`),
          });
          assert.ok(
            compareBounds.within &&
              compareBounds.horizontal <= 1 &&
              compareBounds.vertical <= 1,
            JSON.stringify(compareBounds),
          );
          assert.ok(
            (await tip.textContent()).includes("Baseline closing balance"),
          );
          results.push({ fixture, width, comparison: compareBounds });
          await page.screenshot({
            path: join(folder, `tooltip-comparison-${width}.png`),
          });
          await chart.press("Escape");
        }
      }
      await page.goto("/budget");
      await page.locator("#budgetWorkspaceTable > *").first().waitFor();
      const income = page
        .locator("#budgetWorkspaceTable > div > details")
        .first();
      await income.locator("summary").first().waitFor();
      await income.evaluate((root) => {
        for (const detail of root.querySelectorAll("details"))
          detail.open = true;
        root.open = true;
      });
      for (const theme of ["light", "dark"]) {
        await page.evaluate((theme) => {
          document.documentElement.dataset.theme = theme;
          localStorage.setItem("hf-theme", theme);
        }, theme);
        for (const width of widths) {
          await page.setViewportSize({
            width,
            height: width < 500 ? 844 : 950,
          });
          for (const position of ["top", "scrolled"]) {
            await page.evaluate(
              (position) => window.scrollTo(0, position === "top" ? 0 : 160),
              position,
            );
            await page.evaluate(
              () =>
                new Promise((resolve) =>
                  requestAnimationFrame(() => requestAnimationFrame(resolve)),
                ),
            );
            const geometry = await page.evaluate(() => {
              const summary = document
                .querySelector("#budgetWorkspaceSummary")
                .getBoundingClientRect();
              const table = document
                .querySelector("#budgetWorkspaceTable")
                .getBoundingClientRect();
              const nodes = [
                ...document.querySelectorAll(
                  "#budgetWorkspaceTable summary,[data-budget-category],#budgetWorkspaceTable progress",
                ),
              ].filter((node) => node.getClientRects().length);
              const overlap = nodes
                .filter((node) => {
                  const r = node.getBoundingClientRect();
                  return (
                    Math.min(r.bottom, summary.bottom) -
                      Math.max(r.top, summary.top) >
                      1 &&
                    Math.min(r.right, summary.right) -
                      Math.max(r.left, summary.left) >
                      1
                  );
                })
                .map((node) => node.textContent.trim().slice(0, 70));
              const rowIssues = [
                ...document.querySelectorAll("[data-budget-category]"),
              ]
                .filter((row) => row.getClientRects().length)
                .flatMap((row) => {
                  const bounds = row.getBoundingClientRect();
                  return [...row.children]
                    .filter((child) => {
                      const r = child.getBoundingClientRect();
                      return (
                        r.left < bounds.left - 1 || r.right > bounds.right + 1
                      );
                    })
                    .map((child) => ({
                      category: row.dataset.budgetCategory,
                      text: child.textContent.trim().slice(0, 70),
                    }));
                });
              return {
                rowIssues,
                summaryBottom: summary.bottom,
                tableTop: table.top,
                overlap,
                summaryPosition: getComputedStyle(
                  document.querySelector("#budgetWorkspaceSummary"),
                ).position,
                scrollY,
                documentOverflow:
                  document.documentElement.scrollWidth - innerWidth,
              };
            });
            results.push({ fixture, theme, width, position, budget: geometry });
            if ([1440, 390].includes(width))
              await page.screenshot({
                path: join(folder, `budget-${position}-${theme}-${width}.png`),
              });
            if (mode === "candidate")
              assert.ok(
                !geometry.overlap.length &&
                  !geometry.rowIssues.length &&
                  geometry.summaryBottom <= geometry.tableTop + 1 &&
                  geometry.documentOverflow <= 1,
                JSON.stringify(geometry),
              );
          }
        }
      }
      if (mode === "candidate") {
        await page.setViewportSize({ width: 768, height: 500 });
        await page.evaluate(() => window.scrollTo(0, 0));
        await income.locator("summary").first().click();
        assert.equal(await income.evaluate((root) => root.open), false);
        const collapsed = await page.evaluate(() => ({
          summaryBottom: document
            .querySelector("#budgetWorkspaceSummary")
            .getBoundingClientRect().bottom,
          tableTop: document
            .querySelector("#budgetWorkspaceTable")
            .getBoundingClientRect().top,
          overflow: document.documentElement.scrollWidth - innerWidth,
        }));
        assert.ok(
          collapsed.summaryBottom <= collapsed.tableTop + 1 &&
            collapsed.overflow <= 1,
        );
        await page.screenshot({
          path: join(folder, "budget-collapsed-200-percent-equivalent.png"),
        });
        await income.locator("summary").first().click();
        await page.setViewportSize({ width: 1440, height: 950 });
        const direct = page.getByRole("button", {
          name: `View ${avery}`,
          exact: true,
        });
        if (!(await direct.isVisible())) {
          await page.locator("#activeProfile").click();
          await page
            .getByRole("menuitemradio", { name: `View ${avery}`, exact: true })
            .click();
        } else await direct.click();
        await page.locator("#scopeFeedback").waitFor({ state: "hidden" });
        await page
          .locator("#budgetWorkspaceTable [data-budget-category]")
          .first()
          .waitFor();
        assert.ok(
          (await page
            .locator("#budgetWorkspaceTable [data-category-presentation=plain]")
            .count()) > 0,
        );
        await page.screenshot({
          path: join(folder, "budget-personal-plain-categories.png"),
          fullPage: true,
        });
      }
      assert.deepEqual(errors, []);
      await context.close();
    } finally {
      if (server?.exitCode === null) {
        server.kill();
        await once(server, "exit");
      }
      removeVerificationDirectory(directory);
    }
  }
  await writeFile(
    join(output, "results.json"),
    JSON.stringify({ today, engine, mode, results }, null, 2),
  );
  console.log(
    `Verified ${results.length} layout observations for ${mode} ${engine}`,
  );
} finally {
  await browser.close();
}
