import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, firefox, webkit } from "playwright";
import { seedConsolidated } from "./consolidated-fixtures.mjs";
import { chooseSelect } from "./dashboard-acceptance-fixtures.mjs";
import {
  createVerificationDirectory,
  removeVerificationDirectory,
  startVerificationServer,
  verificationServerURL,
} from "./verification-browser.mjs";

const [output, engine = "chromium", mode] = process.argv.slice(2);
const directory = createVerificationDirectory("dashboard-stability");
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
seedConsolidated(directory, today, { growth: true });
const server = startVerificationServer(directory, [
  "avery-demo",
  "morgan-demo",
]);
const results = [];
let browser;
try {
  await mkdir(output, { recursive: true });
  const baseURL = await verificationServerURL(server);
  browser = await { chromium, firefox, webkit }[engine].launch();
  const widths =
    mode === "quick"
      ? [390, 1440]
      : [390, 430, 768, 1024, 1280, 1366, 1440, 1920];
  for (const theme of ["light", "dark"]) {
    for (const width of widths) {
      const context = await browser.newContext({
        baseURL,
        viewport: { width, height: 900 },
        reducedMotion: "reduce",
      });
      await context.addInitScript((theme) => {
        localStorage.setItem("hf-theme", theme);
        window.shifts = [];
        window.startupHeaderHeights = [];
        const measureHeader = () => {
          const heights = window.startupHeaderHeights;
          if (!heights) return;
          const header = document.querySelector("body.signed-in > header");
          if (header) {
            const height = header.getBoundingClientRect().height;
            if (height !== heights.at(-1)) heights.push(height);
          }
          requestAnimationFrame(measureHeader);
        };
        requestAnimationFrame(measureHeader);
        if (PerformanceObserver.supportedEntryTypes.includes("layout-shift")) {
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries())
              if (!entry.hadRecentInput) window.shifts.push(entry.value);
          }).observe({ type: "layout-shift", buffered: true });
        }
      }, theme);
      assert.ok(
        (
          await context.request.post("/api/profiles/select", {
            data: { userId: "avery-demo" },
          })
        ).ok(),
      );
      const page = await context.newPage();
      page.setDefaultTimeout(6500);
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      let failNext = false;
      await page.route("**/api/dashboard?*", async (route) => {
        if (failNext) {
          failNext = false;
          return route.fulfill({
            status: 503,
            json: { error: "Synthetic reporting error" },
          });
        }
        await new Promise((resolve) => setTimeout(resolve, 180));
        await route.continue();
      });
      await page.goto("/dashboard");
      await page.locator('[data-widget="networth"]').waitFor();
      const loading = await page
        .locator("[data-widget]:visible")
        .evaluateAll((nodes) =>
          nodes.map((node) => {
            const { x, y, width, height } = node.getBoundingClientRect();
            return {
              id: node.dataset.widget,
              x,
              y: y + scrollY,
              width,
              height,
            };
          }),
        );
      const worth = page.locator('[data-widget="networth"]');
      await worth.locator(".pulse-chart svg").first().waitFor();
      await page.evaluate(async () => {
        await document.fonts.ready;
      });
      const bounds = async () =>
        page.locator("[data-widget]:visible").evaluateAll((nodes) =>
          nodes.map((node) => {
            const { x, y, width, height } = node.getBoundingClientRect();
            return {
              id: node.dataset.widget,
              x,
              y: y + scrollY,
              width,
              height,
              overflow: node.scrollWidth - node.clientWidth,
            };
          }),
        );
      const before = await bounds();
      const headerHeights = await page.evaluate(() => {
        const heights = window.startupHeaderHeights;
        window.startupHeaderHeights = null;
        return heights;
      });
      assert.ok(headerHeights.length, "Expected the signed-in header to paint");
      assert.ok(
        Math.max(...headerHeights) - Math.min(...headerHeights) <= 1,
        `Loading header at ${width} px (${theme}): ${headerHeights.join(", ")}`,
      );
      const record = {
        width,
        theme,
        loading,
        before,
        headerHeights,
        steps: [],
      };
      results.push(record);
      const check = async (label) => {
        await page.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            ),
        );
        const after = await bounds();
        record.steps.push({ label, after });
        await writeFile(
          join(output, "geometry.json"),
          JSON.stringify(results, null, 2),
        );
        assert.deepEqual(
          after.map((card) => card.id),
          before.map((card) => card.id),
        );
        for (const [index, card] of before.entries()) {
          for (const dimension of ["x", "y", "width", "height"]) {
            assert.ok(
              Math.abs(card[dimension] - after[index][dimension]) <= 1,
              [
                width,
                theme,
                label,
                card.id,
                dimension,
                card[dimension],
                after[index][dimension],
              ].join(" "),
            );
          }
          assert.ok(
            after[index].overflow <= 1,
            `${card.id} overflow ${after[index].overflow}`,
          );
        }
      };
      const select = async (name, value) => {
        const trigger = page.getByRole("combobox", { name, exact: true });
        const response =
          value === "1m"
            ? null
            : page.waitForResponse(
                (r) => r.url().includes("/api/dashboard?") && r.ok(),
              );
        await chooseSelect(page, trigger, value);
        await response;
        await page.waitForFunction(
          ([label, value]) =>
            document.querySelector(`[aria-label="${label}"]`)?.dataset
              .selectedValue === value,
          [name, value],
        );
        await page.waitForTimeout(150);
        await check(`${name} ${value}`);
      };
      await check("initial");
      const overview = page.locator('[data-widget="overview"]');
      await overview
        .getByText("Income less spending", { exact: true })
        .waitFor();
      await overview
        .getByText("Including transfers", { exact: true })
        .waitFor();
      assert.equal(
        await overview.getByText("Net worth savings", { exact: true }).count(),
        0,
      );
      const growth = worth.locator("[data-worth-growth]");
      await growth.getByText("Net savings", { exact: true }).waitFor();
      assert.equal(await growth.getByRole("img").count(), 0);
      assert.equal(await growth.locator("dl").count(), 2);
      assert.equal(await growth.locator("dd").count(), 9);
      await growth.getByText("Currency movement").waitFor();
      const change = growth.getByRole("link", { name: /Other movements/ });
      await change.waitFor();
      assert.match(
        await change.getAttribute("href"),
        /accounts.*evidence=movements/,
      );
      assert.match(
        await growth.textContent(),
        /Compared with.*Income.*Spending.*Savings/,
      );
      assert.match(await growth.textContent(), /Partial return/);
      const notice = growth.getByText(/Unexplained .*Check Accounts/);
      assert.equal(
        await notice.evaluate((node) => {
          const color = getComputedStyle(node).color;
          const reference = document.createElement("span");
          reference.style.color = "var(--finance-warning)";
          node.append(reference);
          const expected = getComputedStyle(reference).color;
          reference.remove();
          return color === expected;
        }),
        true,
      );
      for (const [index, card] of loading.entries()) {
        for (const dim of ["x", "y", "width", "height"])
          assert.ok(
            Math.abs(card[dim] - before[index][dim]) <= 1,
            `Loading ${card.id} ${dim}`,
          );
      }
      if ([390, 1440].includes(width))
        await worth.screenshot({
          path: join(output, `${theme}-${width}-worth.png`),
        });
      await worth.locator(".pulse-chart").first().hover();
      await check("hover");
      await select("Net worth history", "3m");
      await select("Net worth history", "1m");
      await select("Net worth account", "account:review-portfolio");
      assert.match(await growth.textContent(), /\+\$80\.00/);
      assert.match(await growth.textContent(), /\+\$25\.00/);
      assert.match(await growth.textContent(), /\+\$50\.00/);
      assert.match(await growth.textContent(), /\+\$5\.00/);
      await select("Group income and spending by", "daily");
      await page.locator("#dashboardFundsDays").selectOption("90");
      await page.waitForTimeout(250);
      await check("forecast length");
      const chart = page.getByRole("slider", { name: /Forecast date/ });
      await chart.press("ArrowRight");
      await check("forecast date");
      await page.locator("#quickAmount").fill("125.25");
      await page
        .getByRole("button", { name: "+ Add purchase", exact: true })
        .click();
      await page.waitForTimeout(300);
      await check("purchase");
      const attention = page.locator('[data-widget="attention"]');
      await attention.getByText(/Balance reminders/).click();
      await attention
        .getByRole("button", { name: /Snooze 7 days/ })
        .first()
        .click();
      await attention.getByText(/snoozed for 7 days/).waitFor();
      await check("snooze");
      await attention.getByText(/Snoozed balances/).click();
      await attention
        .getByRole("button", { name: /Restore ·/ })
        .first()
        .click();
      await attention.getByText("Item restored").waitFor();
      await check("restore");
      await page.getByRole("button", { name: /Reporting period/ }).click();
      await check("reporting menu");
      await page
        .getByLabel("Period", { exact: true })
        .selectOption("last-month");
      await page.waitForTimeout(350);
      await check("previous month");
      failNext = true;
      await chooseSelect(
        page,
        worth.getByRole("combobox", { name: "Net worth history" }),
        "6m",
      );
      await page.getByText("Retry figures").waitFor();
      await check("rejected report");
      await page.getByText("Retry figures").click();
      await page.getByText("Retry figures").waitFor({ state: "hidden" });
      await check("recovered report");
      const profile = page.locator("#activeProfile");
      if (await profile.isVisible()) await profile.click();
      await page.locator('[aria-label="View Morgan Demo"]:visible').click();
      await page.waitForFunction(
        () =>
          document.querySelector("#scopeStatus")?.dataset.owner ===
          "Morgan Demo",
      );
      await page.waitForTimeout(400);
      await check("owner switch");
      await page.evaluate(() => {
        document.documentElement.dataset.theme =
          document.documentElement.dataset.theme === "light" ? "dark" : "light";
      });
      await check("theme");
      record.shifts = await page.evaluate(() => window.shifts);
      assert.deepEqual(errors, []);
      await context.close();
      console.log(engine, theme, width);
    }
  }
  await writeFile(
    join(output, "geometry.json"),
    JSON.stringify(results, null, 2),
  );
} finally {
  await browser?.close();
  server.kill();
  removeVerificationDirectory(directory);
}
