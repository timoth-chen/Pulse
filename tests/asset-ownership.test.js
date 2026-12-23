const assert = require("node:assert/strict");
const { test } = require("node:test");
const { emptyDb } = require("../backend/src/database/storage");
const {
  captureBalances,
  overview,
} = require("../backend/src/modules/accounts/overview");
const assets = require("../backend/src/modules/accounts/asset-ownership.cts");
const { sync } = require("../backend/src/modules/loans/loan-ledger");
function fixture() {
  const db = emptyDb();
  db.users = ["Avery", "Morgan", "Taylor"].map((name) => ({ name }));
  db.accounts = [
    {
      id: "car",
      name: "Vehicle",
      type: "other",
      person: "Household / Joint",
      owners: ["Avery", "Morgan", "Taylor"],
      ownershipShares: { Avery: 33.33, Morgan: 33.33, Taylor: 33.34 },
      balance: 10000.01,
      balanceAsOf: "2026-11-01",
      assetDetails: { kind: "vehicle", identity: "Vehicle" },
    },
  ];
  db.loans = [
    {
      id: "loan",
      name: "Vehicle financing",
      person: "Avery",
      owners: ["Avery", "Morgan"],
      reportingShares: { Avery: 60, Morgan: 40 },
      balance: 6000.01,
      balanceAsOf: "2026-11-01",
      assetAccountId: "car",
      apr: 0,
      monthlyPayment: 300,
      nextDueDate: "2026-11-15",
    },
  ];
  return db;
}
test("explicit three-person ownership and independently allocated debt conserve every cent; full balances remain recorded", () => {
  const db = fixture();
  assets.validateAccount(db, db.accounts[0]);
  assets.validateLoan(db, db.loans[0]);
  captureBalances(db, "2026-11-01T12:00:00Z");
  const positions = ["Avery", "Morgan", "Taylor"].map((owner) =>
    overview(db, { owner, today: "2026-11-02", period: "all" }),
  );
  assert.deepEqual(
    positions.map((p) => [p.totalAssets, p.totalLiabilities]),
    [
      [3333, 3600.01],
      [3333, 2400],
      [3334.01, 0],
    ],
  );
  assert.equal(
    positions.reduce((sum, p) => sum + Math.round(p.netWorth * 100), 0),
    400000,
  );
  for (const owner of ["", "__joint__"]) {
    const p = overview(db, { owner, today: "2026-11-02", period: "all" });
    assert.equal(p.netWorth, 4000);
    assert.equal(p.history.at(-1).value, 4000);
  }
  assert.equal(
    positions[0].groups.find((g) => g.id === "other").items[0].balance,
    10000.01,
  );
  assert.equal(assets.assetPosition(db, db.accounts[0], "Morgan").equity, 933);
});
test("ownership changes affect later observations without rewriting older balances or inventing history", () => {
  const db = fixture();
  captureBalances(db, "2026-11-01T12:00:00Z");
  db.accounts[0].ownershipShares = { Avery: 50, Morgan: 25, Taylor: 25 };
  captureBalances(db, "2026-11-02T12:00:00Z");
  const chart = overview(db, {
    owner: "Avery",
    today: "2026-11-03",
    period: "all",
    includeAttribution: true,
  });
  assert.deepEqual(
    chart.history.map((row) => row.value),
    [-267.01, 1400, 1400],
  );
  assert.equal(
    chart.attribution.rows.find(
      (row) => row.label === "Ownership allocation changes",
    ).amount,
    1667.01,
  );
  assert.equal(db.accounts[0].balance, 10000.01);
});
test("lease and ownership validation reject incomplete or duplicate financial identities", () => {
  const db = fixture();
  assert.throws(
    () =>
      assets.validateAccount(db, {
        ...db.accounts[0],
        ownershipShares: { Avery: 100 },
      }),
    /100%/,
  );
  assert.throws(
    () =>
      assets.validateLoan(db, {
        ...db.loans[0],
        reportingShares: { Unknown: 100 },
      }),
    /household/,
  );
  assert.throws(
    () =>
      assets.validateLoan(db, { ...db.loans[0], assetAccountId: "missing" }),
    /existing owned asset/,
  );
  const bill = {
    lease: {
      provider: "Synthetic provider",
      identity: "Leased vehicle",
      lessees: ["Avery", "Morgan"],
      buyoutAmount: 12000,
    },
    startDate: "2026-11-01",
    endDate: "2028-10-31",
    frequency: "monthly",
  };
  assets.validateLease(db, bill);
  assert.throws(
    () => assets.validateLease(db, { ...bill, linkedLoanId: "loan" }),
    /cannot also/,
  );
  assert.throws(
    () => assets.validateLease(db, { ...bill, endDate: "" }),
    /contract dates/,
  );
});
test("a matched posted payment reduces shared contractual principal once and preserves historic allocation", () => {
  const db = fixture();
  captureBalances(db, "2026-11-01T12:00:00Z");
  db.bills = [
    {
      id: "payment",
      linkedLoanId: "loan",
      person: "Morgan",
      amount: 300,
      frequency: "monthly",
      nextDueDate: "2026-11-15",
    },
  ];
  db.transactions = [
    { id: "posted", date: "2026-11-15", amount: -300, person: "Morgan" },
  ];
  db.billPayments = [
    { billId: "payment", transactionId: "posted", dueDate: "2026-11-15" },
  ];
  sync(db, "2026-11-15");
  assert.equal(db.loans[0].balance, 5700.01);
  assert.equal(db.loans[0].detectedPayments[0].principal, 300);
  const history = db.balanceHistory.find(
    (row) => row.source === "loan-payment-ledger",
  );
  assert.deepEqual(history.reportingShares, { Avery: 60, Morgan: 40 });
  assert.equal(sync(db, "2026-11-15"), false);
});

test("future purchase assumptions validate a down payment without recording an asset or loan", () => {
  const db = fixture();
  const goal = {
    targetAmount: 12000,
    targetDate: "2027-01-05",
    purchasePlan: {
      kind: "vehicle",
      expectedPrice: 32000,
      apr: 4,
      termMonths: 60,
      monthlyPayment: 400,
    },
  };
  assets.validatePurchasePlan(goal);
  assert.throws(
    () => assets.validatePurchasePlan({ ...goal, targetAmount: 40000 }),
    /expected price/,
  );
  assert.throws(
    () =>
      assets.validatePurchasePlan({
        ...goal,
        purchasePlan: { ...goal.purchasePlan, termMonths: 0 },
      }),
    /whole months/,
  );
  assert.equal(db.accounts.length, 1);
  assert.equal(db.loans.length, 1);
});
