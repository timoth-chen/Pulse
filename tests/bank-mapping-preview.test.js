"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const installRoutes = require("../backend/src/modules/imports/routes");
const { canonicalBankCsv } = require("../backend/src/modules/imports/bank-csv");
const { stageCsv } = require("../backend/src/modules/transactions/workflow");

const bankOptions = { account: "Synthetic Card", owner: "Avery Demo" };
const user = { id: "avery", name: "Avery Demo" };
const card = {
  id: "card",
  name: bankOptions.account,
  type: "credit",
  person: user.name,
};

function preview(csvText, options = bankOptions, scopeOwner = user.name) {
  const db = {
    users: [user, { id: "morgan", name: "Morgan Demo" }],
    accounts: [card],
    transactions: [],
    transactionImports: [],
    importFormats: [],
  };
  const before = structuredClone(db);
  const handlers = new Map();
  const route = (path, auth, handle) => handlers.set(path, { auth, handle });
  const requireAuth = () => {};
  installRoutes(
    { get: route, post: route, put: route, delete: route, patch: route },
    {
      requireAuth,
      getDb: () => db,
      readDb: () => assert.fail("Preview must use a read-only view"),
      saveDb: () => assert.fail("Preview must not persist"),
    },
  );
  const response = {
    code: 200,
    status(code) {
      this.code = code;
      return this;
    },
    json(value) {
      this.value = value;
    },
  };
  const { auth, handle } = handlers.get("/api/import-mapping-preview");
  assert.equal(auth, requireAuth);
  handle(
    {
      body: { csvText, bankOptions: options },
      query: { scopeOwner, importOwner: scopeOwner },
      user,
    },
    response,
  );
  assert.deepEqual(db, before);
  return response;
}

test("the bank mapping preview and staging share canonical dates, amounts and descriptions", () => {
  const samples = [
    [
      "Date,Description,Amount\n2026-09-01,Demo Store,-12.34",
      bankOptions,
      ["2026-09-01", "Demo Store", -12.34],
    ],
    [
      "Date,Description,Debit,Credit\n2026-09-01,Demo Refund,,15.70",
      bankOptions,
      ["2026-09-01", "Demo Refund", 15.7],
    ],
    [
      "Date,Date Processed,Description,Card Member,Account #,Amount\n1 Sep 2026,2 Sep 2026,Demo Store,Demo,0000,12.34",
      bankOptions,
      ["2026-09-01", "Demo Store", -12.34],
    ],
    [
      "Date,Description,Sub Description,Status,Type of Transaction,Amount,Associated Card Number\n2026-09-01,Demo Store,Test,Posted,Debit,11.25,0000",
      bankOptions,
      ["2026-09-01", "Demo Store", -11.25],
    ],
    [
      "09/01/2026,PAYMENT RECEIVED,,42.19,120.00",
      bankOptions,
      ["2026-09-01", "PAYMENT RECEIVED", 42.19],
    ],
    [
      "When,Text,Value\n08/09/2026,Demo Store,3.25",
      {
        ...bankOptions,
        dateFormat: "dmy",
        amountSign: "inverted",
        columns: { date: "When", merchant: "Text", amount: "Value" },
      },
      ["2026-09-08", "Demo Store", -3.25],
    ],
  ];
  for (const [csv, options, expected] of samples) {
    const response = preview(csv, options);
    assert.equal(response.code, 200, response.value?.error);
    const [{ date, description, amount, error }] = response.value.rows;
    assert.deepEqual([date, description, amount, error], [...expected, ""]);
    const canonical = canonicalBankCsv(csv, options);
    const [{ original }] = stageCsv(canonical.csvText, "", [], []).rows;
    assert.deepEqual(
      [original.date, original.merchant, original.amount],
      expected,
    );
  }
});

test("mapping errors distinguish ambiguous dates, conflicting columns and invalid rows", () => {
  assert.match(
    preview("Date,Description,Amount\n09/01/2026,Demo Store,1.23").value.error,
    /Ambiguous bank dates/,
  );
  const csv = "Date,Description,Value\n2026-09-01,Demo Store,1.23";
  assert.match(
    preview(csv, { columns: { debit: "Value", credit: "Value" } }).value.error,
    /different columns/,
  );
  assert.match(
    preview(csv, { columns: [] }).value.error,
    /valid CSV column mappings/,
  );
  assert.match(preview(csv).value.error, /Map Date, Description/);
  assert.equal(
    preview("Date,Description,Amount\n2026-02-30,Demo Store,bad").value.rows[0]
      .error,
    "Invalid date or amount",
  );
});

test("preview supports mapping before a destination and validates a chosen card in scope", () => {
  const csv = "09/01/2026,PAYMENT RECEIVED,,42.19,120.00";
  assert.equal(preview(csv, {}).value.rows[0].amount, 42.19);
  assert.equal(preview(csv, bankOptions, "Morgan Demo").code, 400);
  const many =
    "Date,Description,Amount\n" +
    Array.from({ length: 8 }, (_, i) => `2026-09-01,Demo ${i},-1.25`).join(
      "\n",
    );
  assert.equal(preview(many, {}).value.rows.length, 3);
});
