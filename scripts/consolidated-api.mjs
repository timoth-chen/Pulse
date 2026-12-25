import assert from "node:assert/strict";
import { once } from "node:events";
import { copyFile, cp, readdir, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import storage from "../backend/src/database/storage.js";
import verification from "../backend/src/database/verification-storage.js";
import dates from "../backend/src/modules/forecast/dates.js";
import { seedConsolidated } from "./consolidated-fixtures.mjs";
import { createVerificationDirectory, removeVerificationDirectory, startVerificationServer, verificationServerURL } from "./verification-browser.mjs";

const directory = createVerificationDirectory("consolidated-api");
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(new Date());
const { avery, morgan, due, cash, other } = seedConsolidated(directory, today, { interactive: false });
const profiles = ["avery-demo", "morgan-demo"];
const server = startVerificationServer(directory, profiles, [
  "--require", fileURLToPath(new URL("./consolidated-interruption.cjs", import.meta.url)),
]);
const results = [];
try {
  const origin = await verificationServerURL(server);
  async function signin(userId) {
    const response = await fetch(origin + "/api/profiles/select", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId }),
    });
    assert.equal(response.status, 200);
    return response.headers.get("set-cookie").split(";")[0];
  }
  const primary = await signin(profiles[0]);
  const peer = await signin(profiles[1]);
  const request = (path, body, cookie = primary, method = body ? "POST" : "GET") =>
    fetch(origin + "/api/" + path, {
      method, headers: { "Content-Type": "application/json", Cookie: cookie },
      body: body && JSON.stringify(body),
    });
  async function api(...args) {
    const response = await request(...args);
    const data = await response.json();
    assert.ok(response.ok, args[0] + " " + data.error);
    return data;
  }
  const scope = owner => "&scopeOwner=" + encodeURIComponent(owner);
  const agenda = owner => api("bills-agenda?date=" + today + (owner ? scope(owner) : ""));
  const calendar = (date, owner) => api("cash-calendar?month=" + date.slice(0, 7) + "&today=" + today + scope(owner));
  const forecast = owner => api("funds-setup/check?scopeOwner=" + encodeURIComponent(owner), { date: today }, owner === avery ? primary : peer);
  const events = async (owner, label) => (await forecast(owner)).timeline.flatMap(row => row.events).filter(row => row.label === label);
  const transfer = "cash-calendar/transfers";
  const plan = {
    label: "Mirror test", fromPerson: morgan, toPerson: avery, fromAccountId: other.id, toAccountId: cash.id,
    date: due, frequency: "once", amount: 1000,
  };
  assert.equal((await request(transfer, { ...plan, fromAccountId: cash.id })).status, 400);
  const { item } = await api(transfer, plan);
  const path = transfer + "/" + item.id;
  async function mirror(date, amount) {
    for (const [owner, direction, sign] of [[avery, "in", 1], [morgan, "out", -1]]) {
      const bill = (await agenda(owner)).sharedTransfers.find(row => row.id === item.id);
      const event = (await calendar(date, owner)).events.find(row => row.id === item.id);
      for (const row of [bill, event]) assert.deepEqual([row.date, row.amount, row.direction], [date, amount, direction]);
      assert.deepEqual((await events(owner, plan.label)).map(row => row.amount), [sign * amount]);
    }
    const household = (await agenda()).sharedTransfers.filter(row => row.id === item.id);
    assert.deepEqual(household.map(row => row.direction), ["shared"]);
    results.push({ mirror: { date, amount, incoming: amount, outgoing: -amount, household: 0 } });
  }
  await mirror(due, 1000);
  const moved = dates.addDays(due, 2);
  const edit = { revision: item.revision, date: moved, amount: 850 };
  const changes = await Promise.all([request(path, edit, peer, "PUT"), request(path, edit, primary, "PUT")]);
  assert.deepEqual(changes.map(row => row.status).sort(), [200, 409]);
  await mirror(moved, 850);
  await api(path + "/cancel", {}, peer);
  assert.equal((await request(path, edit, primary, "PUT")).status, 409);
  assert.equal((await events(avery, plan.label)).length, 0);

  const imports = "transaction-imports";
  async function stage(merchant, amount, category, account = cash) {
    const csvText = "Date,Merchant,Amount,Category,Account,Owner\n" +
      [today, merchant, amount, category, account.name, account.person].join(",");
    const { stage } = await api(imports, {
      filename: "synthetic-review.csv", format: "bank", csvText,
      bankOptions: { account: account.name, owner: account.person },
    }, account === cash ? primary : peer);
    return stage;
  }
  const commit = (stage, cookie = primary) => api(imports + "/" + stage.id + "/commit", {}, cookie);
  async function checkBill(remaining) {
    const row = (await agenda(avery)).upcoming.find(row => row.id === "utility");
    assert.equal(row?.amount || 0, remaining);
    const entry = (await calendar(due, avery)).events.find(row => row.billId === "utility" && !row.paid);
    assert.equal(entry?.amount || 0, remaining);
    assert.deepEqual((await events(avery, "Demo Hydro")).map(row => row.amount), remaining ? [-remaining] : []);
    results.push({ bill: { outstanding: remaining, forecast: -remaining } });
  }
  await checkBill(100);
  const first = await stage("Demo Hydro", -60, "Utilities");
  await checkBill(100);
  const committed = await commit(first);
  assert.equal(committed.result.billReconciliation.partial, 1);
  await checkBill(40);
  const second = await stage("Demo Hydro", -40, "Utilities");
  const saved = await commit(second);
  assert.equal(saved.result.billReconciliation.paid, 1);
  await checkBill(0);
  for (const amount of [-60, -40]) {
    const replay = await commit(await stage("Demo Hydro", amount, "Utilities"));
    assert.equal(replay.result.imported, 0);
    assert.equal(replay.result.duplicates, 1);
    assert.equal(replay.result.billReconciliation.previouslyReconciled, 1);
  }
  const payments = (await agenda(avery)).paid.filter(row => row.billId === "utility");
  assert.deepEqual(payments.map(row => row.amount).sort(), [40, 60]);
  const payment = payments.find(row => row.amount === 40);
  const correct = "bills/utility/payments/" + payment.id + "/correct";
  await api(correct, { transactionId: payment.transactionId });
  await checkBill(40);
  assert.equal((await api("transactions/" + payment.transactionId)).transaction.amount, -40);
  assert.equal((await request(correct, { transactionId: payment.transactionId })).status, 409);

  const report = owner => api("dashboard?range=month&date=" + today + (owner ? scope(owner) : ""));
  const before = await report();
  const budget = async owner => (await api("budget-workspace?month=" + today.slice(0, 7) + (owner ? scope(owner) : ""))).totals;
  const budgets = await Promise.all(["", avery, morgan].map(budget));
  const incoming = await stage("Demo bulk receipt", 700, "Transfer");
  await commit(incoming);
  const { transactions } = await api("transactions?merchant=Demo%20bulk%20receipt");
  const receipt = transactions.find(row => row.amount === 700);
  const { transaction } = await api("transactions/" + receipt.id);
  const parts = [
    [1000, "Rent", { type: "bill", billId: "demo-rent", dueDate: due }],
    [50, "Utilities", { type: "bill", billId: "demo-web", dueDate: due }],
    [-300, "Travel & Vacation", { type: "claim", claimId: "demo-travel" }],
    [-50, "Dining Out", { type: "claim", claimId: "demo-meal" }],
  ].map(([amount, category, settlement]) => ({ person: avery, amount, category, settlement }));
  const allocation = "transactions/" + receipt.id + "/splits";
  const payload = { splits: parts, splitRevision: transaction.splitRevision };
  await writeFile(join(directory, "interrupt-allocation"), "synthetic");
  assert.equal((await request(allocation, payload, primary, "PUT")).status, 500);
  assert.equal((await api("transactions/" + receipt.id)).transaction.splits?.length || 0, 0);
  assert.deepEqual((await api("reimbursements")).claims.filter(row => row.id.startsWith("demo-")).map(row => row.outstanding).sort((a, b) => a - b), [50, 50, 300, 1000]);
  results.push({ interrupted: 500, originalBankAmount: 700, outstanding: [50, 50, 300, 1000] });
  assert.equal((await request(allocation, { ...payload, splits: parts.slice(1) }, primary, "PUT")).status, 400);
  const attempts = await Promise.all([request(allocation, payload, primary, "PUT"), request(allocation, payload, peer, "PUT")]);
  assert.deepEqual(attempts.map(row => row.status).sort(), [200, 409]);
  const { transaction: allocated } = await api("transactions/" + receipt.id);
  assert.equal(allocated.amount, 700);
  assert.deepEqual(allocated.splits.map(row => row.amount), [1000, 50, -300, -50]);
  const claims = (await api("reimbursements")).claims.filter(row => row.id.startsWith("demo-"));
  assert.deepEqual(claims.map(row => row.outstanding), [0, 0, 0, 0]);
  assert.equal((await agenda(avery)).paid.filter(row => row.billId?.startsWith("demo-")).length, 2);
  for (const owner of [avery, morgan]) {
    for (const label of ["Demo Rent", "Demo Internet"]) assert.equal((await events(owner, label)).length, 0);
  }
  const outgoing = await stage("Demo bulk sender", -700, "Transfer", other);
  await commit(outgoing, peer);
  const sender = (await api("transactions?merchant=Demo%20bulk%20sender")).transactions.find(row => row.amount === -700);
  const link = { fromTransactionId: sender.id, toTransactionId: receipt.id };
  await api("transfer-links", link, peer);
  assert.equal((await request("transfer-links", link)).ok, false);
  const after = await report();
  const reconciledBudgets = await Promise.all(["", avery, morgan].map(budget));
  for (const [index, expected] of budgets.entries()) {
    assert.equal(reconciledBudgets[index].actualExpenses, expected.actualExpenses);
    assert.equal(reconciledBudgets[index].actualIncome, expected.actualIncome);
  }
  const calendarPayments = (await calendar(today, avery)).events.filter(row => row.billId?.startsWith("demo-"));
  assert.ok(calendarPayments.every(row => row.paid));
  assert.equal(calendarPayments.length, 2);
  for (const key of ["income", "spending", "net"]) assert.equal(after[key], before[key]);
  assert.equal(after.movements.incoming - before.movements.incoming, 700);
  assert.equal(after.movements.outgoing - before.movements.outgoing, 700);
  results.push({ allocation: parts.map(row => row.amount), bank: [700, -700], householdNet: 0, duplicateLinkRejected: true });
  const rule = { name: "Synthetic rule", match: { merchant: "Demo Store" }, set: { category: "Groceries" } };
  const unchanged = await api("transaction-rules/preview-draft", rule);
  assert.deepEqual([unchanged.matched, unchanged.total], [2, 0]);
  rule.set.merchant = "New Demo Merchant";
  const draft = await api("transaction-rules/preview-draft", rule);
  assert.deepEqual([draft.matched, draft.total], [2, 2]);
  const { rule: stored } = await api("transaction-rules", rule);
  await api("transaction-rules/" + stored.id + "/apply", { ids: ["purchase"] });
  const preview = await api("transaction-rules/" + stored.id + "/preview", {});
  assert.deepEqual([preview.matched, preview.total], [2, 1]);
  const future = await stage("Demo Store", -22, "Groceries");
  assert.equal(future.rows[0].transaction.displayName, rule.set.merchant);
  results.push({ rule: { matched: 2, changes: [0, 2, 1], future: true } });
  await api("transactions/insurance", { creditKind: "" }, primary, "PUT");
  assert.equal((await report(avery)).movements.insurance, 0);
  await api("transactions/insurance", { creditKind: "insurance" }, primary, "PUT");
  assert.equal((await report(avery)).movements.insurance, 140);
  assert.equal((await request("transactions/purchase", { creditKind: "insurance" }, primary, "PUT")).status, 400);
  results.push({ insurance: 140, explicitClassification: true, invalidDebitRejected: true });
  const external = await api(transfer, {
    ...plan, label: "Outside payment", fromPerson: "", fromAccountId: "", contact: "Demo client", amount: 150,
  });
  assert.ok((await agenda(avery)).sharedTransfers.some(row => row.id === external.item.id && row.direction === "in"));
  assert.equal((await agenda(morgan)).sharedTransfers.some(row => row.id === external.item.id), false);
  assert.equal((await request(transfer + "/" + external.item.id + "/cancel", {}, peer)).status, 404);
  const oneSide = await api(transfer, { ...plan, date: today, label: "Demo first side", amount: 99 });
  await commit(await stage("Demo first side", 99, "Transfer"));
  const evidence = async owner => (await agenda(owner)).sharedTransfers.find(row => row.id === oneSide.item.id);
  assert.equal((await evidence(avery)).recorded, true);
  assert.equal((await evidence(morgan)).remaining, 99);
  assert.equal((await evidence()).counterpartPending, true);
  assert.equal((await events(avery, "Demo first side")).length, 0);
  assert.deepEqual((await events(morgan, "Demo first side")).map(row => row.amount), [-99]);
  results.push({ outsidePayment: "recipient only", oneBankSide: [99, -99], counterpartPending: true });
  const newBill = (name, amount) => api("bills", {
    name, amount, category: "Utilities", person: avery, frequency: "one-time",
    payFromAccountId: cash.id, direction: "incoming", settlementCounterparty: morgan, nextDueDate: due,
  });
  const a = (await newBill("Demo water", 80)).item;
  const b = (await newBill("Demo cable", 40)).item;
  await commit(await stage("Demo combined credit", 120, "Transfer"));
  const combined = (await api("transactions?merchant=Demo%20combined%20credit")).transactions[0];
  const combinedPath = "transactions/" + combined.id;
  const original = (await api(combinedPath)).transaction;
  const allocate = (amount, bill) => ({
    amount, person: avery, category: "Utilities", settlement: { type: "bill", billId: bill.id, dueDate: due },
  });
  const update = (splits, splitRevision) => api(combinedPath + "/splits", { splits, splitRevision }, primary, "PUT");
  const firstSplit = await update([allocate(80, a), allocate(40, b)], original.splitRevision);
  const balances = async () => {
    const rows = (await agenda(avery)).upcoming;
    return [a, b].map(bill => rows.find(row => row.id === bill.id)?.amount ?? 0);
  };
  assert.deepEqual(await balances(), [0, 0]);
  const corrected = await update([allocate(60, a), allocate(40, b), {
    person: avery, amount: 20, category: "Transfer", settlement: { type: "unallocated" },
  }], firstSplit.transaction.splitRevision);
  assert.deepEqual(await balances(), [20, 0]);
  await update([], corrected.transaction.splitRevision);
  assert.deepEqual(await balances(), [80, 40]);
  assert.equal((await api(combinedPath)).transaction.amount, 120);
  results.push({ oneWay: [80, 40], partialCorrection: [20, 0], reversed: [80, 40], original: 120 });
  const exited = once(server, "exit");
  server.kill();
  await exited;
  const restored = createVerificationDirectory("consolidated-restored");
  try {
    execFileSync(process.execPath, [fileURLToPath(new URL("./backup-db.js", import.meta.url))], {
      env: { ...verification.verificationEnvironment(directory), PULSE_VERIFY_PROFILES: JSON.stringify(profiles) },
    });
    const folder = join(directory, "backups");
    const file = (await readdir(folder)).find(name => name.endsWith(".sqlite"));
    await copyFile(join(folder, file), join(restored, "pulse.sqlite"));
    for (const name of ["tax-documents", "ibkr-flex.json"]) {
      await cp(join(folder, file + "." + name), join(restored, name), { recursive: true });
    }
    verification.assertFixtureProfiles(restored, profiles);
    const load = path => {
      const store = new storage.Store(path);
      try { return store.load(); } finally { store.close(); }
    };
    const original = load(directory);
    const copy = load(restored);
    assert.deepEqual(copy, original);
    assert.equal(copy.transactions.find(row => row.id === receipt.id).splits.length, 4);
    assert.equal(copy.transferLinks.filter(row => row.kind === "household-settlement").length, 1);
    assert.equal(copy.bills.find(row => row.id === "utility").paymentCorrections.length, 1);
    assert.equal(copy.billPayments.filter(row => row.billId === "utility").length, 1);
    assert.equal(copy.scheduledTransfers.filter(row => row.id === item.id).length, 1);
    results.push({ verifiedBackup: true, equivalentRecords: true, allocations: 4, corrections: 1, transferLinks: 1 });
  } finally {
    removeVerificationDirectory(restored);
  }
  await writeFile(process.argv[2], JSON.stringify(results, null, 2));
  console.log("Verified mirrored obligations, staged payments, reciprocal allocation, rule counts and explicit credit classification.");
} finally {
  if (server.exitCode === null && server.signalCode === null) {
    const exited = once(server, "exit");
    server.kill();
    await exited;
  }
  removeVerificationDirectory(directory);
}
