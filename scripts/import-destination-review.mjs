import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, firefox, webkit } from "playwright";
import storageModel from "../backend/src/database/storage.js";
import { seedAcceptance } from "./dashboard-acceptance-fixtures.mjs";
import {
  createVerificationDirectory,
  removeVerificationDirectory,
  startVerificationServer,
  verificationServerURL,
} from "./verification-browser.mjs";

const [output, engine = "chromium"] = process.argv.slice(2);
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
const storage = createVerificationDirectory("product-review");
const { avery, morgan, day } = seedAcceptance(storage, today, false);
function postedTransactions() {
  const store = new storageModel.Store(storage);
  try {
    return store.load().transactions;
  } finally {
    store.close();
  }
}
const before = postedTransactions();
const server = startVerificationServer(storage, ["avery-demo", "morgan-demo"]);
let browser;
try {
  await mkdir(output, { recursive: true });
  browser = await { chromium, firefox, webkit }[engine].launch(
    engine === "chromium" ? { channel: "chrome" } : {},
  );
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
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/import");
  const person = page.locator("#uploadPerson");
  await person.waitFor();
  await page.waitForFunction(
    () => !document.getElementById("uploadPerson").disabled,
  );
  assert.equal(await person.inputValue(), avery);

  const destinationAccounts = (url) =>
    url.pathname === "/api/accounts" &&
    url.searchParams.get("importOwner") === morgan;
  let release;
  const delay = new Promise((resolve) => {
    release = resolve;
  });
  let delivered;
  const delivery = new Promise((resolve) => {
    delivered = resolve;
  });
  await page.route(destinationAccounts, async (route) => {
    const response = await route.fetch();
    await delay;
    await route.fulfill({ response });
    delivered();
  });
  const stale = page.waitForRequest((request) =>
    destinationAccounts(new URL(request.url())),
  );
  await person.selectOption(morgan);
  await stale;
  await page
    .getByRole("button", { name: `View ${avery}`, exact: true })
    .click();
  try {
    await page.waitForFunction((owner) => {
      const select = document.getElementById("uploadPerson");
      return select?.value === owner && !select.disabled;
    }, avery);
  } finally {
    release();
  }
  await delivery;
  await page.waitForLoadState("networkidle");
  assert.equal(await person.inputValue(), avery);
  await page.unroute(destinationAccounts);
  await page.screenshot({
    path: join(output, "import-owner.png"),
    animations: "disabled",
  });

  const file = {
    name: "synthetic-destination.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      `Date,Description,Amount,Account\n${day(-4)},Synthetic destination test,-72.35,Juniper Chequing\n`,
    ),
  };
  await page.locator("#unifiedUploadFile").setInputFiles(file);
  const next = page.locator("#unifiedUploadPreview");
  await next.click();
  await page.waitForFunction(
    () => document.getElementById("view-import").dataset.uploadStep === "2",
  );
  assert.equal(
    await page
      .locator("#unifiedUploadFile")
      .evaluate((input) => input.files[0].name),
    file.name,
  );
  await page.screenshot({
    path: join(output, "import-setup.png"),
    animations: "disabled",
  });
  const prepared = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/transaction-imports" &&
      response.request().method() === "POST",
  );
  await next.click();
  const response = await prepared;
  assert.equal(response.ok(), true, await response.text());
  const { stage } = await response.json();
  assert.equal(stage.filename, file.name);
  assert.equal(stage.rows[0].transaction.amount, -72.35);
  assert.equal(stage.status, "staged");
  assert.deepEqual(postedTransactions(), before);
  await page.waitForFunction(
    () =>
      Number(document.getElementById("view-import").dataset.uploadStep) >= 3,
  );
  await page.screenshot({
    path: join(output, "import-staged.png"),
    animations: "disabled",
  });
  const balanceURL = `/api/balance-imports?${new URLSearchParams({ importOwner: avery, scopeOwner: avery })}`;
  const balanceSource = {
    filename: "synthetic-balance-history.csv",
    csvText: `Date,Balance,Account\n${day(-9)},321.09,Juniper Chequing\n`,
    owner: avery,
  };
  const balanceResponse = await context.request.post(balanceURL, {
    data: balanceSource,
  });
  assert.ok(balanceResponse.ok(), await balanceResponse.text());
  const { item: balance } = await balanceResponse.json();
  const commitURL = `/api/balance-imports/${balance.id}/commit`;
  const prematureBalance = await context.request.post(commitURL, {
    data: { mapping: balance.mapping },
  });
  assert.equal(prematureBalance.status(), 400);
  const approvedBalance = await context.request.post(commitURL, {
    data: {
      mapping: balance.mapping,
      currencyBasis: "CAD",
      reviewed: true,
      acknowledgeStale: true,
    },
  });
  assert.ok(approvedBalance.ok(), await approvedBalance.text());
  const { result: balanceResult } = await approvedBalance.json();
  assert.equal(balanceResult.accountsMatched, 1);
  assert.equal(balanceResult.snapshotsAdded, 1);
  const repeatBalanceResponse = await context.request.post(balanceURL, {
    data: balanceSource,
  });
  assert.ok(repeatBalanceResponse.ok());
  const { item: repeatBalance } = await repeatBalanceResponse.json();
  assert.equal(repeatBalance.id, balance.id);
  assert.equal(repeatBalance.status, "imported");

  let screenshotRequests = 0;
  await page.route("**/api/import-ai/status", (route) =>
    route.fulfill({ json: { configured: true, model: "synthetic reader" } }),
  );
  await page.route(
    (url) => url.pathname === "/api/screenshot-imports",
    async (route) => {
      screenshotRequests++;
      const payload = route.request().postDataJSON();
      assert.equal(payload.consent, true);
      assert.equal(payload.account, "Juniper Chequing");
      assert.equal(payload.filename, "synthetic-screenshot.png");
      assert.match(payload.image, /^data:image\/png;base64,/);
      await route.fulfill({
        status: 400,
        json: { error: "Synthetic extraction failed. Try again." },
      });
    },
  );
  await page.goto("/import?type=screenshot");
  await page.waitForFunction(
    () => document.getElementById("uploadKind")?.value === "screenshot",
  );
  await page.locator("#unifiedUploadFile").setInputFiles({
    name: "synthetic-screenshot.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==",
      "base64",
    ),
  });
  await next.click();
  await page.locator("#bankImportAccount").selectOption("Juniper Chequing");
  const extract = page.getByRole("button", { name: "Extract to preview" });
  await extract.click();
  await page.getByText("Confirm sending this image to OpenAI.").waitFor();
  assert.equal(screenshotRequests, 0);
  const consent = page.getByRole("checkbox", {
    name: "Send this transaction screenshot to OpenAI for extraction",
  });
  await consent.focus();
  await page.keyboard.press("Space");
  assert.equal(await consent.getAttribute("aria-checked"), "true");
  await extract.click();
  await page.getByText("Synthetic extraction failed. Try again.").waitFor();
  assert.equal(screenshotRequests, 1);
  assert.equal(await extract.isEnabled(), true);
  assert.deepEqual(postedTransactions(), before);
  await page.screenshot({
    path: join(output, "screenshot-extraction-retry.png"),
    animations: "disabled",
  });
  assert.deepEqual(errors, []);
  await writeFile(
    join(output, "verified.json"),
    JSON.stringify(
      {
        engine,
        supersededAccountLookup: true,
        originalFile: stage.filename,
        stagedAmount: stage.rows[0].transaction.amount,
        financialPosting: false,
        balanceExplicitApproval: true,
        balanceDuplicateKeptOriginal: true,
        screenshotConsentAndFailureRecovery: true,
        errors,
      },
      null,
      2,
    ),
  );
} finally {
  await browser?.close();
  server.kill();
  if (server.exitCode === null && server.signalCode === null)
    await once(server, "exit");
  removeVerificationDirectory(storage);
}
