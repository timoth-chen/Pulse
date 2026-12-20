import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { seedAcceptance } from "./dashboard-acceptance-fixtures.mjs";
import {
  createVerificationDirectory,
  removeVerificationDirectory,
  startVerificationServer,
  verificationServerURL,
} from "./verification-browser.mjs";

const output = process.argv[2];
if (!output) throw new Error("Supply a synthetic review output directory.");
const directory = createVerificationDirectory("settings-document-review");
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
  const baseURL = await verificationServerURL(server);
  browser = await chromium.launch({ channel: "chrome" });
  const context = await browser.newContext({
    baseURL,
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
  const get = async (path) => {
    const response = await context.request.get(path);
    assert.ok(response.ok());
    return response.json();
  };
  await page.goto("/settings");
  const viewSwitch = page.getByRole("switch", { name: "Open with Everyone" });
  await viewSwitch.click();
  await page.getByText("Default view saved.").waitFor();
  assert.equal((await get("/api/preferences")).defaultView, "me");
  await page.locator("#scopeFeedback").waitFor({ state: "hidden" });
  await viewSwitch.click();
  await page.getByText("Default view saved.").waitFor();
  assert.equal((await get("/api/preferences")).defaultView, "everyone");
  await page.locator("#scopeFeedback").waitFor({ state: "hidden" });
  await page
    .locator("#settingsAnalysisRoot")
    .getByRole("button", { name: "Prepare AI snapshot" })
    .click();
  let snapshot = page.getByRole("dialog", {
    name: "Your full financial picture",
  });
  await snapshot
    .getByRole("link", { name: "Download full snapshot" })
    .waitFor();
  await snapshot.screenshot({ path: join(output, "settings-snapshot.png") });
  await page.keyboard.press("Escape");
  await snapshot.waitFor({ state: "hidden" });

  await page.goto("/reports");
  await page
    .getByRole("button", { name: "Tax documents", exact: true })
    .click();
  const tax = page.getByRole("dialog", { name: "Tax documents" });
  await tax.getByText("No documents for this year.").waitFor();
  await tax.getByText("Add document", { exact: true }).click();
  const pdf = Buffer.from(
    "%PDF-1.4\n% Synthetic verification document\n%%EOF\n",
  );
  await tax.getByLabel("PDF document").setInputFiles({
    name: "synthetic-tax.pdf",
    mimeType: "application/pdf",
    buffer: pdf,
  });
  await tax.getByRole("button", { name: "Save document" }).click();
  await tax
    .getByRole("link", { name: "Download synthetic-tax.pdf", exact: true })
    .waitFor();
  const year = today.slice(0, 4);
  const taxQuery = (owner) =>
    `/api/tax-documents?${new URLSearchParams({ year, scopeOwner: owner })}`;
  const { items } = await get(taxQuery(avery));
  assert.equal(items.length, 1);
  assert.equal(items[0].person, avery);
  assert.deepEqual((await get(taxQuery(morgan))).items, []);
  const documentPath = `/api/tax-documents/${year}/${items[0].id}`;
  const bytes = await context.request.get(
    `${documentPath}?scopeOwner=${encodeURIComponent(avery)}`,
  );
  assert.ok(bytes.ok());
  assert.deepEqual(await bytes.body(), pdf);
  assert.equal(
    (
      await context.request.get(
        `${documentPath}?scopeOwner=${encodeURIComponent(morgan)}`,
      )
    ).status(),
    404,
  );
  await tax.screenshot({ path: join(output, "tax-document-populated.png") });
  await page.keyboard.press("Escape");
  await tax.waitFor({ state: "hidden" });

  await page.locator('#shellNavLinks a[data-view="tools"]').click();
  await page
    .locator("#toolsAnalysisRoot")
    .getByRole("button", { name: "Prepare AI snapshot" })
    .click();
  snapshot = page.getByRole("dialog", { name: "Your full financial picture" });
  await snapshot.getByRole("combobox", { name: "Include" }).click();
  await page.getByRole("option", { name: morgan, exact: true }).click();
  const download = snapshot.getByRole("link", {
    name: "Download full snapshot",
  });
  await download.waitFor();
  assert.equal(
    new URL(await download.getAttribute("href"), baseURL).searchParams.get(
      "scopeOwner",
    ),
    morgan,
  );
  const data = await get(
    `/api/financial-analysis?scopeOwner=${encodeURIComponent(morgan)}`,
  );
  assert.equal(data.scope.owner, morgan);
  assert.equal(data.manifest.credentialsIncluded, false);
  assert.equal(data.manifest.sourceDocumentsIncluded, false);
  await snapshot.screenshot({
    path: join(output, "tools-snapshot-scoped.png"),
  });
  await page.goBack();
  await snapshot.waitFor({ state: "hidden" });
  assert.equal(new URL(page.url()).pathname, "/reports");
  await page
    .getByRole("button", { name: "Tax documents", exact: true })
    .click();
  await tax
    .getByRole("link", { name: "Download synthetic-tax.pdf", exact: true })
    .waitFor();
  await page.keyboard.press("Escape");

  await page.goto("/settings");
  const password = randomUUID();
  const email = `synthetic-${randomUUID()}@example.test`;
  const pin = String(randomInt(10000000, 99999999));
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Create password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Save sign-in", exact: true }).click();
  await page
    .getByText("Sign-in saved. Any previous PIN was removed.")
    .waitFor();
  await page.getByLabel("Your password", { exact: true }).fill(password);
  await page.getByLabel("New PIN", { exact: true }).fill(pin);
  await page.getByLabel("Confirm PIN", { exact: true }).fill(pin);
  await page.getByRole("button", { name: "Save PIN", exact: true }).click();
  await page.getByRole("button", { name: "Remove PIN", exact: true }).waitFor();
  assert.equal((await get("/api/auth/security")).pinConfigured, true);
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await page.getByRole("button", { name: avery, exact: true }).click();
  const signIn = page.getByRole("dialog", { name: `Welcome back, ${avery}` });
  await signIn.getByRole("button", { name: "PIN", exact: true }).click();
  await signIn.getByLabel("PIN", { exact: true }).fill("00000000");
  await signIn.getByRole("button", { name: "Sign in", exact: true }).click();
  await signIn
    .getByText("PIN is incorrect or is not enabled for this profile.")
    .waitFor();
  await signIn.getByLabel("PIN", { exact: true }).fill(pin);
  await signIn.getByRole("button", { name: "Sign in", exact: true }).click();
  await page
    .locator("#settingsWorkspace")
    .getByRole("switch", { name: "Open with Everyone" })
    .waitFor();
  assert.equal((await get("/api/me")).user.id, "avery-demo");
  await page
    .getByRole("button", { name: "Create setup invitation", exact: true })
    .click();
  const invitationField = page.getByLabel(
    `Owner sign-in invitation for ${morgan}`,
  );
  await invitationField.waitFor();
  const invitation = await invitationField.inputValue();
  const invitedContext = await browser.newContext({
    baseURL,
    serviceWorkers: "block",
  });
  const invited = await invitedContext.newPage();
  invited.on("pageerror", (error) => errors.push(error.message));
  const invitedPassword = randomUUID();
  const invitedEmail = `synthetic-${randomUUID()}@example.test`;
  try {
    await invited.goto(invitation);
    await invited.getByText(`For ${morgan}`, { exact: true }).waitFor();
    await invited.getByLabel("Email", { exact: true }).fill(invitedEmail);
    await invited
      .getByLabel("Create a password", { exact: true })
      .fill(invitedPassword);
    await invited
      .getByRole("button", { name: "Create sign-in", exact: true })
      .click();
    await invited.waitForURL("**/dashboard");
    await invited.locator("[data-widget]").first().waitFor();
    assert.equal(
      (await (await invitedContext.request.get("/api/me")).json()).user.id,
      "morgan-demo",
    );
    const reused = await invitedContext.request.get(
      "/api/auth/invitation?" +
        new URLSearchParams({
          token: new URL(invitation).searchParams.get("invite"),
        }),
    );
    assert.equal(reused.status(), 400);
    await invited.goto("/settings");
    await invited
      .getByRole("button", { name: "Sign out", exact: true })
      .click();
    await invited.getByRole("button", { name: morgan, exact: true }).click();
    const passwordDialog = invited.getByRole("dialog", {
      name: `Welcome back, ${morgan}`,
    });
    await passwordDialog
      .getByLabel("Password", { exact: true })
      .fill(invitedPassword);
    await passwordDialog
      .getByRole("button", { name: "Sign in", exact: true })
      .click();
    await invited
      .locator("#settingsWorkspace")
      .getByRole("switch", { name: "Open with Everyone" })
      .waitFor();
    assert.equal(
      (await (await invitedContext.request.get("/api/me")).json()).user.id,
      "morgan-demo",
    );
  } catch (error) {
    const sanitized = String(error.message)
      .replaceAll(invitation, "[synthetic invitation]")
      .replaceAll(invitedPassword, "[synthetic password]")
      .replaceAll(invitedEmail, "[synthetic email]")
      .replace(/[a-f0-9]{64}/gi, "[synthetic token]");
    throw new Error(sanitized);
  } finally {
    await invitedContext.close();
  }
  assert.deepEqual(errors, []);
  await writeFile(
    join(output, "verified.json"),
    JSON.stringify(
      {
        today,
        profiles: 2,
        defaultViewPersisted: true,
        taxPdfBytesPreserved: true,
        taxScopeIsolation: true,
        snapshotOwnerChoice: true,
        snapshotRouteExit: true,
        snapshotExcludesCredentialsAndDocuments: true,
        credentialsConfigured: true,
        pinConfigured: true,
        pinSignIn: true,
        rejectedPinRetried: true,
        invitationRedeemedOnce: true,
        invitedPasswordSignIn: true,
        errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "Verified Settings persistence, protected synthetic PDF upload and download, explicit snapshot scope and route exit, synthetic password and PIN setup, PIN retry, one-use invitation redemption and password sign-in.",
  );
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    server.kill();
    await once(server, "exit");
  }
  removeVerificationDirectory(directory);
}
