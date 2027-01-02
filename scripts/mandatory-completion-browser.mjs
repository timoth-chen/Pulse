import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { chromium, firefox, webkit } from "playwright";
import { pdf, seedCompletion } from "./mandatory-completion-fixtures.mjs";
import { createVerificationDirectory, removeVerificationDirectory, startVerificationServer, verificationServerURL } from "./verification-browser.mjs";

const [output, engine = "chromium", mode] = process.argv.slice(2);
await mkdir(output, { recursive: true });
const browser = await { chromium, firefox, webkit }[engine].launch(engine === "chromium" ? { channel: "chrome" } : {});
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(new Date());
const provider = fileURLToPath(new URL("./mandatory-completion-provider.cjs", import.meta.url));
const matrix = mode === "quick" ? [[390, "dark"]] :
  (engine === "chromium" ? [390, 430, 768, 1024, 1440] : [390, 1440]).flatMap(width => [[width, "dark"], [width, "light"]]);
const results = [];
try {
  for (const [width, theme] of matrix) {
    const dir = createVerificationDirectory("mandatory-browser");
    seedCompletion(dir, today);
    const server = startVerificationServer(dir, ["avery-demo", "morgan-demo"], ["--require", provider]);
    let context;
    let page;
    const prefix = `${engine}-${width}-${theme}`;
    const result = { engine, width, theme, workflows: {}, accessibility: {} };
    const errors = [];
    try {
      context = await browser.newContext({
        baseURL: await verificationServerURL(server), viewport: { width, height: 900 },
        serviceWorkers: "block", acceptDownloads: true,
      });
      await context.addInitScript(value => localStorage.setItem("hf-theme", value), theme);
      assert.ok((await context.request.post("/api/profiles/select", { data: { userId: "avery-demo" } })).ok());
      page = await context.newPage();
      page.setDefaultTimeout(7000);
      page.on("pageerror", error => errors.push(error.message));
      let scanIndex = 0;
      async function capture(label, element) {
        await element.waitFor();
        const bounds = await element.boundingBox();
        assert.ok(bounds && bounds.x >= -1 && bounds.x + bounds.width <= width + 1, label + " fits viewport");
        assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), label + " has no page overflow");
        await element.screenshot({ path: join(output, `${prefix}-${label}.png`) });
        if (engine === "chromium" && (width === 390 || width === 1440) && label.endsWith("-dialog")) {
          const selector = `[data-mandatory-scan="${++scanIndex}"]`;
          await element.evaluate((node, id) => node.setAttribute("data-mandatory-scan", id), String(scanIndex));
          const scan = await new AxeBuilder({ page }).include(selector).analyze();
          result.accessibility[label] = scan.violations.map(({ id, nodes }) => ({ id, paths: nodes.map(node => node.target) }));
        }
      }

      await page.goto("/recurring");
      const history = page.locator("summary").filter({ hasText: /^Completed payments/ });
      await history.first().click();
      await page.getByRole("button", { name: "Payment actions for Synthetic bill to correct" }).click();
      await page.getByRole("menuitem", { name: "Undo payment confirmation" }).click();
      let dialog = page.getByRole("dialog", { name: "Undo payment confirmation" });
      await capture("bill-correction-dialog", dialog);
      await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
      await page.getByRole("button", { name: "Payment actions for Synthetic bill to correct" }).click();
      await page.getByRole("menuitem", { name: "Undo payment confirmation" }).click();
      await dialog.getByRole("button", { name: "Undo payment confirmation" }).click();
      await dialog.waitFor({ state: "hidden" });
      await page.getByText("Synthetic bill to correct", { exact: true }).first().waitFor();
      assert.equal(await page.getByRole("button", { name: "Payment actions for Synthetic bill to correct" }).count(), 0);
      result.workflows.bill = true;

      await page.goto("/reports");
      const filters = page.locator("summary").filter({ hasText: /^Report filters/ });
      const saved = page.locator('[aria-label="Saved reports"]');
      await saved.waitFor({ state: "attached" });
      if (!(await saved.isVisible())) await filters.first().click();
      await saved.click();
      await page.getByRole("option", { name: "Synthetic quarterly report" }).click();
      await page.getByRole("button", { name: "Save changes", exact: true }).click();
      dialog = page.getByRole("dialog", { name: "Save changes" });
      await dialog.getByLabel("Report name").fill("Synthetic revised report");
      await capture("saved-report-dialog", dialog);
      await dialog.getByRole("button", { name: "Save changes", exact: true }).click();
      await dialog.waitFor({ state: "hidden" });
      assert.equal(await saved.getAttribute("data-selected-value"), "completion-report");
      await page.getByRole("button", { name: "Saved report actions" }).click();
      await page.getByRole("menuitem", { name: "Save as new" }).click();
      dialog = page.getByRole("dialog", { name: "Save as new" });
      await dialog.getByLabel("Report name").fill("Synthetic independent copy");
      await dialog.getByRole("button", { name: "Save as new" }).click();
      await dialog.waitFor({ state: "hidden" });
      assert.notEqual(await saved.getAttribute("data-selected-value"), "completion-report");
      await page.getByRole("button", { name: "Saved report actions" }).click();
      await page.getByRole("menuitem", { name: "Delete saved report" }).click();
      dialog = page.getByRole("dialog", { name: "Delete saved report" });
      await dialog.getByRole("button", { name: "Delete saved report" }).click();
      await dialog.waitFor({ state: "hidden" });
      assert.equal(await saved.getAttribute("data-selected-value"), "");
      result.workflows.reports = true;

      await page.getByRole("button", { name: "Tax documents", exact: true }).click();
      const tax = page.getByRole("dialog", { name: "Tax documents", exact: true });
      await tax.getByRole("button", { name: "Actions for synthetic-tax-review.pdf" }).click();
      await page.getByRole("menuitem", { name: "Replace PDF" }).click();
      await tax.getByLabel("PDF document").setInputFiles({
        name: "synthetic-replacement.pdf", mimeType: "application/pdf", buffer: pdf("browser replacement"),
      });
      await capture("tax-replace-dialog", tax);
      await tax.getByRole("button", { name: "Replace PDF", exact: true }).click();
      await tax.getByText("Document replaced.", { exact: true }).waitFor();
      await tax.getByRole("button", { name: "Actions for synthetic-replacement.pdf" }).click();
      await page.getByRole("menuitem", { name: "Remove document" }).click();
      const remove = page.getByRole("dialog", { name: "Remove tax document" });
      await capture("tax-remove-dialog", remove);
      await remove.getByRole("button", { name: "Remove document" }).click();
      await tax.getByText("No documents for this year.", { exact: true }).waitFor();
      await tax.getByRole("button", { name: "Close", exact: true }).click();
      result.workflows.tax = true;

      await page.goto("/accounts/completion-flex");
      const connection = page.getByRole("button", { name: "IBKR settings", exact: true });
      await connection.waitFor();
      const connectionRead = /\/api\/ibkr\/connections(?:\?|$)/;
      await page.route(connectionRead, async (route) => {
        const response = await route.fetch();
        const data = await response.json();
        for (const row of data.connections) Object.assign(row, {
          lastReportDate: "2026-12-04", lastSuccessAt: "2026-12-06T02:20:00.000Z",
          lastAttemptAt: "2026-12-07T02:30:00.000Z", lastError: "Synthetic retrieval error.",
        });
        await route.fulfill({ response, json: data });
      });
      await connection.click();
      const accountSettings = page.getByRole("dialog", { name: "Investment settings" });
      await accountSettings.getByText("Synthetic IBKR Review", {exact:true}).waitFor();
      await accountSettings.getByText(/Report Dec 4, 2026/).waitFor();
      await accountSettings.getByText(/Last retrieval Dec 5, 2026/).waitFor();
      await accountSettings.getByText(/Retrieval failed on Dec 6, 2026/).waitFor();
      await capture("connection-settings-dialog",accountSettings);
      await accountSettings.getByRole("button", {name:"Close",exact:true}).click();
      await page.unroute(connectionRead);
      await page.goto("/investments");
      const settingsButton = page.getByRole("button", { name: "IBKR connection settings", exact: true });
      const overflow = page.locator("#headerActionsMenu summary");
      await settingsButton.filter({ visible: true }).or(overflow.filter({ visible: true })).first().waitFor();
      if (!(await settingsButton.isVisible())) await overflow.click();
      await settingsButton.click();
      const settings = page.getByRole("dialog", { name: "Investment settings" });
      await settings.getByText("Synthetic IBKR Review", { exact: true }).waitFor();
      await settings.getByRole("button", { name: "Retrieve report", exact: true }).click();
      await settings.getByText("Report through Dec 5, 2026 is ready for review.", { exact: true }).waitFor();
      await settings.getByRole("button", { name: "Review Dec 5, 2026" }).click();
      dialog = page.getByRole("dialog", { name: "Review IBKR Flex report" });
      const approve = dialog.getByRole("button", { name: "Approve Flex report" });
      assert.ok(await approve.isDisabled());
      await dialog.getByText("Positions and native prices", { exact: true }).click();
      await dialog.getByText(/Book cost unavailable/).waitFor();
      await capture("flex-approval-dialog", dialog);
      await dialog.getByRole("checkbox").check();
      await approve.click();
      await dialog.waitFor({ state: "hidden" });
      await page.getByText("Flex report approved. The linked investment account has been updated.").waitFor();
      result.workflows.flex = true;
      assert.deepEqual(errors, []);
      for (const [label, findings] of Object.entries(result.accessibility)) {
        assert.deepEqual(findings, [], `Axe findings in ${label}`);
      }
      console.log(`Passed ${prefix}`);
    } catch (error) {
      result.error = error.message;
      console.error(prefix, error);
      await page?.screenshot({ path: join(output, `${prefix}-failure.png`) }).catch(() => {});
    } finally {
      results.push(result);
      await context?.close();
      if (server.exitCode === null && server.signalCode === null) {
        const exited = once(server, "exit");
        server.kill();
        await exited;
      }
      removeVerificationDirectory(dir);
      await writeFile(join(output, `${engine}-results.json`), JSON.stringify(results, null, 2) + "\n");
    }
  }
  assert.deepEqual(results.filter(result => result.error).map(({ width, theme }) => [width, theme]), []);
} finally {
  await browser.close();
}
