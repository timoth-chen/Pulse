"use strict";
module.exports = (app, { requireAuth, getDb, readDb, saveDb, id }) => {
  const planFor = (req) =>
    (getDb().cushionPlans || []).find(
      (p) =>
        p.userId === req.user.id &&
        p.scope === String(req.query.scopeOwner || ""),
    );
  app.get("/api/cushion", requireAuth, (req, res) => {
    const date = String(req.query.date || "");
    if (!require("../../../../lib/payroll").validDate(date))
      return res.status(400).json({ error: "Choose a valid date." });
    const stored = planFor(req) || {},
      plan = { source: "planned", ...stored };
    if (!stored.source && !stored.essentialCategories?.length)
      delete plan.essentialCategories;
    const tracked = getDb().buckets.find(
      (goal) => plan.id && goal.cushionPlanId === plan.id,
    );
    if (tracked) plan.reserved = tracked.currentAmount;
    res.json({
      plan,
      trackedGoal: tracked ? { id: tracked.id } : null,
      analysis: require("./cushion-plan").analyse(
        readDb(req),
        { source: "planned", ...plan },
        date,
        req.query.scopeOwner || req.user.name,
      ),
    });
  });
  app.put("/api/cushion", requireAuth, (req, res) => {
    try {
      const b = req.body;
      if (b.source !== undefined && !["planned", "history"].includes(b.source))
        throw Error("Choose an expense source.");
      if (
        b.employer !== undefined &&
        (typeof b.employer !== "string" || b.employer.length > 160)
      )
        throw Error("Choose an employer.");
      if (
        ![3, 6, 12].includes(Number(b.lookback)) ||
        ![3, 4, 5, 6].includes(Number(b.targetMonths)) ||
        !Number.isInteger(Number(b.buildMonths)) ||
        Number(b.buildMonths) < 1 ||
        Number(b.buildMonths) > 120 ||
        ["reserved", "extraMonthly"].some(
          (k) => !Number.isFinite(Number(b[k])) || Number(b[k]) < 0,
        ) ||
        !Array.isArray(b.essentialCategories) ||
        b.essentialCategories.some((s) => typeof s !== "string") ||
        !Array.isArray(b.confirmedMonths) ||
        b.confirmedMonths.some((m) => !/^\d{4}-\d{2}$/.test(m))
      )
        throw Error(
          "Review the categories, history months and nonnegative savings amounts.",
        );
      let plan = planFor(req);
      if (!plan) {
        plan = {
          id: id(),
          userId: req.user.id,
          scope: String(req.query.scopeOwner || ""),
        };
        getDb().cushionPlans.push(plan);
      }
      for (const k of [
        "source",
        "lookback",
        "targetMonths",
        "buildMonths",
        "reserved",
        "extraMonthly",
        "essentialCategories",
        "confirmedMonths",
        "employer",
      ])
        if (b[k] !== undefined) plan[k] = b[k];
      saveDb();
      res.json({ plan });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post("/api/cushion/savings-check", requireAuth, (req, res) => {
    try {
      const db = getDb(),
        scope = String(req.query.scopeOwner || ""),
        plan = planFor(req),
        setup = (db.fundsSetups || []).find(
          (s) => s.userId === req.user.id && s.scope === scope,
        ),
        date = String(req.body.date || "");
      if (!plan || !setup)
        throw Error(
          "Save your cushion plan and Funds Check cash-flow setup first.",
        );
      if (!require("../../../../lib/payroll").validDate(date))
        throw Error("Choose a valid date.");
      if (!readDb(req).accounts.some((a) => a.id === setup.accountId))
        throw Error("Review the chequing account in Funds Check.");
      const goal = db.buckets.find((g) => g.cushionPlanId === plan.id);
      const analysis = require("./cushion-plan").analyse(
        readDb(req),
        {
          source: "planned",
          ...plan,
          ...(goal ? { reserved: goal.currentAmount } : {}),
        },
        date,
        scope || req.user.name,
      );
      if (!analysis.ready)
        throw Error("Add essential costs to the cushion plan first.");
      const prepared = require("../forecast/funds-setup").prepare(
          db,
          setup,
          date,
          req.user.name,
        ),
        firstPay = prepared.input.extra.find(
          (r) => r.label === "Expected take-home pay",
        ),
        first = new Date((firstPay?.date || date) + "T12:00:00Z");
      first.setUTCDate(first.getUTCDate() + 1);
      const firstDate = first.toISOString().slice(0, 10);
      for (const on of require("../forecast/dates").recurring(
        firstDate,
        "monthly",
        date,
        prepared.input.end,
      ))
        prepared.input.extra.push({
          date: on,
          amount: -analysis.monthlyToTarget,
          label: "Planned emergency-cushion contribution",
          frequency: "once",
        });
      const result = require("../forecast/cash-plan").project(
        db,
        prepared.account,
        { ...prepared.input, amount: 0 },
      );
      const missing = readDb(req).accounts.some(
        (a) =>
          a.type === "credit" && Number(a.balance) > 0 && !a.payFromAccountId,
      );
      if (
        missing ||
        !prepared.account.balanceAsOf ||
        (setup.incomeSource === "payroll" &&
          !prepared.payrollPrediction?.amount)
      ) {
        result.complete = false;
        result.canAfford = null;
      }
      res.json({
        monthly: analysis.monthlyToTarget,
        firstDate,
        end: result.end,
        minimum: result.minimum,
        minimumDate: result.minimumDate,
        firstNegative: result.firstNegative,
        complete: result.complete,
        canAfford: result.canAfford,
      });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post("/api/cushion/goal", requireAuth, (req, res) => {
    try {
      const plan = planFor(req),
        date = String(req.body.date || "");
      if (!plan || !require("../../../../lib/payroll").validDate(date))
        throw Error("Save and review the cushion plan first.");
      const result = require("./cushion-plan").analyse(
        readDb(req),
        { source: "planned", ...plan },
        date,
        req.query.scopeOwner || req.user.name,
      );
      if (!result.ready || !result.target)
        throw Error("Add essential costs before creating a goal.");
      const db = getDb();
      let goal = db.buckets.find((g) => g.cushionPlanId === plan.id);
      if (!goal) {
        goal = {
          id: id(),
          name: "Emergency cushion",
          person:
            req.query.scopeOwner === "__joint__"
              ? "Household / Joint"
              : req.query.scopeOwner === "__unassigned__"
                ? ""
                : req.query.scopeOwner || "Household / Joint",
          cushionPlanId: plan.id,
          kind: "emergency",
          currentAmount: result.reserved,
        };
        db.buckets.push(goal);
      }
      Object.assign(goal, {
        targetAmount: result.target,
        monthlyContribution:
          Math.round(
            (Math.max(0, result.target - goal.currentAmount) * 100) /
              result.buildMonths,
          ) / 100,
      });
      saveDb();
      res.json({ goal });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
};
