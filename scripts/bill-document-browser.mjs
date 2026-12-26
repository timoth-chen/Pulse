import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, firefox, webkit } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { billFixtures, seedBillDocuments } from "./bill-document-fixtures.mjs";
import { chooseSelect } from "./dashboard-acceptance-fixtures.mjs";
import { createVerificationDirectory, removeVerificationDirectory, startVerificationServer, verificationServerURL } from "./verification-browser.mjs";

const [output, engine = "chromium", mode] = process.argv.slice(2);
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(new Date());
const fixtures = billFixtures(today);
await mkdir(output, { recursive: true });
const results = [];
const browser = await { chromium, firefox, webkit }[engine].launch(engine === "firefox" ? {
  firefoxUserPrefs: { "gfx.webrender.software": true, "layers.acceleration.disabled": true },
} : {});
const widths = mode === "quick" ? [390] : engine === "chromium" ? [390, 430, 768, 1024, 1280, 1440, 1920] : [390, 1440];
try {
  for (const theme of mode === "quick" ? ["light"] : ["light", "dark"]) {
    for (const width of widths) {
      const directory = createVerificationDirectory("bill-browser");
      const { due } = seedBillDocuments(directory, today);
      const server = startVerificationServer(directory, ["avery-demo", "morgan-demo"]);
      const test = { engine, theme, width, states: [] };
      try {
        const context = await browser.newContext({ baseURL: await verificationServerURL(server), viewport: { width, height: 900 } });
        await context.addInitScript(value => localStorage.setItem("hf-theme", value), theme);
        assert.ok((await context.request.post("/api/profiles/select", { data: { userId: "avery-demo" } })).ok());
        const page = await context.newPage();
        page.setDefaultTimeout(7000);
        const errors = [];
        page.on("pageerror", error => errors.push(error.message));
        const button = name => page.getByRole("button", { name, exact: true });
        const dialog = page.getByRole("dialog");
        const select = (name, value) => chooseSelect(page, dialog.getByRole("combobox", { name, exact: true }), value);
        const capture = async state => {
          const bounds = await dialog.boundingBox();
          assert.ok(bounds.x >= -1 && bounds.x + bounds.width <= width + 1 && bounds.y >= -1 && bounds.y + bounds.height <= 901, state);
          assert.equal(await dialog.evaluate(el => el.scrollWidth - el.clientWidth), 0);
          assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
          const check = { state };
          if ([390, 1440].includes(width)) {
            await dialog.screenshot({ path: join(output, [width, theme, state].join("-") + ".png"), animations: "disabled" });
            if (engine !== "firefox") {
              const scan = await new AxeBuilder({ page }).include('[data-slot="dialog-content"]').withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
              check.violations = scan.violations.map(row => [row.id, row.nodes.map(node => node.target)]);
              check.incomplete = scan.incomplete.map(row => row.id);
              assert.deepEqual(check.violations, []);
            } else {
              const tree = await dialog.ariaSnapshot();
              assert.ok(tree.includes("dialog"));
              check.announcements = tree.split("\n").filter(line => /status|alert|button|textbox|combobox/.test(line)).length;
            }
          }
          test.states.push(check);
        };
        console.log(engine, width, theme);
        await page.goto("/recurring");
        const start = button("Import bill or statement");
        await start.waitFor();
        await start.focus();
        await page.keyboard.press("Enter");
        await dialog.waitFor();
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden" });
        assert.ok(await start.evaluate(node => document.activeElement === node));
        const upload = async key => {
          await start.click();
          await dialog.locator('input[type="file"]').setInputFiles({ name: key + ".pdf", mimeType: "application/pdf", buffer: fixtures[key] });
          await button("Review document").click();
          await page.getByRole("heading", { name: "Review bill document" }).waitFor();
        };
        await upload("recurring");
        await select("Review action", "update");
        await select("Existing bill", "document-power");
        await capture("utility");
        await button("Approve").click();
        await dialog.waitFor({ state: "hidden" });
        const get = async path => (await context.request.get("/api/" + path)).json();
        const agenda = () => get("bills-agenda?date=" + today);
        assert.equal((await agenda()).upcoming.find(row => row.id === "document-power" && row.date === due).amount, 78.25);
        await upload("card");
        await select("Review action", "card");
        await select("Credit card", "document-card");
        await capture("card");
        await button("Approve").click();
        await dialog.waitFor({ state: "hidden" });
        assert.equal((await agenda()).upcoming.find(row => row.id === "document-card" && row.date === due).amount, 300);
        await upload("ambiguous");
        await select("Review action", "create");
        await select("Payment account", "completion-cash");
        await dialog.getByLabel("Amount due", { exact: true }).fill("1.234");
        await button("Approve").click();
        await dialog.getByRole("alert").waitFor();
        await capture("invalid");
        await button("Reject").click();
        await dialog.waitFor({ state: "hidden" });
        await page.reload();
        await page.getByText("Document history", { exact: true }).click();
        await page.getByText("card.pdf", { exact: true }).waitFor();
        const history = (await get("bill-documents")).items;
        assert.deepEqual(history.map(row => row.status), ["approved", "approved", "rejected"]);
        assert.deepEqual(errors, []);
        results.push(test);
        await writeFile(join(output, "checks.json"), JSON.stringify(results, null, 2));
        await context.close();
      } finally {
        const ended = once(server, "exit");
        server.kill();
        await ended;
        removeVerificationDirectory(directory);
      }
    }
  }
  console.log("Verified", results.length, "document workflows.");
} finally {
  await browser.close();
}
