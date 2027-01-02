"use strict";

const { overview: accountOverview } = require("../accounts/overview");
const { scopedDb, ownerKey } = require("../../app/owner-scope");
const {
  validDate: validMovementDate,
} = require("../movements/money-movements");
const { addDays, addMonths, periodFor, shiftAnchor } = require("./period.cts");
const { dashboardReport, dashboardHome, torontoDay } = require("./report");
const { alertUpdate, dashboardAttention } = require("./attention");

function registerDashboardRoutes(
  app,
  {
    requireAuth,
    getDb,
    readFinancialDb,
    summarise,
    round,
    isTransferTx,
    partnerBalances,
    alertStates,
    investmentIssues = () => [],
    saveAlertState,
  },
) {
  const dashboardAlertScope = (req) =>
    req.query.scopeOwner ? ownerKey(req.query.scopeOwner) : "";
  app.get("/api/dashboard", requireAuth, (req, res) => {
    const { range: requestedRange, date, from, to } = req.query;
    const today = torontoDay.format(new Date());
    const range = [
      "day",
      "week",
      "month",
      "quarter",
      "year",
      "custom",
    ].includes(requestedRange)
      ? requestedRange
      : "month";
    const anchor = date === undefined ? today : String(date);
    if (!validMovementDate(anchor))
      return res.status(400).json({ error: "Choose a valid reporting date." });
    if (
      range === "custom" &&
      (!validMovementDate(from) || !validMovementDate(to))
    ) {
      return res
        .status(400)
        .json({ error: "Choose a valid custom date range." });
    }
    let period;
    try {
      period = periodFor(range, anchor, String(from || ""), String(to || ""));
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }
    const grouping = String(req.query.grouping || "auto");
    const budgetMonth = String(req.query.budgetMonth || today.slice(0, 7));
    const worthPeriod = String(req.query.worthPeriod || "1m");
    const worthAccount = String(req.query.worthAccount || "");
    if (worthAccount.length > 200)
      return res
        .status(400)
        .json({ error: "Choose a valid net worth account." });
    if (
      !validMovementDate(`${budgetMonth}-01`) ||
      budgetMonth > today.slice(0, 7)
    )
      return res
        .status(400)
        .json({ error: "Choose a budget month through the current month." });
    if (
      !["1m", "3m", "6m", "ytd", "1y", "all", "reporting"].includes(worthPeriod)
    )
      return res
        .status(400)
        .json({ error: "Choose a net worth history period." });
    if (
      (Date.parse(period.end) - Date.parse(period.start)) / 86400000 >
      366 * 120
    )
      return res
        .status(400)
        .json({ error: "Choose a reporting range of at most 120 years." });
    const view = readFinancialDb(req);
    const report = dashboardReport({
      db: getDb(),
      view,
      owner: String(req.query.scopeOwner || ""),
      range,
      anchor,
      period,
      today,
      viewer: req.user,
      grouping,
      budgetMonth,
      worthPeriod,
      worthAccount,
      periodFor,
      shiftAnchor,
      summarise,
      round,
      addDays,
      addMonths,
      isTransferTx,
      partnerBalances,
      alertStates: alertStates(req.user.id, dashboardAlertScope(req)),
    });
    report.attention.investmentIssues = investmentIssues(
      req.user,
      view.accounts,
    );
    return res.json(report);
  });
  app.get("/api/dashboard/home", requireAuth, (req, res) => {
    res.json(
      dashboardHome(readFinancialDb(req), torontoDay.format(new Date())),
    );
  });
  app.get("/api/dashboard/investment-history", requireAuth, (req, res) => {
    const period = String(req.query.period || "3m");
    if (!["1m", "3m", "6m", "ytd", "1y", "all"].includes(period))
      return res
        .status(400)
        .json({ error: "Choose an investment history period." });
    const result = accountOverview(getDb(), {
      group: "investments",
      owner: String(req.query.scopeOwner || ""),
      period,
    });
    res.json({
      period,
      history: result.history.map(({ date, value }) => ({ date, value })),
      coverage: result.accountCoverage,
    });
  });
  app.put("/api/dashboard/alert-state", requireAuth, (req, res) => {
    const { key, condition, action } = req.body || {};
    if (
      typeof key !== "string" ||
      typeof condition !== "string" ||
      !["acknowledge", "snooze", "restore"].includes(action)
    ) {
      return res
        .status(400)
        .json({ error: "Choose a valid Action Centre update." });
    }
    const scope = dashboardAlertScope(req);
    const today = torontoDay.format(new Date());
    const view = scopedDb(getDb(), String(req.query.scopeOwner || ""));
    const states = alertStates(req.user.id, scope);
    const attention = dashboardAttention(
      view,
      today,
      addDays,
      isTransferTx,
      states,
    );
    const state = alertUpdate(
      attention,
      { key, condition, action },
      today,
      addDays,
    );
    if (state === undefined)
      return res.status(409).json({
        error:
          "This item has changed or is unavailable in this view. Refresh the Dashboard.",
      });
    saveAlertState(req.user.id, scope, key, condition, state);
    res.json({ ok: true });
  });
}

module.exports = { registerDashboardRoutes };
