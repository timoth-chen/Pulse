import assert from "node:assert/strict";
import { once } from "node:events";
import { writeFile, cp, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import verification from "../backend/src/database/verification-storage.js";
import { fileURLToPath } from "node:url";
import dates from "../backend/src/modules/forecast/dates.js";
import storage from "../backend/src/database/storage.js";
import { pdf, providerXml, seedCompletion, taxId } from "./mandatory-completion-fixtures.mjs";
import { createVerificationDirectory, removeVerificationDirectory, startVerificationServer, verificationServerURL } from "./verification-browser.mjs";

const directory = createVerificationDirectory("mandatory-api");
const otherDirectory = createVerificationDirectory("mandatory-api-separate");
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(new Date());
const { avery, morgan, due, year } = seedCompletion(directory, today);
const otherStore = new storage.Store(otherDirectory);
const otherDb = otherStore.load();
otherDb.users.push({ id: "separate-review", name: "Separate Demo" });
otherStore.save(otherDb);
otherStore.close();
const profiles = ["avery-demo", "morgan-demo"];
const blockProviders = fileURLToPath(new URL("./mandatory-completion-provider.cjs", import.meta.url));
let server;
let other;
const results = [];
const snapshot = () => {
  const store = new storage.Store(directory);
  try { return store.load(); } finally { store.close(); }
};
const start = () => startVerificationServer(directory, profiles, ["--require", blockProviders]);
async function stop(process) {
  if (process && process.exitCode === null && process.signalCode === null) {
    const exited = once(process, "exit");
    process.kill();
    await exited;
  }
}
try {
  server = start();
  other = startVerificationServer(otherDirectory, ["separate-review"]);
  let origin = await verificationServerURL(server);
  const separateOrigin = await verificationServerURL(other);
  const request = (path, method = "GET", body, cookie, target = origin) => fetch(target + path, {
    method, headers: { "Content-Type": "application/json", ...(cookie && { Cookie: cookie }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  async function signin(userId, target) {
    const response = await request("/api/profiles/select", "POST", { userId }, undefined, target);
    assert.equal(response.status, 200);
    return response.headers.get("set-cookie").split(";")[0];
  }
  const primary = await signin(profiles[0]);
  const peer = await signin(profiles[1]);
  const external = await signin("separate-review", separateOrigin);
  async function check(label, expected, path, method = "GET", body, cookie = primary, target) {
    const response = await request(path, method, body, cookie, target);
    assert.equal(response.status, expected, label);
    results.push({ label, status: response.status });
    return response;
  }
  const baseTransactions = snapshot().transactions;
  const bill = "/api/bills/completion-bill";
  const correct = bill + "/payments/completion-payment/correct";
  const calendar = `/api/cash-calendar?month=${due.slice(0, 7)}&today=${today}`;
  const agenda = `/api/bills-agenda?date=${today}&days=30`;
  const savedSchedule = snapshot().bills.find(row => row.id === "completion-bill").nextDueDate;
  const fore = { start: today, end: dates.addDays(today, 20), opening: 1000, accountId: "completion-cash", buffer: 0 };
  const forecast = () => request("/api/funds-check", "POST", fore, primary).then(response => response.json());
  assert.equal((await forecast()).timeline.find(row => row.date === due).events.some(row => row.kind === "Bill"), false);
  await check("Bill correction requires a session", 401, correct, "POST", {}, "");
  await check("Incorrect owner scope cannot change hidden bill", 404, correct + `?scopeOwner=${encodeURIComponent(morgan)}`, "POST", {});
  await check("Separate household cannot correct bill", 404, correct, "POST", {}, external, separateOrigin);
  const reversal = await Promise.all([request(correct, "POST", {}, primary), request(correct, "POST", {}, peer)]);
  assert.deepEqual(reversal.map(response => response.status).sort(), [200, 409]);
  results.push({ label: "Concurrent bill correction: one success and one conflict", statuses: [200, 409] });
  await check("Repeated correction is rejected", 409, correct, "POST", {});
  const after = snapshot();
  assert.equal(after.bills.find(row => row.id === "completion-bill").nextDueDate, savedSchedule);
  assert.equal(after.bills.find(row => row.id === "completion-bill").paymentCorrections.length, 1);
  assert.equal((await forecast()).timeline.find(row => row.date === due).events.find(row => row.kind === "Bill").amount, -125);
  assert.equal((await request(agenda, "GET", undefined, primary).then(r => r.json())).upcoming.find(row => row.id === "completion-bill").amount, 125);
  assert.equal((await request(calendar, "GET", undefined, primary).then(r => r.json())).events.find(row => row.billId === "completion-bill").amount, 125);
  assert.deepEqual(after.transactions, baseTransactions);
  results.push({ label: "Bill oracle", due, scheduledCAD: 125, forecastMovementCAD: -125, ledgerUnchanged: true });

  const reports = "/api/report-views";
  const saved = reports + "/completion-report";
  const update = { revision: 1, name: "Synthetic renamed", config: { period: "yearly", from: today, to: today, category: "Utilities" } };
  const copy = await (await check("Create an independent saved copy", 200, reports, "POST", update)).json();
  assert.notEqual(copy.item.id, "completion-report");
  await check("Other profile cannot rename report", 404, saved, "PUT", update, peer);
  await check("Separate household cannot rename report", 404, saved, "PUT", update, external, separateOrigin);
  await check("Missing report revision conflicts", 409, saved, "PUT", { name: "Incomplete" });
  await check("Invalid report name leaves original", 400, saved, "PUT", { ...update, name: " " });
  const edits = await Promise.all([request(saved, "PUT", update, primary), request(saved, "PUT", update, primary)]);
  assert.deepEqual(edits.map(response => response.status).sort(), [200, 409]);
  const modified = await edits.find(response => response.ok).json();
  assert.equal(modified.item.id, "completion-report");
  assert.deepEqual(modified.item.config, update.config);
  await check("Stale deletion conflicts", 409, saved + "?revision=1", "DELETE");
  await check("Other profile cannot delete report", 404, saved + "?revision=2", "DELETE", undefined, peer);
  await check("Owner deletes an explicit copy", 200, reports + "/" + copy.item.id + "?revision=1", "DELETE");

  const doc = `/api/tax-documents/${year}/${taxId}`;
  const unknown = `/api/tax-documents/${year}/synthetic-invalid`;
  const draft = { revision: 0, type: "Notice of assessment", outcome: "refund", amount: 87.5 };
  const original = await check("Download current synthetic PDF", 200, doc);
  assert.equal(original.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(Buffer.from(await original.arrayBuffer()), pdf("original"));
  await check("Anonymous tax replacement blocked", 401, doc, "PUT", draft, "");
  await check("Malformed tax record identifier rejected", 404, unknown, "DELETE");
  await check("Separate household cannot access document", 404, doc, "GET", undefined, external, separateOrigin);
  await check("Owner view filters tax removal", 404, doc + `?revision=0&scopeOwner=${encodeURIComponent(morgan)}`, "DELETE");
  await check("Malformed replacement leaves original", 400, doc, "PUT", { ...draft, data: "bm90LXBkZg==" });
  const metadata = await (await check("Correct metadata", 200, doc, "PUT", draft)).json();
  assert.equal(metadata.item.amount, 87.5);
  assert.deepEqual(Buffer.from(await (await request(doc, "GET", undefined, primary)).arrayBuffer()), pdf("original"));
  const replace = { ...draft, revision: 1, filename: "../replacement.pdf", data: pdf("replacement").toString("base64") };
  const replacements = await Promise.all([request(doc, "PUT", replace, primary), request(doc, "PUT", replace, primary)]);
  assert.deepEqual(replacements.map(response => response.status).sort(), [200, 409]);
  assert.equal((await replacements.find(response => response.ok).json()).item.filename, "replacement.pdf");

  const flex = "/api/ibkr/connections/completion-flex";
  const portfolio = () => snapshot().accounts.find(row => row.id === "completion-flex");
  await check("Another profile cannot initiate connected retrieval", 400, flex + "/sync", "POST", {}, peer);
  assert.equal(portfolio().balance, 20);
  const retrieved = await (await check("Authorized synthetic retrieval stages a review", 200, flex + "/sync", "POST", {})).json();
  assert.equal(retrieved.result.status, "review");
  const stageId = retrieved.result.stageId;
  const stage = "/api/investments/imports/" + stageId;
  const source = await check("Original evidence retained before approval", 200, stage + "/source");
  assert.equal(await source.text(), providerXml);
  await check("Other profile cannot download Flex evidence", 400, stage + "/source", "GET", undefined, peer);
  await check("Separate household cannot approve Flex evidence", 400, stage + "/commit", "POST", { verified: true }, external, separateOrigin);
  const same = await (await check("Manual XML reopens the same financial draft", 200, "/api/investments/imports", "POST", {
    accountId: "completion-flex", name: "synthetic-flex.xml", data: Buffer.from(providerXml).toString("base64"),
  })).json();
  assert.equal(same.stage.id, stageId);
  for (const [key, expected] of Object.entries({ valueCAD: 36, stockCAD: 28, cashCAD: 7, accruedCAD: 1 }))
    assert.equal(same.stage.flex[key], expected);
  assert.equal(portfolio().balance, 20);
  await check("Reject approval without explicit confirmation", 400, stage + "/commit", "POST", {});
  await stop(server);
  const recovery = createVerificationDirectory("mandatory-recovery");
  let restored;
  try {
    execFileSync(process.execPath, [fileURLToPath(new URL("./backup-db.js", import.meta.url))], {
      env: { ...verification.verificationEnvironment(directory), PULSE_VERIFY_PROFILES: JSON.stringify(profiles) },
    });
    const folder = join(directory, "backups");
    const source = join(folder, (await readdir(folder)).find(name => name.endsWith(".sqlite")));
    await cp(source, join(recovery, "pulse.sqlite"));
    for (const file of ["tax-documents", "ibkr-flex.json", "investment-documents"]) {
      await cp(source + "." + file, join(recovery, file), { recursive: true });
    }
    verification.assertFixtureProfiles(recovery, profiles);
    const copy = new storage.Store(recovery, { requireExisting: true });
    try {
      assert.deepEqual(copy.load(), snapshot());
      assert.equal(copy.sql.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
    } finally {
      copy.close();
    }
    assert.deepEqual(await readFile(join(recovery, "ibkr-flex.json")), await readFile(join(directory, "ibkr-flex.json")));
    restored = startVerificationServer(recovery, profiles, ["--require", blockProviders]);
    const recovered = await verificationServerURL(restored);
    const read = async path => {
      const response = await request(path, "GET", undefined, primary, recovered);
      assert.equal(response.status, 200);
      return response;
    };
    assert.deepEqual(Buffer.from(await (await read(doc)).arrayBuffer()), pdf("replacement"));
    assert.equal(await (await read(stage + "/source")).text(), providerXml);
    assert.equal((await (await read(reports)).json()).items.find(row => row.id === "completion-report").revision, 2);
    results.push({ label: "Candidate recovery", reportRevision: 2, activeTaxRevision: 2, flexDraft: true, settingsEqual: true, recordsEqual: true });
  } finally {
    await stop(restored);
    removeVerificationDirectory(recovery);
  }
  server = start();
  origin = await verificationServerURL(server);
  await check("Removing a connection preserves its draft", 200, flex, "DELETE");
  assert.equal(portfolio().balance, 20);
  const approval = await Promise.all([request(stage + "/commit", "POST", { verified: true }, primary), request(stage + "/commit", "POST", { verified: true }, primary)]);
  assert.deepEqual(approval.map(response => response.status).sort(), [200, 400]);
  assert.equal(portfolio().balance, 36);
  assert.equal(portfolio().investmentAccruedIncomeCAD, 1);
  assert.deepEqual(portfolio().investmentCash.balances, [{ currency: "USD", amount: 5 }]);
  assert.equal(snapshot().holdings.find(row => row.accountId === "completion-flex").costBasis, null);
  assert.equal(snapshot().investmentActivities.filter(row => row.accountId === "completion-flex").length, 1);
  results.push({ label: "Flex oracle", openingCAD: 20, closingCAD: 36, closingCashCAD: 7, marketValueCAD: 28, accruedCAD: 1, costBasis: null });

  await stop(server);
  server = start();
  origin = await verificationServerURL(server);
  assert.deepEqual(Buffer.from(await (await check("Replacement persists across restart", 200, doc)).arrayBuffer()), pdf("replacement"));
  await check("Legacy tax revision cannot remove replacement", 409, doc + "?revision=0", "DELETE");
  await check("Scope-appropriate removal", 200, doc + "?revision=2", "DELETE");
  await check("Repeated removal is rejected", 404, doc + "?revision=2", "DELETE");
  await check("Removed bytes cannot be downloaded", 404, doc);
  const remaining = await (await request(reports, "GET", undefined, primary)).json();
  assert.equal(remaining.items.find(row => row.id === "completion-report").revision, 2);
  assert.equal(snapshot().bills.find(row => row.id === "completion-bill").paymentCorrections.length, 1);
  assert.equal(portfolio().balance, 36);
  assert.deepEqual(snapshot().transactions, baseTransactions);
  if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(results, null, 2) + "\n");
  console.log(`Passed ${results.length} recorded synthetic API and financial checks.`);
} finally {
  await Promise.all([stop(server), stop(other)]);
  removeVerificationDirectory(directory);
  removeVerificationDirectory(otherDirectory);
}
