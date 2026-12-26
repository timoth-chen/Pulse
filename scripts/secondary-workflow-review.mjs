import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import storage from "../backend/src/database/storage.js";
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

const [output] = process.argv.slice(2);
if (!output) throw Error("Supply a synthetic evidence folder.");
const directory = createVerificationDirectory("secondary-workflows");
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
const { avery, morgan, day } = seedAcceptance(directory, today);
const store = new storage.Store(directory);
try {
  const db = store.load();
  db.loans.push({
    id: "scenario-loan",
    name: "Synthetic comparison loan",
    person: avery,
    type: "Personal",
    originalAmount: 1200,
    balance: 1200,
    balanceAsOf: today,
    apr: 0,
    monthlyPayment: 200,
    nextDueDate: day(5),
  });
  const row = db.transactions.find(({ id }) => id === "groceries-0");
  row.originalStatement = "SYNTHETIC SPECIFIC RECEIPT";
  for (const [id, account, accountId, amount] of [
    ["card-debit", "Juniper Chequing", "avery-cash", -82.37],
    ["card-credit", "Harbour Visa", "visa", 82.37],
  ]) {
    db.transactions.push({
      id,
      date: today,
      account,
      accountId,
      amount,
      person: avery,
      merchant: "Synthetic card payment",
      category: "Credit Card Payment",
      originalStatement: `STATEMENT ${id}`,
    });
  }
  store.save(db);
} finally {
  store.close();
}

const server = startVerificationServer(directory, [
  "avery-demo",
  "morgan-demo",
]);
const evidence = {};
let browser;
try {
  await mkdir(output, { recursive: true });
  browser = await chromium.launch({ channel: "chrome" });
  const context = await browser.newContext({
    baseURL: await verificationServerURL(server),
    viewport: { width: 1440, height: 950 },
    serviceWorkers: "block",
  });
  assert.equal(
    (
      await context.request.post("/api/profiles/select", {
        data: { userId: "avery-demo" },
      })
    ).status(),
    200,
  );
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const get = async (path) => {
    const response = await context.request.get(path);
    assert.ok(response.ok(), `${path} status ${response.status()}`);
    return response.json();
  };
  const tx = async (owner = "") =>
    (
      await get(
        `/api/transactions/groceries-0?${new URLSearchParams({ scopeOwner: owner })}`,
      )
    ).transaction;
  const loan = async () =>
    (await get("/api/loans")).items.find(({ id }) => id === "scenario-loan");
  const total = async () => (await get("/api/transactions")).total;
  const rejectedWrite = (path, message) =>
    page.route(
      (url) => url.pathname === path,
      (route) =>
        route.request().method() === "PUT"
          ? route.fulfill({ status: 409, json: { error: message } })
          : route.continue(),
      { times: 1 },
    );

  const workflows = {
    async ledger() {
      await page.goto("/transactions");
      const search = page.getByRole("searchbox", {
        name: "Search transactions",
      });
      await search.click();
      await search.fill("SYNTHETIC SPECIFIC RECEIPT");
      const ledgerRow = page.locator('[data-transaction-row="groceries-0"]');
      await ledgerRow.waitFor();
      for (const [label, value, field] of [
        ["category", "Coffee Shops", "category"],
        ["merchant", "Daybreak Bakery", "merchant"],
        ["account", "Juniper Chequing", "account"],
      ]) {
        await ledgerRow
          .getByRole("combobox", { name: new RegExp(`^Edit ${label}`) })
          .click();
        const option = page.getByRole("option", {
          name: value,
          exact: label !== "account",
        });
        await option.waitFor();
        const [updated] = await Promise.all([
          page.waitForResponse(
            (response) =>
              new URL(response.url()).pathname ===
                "/api/transactions/groceries-0" &&
              response.request().method() === "PUT",
          ),
          option.click(),
        ]);
        assert.ok(updated.ok());
        assert.equal((await tx())[field], value);
      }
      await page
        .getByRole("button", { name: `View ${avery}`, exact: true })
        .click();
      await page.locator("#scopeFeedback").waitFor({ state: "hidden" });
      await ledgerRow.waitFor();
      assert.equal(
        (await tx()).originalStatement,
        "SYNTHETIC SPECIFIC RECEIPT",
      );
      await page.screenshot({
        path: join(output, "ledger-inline-actions.png"),
      });
      return {
        findWithVisibleSearch: 2,
        category: 2,
        merchant: 2,
        account: 2,
        switchOwner: 1,
      };
    },
    async retail() {
      const original = await tx();
      await page.goto("/transactions/groceries-0");
      const details = page.locator("#transactionDialog");
      await details.getByText("Purchase details", { exact: true }).click();
      await chooseSelect(
        page,
        details.getByRole("combobox", { name: "Purchase type" }),
        "retail",
      );
      const reference = details.getByLabel("Receipt or order reference");
      const notes = details.getByLabel("Itemized purchase notes");
      await reference.fill("SYNTHETIC-ORDER-001");
      await notes.fill("One synthetic purchase");
      await rejectedWrite(
        "/api/transactions/groceries-0",
        "Synthetic order save rejected",
      );
      const save = details.getByRole("button", {
        name: "Save changes",
        exact: true,
      });
      await save.click();
      await details.getByText("Synthetic order save rejected").waitFor();
      assert.equal(await notes.inputValue(), "One synthetic purchase");
      assert.equal((await tx()).purchaseDetails, undefined);
      await save.click();
      await details.waitFor({ state: "hidden" });
      await page.goto("/transactions/groceries-0");
      await reference.waitFor();
      assert.equal(await reference.inputValue(), "SYNTHETIC-ORDER-001");
      await notes.fill("Updated synthetic purchase");
      await save.click();
      await details.waitFor({ state: "hidden" });
      const saved = await tx(avery);
      assert.equal(saved.purchaseDetails.items, "Updated synthetic purchase");
      assert.equal(saved.amount, original.amount);
      assert.equal(saved.originalStatement, original.originalStatement);
      assert.equal(
        (
          await context.request.get(
            `/api/transactions/groceries-0?${new URLSearchParams({ scopeOwner: morgan })}`,
          )
        ).status(),
        404,
      );
      await page.goto("/transactions/retail-orders");
      await page.reload();
      await page.getByText("SYNTHETIC-ORDER-001", { exact: true }).waitFor();
      await page.screenshot({
        path: join(output, "retail-order-persisted.png"),
      });
      return {
        linkedToExistingRecord: true,
        originalPreserved: true,
        rejectedDraftRetained: true,
        editPersisted: true,
        ownerScope: true,
      };
    },
    async cardPayment() {
      const amounts = async () =>
        Promise.all(
          ["card-debit", "card-credit"].map(async (id) => {
            const { transaction } = await get(`/api/transactions/${id}`);
            return transaction;
          }),
        );
      const before = await amounts();
      await page.goto("/transactions/card-debit");
      const menu = page.getByRole("button", {
        name: "More transaction actions",
      });
      await menu.click();
      await page
        .getByRole("menuitem", { name: "Transfer between my accounts" })
        .click();
      await chooseSelect(
        page,
        page.getByRole("combobox", { name: "Other account entry" }),
        "card-credit",
      );
      await page.route(
        (url) => url.pathname === "/api/transfer-links",
        (route) =>
          route.fulfill({
            status: 409,
            json: { error: "Synthetic transfer rejected" },
          }),
        { times: 1 },
      );
      const confirm = page.getByRole("button", {
        name: "Confirm transfer",
        exact: true,
      });
      await confirm.click();
      await page
        .getByText("Synthetic transfer rejected", { exact: true })
        .waitFor();
      assert.ok((await amounts()).every((row) => !row.transferLinkId));
      const committed = page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === "/api/transfer-links" &&
          response.request().method() === "POST",
      );
      await confirm.click();
      assert.ok((await committed).ok());
      const linked = await amounts();
      assert.equal(linked[0].transferLink.kind, "card-payment");
      assert.equal(linked[0].transferLinkId, linked[1].transferLinkId);
      await page.reload();
      await menu.click();
      const removed = page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname.startsWith("/api/transfer-links/") &&
          response.request().method() === "DELETE",
      );
      await page
        .getByRole("menuitem", { name: "Remove transfer link" })
        .click();
      assert.ok((await removed).ok());
      const after = await amounts();
      const posted = (rows) =>
        rows.map(({ id, amount, originalStatement, category }) => ({
          id,
          amount,
          originalStatement,
          category,
        }));
      assert.deepEqual(posted(after), posted(before));
      assert.ok(after.every((row) => !row.transferLinkId));
      return {
        rejectedLinkRetried: true,
        verifiedCardPayment: true,
        unlinked: true,
        postedRowsPreserved: true,
      };
    },
    async payoff() {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/payoff");
      await page
        .getByText("Compare a different payment", { exact: true })
        .click();
      const payment = page.getByRole("textbox", {
        name: /Scenario monthly payment/,
      });
      await payment.fill("350.00");
      const button = page.getByRole("button", {
        name: "Use this payment",
        exact: true,
      });
      const estimate = page
        .locator("dl")
        .filter({ hasText: /Payments remaining4/ });
      await estimate.first().waitFor();
      assert.equal((await loan()).monthlyPayment, 200);
      const before = await total();
      await rejectedWrite(
        "/api/loans/scenario-loan",
        "Synthetic plan update rejected",
      );
      await button.click();
      await page
        .getByText("Synthetic plan update rejected", { exact: true })
        .waitFor();
      assert.equal((await loan()).monthlyPayment, 200);
      await button.click();
      await page.getByText("Loan plan updated.", { exact: true }).waitFor();
      assert.equal((await loan()).monthlyPayment, 350);
      await page.reload();
      await page
        .getByText("Compare a different payment", { exact: true })
        .click();
      await payment.waitFor();
      assert.equal(Number(await payment.inputValue()), 350);
      await payment.fill("400.00");
      await page
        .locator("dl")
        .filter({ hasText: /Payments remaining3/ })
        .first()
        .waitFor();
      assert.equal((await loan()).monthlyPayment, 350);
      await button.click();
      await page.getByText("Loan plan updated.", { exact: true }).waitFor();
      assert.equal((await loan()).monthlyPayment, 400);
      assert.equal((await loan()).balance, 1200);
      assert.equal(await total(), before);
      await page.screenshot({ path: join(output, "loan-comparison-390.png") });
      return {
        projectedPaymentsAt350: 4,
        projectedPaymentsAt400: 3,
        balance: 1200,
        simulatedReadOnly: true,
        retryAndReapply: true,
      };
    },
    async reports() {
      await page.setViewportSize({ width: 1440, height: 950 });
      await page.goto("/reports");
      const name = "Synthetic saved report";
      const filters = page
        .locator("#reportingRoot summary")
        .filter({ hasText: "Report filters" });
      await filters.waitFor();
      if (!(await filters.evaluate((node) => node.parentElement.open)))
        await filters.click();
      await chooseSelect(
        page,
        page.getByRole("combobox", { name: "Period", exact: true }),
        "quarterly",
      );
      await page
        .getByRole("button", { name: "Save report", exact: true })
        .click();
      const dialog = page.getByRole("dialog", {
        name: "Save report",
        exact: true,
      });
      await dialog.getByLabel("Report name").fill(name);
      await dialog
        .getByRole("button", { name: "Save report", exact: true })
        .click();
      await dialog.waitFor({ state: "hidden" });
      await page.reload();
      await filters.waitFor();
      if (!(await filters.evaluate((node) => node.parentElement.open)))
        await filters.click();
      const saved = page.getByRole("combobox", { name: "Saved reports" });
      const { items } = await get("/api/report-views");
      const item = items.find((row) => row.name === name);
      assert.ok(item);
      await chooseSelect(page, saved, item.id);
      assert.match(
        await page
          .getByRole("combobox", { name: "Period", exact: true })
          .innerText(),
        /Quarterly/,
      );
      await page.screenshot({ path: join(output, "saved-report.png") });
      assert.equal(
        (await context.request.delete(`/api/report-views/${item.id}`)).status(),
        200,
      );
      await page.reload();
      assert.ok(
        !(await get("/api/report-views")).items.some(
          (row) => row.name === name,
        ),
      );
      return {
        saveAndRestore: true,
        deletionVerifiedThroughApi: true,
        profileScopeCoveredByAuthorizationReview: true,
      };
    },
    async rules() {
      await page.goto("/transactions/rules");
      const name = "Synthetic statement note rule";
      await page
        .getByRole("button", { name: "Create rule", exact: true })
        .click();
      const dialog = page.getByRole("dialog", {
        name: "New rule",
        exact: true,
      });
      await dialog.getByLabel("Rule name").fill(name);
      await dialog.getByRole("switch", { name: "Original statement" }).click();
      await dialog
        .getByRole("textbox", { name: "Original statement", exact: true })
        .fill("SYNTHETIC SPECIFIC RECEIPT");
      await dialog.getByText("More actions", { exact: true }).click();
      await dialog.getByRole("switch", { name: "Notes" }).click();
      await dialog
        .getByRole("textbox", { name: "Notes", exact: true })
        .fill("Synthetic verified rule outcome");
      await dialog
        .getByRole("button", { name: "Save rule", exact: true })
        .click();
      const preview = page.getByRole("dialog", {
        name: "Rule saved",
        exact: true,
      });
      await preview
        .getByText("1 matched · 1 would change · 0 already up to date", { exact: true })
        .waitFor();
      assert.notEqual((await tx()).notes, "Synthetic verified rule outcome");
      await preview
        .getByRole("button", {
          name: "Apply to 1 existing transaction",
          exact: true,
        })
        .click();
      await preview
        .getByText("1 transaction updated.", { exact: true })
        .waitFor();
      await preview.getByRole("button", { name: "Done", exact: true }).click();
      assert.equal((await tx()).notes, "Synthetic verified rule outcome");
      assert.equal(
        (await tx()).originalStatement,
        "SYNTHETIC SPECIFIC RECEIPT",
      );
      await page.reload();
      await page
        .getByRole("button", { name: `Preview ${name} on saved transactions` })
        .click();
      const replay = page.getByRole("dialog", {
        name: "Preview existing transactions",
      });
      await replay
        .getByText("1 matched · 0 would change · 1 already up to date", {
          exact: true,
        })
        .waitFor();
      await replay.getByRole("button", { name: "Done", exact: true }).click();
      await page.getByRole("button", { name: `Actions for ${name}` }).click();
      await page
        .getByRole("menuitem", { name: "Edit rule", exact: true })
        .click();
      const edit = page.getByRole("dialog", { name: "Edit rule", exact: true });
      await edit.getByLabel("Rule name").fill("Edited synthetic note rule");
      await edit
        .getByRole("button", { name: "Save rule", exact: true })
        .click();
      await preview.getByRole("button", { name: "Done", exact: true }).click();
      await page
        .getByRole("button", { name: "Actions for Edited synthetic note rule" })
        .click();
      await page.getByRole("menuitem", { name: "Pause", exact: true }).click();
      await page.getByText(/Priority .* Paused/).waitFor();
      await page.screenshot({ path: join(output, "rule-paused.png") });
      return {
        created: true,
        previewed: true,
        applied: true,
        replayNoChanges: true,
        edited: true,
        paused: true,
        preservedStatement: true,
      };
    },
  };
  for (const [name, exercise] of Object.entries(workflows)) {
    try {
      evidence[name] = await exercise();
      console.log(`Passed ${name}`);
    } catch (error) {
      evidence[name] = { error: String(error) };
      await page.screenshot({ path: join(output, `${name}-diagnostic.png`) });
      console.log(`Failed ${name}: ${error.message.split("\n")[0]}`);
    }
  }
  await writeFile(
    join(output, "results.json"),
    JSON.stringify({ evidence, errors }, null, 2),
  );
  assert.deepEqual(
    Object.keys(evidence).filter((name) => evidence[name].error),
    [],
  );
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    server.kill();
    await once(server, "exit");
  }
  removeVerificationDirectory(directory);
}
