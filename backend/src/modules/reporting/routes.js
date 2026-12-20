"use strict";

const { existsSync } = require("node:fs");
const { join } = require("node:path");
const { cashFlow } = require("./cash-flow");
const { report } = require("./reports");
const { snapshot } = require("./financial-analysis");
const compiledView = join(
  __dirname,
  "../../../dist/modules/reporting/saved-view.cjs",
);
const { reportViewInput } = existsSync(compiledView)
  ? require(compiledView)
  : require("./saved-view.cts");

module.exports = (app, { requireAuth, readFinancialDb, getDb, saveDb, id }) => {
  const readReport = (build) => (req, res) => {
    try {
      res.json(build(readFinancialDb(req), req.query));
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  };
  app.get("/api/cash-flow", requireAuth, readReport(cashFlow));
  app.get("/api/reports", requireAuth, readReport(report));
  app.get("/api/financial-analysis", requireAuth, (req, res) => {
    try {
      const result = snapshot(getDb(), {
        owner: String(req.query.scopeOwner || ""),
      });
      res.setHeader("Cache-Control", "no-store");
      if (req.query.download === "1") {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="pulse-full-financial-picture-${result.generatedAt.slice(0, 10)}.json"`,
        );
        return res.send(JSON.stringify(result, null, 2));
      }
      const { generatedAt, scope, manifest, coverage, summary, instructions } =
        result;
      res.json({
        generatedAt,
        scope,
        manifest,
        coverage,
        summary,
        instructions,
      });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });

  app.get("/api/report-views", requireAuth, (req, res) => {
    res.json({
      items: getDb().reportViews.filter((view) => view.userId === req.user.id),
    });
  });
  app.post("/api/report-views", requireAuth, (req, res) => {
    let input;
    try {
      input = reportViewInput(req.body);
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }
    const item = { id: id(), userId: req.user.id, ...input };
    getDb().reportViews.push(item);
    saveDb();
    res.json({ item });
  });
  app.delete("/api/report-views/:id", requireAuth, (req, res) => {
    const db = getDb();
    db.reportViews = db.reportViews.filter(
      (view) => view.id !== req.params.id || view.userId !== req.user.id,
    );
    saveDb();
    res.json({ ok: true });
  });
};
