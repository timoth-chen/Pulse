"use strict";

const { existsSync } = require("node:fs");
const { join } = require("node:path");
const compiled = join(
  __dirname,
  "../../../dist/modules/savings/goal-activity.cjs",
);
const { prepareAllocation, preparePurchase } = existsSync(compiled)
  ? require(compiled)
  : require("./goal-activity.cts");

module.exports = function installSavings(
  app,
  { crud, requireAuth, getDb, readDb, saveDb, id, nowIso },
) {
  crud(app, "/api/buckets", "buckets", [
    "name",
    "targetAmount",
    "currentAmount",
    "accountId",
    "note",
    "person",
    "targetDate",
    "monthlyContribution",
    "purchasePlan",
  ]);
  crud(app, "/api/scenarios", "scenarios", [
    "name",
    "person",
    "start",
    "monthly",
    "rate",
    "years",
  ]);

  app.get("/api/goal-events", requireAuth, (req, res) => {
    try {
      const ids = new Set(readDb(req).buckets.map((goal) => goal.id));
      const events = getDb()
        .goalEvents.filter((event) => ids.has(event.goalId))
        .sort((a, b) => b.date.localeCompare(a.date));
      res.json({ events });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });
  app.post("/api/buckets/:id/contribute", requireAuth, (req, res) => {
    try {
      const view = readDb(req),
        db = getDb();
      const goal = view.buckets.some((row) => row.id === req.params.id)
        ? db.buckets.find((row) => row.id === req.params.id)
        : undefined;
      const account = view.accounts.find(
        (row) => row.id === req.body.accountId && !row.archived,
      );
      const { goalAmount, event } = prepareAllocation(
        goal,
        account,
        req.body,
        id,
      );
      goal.currentAmount = goalAmount;
      db.goalEvents.push(event);
      saveDb();
      res.json({ goal, event });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });
  app.post("/api/buckets/:id/spend", requireAuth, (req, res) => {
    const view = readDb(req),
      db = getDb();
    const goal = view.buckets.some((row) => row.id === req.params.id)
      ? db.buckets.find((row) => row.id === req.params.id)
      : undefined;
    if (!goal) return res.status(404).json({ error: "Goal not found." });
    const account = view.accounts.find(
      (row) => row.id === req.body.accountId && !row.archived,
    );
    let purchase;
    try {
      purchase = preparePurchase(
        goal,
        account,
        req.body,
        req.user.name,
        id,
        nowIso,
      );
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }
    const { goalAmount, transaction, event } = purchase;
    goal.currentAmount = goalAmount;
    db.goalEvents.push(event);
    db.transactions.push(transaction);
    saveDb();
    res.json({ goal, transaction });
  });
  require("./cushion-routes")(app, { requireAuth, getDb, readDb, saveDb, id });
};
