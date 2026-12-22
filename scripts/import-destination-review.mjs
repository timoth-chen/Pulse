import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, firefox, webkit } from "playwright";
import storageModel from "../lib/storage.js";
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
  let served = false;
  await page.route(destinationAccounts, async (route) => {
    const response = await route.fetch();
    await delay;
    await route.fulfill({ response });
    served = true;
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
  await page.waitForLoadState("networkidle");
  assert.ok(served);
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
  assert.deepEqual(errors, []);
  await writeFile(
    join(output, "verified.json"),
    JSON.stringify(
      {
        engine,
        supersededAccountLookup: served,
        originalFile: stage.filename,
        stagedAmount: stage.rows[0].transaction.amount,
        financialPosting: false,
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
