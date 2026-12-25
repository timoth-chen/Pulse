'use strict';
const { alreadySeparated } = require('./splits');
const { validateRule, matches, applyRules } = require('./workflow');
module.exports = function (
  app,
  { requireAuth, getDb, readDb, saveDb, id, isTransferTx },
) {
  const route = (method, url, fn) =>
    app[method](url, requireAuth, (req, res) => {
      try {
        fn(req, res);
      } catch (e) {
        res.status(400).json({ error: e.message });
      }
    });
  route('get', '/api/transaction-rules', (req, res) =>
    res.json({ rules: getDb().transactionRules }),
  );
  route('post', '/api/transaction-rules', (req, res) => {
    const rule = validateRule(req.body);
    rule.id = id();
    getDb().transactionRules.push(rule);
    saveDb();
    res.json({ rule });
  });
  route('put', '/api/transaction-rules/:id', (req, res) => {
    const a = getDb().transactionRules,
      i = a.findIndex((r) => r.id === req.params.id);
    if (i < 0) throw Error('Rule not found.');
    a[i] = validateRule({ ...req.body, id: req.params.id });
    saveDb();
    res.json({ rule: a[i] });
  });
  route('delete', '/api/transaction-rules/:id', (req, res) => {
    getDb().transactionRules = getDb().transactionRules.filter(
      (r) => r.id !== req.params.id,
    );
    saveDb();
    res.json({ ok: true });
  });
  const previewRule = (req, draft) => {
    const db = getDb(),
      rule = draft || db.transactionRules.find((r) => r.id === req.params.id);
    if (!rule) throw Error('Rule not found.');
    const eligible = readDb(req)
      .transactions.filter(
        (t) =>
          !t.scopePartial &&
          !t.splits?.length &&
          !t.transferLinkId &&
          !t.repaymentOriginal &&
          !t.sharedClaimId &&
          !t.sharedContribution &&
          !db.reimbursements?.some(claim => claim.transactionId === t.id) &&
          !db.bills?.some(bill => bill.budgetRepayments?.some(row => row.transactionId === t.id)) &&
          matches(t, rule),
      );
    const rows = eligible.map((t) => ({
        id: t.id,
        merchant: t.displayName || t.merchant,
        date: t.date,
        before: Object.fromEntries(
          [...Object.keys(rule.set), ...(rule.split ? ['splits'] : [])].map(
            (k) => [k, k === "merchant" ? t.displayName || t.merchant : t[k] ?? null],
          ),
        ),
        after: applyRules(t, [rule], {
          skipSplit: alreadySeparated(t, db.transactions),
        }).transaction,
      }))
      .filter((r) =>
        [...Object.keys(rule.set), ...(rule.split ? ['splits'] : [])].some(
          (k) =>
            JSON.stringify(r.before[k] ?? null) !==
            JSON.stringify(r.after[k] ?? null),
        ),
      )
      .map((r) => ({
        ...r,
        after: Object.fromEntries(
          [...Object.keys(rule.set), ...(rule.split ? ['splits'] : [])].map(
            (k) => [k, r.after[k]],
          ),
        ),
      }));
    return { matched: eligible.length, total: rows.length, rows };
  };
  route('post', '/api/transaction-rules/preview-draft', (req, res) => {
    const { matched, rows } = previewRule(req, validateRule({ ...req.body, enabled: true }));
    res.json({ matched, total: rows.length, rows: rows.slice(0, 2000) });
  });
  route('post', '/api/transaction-rules/:id/preview', (req, res) => {
    const { matched, rows } = previewRule(req);
    res.json({ matched, total: rows.length, rows: rows.slice(0, 2000) });
  });
  route('post', '/api/transaction-rules/:id/apply', (req, res) => {
    const { rows } = previewRule(req),
      ids = req.body.ids;
    if (
      !Array.isArray(ids) ||
      !ids.length ||
      ids.length > 2000 ||
      ids.some((id) => !rows.some((r) => r.id === id))
    )
      throw Error('Preview the rule and select matching unsplit transactions.');
    const db = getDb();
    const selected = new Set(ids);
    const changes = rows
      .filter((row) => selected.has(row.id))
      .map((row) => {
        const transaction = db.transactions.find((t) => t.id === row.id);
        const updated = { ...transaction, ...row.after };
        if (row.after.reviewed === false) updated.reviewRequired = true;
        if (row.after.merchant !== undefined)
          updated.displayName = row.after.merchant;
        updated.isTransfer = isTransferTx({ ...updated, isTransfer: false });
        return { transaction, updated, row };
      });
    for (const { transaction, updated, row } of changes) {
      Object.assign(transaction, updated);
      db.transactionEvents.push({
        id: id(),
        transactionId: transaction.id,
        kind: 'rule',
        actor: req.user.name,
        at: new Date().toISOString(),
        before: row.before,
        after: row.after,
      });
    }
    saveDb();
    res.json({ updated: changes.length });
  });
};
