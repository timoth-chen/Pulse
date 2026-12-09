'use strict';

const { existsSync } = require('node:fs');
const compiledPage = require('node:path').join(__dirname, '../../../dist/modules/transactions/ledger-page.cjs');
const { ledgerPage } = existsSync(compiledPage)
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
    let list = [...view.transactions]
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((t) => ({
        ...decorateTransaction(t),
        personResolved: resolvedPerson(t),
        isTransfer: isTransferTx(t),
        alreadySeparated: alreadySeparated(t, db.transactions),
      }));
    const { sort = 'date-desc' } = req.query;
    try {
      list = require('./query').filterTransactions(
        list,
        req.query,
        categoryCatalog(db),
      );
    } catch (e) {
      return res.status(400).json({ error: e.message });
    }
    if (['receipt', 'retail'].includes(req.query.purchaseKind))
      list = list.filter(
        (t) =>
          t.purchaseDetails?.kind === req.query.purchaseKind ||
          (req.query.purchaseKind === 'receipt' &&
            db.transactionAttachments.some((a) => a.transactionId === t.id)),
      );

    const ordering = {
      'date-desc': (a, b) => b.date.localeCompare(a.date),
      'date-asc': (a, b) => a.date.localeCompare(b.date),
      'amount-desc': (a, b) => Math.abs(b.amount) - Math.abs(a.amount),
      'amount-asc': (a, b) => Math.abs(a.amount) - Math.abs(b.amount),
      'account-asc': (a, b) => (a.account || '').localeCompare(b.account || ''),
      'account-desc': (a, b) =>
        (b.account || '').localeCompare(a.account || ''),
    };
    list.sort(ordering[sort] || ordering['date-desc']);
    if (req.query.format === 'csv') {
      const cell = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"',
        headers = [
          'Pulse Transaction ID',
          'Date',
          'Merchant',
          'Category',
          'Account',
          'Owner',
          'Amount',
          'Tags',
          'Notes',
          'Original Statement',
          'Pulse Row Scope',
          'Split Number',
          'Split Category',
          'Split Amount',
          'Split Owner',
          'Split Note',
        ];
      return res.json({
        csv: [
          headers.map(cell).join(','),
          ...list.flatMap((t) => {
            const original = db.transactions.find((r) => r.id === t.id) || t,
              base = [
                t.id,
                t.date,
                t.displayName || t.merchant,
                t.category,
                t.account,
                original.person || '',
                t.amount,
                t.tags,
                t.notes,
                original.originalStatement || '',
                t.scopePartial ? 'partial' : 'full',
              ];
            return t.splits?.length
              ? t.splits.map((p, i) =>
                  [
                    ...base,
                    i + 1,
                    p.category,
                    p.amount,
                    p.person || original.person || '',
                    p.note || '',
                  ]
                    .map(cell)
                    .join(','),
                )
              : [[...base, '', '', '', '', ''].map(cell).join(',')];
          }),
        ].join('\r\n'),
      });
    }
    const totals = summarise(list, {
      includePending: req.query.includePending === 'true',
    });
    const eligible = list.filter(
      (t) =>
        !t.hidden &&
        (req.query.includePending === 'true' || !t.pending) &&
        flowKind(t, db.categories) !== 'transfer',
    );
    res.json({
      ...ledgerPage(list, req.query),
      summary: {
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
      },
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
      categoryCatalog: categoryCatalog(db),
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
