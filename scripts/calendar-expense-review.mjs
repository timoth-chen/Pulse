import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import {
  chooseSelect,
  seedAcceptance,
} from "./dashboard-acceptance-fixtures.mjs";
import {
  createVerificationDirectory,
  removeVerificationDirectory,
  startVerificationServer,
  verificationServerURL,
} from "./verification-browser.mjs";

const output = process.argv[2];
if (!output) throw Error("Supply a synthetic review output directory.");
const directory = createVerificationDirectory("calendar-expense-review");
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
const { avery, morgan } = seedAcceptance(directory, today, false);
const server = startVerificationServer(directory, [
  "avery-demo",
  "morgan-demo",
]);
let browser;
try {
  await mkdir(output, { recursive: true });
  browser = await chromium.launch({ channel: "chrome" });
  const context = await browser.newContext({
    baseURL: await verificationServerURL(server),
    serviceWorkers: "block",
    viewport: { width: 1440, height: 950 },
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
  const get = async (url) => {
    const result = await context.request.get(url);
    assert.ok(result.ok(), url);
    return result.json();
  };
  const calendar = (owner) =>
    get(
      `/api/cash-calendar?${new URLSearchParams({ month: today.slice(0, 7), today, scopeOwner: owner })}`,
    );
  const report = (owner) =>
    get(`/api/dashboard?${new URLSearchParams({ scopeOwner: owner })}`);
  await page.goto("/calendar");
  const exportButton = page.getByRole("button", {
    name: "Export month (.ics)",
    exact: true,
  });
  await page.waitForFunction(
    () => !document.getElementById("exportCashCalendar").disabled,
  );
  const source = await calendar("");
  const download = page.waitForEvent("download");
  if (!(await exportButton.isVisible()))
    await page
      .getByRole("button", { name: "Page actions", exact: true })
      .click();
  await exportButton.click();
  const file = await download;
  const path = await file.path();
  const content = await readFile(path, "utf8");
  assert.ok(content.startsWith("BEGIN:VCALENDAR\r\n"));
  assert.equal(content.match(/BEGIN:VEVENT/g).length, source.events.length);
  assert.ok(content.endsWith("END:VCALENDAR\r\n"));
  for (const line of content.split("\r\n"))
    assert.ok(Buffer.byteLength(line) <= 75);
  const unfolded = content.replace(/\r\n /g, "");
  for (const event of source.events) {
    const escaped = event.label
      .replace(/\\/g, "\\\\")
      .replace(/\r\n|\r|\n/g, "\\n")
      .replace(/[;,]/g, "\\$&");
    assert.ok(unfolded.includes(`SUMMARY:${escaped}\r\n`), event.label);
  }
  await writeFile(join(output, "synthetic-calendar.ics"), content);
  await page.screenshot({ path: join(output, "calendar-export.png") });

  await page.goto("/transactions");
  await page
    .getByRole("button", { name: `View ${avery}`, exact: true })
    .click();
  await page.locator("#scopeFeedback").waitFor({ state: "hidden" });
  const [before, beforeOther] = await Promise.all([
    report(avery),
    report(morgan),
  ]);
  await page.locator("#addActivity").click();
  const dialog = page.getByRole("dialog", { name: "Log expense" });
  await dialog.getByLabel("Amount (CAD)").fill("12.34");
  await dialog.getByLabel("What was it for?").fill("Synthetic expense capture");
  await chooseSelect(
    page,
    dialog.getByRole("combobox", { name: "Paid with" }),
    "Juniper Chequing",
  );
  assert.equal(
    await dialog
      .locator('button[data-selected-value="Juniper Chequing"]')
      .count(),
    1,
  );
  const receipt = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jJIsAAAAASUVORK5CYII=",
    "base64",
  );
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "synthetic-receipt.png",
    mimeType: "image/png",
    buffer: receipt,
  });
  for (const theme of ["light", "dark"]) {
    await page.evaluate((theme) => {
      document.documentElement.dataset.theme = theme;
    }, theme);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 950 });
      await dialog.screenshot({
        path: join(output, `expense-editor-${theme}-${width}.png`),
      });
    }
  }
  const write = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/expenses" &&
      response.request().method() === "POST",
  );
  await dialog
    .getByRole("button", { name: "Save expense", exact: true })
    .click();
  const response = await write;
  assert.ok(response.ok());
  const { transaction, attachment } = await response.json();
  assert.equal(transaction.amount, -12.34);
  assert.equal(transaction.person, avery);
  assert.equal(transaction.account, "Juniper Chequing");
  assert.equal(transaction.bankStatus, "unconfirmed");
  assert.equal(transaction.pending, false);
  assert.equal(attachment.transactionId, transaction.id);
  const contentResponse = await context.request.get(
    `/api/attachments/${attachment.id}`,
  );
  assert.ok(contentResponse.ok());
  assert.deepEqual(await contentResponse.body(), receipt);
  await dialog.waitFor({ state: "hidden" });
  const [after, afterOther] = await Promise.all([
    report(avery),
    report(morgan),
  ]);
  assert.equal(Math.round((after.spending - before.spending) * 100), 1234);
  assert.equal(afterOther.spending, beforeOther.spending);
  await page
    .getByText("Synthetic expense capture", { exact: true })
    .first()
    .waitFor();
  await page.screenshot({ path: join(output, "expense-visible-ledger.png") });
  await page.locator("#addActivity").click();
  await dialog.getByLabel("Amount (CAD)").waitFor();
  assert.equal(
    await dialog
      .getByRole("combobox", { name: "Paid with" })
      .getAttribute("data-selected-value"),
    "Juniper Chequing",
  );
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.deepEqual(errors, []);
  await writeFile(
    join(output, "verified.json"),
    JSON.stringify(
      {
        today,
        calendarEvents: source.events.length,
        iCalendarUTF8LineBounds: true,
        expenseAmount: transaction.amount,
        source: transaction.entrySource,
        bankStatus: transaction.bankStatus,
        expenseOwner: avery,
        attachmentBytes: receipt.length,
        personalSpendingBefore: before.spending,
        personalSpendingAfter: after.spending,
        otherSpendingBefore: beforeOther.spending,
        otherSpendingAfter: afterOther.spending,
        preferredAccountRestored: true,
        errors,
      },
      null,
      2,
    ),
  );
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    server.kill();
    await once(server, "exit");
  }
  removeVerificationDirectory(directory);
}
