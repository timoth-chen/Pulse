import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";
import { seedAcceptance } from "./dashboard-acceptance-fixtures.mjs";

const output = process.env.PULSE_PHASE4_OUTPUT;
const data = await mkdtemp(join(tmpdir(), "pulse-phase4-fixture-"));
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
const fixture = seedAcceptance(data, today, false);
const server = spawn(process.execPath, ["server.js"], {
  env: {
    PATH: process.env.PATH,
    HF_DATA_DIR: data,
    HOST: "127.0.0.1",
    PORT: "0",
  },
  stdio: ["ignore", "pipe", "inherit"],
});
let browser;
try {
  const [chunk] = await once(server.stdout, "data");
  const baseURL = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
  assert.ok(baseURL);
  browser = await chromium.launch({ channel: "chrome" });
  const main = await browser.newContext({
    baseURL,
    viewport: { width: 1440, height: 960 },
    serviceWorkers: "block",
  });
  const other = await browser.newContext({ baseURL, serviceWorkers: "block" });
  async function fetch(context, method, url, data) {
    const response = await context.request.fetch(url, { method, data });
    assert.ok(
      response.ok(),
      `${method} ${url} ${response.status()} ${await response.text()}`,
    );
    return response.json();
  }
  await Promise.all([
    fetch(main, "POST", "/api/profiles/select", { userId: "avery-demo" }),
    fetch(other, "POST", "/api/profiles/select", { userId: "morgan-demo" }),
  ]);
  const unchanged = await fetch(other, "GET", "/api/preferences");
  const { layout } = await fetch(main, "GET", "/api/preferences");
  layout.dashboard.sizes.activity = "narrow";
  layout.dashboard.hidden.push("funds");
  await fetch(main, "PUT", "/api/preferences/layout", {
    section: "dashboard",
    layout,
  });
  const page = await main.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/dashboard");
  await page.locator("[data-widget=spending] .pulse-chart svg").waitFor();
  assert.equal(await page.locator("[data-widget=funds]").isVisible(), false);
  await page
    .getByRole("button", { name: `View ${fixture.avery}`, exact: true })
    .press("Enter");
  await page.locator("[data-widget=activity][data-width=narrow]").waitFor();
  assert.equal(await page.locator("[data-widget=funds]").isVisible(), false);
  assert.deepEqual(await fetch(other, "GET", "/api/preferences"), unchanged);
  const body = {
    filename: "synthetic-cafe.csv",
    format: "bank",
    csvText: `Date,Merchant,Amount,Account,Owner\n${today},Demo Café,\x2d19.44,Juniper Chequing,${fixture.avery}`,
    bankOptions: { account: "Juniper Chequing", owner: fixture.avery },
  };
  const { stage } = await fetch(main, "POST", "/api/transaction-imports", body);
  assert.equal(stage.rows[0].transaction.amount, -19.44);
  assert.equal(stage.rows[0].include, true);
  assert.equal(
    (await fetch(other, "GET", "/api/transaction-imports")).imports.length,
    0,
  );
  const before = await fetch(
    main,
    "GET",
    "/api/transactions?q=Demo%20Caf%C3%A9",
  );
  assert.equal(before.total, 0);
  await page.locator('nav a[data-view="import"]').click();
  await page.getByText("Upload history", { exact: true }).first().click();
  const history = page.locator("#unifiedImportHistory");
  const draft = history.getByRole("button", {
    name: "Review synthetic-cafe.csv",
    exact: true,
  });
  await draft.waitFor();
  await draft.press("Enter");
  await page.locator("#transactionImportReview").waitFor();
  if (output) {
    await mkdir(output, { recursive: true });
    await history.screenshot({
      path: join(output, "upload-history-draft.png"),
    });
  }
  const { result } = await fetch(
    main,
    "POST",
    `/api/transaction-imports/${stage.id}/commit`,
    {},
  );
  assert.equal(result.imported, 1);
  await history.getByRole("button", { name: "Refresh history" }).click();
  await history
    .getByRole("button", { name: "View synthetic-cafe.csv", exact: true })
    .waitFor();
  const posted = await fetch(
    main,
    "GET",
    `/api/transactions?q=Demo%20Caf%C3%A9&scopeOwner=${encodeURIComponent(fixture.avery)}`,
  );
  assert.equal(posted.total, 1);
  assert.equal(posted.transactions[0].amount, -19.44);
  const hidden = await fetch(
    main,
    "GET",
    `/api/transactions?q=Demo%20Caf%C3%A9&scopeOwner=${encodeURIComponent(fixture.morgan)}`,
  );
  assert.equal(hidden.total, 0);
  const retry = await fetch(main, "POST", "/api/transaction-imports", body);
  assert.equal(retry.stage.rows[0].duplicate, true);
  const { violations } = await new AxeBuilder({ page })
    .include("#unifiedImportHistory")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  assert.deepEqual(
    violations.map(({ id }) => id),
    [],
  );
  assert.deepEqual(errors, []);
  console.log(
    "Verified profile layout isolation, owner-scoped transaction visibility, CSV stage and commit, duplicate prevention, and React upload history keyboard and Axe checks.",
  );
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    server.kill("SIGTERM");
    await once(server, "exit");
  }
  await rm(data, { recursive: true, force: true });
}
