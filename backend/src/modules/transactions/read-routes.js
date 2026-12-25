'use strict';

const { existsSync } = require('node:fs');
const { transactionTimeline } = require('./insight');
const { filterTransactions } = require('./query');
const compiledPage = require('node:path').join(__dirname, '../../../dist/modules/transactions/ledger-page.cjs');
const { ledgerCsv, ledgerPage, matchingLedgerRow, orderLedger } = existsSync(compiledPage)
  ? require(compiledPage)
  : require('./ledger-page.cts');

module.exports = (
  app,
  {
    requireAuth,
    getDb,
    readDb,
    decorateTransaction,
    resolvedPerson,
    isTransferTx,
    alreadySeparated,
    categoryCatalog,
    summarise,
    flowKind,
    round,
  },
) => {
  app.get('/api/transactions', requireAuth, (req, res) => {
    const db = getDb(),
      view = readDb(req);
    const catalog = categoryCatalog(db);
    const attachments = require("./attachment-routes").attachmentCounts(db.transactionAttachments);
    const accountIds = new Set(view.accounts.map(account => account.id));
    let list = [...view.transactions]
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((t) => ({
        ...decorateTransaction(t, accountIds),
        attachmentCount: t.scopePartial ? 0 : attachments.get(t.id) || 0,
        personResolved: resolvedPerson(t),
        isTransfer: isTransferTx(t),
        flow: flowKind(t, db.categories),
        alreadySeparated: alreadySeparated(t, db.transactions),
      }));
    const { sort = 'date-desc' } = req.query;
    try {
      list = filterTransactions(
        list,
        req.query,
        catalog,
      );
    } catch (e) {
      return res.status(400).json({ error: e.message });
    }
    if (['receipt', 'retail'].includes(req.query.purchaseKind))
      list = list.filter(
        (t) =>
          t.purchaseDetails?.kind === req.query.purchaseKind ||
          (req.query.purchaseKind === 'receipt' &&
            !t.scopePartial && attachments.has(t.id)),
      );

    orderLedger(list, sort);
    if (req.query.format === 'csv')
      return res.json({ csv: ledgerCsv(list, db.transactions) });
    const totals = summarise(list, {
      includePending: req.query.includePending === 'true',
    });
    const eligible = list.filter(
      (t) =>
        !t.hidden &&
        (req.query.includePending === 'true' || !t.pending) &&
        t.flow !== 'transfer',
    );
    const summary = {
        ...require('./statistics').transactionStatistics(list, totals.spending),
        income: totals.income,
        spending: totals.spending,
        net: totals.net,
        expenseRefunds: totals.expenseRefunds,
        pendingExcluded: totals.pendingExcluded,
        hiddenExcluded: totals.hiddenExcluded,
        transfersExcluded: totals.transfersExcluded,
        needsReview: list.filter(
          (t) => !t.reviewed && (t.reviewRequired || t.reviewAssignee),
        ).length,
        largestIncome: eligible.reduce((n, t) => Math.max(n, t.amount), 0),
        largestExpense: Math.abs(
          eligible.reduce((n, t) => Math.min(n, t.amount), 0),
        ),
        average: list.length
          ? round(list.reduce((n, t) => n + t.amount, 0) / list.length)
          : 0,
        firstDate: list.length
          ? list.reduce((d, t) => (t.date < d ? t.date : d), list[0].date)
          : '',
        lastDate: list.length
          ? list.reduce((d, t) => (t.date > d ? t.date : d), list[0].date)
          : '',
    };
    if (typeof req.query.matchingId === 'string' && req.query.matchingId) {
      return res.json({ ...matchingLedgerRow(list, req.query.matchingId), summary });
    }
    res.json({
      ...ledgerPage(list, req.query),
      summary,
      tags: [
        ...new Set(
          view.transactions.flatMap((t) =>
            String(t.tags || '')
              .split(/[,;]/)
              .map((s) => s.trim())
              .filter(Boolean),
          ),
        ),
      ].sort(),
      categoryCatalog: catalog,
      categories: [
        ...new Set(
          view.transactions.flatMap((t) => [
            t.category,
            ...(t.splits || []).map((s) => s.category),
          ]),
        ),
      ].sort(),
      persons: [
        ...new Set(view.transactions.map((t) => resolvedPerson(t))),
      ].sort(),
      accounts: [
        ...new Set(view.transactions.map((t) => t.account).filter(Boolean)),
      ].sort(),
    });
  });

  app.get('/api/transaction-insight', requireAuth, (req, res) => {
    try {
      const db = getDb();
      const rows = filterTransactions(
        readDb(req).transactions.map(t => ({ ...t, personResolved: resolvedPerson(t) })),
        req.query,
        categoryCatalog(db),
      );
      const period = req.query.period || 'monthly';
      const includePending = req.query.includePending === 'true';
      res.json({
        period,
        timeline: transactionTimeline(rows, period, db.categories, includePending),
        summary: summarise(rows, { includePending }),
      });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });
  app.get('/api/transaction-tags', requireAuth, (req, res) =>
    res.json({
      tags: [
        ...new Set(
          readDb(req).transactions.flatMap((t) =>
            String(t.tags || '')
              .split(/[,;]/)
              .map((s) => s.trim())
              .filter(Boolean),
          ),
        ),
      ].sort((a, b) => a.localeCompare(b)),
    }),
  );
};
