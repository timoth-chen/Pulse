import assert from "node:assert/strict";
import { once } from "node:events";
import { createRequire } from "node:module";
import { writeFile } from "node:fs/promises";
import { firefox } from "playwright";
import { seedBillDocuments, billFixtures } from "./bill-document-fixtures.mjs";
import { createVerificationDirectory, removeVerificationDirectory, startVerificationServer, verificationServerURL } from "./verification-browser.mjs";

const [output, mode] = process.argv.slice(2);
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(new Date());
const directory = createVerificationDirectory("firefox-accessibility");
seedBillDocuments(directory, today);
const server = startVerificationServer(directory, ["avery-demo", "morgan-demo"]);
const results = [];
const fixtures = billFixtures(today);
const samples = ["utility", "card", "recurring", "ambiguous"];
let browser;
try {
  const baseURL = await verificationServerURL(server);
  browser = await firefox.launch();
  for (const theme of mode === "quick" ? ["light"] : ["light", "dark"]) {
    for (const width of mode === "quick" ? [390] : [390, 1440]) {
      const context = await browser.newContext({ baseURL, viewport: { width, height: 900 }, reducedMotion: "reduce" });
      await context.addInitScript(value => localStorage.setItem("hf-theme", value), theme);
      await context.addInitScript({ path: createRequire(import.meta.url).resolve("axe-core/axe.min.js") });
      assert.ok((await context.request.post("/api/profiles/select", { data: { userId: "avery-demo" } })).ok());
      async function freshPage() {
        const page = await context.newPage();
        page.setDefaultTimeout(10000);
        page.on("crash", () => console.error("Firefox content process crashed."));
        return page;
      }
      let page = await freshPage();
      const scan = async state => {
        console.log(width, theme, state);
        const report = await page.evaluate(async () => {
          const result = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] } });
          const summary = items => items.map(item => ({ id: item.id, nodes: item.nodes.map(node => node.target) }));
          return { passes: result.passes.length, violations: summary(result.violations), incomplete: summary(result.incomplete) };
        });
        results.push({ width, theme, state, ...report });
        await writeFile(output, JSON.stringify(results, null, 2));
        assert.deepEqual(report.violations, []);
      };
      await page.goto("/recurring");
      const button = name => page.getByRole("button", { name, exact: true });
      await button("Import bill or statement").waitFor();
      await scan("Bills");
      await button("Import bill or statement").click();
      const sample = samples.shift();
      await page.getByRole("dialog").locator('input[type="file"]').setInputFiles({ name: sample + ".pdf", mimeType: "application/pdf", buffer: fixtures[sample] });
      await button("Review document").click();
      await page.getByRole("heading", { name: "Review bill document" }).waitFor();
      await scan("Document review");
      await page.keyboard.press("Escape");
      await page.goto("/dashboard");
      await page.locator("[data-widget]").first().waitFor();
      await scan("Dashboard");
      // The Transactions overlay crashes Firefox's content process during Axe.
      // Exercise its keyboard and popup behavior separately in consolidated-browser.
      await page.close();
      page = await freshPage();
      await page.goto("/recurring");
      await button("Import bill or statement").click();
      await page.getByRole("dialog").waitFor();
      await scan("Upload");
      await context.close();
    }
  }
  console.log("Verified", results.length, "full page evaluations.");
} finally {
  await browser?.close();
  const stopped = once(server, "exit");
  server.kill();
  await stopped;
  removeVerificationDirectory(directory);
}
