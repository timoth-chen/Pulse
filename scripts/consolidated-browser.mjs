import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { chromium, firefox, webkit } from "playwright";
import { seedConsolidated } from "./consolidated-fixtures.mjs";
import { chooseSelect } from "./dashboard-acceptance-fixtures.mjs";
import { createVerificationDirectory, removeVerificationDirectory, startVerificationServer, verificationServerURL } from "./verification-browser.mjs";

const [output, engine = "chromium", mode] = process.argv.slice(2);
const directory = createVerificationDirectory("consolidated-ui");
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(new Date());
seedConsolidated(directory, today);
const server = startVerificationServer(directory, ["avery-demo", "morgan-demo"]);
const results = [];
const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const groups = [
  ["aria-valid-attr", "aria-valid-attr-value", "aria-required-attr", "aria-allowed-attr", "aria-roles"],
  ["button-name", "link-name", "label", "select-name", "aria-input-field-name", "aria-dialog-name", "aria-toggle-field-name"],
  ["focus-order-semantics", "nested-interactive", "tabindex", "aria-hidden-focus", "scrollable-region-focusable"],
  ["color-contrast", "image-alt", "svg-img-alt"],
];
let browser;
try {
  await mkdir(output, { recursive: true });
  const baseURL = await verificationServerURL(server);
  browser = await { chromium, firefox, webkit }[engine].launch(engine === "firefox" ? {
    firefoxUserPrefs: { "gfx.webrender.software": true, "layers.acceleration.disabled": true },
  } : {});
  const widths = mode === "quick" ? [390] : engine === "chromium" ? [390, 430, 768, 1024, 1280, 1366, 1440, 1920] : [390, 1440];
  for (const theme of mode === "quick" ? ["light"] : ["light", "dark"]) {
    for (const width of widths) {
      const context = await browser.newContext({ baseURL, viewport: { width, height: width < 500 ? 844 : 950 }, reducedMotion: "reduce" });
      await context.addInitScript(value => localStorage.setItem("hf-theme", value), theme);
      assert.ok((await context.request.post("/api/profiles/select", { data: { userId: "avery-demo" } })).ok());
      const page = await context.newPage();
      page.setDefaultTimeout(6500);
      const error = [];
      page.on("pageerror", err => error.push(err.message));
      const button = name => page.getByRole("button", { name, exact: true });
      const dialog = name => page.getByRole("dialog", { name });
      const scan = async (name, locator) => {
        await locator.waitFor();
        await locator.scrollIntoViewIfNeeded();
        const bounds = await locator.boundingBox();
        assert.ok(bounds.x >= -1 && bounds.x + bounds.width <= width + 1, name + " outside viewport");
        assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
        const overflow = await locator.evaluate(el => el.scrollWidth - el.clientWidth);
        assert.ok(overflow <= 1, name + " horizontal overflow " + overflow);
        const result = { engine, width, theme, name, overflow, groups: [] };
        if (width === 390 || width === 1440) {
          await locator.screenshot({ path: join(output, [theme, width, name].join("-") + ".png"), animations: "disabled" });
          if (engine !== "firefox" && !(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ path: axePath });
          if (engine === "firefox") {

            result.accessibility = await locator.evaluate(node => {
              const canvas = document.createElement("canvas");
              canvas.width = canvas.height = 1;
              const context = canvas.getContext("2d", { willReadFrequently: true });
              const rgba = color => {
                if (color === "none") return [];
                context.clearRect(0, 0, 1, 1);
                context.fillStyle = color;
                context.fillRect(0, 0, 1, 1);
                const [r, g, b, alpha] = context.getImageData(0, 0, 1, 1).data;
                return alpha === 255 ? [r, g, b] : [r, g, b, alpha / 255];
              };
              const y = color => color.slice(0, 3).map(component => component / 255)
                .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
                .reduce((total, value, index) => total + value * [0.2126, 0.7152, 0.0722][index], 0);
              const ratio = (a, b) => (Math.max(y(a), y(b)) + 0.05) / (Math.min(y(a), y(b)) + 0.05);
              const text = [], indicators = [], blended = [], unresolved = [];
              for (const element of node.querySelectorAll("*")) {
                const style = getComputedStyle(element);
                if (!element.getClientRects().length || style.visibility !== "visible" ||
                    element.closest('[aria-disabled="true"],:disabled,[hidden],.sr-only')) continue;
                if (style.clip !== "auto" || style.clipPath !== "none" || element.getBoundingClientRect().width <= 1 || element.getBoundingClientRect().height <= 1) continue;
                const hasText = [...element.childNodes].some(child => child.nodeType === 3 && child.textContent.trim());
                const graphic = element.matches("svg path, svg rect, svg line, svg polyline");
                if (!hasText && !graphic || element.closest("[data-slot=category-emoji]")) continue;
                let background, opaque = true;
                const layers = [];
                for (let current = element; current; current = current.parentElement) {
                  const computed = getComputedStyle(current);
                  const bg = rgba(computed.backgroundColor);
                  if (computed.backgroundImage !== "none" || Number(computed.opacity) < 1 || computed.filter !== "none") { opaque = false; break; }
                  if (bg[3] > 0 && bg[3] < 1) layers.unshift(bg);
                  if (bg.length === 3 || bg[3] === 1) { background = bg; break; }
                }
                if (!opaque || !background) {
                  unresolved.push(element.tagName);
                  continue;
                }
                const composite = (surface, color) => surface.map((value, index) => value * (1 - color[3]) + color[index] * color[3]);
                background = layers.reduce(composite, background);
                const fg = rgba(graphic ? style.stroke !== "none" ? style.stroke : style.fill : style.color);
                if (fg.length === 4 && !fg[3]) continue;
                const foreground = fg.length === 4 ? composite(background, fg) : fg;
                if (layers.length || fg.length === 4) {
                  blended.push({ tag: element.tagName, graphic, contrast: Math.round(ratio(foreground, background) * 100) / 100 });
                  continue;
                }
                const contrast = Math.round(ratio(fg, background) * 100) / 100;
                if (graphic) indicators.push(contrast);
                else text.push({ tag: element.tagName, className: String(element.className).slice(0, 80), contrast, required: parseFloat(style.fontSize) >= 24 ||
                  parseFloat(style.fontSize) >= 18.66 && Number(style.fontWeight) >= 700 ? 3 : 4.5 });
              }
              return { blended, unresolved, samples: text.length, minimum: text.length ? Math.min(...text.map(row => row.contrast)) : null,
                low: text.filter(row => row.contrast < row.required),
                graphics: indicators.length, minimumGraphic: indicators.length ? Math.min(...indicators) : null };
            });
            const markup = await locator.evaluate(node => {
              const clone = node.cloneNode(true);
              clone.querySelectorAll("svg,canvas,script,style").forEach(el => el.remove());
              return clone.outerHTML;
            });
            await writeFile(join(output, [theme, width, name].join("-") + ".html"), markup);
            result.controls = await locator.evaluate(node => node.querySelectorAll("button").length);
            const snapshot = await locator.ariaSnapshot();
            result.roles = snapshot.split("\n").filter(row => /button|combobox|switch|textbox|status|alert/.test(row)).length;
          }
          const scanned = engine === "firefox" ? [] : groups;
          for (const rules of scanned) {
            const report = await locator.evaluate(async (node, rules) => {
              const data = await window.axe.run(node, { iframes: false, runOnly: { type: "rule", values: rules } });
              return {
                failures: data.violations.map(item => [item.id, item.nodes.map(node => node.target)]),
                incomplete: data.incomplete.map(item => [item.id, item.nodes.length]),
                passed: data.passes.map(item => item.id),
              };
            }, rules);
            result.groups.push(report);
            if (report.failures.length) console.log(name, JSON.stringify(report.failures).slice(0, 500));
          }
        }
        results.push(result);
        await writeFile(join(output, "checks.json"), JSON.stringify(results, null, 2));
      };
      console.log(engine, theme, width);
      await page.goto("/dashboard");
      const trend = page.locator('[data-widget="trend"]:visible');
      await trend.locator(".pulse-chart svg").waitFor();
      const headline = trend.locator("dl").first();
      const initial = await headline.innerText();
      await scan("trend", trend);
      await trend.locator(".pulse-chart").hover();
      assert.equal(await headline.innerText(), initial);
      const grouping = trend.getByRole("combobox", { name: "Group income and spending by" });
      await chooseSelect(page, grouping, "daily");
      assert.equal(await headline.innerText(), initial);
      await chooseSelect(page, grouping, "auto");
      await page.getByText("Money in, out and expense credits", { exact: true }).click();
      await trend.getByText("Insurance reimbursements", { exact: true }).waitFor();
      await scan("cash-breakdown", trend);
      const growth = page.locator("[data-worth-growth] > details > summary");
      const measure = () => page.locator('[data-widget="networth"]:visible').evaluate(node => node.getBoundingClientRect().height);
      const before = await measure();
      const dashboard = page.locator(".pulse-widget-grid");
      const overview = dashboard.locator(':scope > [data-widget="overview"]');
      const overviewWidth = () => overview.evaluate(node => node.clientWidth);
      const collapsedWidth = await overviewWidth();
      if ([390, 1366, 1440].includes(width)) {
        await dashboard.screenshot({path: join(output, [theme, width, "dashboard-collapsed"].join("-") + ".png")});
      }
      await growth.focus();
      await page.keyboard.press("Enter");
      const detail = page.locator("[data-worth-growth] > details[open]");
      const order = await page.locator("[data-widget]:visible").evaluateAll(nodes => nodes.map(node=>node.dataset.widget));
      assert.ok(order.indexOf("attention") > order.indexOf("budgets"));
      assert.equal(await page.getByRole("dialog", { name: "Growth breakdown" }).count(), 0);
      const panelWidth = await page.locator('[data-widget="networth"]').evaluate(el=>el.clientWidth);
      assert.equal(panelWidth, await page.locator(".pulse-widget-grid").evaluate(el=>el.clientWidth));
      assert.equal(await overviewWidth(), panelWidth);
      await detail.getByText("Savings details", { exact: true }).click();
      await detail.getByText("What changed net worth", { exact: true }).click();
      await detail.getByText("Reconcile by account", { exact: true }).click();
      await scan("growth", detail);
      if ([390, 1366, 1440].includes(width)) {
        await dashboard.screenshot({path: join(output, [theme, width, "dashboard-expanded"].join("-") + ".png")});
      }
      assert.ok(await measure() > before);
      await growth.focus();
      await page.keyboard.press("Enter");
      await detail.waitFor({ state: "hidden" });
      assert.equal(await measure(), before);
      assert.equal(await overviewWidth(), collapsedWidth);
      assert.ok(await growth.evaluate(node => document.activeElement === node));
      await page.goto("/recurring");
      const transfers = page.locator("section").filter({ has: page.getByRole("heading", { name: "Expected e-transfers" }) }).last();
      await scan("transfers", transfers);
      const match = page.getByRole("combobox", { name: "Match payment for Demo household transfer" });
      await match.click();
      await page.getByLabel("Search recent payments").fill("Demo settlement");
      await page.getByRole("option", { name: /Demo settlement/ }).waitFor();
      await page.keyboard.press("Escape");
      await button("Edit Demo household transfer").click();
      await scan("transfer-editor", page.getByRole("dialog").last());
      await page.keyboard.press("Escape");
      await page.goto("/transactions");
      await button("Open Demo settlement").click();
      const sheet = page.locator("#transactionDialog");
      await scan("transaction", sheet);
      await button("Split").click();
      await button("Add part").click();
      await page.getByRole("textbox", { name: "Amount for part 1", exact: true }).fill("12.50");
      await button("Details and settlement").first().click();
      await scan("allocation", sheet);
      await page.goto("/transactions");
      await button("Open Demo Health Plan").click();
      await scan("credit", sheet);
      await button("Create rule from transaction").click();
      const rule = dialog("New rule");
      await scan("rule", rule);
      await rule.getByRole("switch", { name: "Rename merchant" }).click();

      const merchant = rule.locator('[aria-label="Choose merchant"]');
      await merchant.click();
      const search = page.getByLabel("Search merchants");
      await search.fill("demo store");
      await page.getByRole("option", { name: "Demo Store", exact: true }).waitFor();
      assert.equal(await page.getByRole("option", { name: /Create merchant/ }).count(), 0);
      await search.fill("Demo Store");
      await search.press("ArrowDown");
      await search.press("Enter");
      await merchant.getByText("Demo Store", { exact: true }).waitFor();
      await merchant.click();
      await search.fill("Unconfirmed Merchant");
      await search.press("Escape");
      await search.waitFor({ state: "hidden" });
      await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Choose merchant", null, { timeout: 2000 });
      await merchant.getByText("Demo Store", { exact: true }).waitFor();
      await merchant.click();
      await search.fill("Synthetic New Merchant");
      await page.getByRole("option", { name: /Create merchant/ }).click();
      await scan("merchant", rule);
      assert.deepEqual(error, []);
      await context.close();
    }
  }
  assert.deepEqual(results.flatMap(item => item.groups.flatMap(group => group.failures)), []);
  console.log("Verified", results.length, "interactive surfaces");
} finally {
  await browser?.close();
  if (server.exitCode === null && server.signalCode === null) {
    const exited = once(server, "exit");
    server.kill();
    await exited;
  }
  removeVerificationDirectory(directory);
}
