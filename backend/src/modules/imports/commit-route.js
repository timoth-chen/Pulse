'use strict';
const capture = require('./capture-reconcile');
const { alreadySeparated } = require('../transactions/splits');
const { reconcilePosted } = require('../transactions/workflow');

module.exports = (
  route,
  { getDb, readDb, saveDb, stageFor, id, ensureAccount, isTransferTx },
) => {
  route('post', '/api/transaction-imports/:id/commit', (req, res) => {
    const s = stageFor(req),
      db = getDb();
    require('./owner').assertAccounts(db, s.rows, s.importOwner);
    if (s.status !== 'staged') throw Error('Already committed.');
    if (s.format === 'screenshot' && s.imageVerified !== true)
      throw Error(
        'Verify extracted screenshot dates and amounts before importing.',
      );
    if (s.rows.some((r) => r.proposals.some((p) => p.status === 'pending')))
      throw Error('Accept or reject pending suggestions before importing.');
    const visible = readDb(req).transactions;
    const sourceBindings = require('./reconcile').plan(db, s, visible);
    const existingUpdates = require('./updates').plan(db, s, visible);
    const captureMatches = capture.plan(db, s, visible);
    const seen = new Set(db.transactions.map((t) => t.dedupeKey)),
      sourceKeys = new Set(sourceBindings.map((binding) => binding.key)),
      transactions = [];
    let duplicates = s.rows.filter((r) => r.duplicate).length;
    for (const r of s.rows) {
      if (
        r.pulseId ||
        r.providerSource?.investment ||
        ['match', 'skip'].includes(r.existingDecision) ||
        !r.include ||
        r.error ||
        r.excluded
      )
        continue;
      if (
        r.providerSource &&
        (sourceKeys.has(r.providerSource.key) ||
          require('./reconcile').known(db, r.providerSource.key))
      ) {
        duplicates++;
        continue;
      }
      const tx = { ...r.transaction };
      tx.account = require('../accounts/account-names').canonical(
        db,
        tx.account,
      );
      tx.category =
        require('../categories/settings.js').canonicalCategory(
          db,
          tx.category,
        );
      const normalizedName = require('../movements/payment-names').name(
        tx,
        db.accounts.find((a) =>
          require('../accounts/account-names').matches(a, tx.account),
        ) || {},
        r.providerSource?.raw || {},
      );
      if (normalizedName) {
        tx.merchant = normalizedName;
        tx.displayName = normalizedName;
      }
      if (tx.splits)
        tx.splits = tx.splits.map((p) => ({
          ...p,
          category:
            require('../categories/settings.js').canonicalCategory(
              db,
              p.category,
            ),
        }));
      if (seen.has(tx.dedupeKey)) {
        if (!r.duplicate) duplicates++;
        continue;
      }
      seen.add(tx.dedupeKey);
      if (r.providerSource) sourceKeys.add(r.providerSource.key);
      if (
        tx.splits?.length &&
        tx.splits.reduce((n, p) => n + Math.round(p.amount * 100), 0) !==
          Math.round(tx.amount * 100)
      )
        throw Error(
          'A draft split no longer matches its total. Correct the draft before importing.',
        );
      transactions.push({
        ...tx,
        id: id(),
        isTransfer: isTransferTx(tx),
        source: s.filename,
        importId: s.id,
        ...(r.providerSource
          ? {
              importSources: [
                {
                  key: r.providerSource.key,
                  provider: s.provider,
                  importId: s.id,
                },
              ],
            }
          : {}),
        addedBy: req.user.name,
        createdAt: new Date().toISOString(),
      });
    }
    const activitySeen = new Set(
        (db.investmentActivities || []).map((a) => a.providerKey),
      ),
      activities = [];
    for (const r of s.rows)
      if (
        r.providerSource?.investment &&
        r.include &&
        !r.error &&
        !r.excluded &&
        !activitySeen.has(r.providerSource.key)
      ) {
        activities.push({
          id: id(),
          providerKey: r.providerSource.key,
          accountId: r.providerSource.accountId,
          account: r.transaction.account,
          person: r.transaction.person,
          date: r.transaction.date,
          merchant: r.transaction.merchant,
          activityType: r.providerSource.type,
          subType: r.providerSource.subType,
          currency: r.providerSource.currency,
          netCashAmount: r.providerSource.nonCash ? null : r.transaction.amount,
          raw: r.providerSource.raw,
          importId: s.id,
        });
        activitySeen.add(r.providerSource.key);
      }
    for (const m of s.providerMappings || [])
      if (!db.accounts.some((a) => a.id === m.accountId))
        throw Error('Mapped account no longer exists.');
    const merchantRules =
      require('./merchant-normalization').planRules(db, s);
    const replacements = require('./reconcile').apply(db, s, sourceBindings);
    db.transactionRules.push(...merchantRules);
    db.investmentActivities ||= [];
    db.investmentActivities.push(...activities);
    const updated = require('./updates').apply(db, existingUpdates, {
      id,
      actor: req.user.name,
      importId: s.id,
      at: new Date().toISOString(),
      isTransferTx,
    });
    const validated = capture.apply(
        captureMatches,
        s,
        new Date().toISOString(),
      ),
      statusUpdated = replacements + reconcilePosted(db, s, visible);
    for (const tx of transactions) ensureAccount(tx.account, tx.person);
    db.transactions.push(...transactions);
    const { linkImportedCardPayments } = require('../movements/money-movements');
    const cardPayments = linkImportedCardPayments(
      db,
      [...transactions, ...sourceBindings.filter(binding => binding.replacement).map(binding => binding.transaction)],
      req.user.name,
    );
    for (const link of cardPayments) {
      for (const transactionId of [link.fromTransactionId, link.toTransactionId]) {
        db.transactionEvents.push({
          id: id(), transactionId, at: link.createdAt, actor: req.user.name,
          kind: 'transfer-link', after: link,
        });
      }
    }
    s.status = 'committed';
    s.committedAt = new Date().toISOString();
    const investmentReconciliation =
      require('../investments/investment-reconcile').applyNew(
        db,
        activities.map((a) => a.accountId),
        { id, actor: req.user.name },
      );
    const billReconciliation = require("../bills/matching").importFeedback(
      db, transactions, new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(new Date()),
      s.rows.filter(row => row.duplicate),
    );
    s.result = {
      billReconciliation,
      cardPaymentsLinked: cardPayments.length,
      investmentReconciliation,
      merchantRulesSaved: merchantRules.length,
      imported: transactions.length,
      investmentActivities: activities.length,
      matchedExisting: new Set(sourceBindings.map((b) => b.transaction.id))
        .size,
      updated,
      unchanged: s.rows.filter(
        (r) =>
          r.isExistingUpdate &&
          !r.error &&
          r.update &&
          !Object.keys(r.update.changes).length,
      ).length,
      duplicates,
      statusUpdated,
      validated,
    };
    saveDb();
    res.json({ stage: s, result: s.result });
  });
};
