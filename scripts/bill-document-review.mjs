import assert from "node:assert/strict";
import { once } from "node:events";
import { writeFileSync, readFileSync, cpSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import storage from "../backend/src/database/storage.js";
import verification from "../backend/src/database/verification-storage.js";
import { billFixtures, seedBillDocuments } from "./bill-document-fixtures.mjs";
import { createVerificationDirectory, removeVerificationDirectory, startVerificationServer, verificationServerURL } from "./verification-browser.mjs";

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(new Date());
const directory = createVerificationDirectory("bill-documents");
const separate = createVerificationDirectory("bill-separate");
const { avery, morgan, due, cash } = seedBillDocuments(directory, today);
const isolated = new storage.Store(separate);
const independent = isolated.load();
independent.users.push({ id: "external", name: "Separate Demo" });
isolated.save(independent);
isolated.close();
const fixtures = billFixtures(today);
const profiles = ["avery-demo", "morgan-demo"];
const server = startVerificationServer(directory, profiles, ["--require", fileURLToPath(new URL("./consolidated-interruption.cjs", import.meta.url))]);
const external = startVerificationServer(separate, ["external"]);
const results = [];
try {
  const [origin, other] = await Promise.all([verificationServerURL(server), verificationServerURL(external)]);
  const req = (url, path, cookie, body) => fetch(url + "/api/" + path, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", ...(cookie && { Cookie: cookie }) },
    body: body && JSON.stringify(body),
  });
  async function login(url, userId) {
    const response = await req(url, "profiles/select", null, { userId });
    assert.equal(response.status, 200);
    return response.headers.get("set-cookie").split(";")[0];
  }
  const primary = await login(origin, profiles[0]);
  const peer = await login(origin, profiles[1]);
  const third = await login(other, "external");
  async function check(label, status, path, body, cookie = primary, url = origin) {
    const response = await req(url, path, cookie, body);
    assert.equal(response.status, status, label + " " + (response.ok ? "" : await response.text()));
    results.push({ label, status });
    return response;
  }
  const read = async path => (await check("Read " + path.split("?")[0], 200, path)).json();
  const root = "bill-documents";
  const scope = "?scopeOwner=" + encodeURIComponent(avery);
  const wrong = "?scopeOwner=" + encodeURIComponent(morgan);
  const body = key => ({ person: avery, data: fixtures[key].toString("base64"), name: key + ".pdf" });
  const upload = async key => (await (await check("Stage " + key, 200, root + scope, body(key))).json()).item;
  const approve = (row, action, extra = {}) => ({
    action, confirmed: true, revision: row.revision, fields: row.fields, accountId: cash.id,
    frequency: "monthly", category: "Utilities", ...extra,
  });
  const decision = row => root + "/" + row.id + "/decision";
  const agenda = () => read("bills-agenda?date=" + today);
  const calendar = () => read("cash-calendar?month=" + due.slice(0, 7) + "&today=" + today);
  const forecast = async () => (await (await check("Cash Outlook", 200, "funds-setup/check" + scope, { date: today })).json()).timeline.flatMap(row => row.events);
  const amount = async id => (await agenda()).upcoming.find(row => row.id === id && row.date === due)?.amount || 0;
  const store = () => {
    const db = new storage.Store(directory);
    try { return db.load(); } finally { db.close(); }
  };
  await check("Anonymous list", 401, root, undefined, "");
  await check("Anonymous upload", 401, root, body("utility"), "");
  await check("Invalid base64", 400, root, { ...body("utility"), data: "invalid" });
  await check("Malformed PDF", 400, root, { ...body("utility"), data: Buffer.from("%PDF-1.5").toString("base64") });
  await check("Malformed image", 400, root, { ...body("utility"), data: Buffer.from("89504e470d0a1a0a", "hex").toString("base64") });
  await check("Foreign owner scope", 400, root + wrong, body("utility"));
  const before = store();
  const uploads = await Promise.all([1, 2].map(() => req(origin, root + scope, primary, body("utility"))));
  assert.deepEqual(uploads.map(row => row.status).sort(), [200, 409]);
  results.push({ label: "Concurrent duplicate upload", statuses: [200, 409] });
  const utility = (await uploads.find(row => row.ok).json()).item;
  assert.deepEqual([utility.fields.provider, utility.fields.amount, utility.fields.dueDate], ["Demo Energy", 100, due]);
  assert.equal(store().bills.length, before.bills.length);
  assert.deepEqual(store().transactions, before.transactions);
  const file = root + "/" + utility.id + "/source";
  await check("No anonymous download", 401, file, undefined, "");
  await check("No other profile download", 404, file, undefined, peer);
  await check("No other scope download", 404, file + wrong);
  await check("No other household download", 404, file, undefined, third, other);
  await check("Other household session rejected", 401, file, undefined, third);
  await check("No other profile approval", 404, decision(utility), approve(utility, "create"), peer);
  await check("No anonymous approval", 401, decision(utility), approve(utility, "create"), "");
  await check("Wrong scope approval", 404, decision(utility) + wrong, approve(utility, "create"));
  await check("Stale revision", 409, decision(utility), approve(utility, "create", { revision: 0 }));
  await check("No other household approval", 404, decision(utility), approve(utility, "create"), third, other);
  await check("No approval without explicit confirmation", 400, decision(utility), approve(utility, "create", { confirmed: false }));
  await check("Wrong account rejected", 400, decision(utility), approve(utility, "create", { accountId: "peer-cash" }));
  await check("Invalid date", 400, decision(utility), approve(utility, "create", { fields: { ...utility.fields, dueDate: "2026-02-30" } }));
  await check("Unsupported currency", 400, decision(utility), approve(utility, "create", { fields: { ...utility.fields, currency: "USD" } }));
  await check("Subcent precision", 400, decision(utility), approve(utility, "create", { fields: { ...utility.fields, amount: 1.234 } }));
  await check("Duplicate source", 409, root, body("utility"));
  const simultaneous = await Promise.all([1, 2].map(() => req(origin, decision(utility), primary, approve(utility, "create"))));
  assert.deepEqual(simultaneous.map(row => row.status).sort(), [200, 409]);
  results.push({ label: "Concurrent approval", statuses: [200, 409] });
  const created = await simultaneous.find(row => row.ok).json();
  const bill = created.billId;
  assert.equal(await amount(bill), 100);
  assert.equal((await calendar()).events.find(row => row.billId === bill).amount, 100);
  assert.equal((await forecast()).find(row => row.label === "Demo Energy").amount, -100);
  assert.equal(store().billPayments.filter(row => row.billId === bill).length, 0);
  assert.deepEqual(Buffer.from(await (await check("Original retained", 200, file)).arrayBuffer()), fixtures.utility);
  await check("Repeated approval", 409, decision(utility), approve(utility, "create"));
  const stage = async (debit, merchant = "Demo Energy") => {
    const response = await check("Stage bank transaction", 200, "transaction-imports", {
      filename: "synthetic.csv", format: "bank", csvText: "Date,Merchant,Amount,Category,Account,Owner\n" +
        [today, merchant, debit, "Utilities", cash.name, avery].join(","),
      bankOptions: { account: cash.name, owner: avery },
    });
    const row = (await response.json()).stage;
    return (await (await check("Approve bank transaction", 200, "transaction-imports/" + row.id + "/commit", {})).json()).result;
  };
  await stage(-60);
  assert.equal(await amount(bill), 40);
  assert.equal((await calendar()).events.find(row => row.billId === bill && !row.paid).amount, 40);
  assert.equal((await forecast()).find(row => row.label === "Demo Energy").amount, -40);
  await stage(-40);
  assert.equal(await amount(bill), 0);
  assert.equal((await stage(-40)).duplicates, 1);
  const payment = (await agenda()).paid.find(row => row.billId === bill && row.amount === 40);
  await check("Reopen partial obligation", 200, "bills/" + bill + "/payments/" + payment.id + "/correct", { transactionId: payment.transactionId });
  assert.equal(await amount(bill), 40);
  assert.equal(store().transactions.find(row => row.id === payment.transactionId).amount, -40);
  results.push({ label: "Document to payment to reversal", outstanding: [100, 40, 0, 40] });
  const recurring = await upload("recurring");
  await check("Avoid repeated provider", 409, decision(recurring), approve(recurring, "create"));
  await check("Update only this occurrence", 200, decision(recurring), approve(recurring, "update", { billId: "document-power" }));
  const power = store().bills.find(row => row.id === "document-power");
  assert.equal(power.amount, 65);
  assert.deepEqual(power.occurrenceAmounts, { [due]: 78.25 });
  assert.equal(await amount(power.id), 78.25);
  await stage(-78.25, "Demo Power");
  assert.equal(await amount(power.id), 0);
  assert.equal(store().billPayments.filter(row => row.billId === power.id).length, 1);
  results.push({ label: "Variable occurrence matched against posted evidence", expected: 78.25, outstanding: 0 });
  const overlap = await upload("overlap");
  await check("Overlapping statement", 409, decision(overlap), approve(overlap, "update", { billId: power.id }));
  const ambiguous = await upload("ambiguous");
  assert.equal(ambiguous.fields.amount, undefined);
  await check("Ambiguous amount", 400, decision(ambiguous), approve(ambiguous, "create"));
  await check("Reject without posting", 200, decision(ambiguous), { revision: 1, action: "reject" });
  const attachment = await upload("attach");
  await check("Attachment only", 200, decision(attachment), approve(attachment, "attach", { billId: power.id }));
  assert.ok(!store().bills.some(row => row.name === "Demo Attachment"));
  const card = await upload("card");
  assert.equal(card.fields.statementBalance, 300);
  assert.equal(card.fields.minimum, 25);
  const prior = store().accounts.find(row => row.id === "document-card");
  await check("No card to utility conversion", 400, decision(card), approve(card, "create", {
    fields: { ...card.fields, kind: "utility", amount: 300 },
  }));
  await check("Apply card statement", 200, decision(card), approve(card, "card", { accountId: prior.id }));
  const updated = store().accounts.find(row => row.id === prior.id);
  assert.deepEqual([updated.balance, updated.statementBalance, updated.minimumPayment], [360, 300, 25]);
  assert.equal((await agenda()).upcoming.find(row => row.id === prior.id && row.date === due).amount, 300);
  assert.equal((await calendar()).events.find(row => row.paymentAccountId === prior.id && row.date === due)?.amount, 300);
  const dueDay = (await (await check("Card forecast", 200, "funds-setup/check" + scope, { date: today })).json()).timeline.find(row => row.date === due);
  assert.ok(dueDay.events.some(row => row.amount === -300));
  results.push({ label: "Statement vs current balance", current: 360, due: 300, minimum: 25 });
  const interrupted = await upload("interrupted");
  writeFileSync(join(directory, "interrupt-document"), "synthetic");
  await check("Interrupted approval", 500, decision(interrupted), approve(interrupted, "create"));
  assert.ok(!store().bills.some(row => row.name === "Demo Interrupted"));
  assert.equal(store().billDocuments.find(row => row.id === interrupted.id).status, "review");
  await check("Retry succeeds", 200, decision(interrupted), approve(interrupted, "create"));
  assert.equal(store().bills.filter(row => row.name === "Demo Interrupted").length, 1);
  assert.deepEqual(readFileSync(join(directory, "imports", "bill-documents", utility.id)), fixtures.utility);
  assert.equal(Object.hasOwn(await read("export"), "billDocuments"), false);
  const stopped = once(server, "exit");
  server.kill();
  await stopped;
  const recovered = createVerificationDirectory("document-recovery");
  let restart;
  try {
    execFileSync(process.execPath, [fileURLToPath(new URL("./backup-db.js", import.meta.url))], {
      env: { ...verification.verificationEnvironment(directory), PULSE_VERIFY_PROFILES: JSON.stringify(profiles) },
    });
    const backups = join(directory, "backups");
    const snapshot = join(backups, readdirSync(backups).find(name => name.endsWith(".sqlite")));
    cpSync(snapshot, join(recovered, "pulse.sqlite"));
    cpSync(snapshot + ".imports", join(recovered, "imports"), { recursive: true });
    verification.assertFixtureProfiles(recovered, profiles);
    const reopened = new storage.Store(recovered, { requireExisting: true });
    try {
      assert.deepEqual(reopened.load(), store());
    } finally {
      reopened.close();
    }
    restart = startVerificationServer(recovered, profiles);
    const restored = await verificationServerURL(restart);
    const session = await login(restored, profiles[0]);
    const response = await check("Restored agenda", 200, "bills-agenda?date=" + today, undefined, session, restored);
    assert.equal((await response.json()).upcoming.find(row => row.id === bill && row.date === due).amount, 40);
    for (const row of store().billDocuments) {
      const source = await check("Restored original", 200, root + "/" + row.id + "/source", undefined, session, restored);
      assert.deepEqual(Buffer.from(await source.arrayBuffer()), fixtures[row.name.split(".")[0]]);
    }
    await check("Recovered approval cannot replay", 409, decision(utility), approve(utility, "create"), session, restored);
    results.push({ label: "Candidate recovery", outstanding: 40, originals: store().billDocuments.length, recordsEqual: true });
  } finally {
    if (restart && restart.exitCode === null && restart.signalCode === null) {
      const exited = once(restart, "exit");
      restart.kill();
      await exited;
    }
    removeVerificationDirectory(recovered);
  }
  writeFileSync(process.argv[2], JSON.stringify(results, null, 2));
  console.log("Verified", results.length, "document, authorization and reconciliation checks.");
} finally {
  for (const [process, dir] of [[server, directory], [external, separate]]) {
    if (process.exitCode === null && process.signalCode === null) {
      const exited = once(process, "exit");
      process.kill();
      await exited;
    }
    removeVerificationDirectory(dir);
  }
}
