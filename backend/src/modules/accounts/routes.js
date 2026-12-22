"use strict";

const accountNames = require("../../../../lib/account-names");
const { estimate } = require("../../../../lib/card-statement");
const { attachmentCounts } = require("../transactions/attachment-routes");
const { captureBalances, overview } = require("./overview");
const { accountOverviewQuery, accountPeriod } = require("./overview-query.cts");
const observations = require("./historical-observations");

const accountKinds = new Set(["account", "loan"]);

function accepted(row) {
  return (row.include || row.duplicate || row.reconcileId) && !row.error && !row.excluded;
}

function accountUploads(db, record) {
  const matches = (name) => accountNames.matches(record, name);
  const balanceIds = new Set(
    (db.balanceImportRows || []).filter((row) => matches(row.accountName)).map((row) => row.importId),
  );
  const balances = (db.balanceImports || []).filter((entry) =>
    entry.status === "imported" &&
    (balanceIds.has(entry.id) || entry.mapping?.some((mapping) => mapping.include && matches(mapping.name))),
  ).map((entry) => ({
    id: entry.id, kind: "Balances", filename: entry.filename,
    uploadedAt: entry.importedAt || entry.createdAt, through: entry.to || null,
  }));
  const transactions = (db.transactionImports || []).flatMap((entry) => {
    if (entry.status !== "committed") return [];
    const rows = entry.rows.filter((row) => accepted(row) && matches(row.transaction.account));
    if (!rows.length) return [];
    return [{
      id: entry.id, kind: "Transactions", filename: entry.filename,
      uploadedAt: entry.committedAt || entry.createdAt,
      through: rows.reduce((latest, row) => row.transaction.date > latest ? row.transaction.date : latest, ""),
    }];
  });
  return [...balances, ...transactions]
    .sort((a, b) => String(b.uploadedAt).localeCompare(String(a.uploadedAt))).slice(0, 5);
}

function registerAccountRoutes(app, { requireAuth, getDb, readDb, saveDb, saveObservation, reload, today, loanProgress, assetOwnership }) {
  app.get("/api/accounts-overview", requireAuth, (req, res) => {
    readDb(req);
    const db = getDb();
    if (captureBalances(db)) saveDb();
    res.json(overview(db, accountOverviewQuery(req.query)));
  });

  app.get("/api/account-detail/:kind/:id", requireAuth, (req, res) => {
    const { kind, id } = req.params;
    if (!accountKinds.has(kind)) return res.status(404).json({ error: "Account not found." });
    const db = getDb();
    const view = readDb(req);
    const scope = String(req.query.scopeOwner || "");
    const loan = kind === "loan";
    const visible = view[loan ? "loans" : "accounts"].find((account) => account.id === id);
    const record = visible || (loan ? db.loans.find((item) => item.id === id && assetOwnership.reportingMatch(item, scope)) : undefined);
    if (!record) return res.status(404).json({ error: "This account is not in the selected owner view." });
    const key = `${kind}:${record.id}`;
    const chart = overview(db, { account: key, period: accountPeriod(req.query.period) || "6m" });
    const debt = loan || record.type === "credit";
    const attachments = attachmentCounts(db.transactionAttachments);
    res.json({
      record: { ...(loan ? record : accountNames.identity(record)), kind, key },
      history: chart.history.map((point) => ({
        ...point, value: debt ? -point.value : point.value, accountLabel: debt ? "Amount owed" : "Balance",
      })),
      historyStart: chart.historyStart,
      observations: observations.editableObservations(db, record, kind, scope, today()).map(observations.observationView),
      transactions: view.transactions
        .filter((row) => row.accountId === record.id || accountNames.matches(record, row.account))
        .sort((a, b) => b.date.localeCompare(a.date))
        .map((row) => ({ ...row, attachmentCount: row.scopePartial ? 0 : attachments.get(row.id) || 0 })),
      holdings: view.holdings.filter((row) => row.account === record.name),
      uploads: accountUploads(db, record),
      statement: record.type === "credit" ? estimate(db, record) : null,
      lastRecordedAt: db.balanceHistory.filter((row) => row.key === key).at(-1)?.at || null,
      assetPosition: !loan && record.type === "other" &&
        (record.assetDetails || db.loans.some((item) => item.assetAccountId === record.id))
        ? assetOwnership.assetPosition(db, record, scope) : null,
      financedAsset: loan && record.assetAccountId
        ? view.accounts.find((account) => account.id === record.assetAccountId)?.name || null : null,
      payoff: loan ? loanProgress(record) : null,
    });
  });

  app.put("/api/account-detail/:kind/:id/observation", requireAuth, (req, res) => {
    const { kind, id } = req.params;
    const scope = String(req.query.scopeOwner || "");
    if (!accountKinds.has(kind)) return res.status(404).json({ error: "Account not found." });
    const record = readDb(req)[kind === "loan" ? "loans" : "accounts"].find((item) => item.id === id);
    if (!record) return res.status(404).json({ error: "This account is not in the selected owner view." });
    try {
      const observation = observations.correctObservation(getDb(), record, kind, scope, today(), req.body, req.user.name);
      saveObservation();
      res.json({ observation });
    } catch (error) {
      reload();
      res.status(400).json({ error: error.message });
    }
  });
}

module.exports = { registerAccountRoutes };
