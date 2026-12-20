const test = require("node:test");
const assert = require("node:assert/strict");
const source = require("../backend/src/modules/savings/goal-activity.cts");
const compiled = require("../backend/dist/modules/savings/goal-activity.cjs");
const goal = {
  id: "goal",
  name: "Synthetic savings",
  person: "Demo Owner",
  currentAmount: 8350,
};
const account = { id: "cash", name: "Demo savings", person: "Demo Owner" };
const date = "2026-12-19";
const now = () => "2026-12-19T12:00:00.000Z";
function ids() {
  let count = 0;
  return () => `synthetic-${++count}`;
}

for (const [label, domain] of [
  ["source", source],
  ["compiled", compiled],
]) {
  test(`${label} goal allocations and purchases preserve cents, signed activity and the exact posted relationship`, () => {
    const original = { ...goal };
    const contribution = domain.prepareAllocation(
      goal,
      account,
      { amount: 100.01, date, accountId: account.id },
      ids(),
    );
    assert.equal(contribution.goalAmount, 8450.01);
    assert.equal(contribution.event.amount, 100.01);
    assert.equal(contribution.event.kind, "contribution");
    assert.equal(contribution.event.transactionId, undefined);
    const withdrawal = domain.prepareAllocation(
      goal,
      undefined,
      { amount: -20.02, date },
      ids(),
    );
    assert.equal(withdrawal.goalAmount, 8329.98);
    assert.equal(withdrawal.event.kind, "withdrawal");
    const purchase = domain.preparePurchase(
      goal,
      account,
      {
        amount: 50.03,
        date,
        merchant: "Synthetic purchase",
        category: "Groceries",
      },
      "Demo Owner",
      ids(),
      now,
    );
    assert.equal(purchase.goalAmount, 8299.97);
    assert.equal(purchase.transaction.amount, -50.03);
    assert.equal(purchase.transaction.accountId, account.id);
    assert.equal(purchase.event.transactionId, purchase.transaction.id);
    assert.equal(purchase.event.amount, purchase.transaction.amount);
    assert.equal(purchase.transaction.isTransfer, false);
    assert.equal(purchase.transaction.person, goal.person);
    assert.deepEqual(goal, original);
    assert.throws(
      () =>
        domain.prepareAllocation(
          goal,
          undefined,
          { amount: -9000, date },
          ids(),
        ),
      /cannot exceed/,
    );
    assert.throws(
      () =>
        domain.prepareAllocation(
          goal,
          undefined,
          { amount: 20, date: "2026-02-30" },
          ids(),
        ),
      /valid goal/,
    );
    assert.throws(
      () =>
        domain.preparePurchase(
          goal,
          account,
          {
            amount: 9000,
            date,
            merchant: "Synthetic purchase",
            category: "Groceries",
          },
          "Demo Owner",
          ids(),
          now,
        ),
      /available balance/,
    );
    assert.throws(
      () =>
        domain.preparePurchase(
          goal,
          undefined,
          {
            amount: 50,
            date,
            merchant: "Synthetic purchase",
            category: "Groceries",
          },
          "Demo Owner",
          ids(),
          now,
        ),
      /Choose an account/,
    );
  });
}
