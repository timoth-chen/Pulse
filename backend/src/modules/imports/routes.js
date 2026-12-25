'use strict';
const capture = require('./capture-reconcile');
const { prepareCsv, stageCsv } = require('../transactions/workflow');
const { ownerMatches, recordOwners } = require('../../app/owner-scope');
const { canonicalBankCsv } = require('./bank-csv');

function assertCardDestinations(profile, rows, accounts, allowMissing = false) {
  if (!profile) return;
  const { matches } = require('../accounts/account-names');
  if (rows.some(({ excluded, transaction }) => !excluded &&
      (!allowMissing || transaction.account) &&
      !accounts.some(account => account.type === 'credit' && matches(account, transaction.account)))) {
    throw Error('Choose an existing credit-card account in this owner view.');
  }
}
module.exports = function (
  app,
  { requireAuth, getDb, readDb, saveDb, id, ensureAccount, isTransferTx },
) {
  const route = (method, url, fn) =>
    app[method](url, requireAuth, (req, res) => {
      try {
        fn(req, res);
      } catch (e) {
        res.status(400).json({ error: e.message });
      }
    });
  const stageFor = (req) => {
    const s = getDb().transactionImports.find(
      (x) => x.id === req.params.id && x.userId === req.user.id,
    );
    if (!s) throw Error('Import not found.');
    if (s.importOwner)
      req.query.scopeOwner =
        s.importOwner === '__everyone__' ? '' : s.importOwner;
    return s;
  };
  route('get', '/api/transaction-imports', (req, res) =>
    res.json({
      imports: getDb()
        .transactionImports.filter((s) => s.userId === req.user.id)
        .map(({ rows, ...s }) => ({ ...s, rowCount: rows.length })),
    }),
  );
  route('post', '/api/transaction-imports', (req, res) => {
    const db = getDb(),
      providerInput = require('./wealthsimple-csv').prepare(
        db,
        req.body.csvText,
        req.body.bankOptions || {},
        readDb(req).accounts,
      ),
      input =
        providerInput ||
        (req.body.format === 'bank'
          ? canonicalBankCsv(
              req.body.csvText,
              req.body.bankOptions,
            )
          : { csvText: req.body.csvText }),
      view = readDb(req),
      stage = prepareCsv(db, input.csvText, req.body.filename, {
        excludeAccounts: req.body.excludeAccounts || [],
        account: req.body.bankOptions?.account || '',
        owner: req.body.bankOptions?.owner || '',
        sourceColumns: input.headers?.map((h) => h.trim().toLowerCase()),
        visibleTransactions: view.transactions,
      });
    assertCardDestinations(input.profile, stage.rows, view.accounts);
    if (stage.rows.some((r) => !r.error && !r.excluded && !r.pulseId && !r.transaction.account))
      throw Error(
        'Choose an account for transaction rows without an Account value.',
      );
    const matching = require('./reconcile');
    matching.annotate(
      db,
      stage,
      providerInput ? matching.wealthsimpleStatementInput(db, stage, providerInput) :
        (req.body.format === 'bank' || stage.rows.some(({ original, pulseId }) => !pulseId && (original.sourceHasPending || !original.monarchId))
          ? matching.bankInput(db, stage, input.evidence) : null),
      view.transactions,
    );
    capture.annotate(db, stage, view.transactions);
    require('./merchant-normalization').proposeKnown(stage, db);
    require('./owner').assertAccounts(db, stage.rows, req.query.importOwner);
    stage.importOwner = req.query.importOwner || null;
    stage.userId = req.user.id;
    stage.format = req.body.format || 'monarch';
    stage.bankOptions =
      req.body.format === 'bank' ? req.body.bankOptions : undefined;
    if (!providerInput && req.body.bankOptions?.rememberFormat === true) {
      const bank = require('./bank-csv').inspectBankCsv(req.body.csvText, {
          hasHeader: req.body.bankOptions.hasHeader !== false,
        }),
        settings = {
          columns: Object.fromEntries(
            Object.entries(req.body.bankOptions.columns || {}).filter(
              ([k, v]) =>
                [
                  'date',
                  'merchant',
                  'amount',
                  'debit',
                  'credit',
                  'account',
                  'person',
                  'id',
                ].includes(k) && bank.headers.includes(v),
            ),
          ),
          dateFormat: req.body.bankOptions.dateFormat || bank.dateFormat || 'auto',
          amountSign: req.body.bankOptions.amountSign || bank.amountSign || 'signed',
        };
      db.importFormats ||= [];
      let preset = db.importFormats.find(
        (p) => p.userId === req.user.id && p.signature === bank.signature,
      );
      if (!preset) {
        preset = { id: id(), userId: req.user.id, signature: bank.signature };
        db.importFormats.push(preset);
      }
      Object.assign(preset, settings);
    }
    db.transactionImports.push(stage);
    saveDb();
    res.json({ stage });
  });
  route('post', '/api/import-mapping-preview', (req, res) => {
    const { csvText, bankOptions } = req.body;
    if (!bankOptions || typeof bankOptions !== 'object' || Array.isArray(bankOptions) ||
      (bankOptions.columns !== undefined && (!bankOptions.columns || typeof bankOptions.columns !== 'object' ||
        Array.isArray(bankOptions.columns) || Object.values(bankOptions.columns).some(column => typeof column !== 'string')))) {
      throw Error('Choose valid CSV column mappings.');
    }
    const { csvText: sample, profile } = canonicalBankCsv(csvText, bankOptions, { sampleSize: 3 });
    const { rows } = stageCsv(sample, '', [], []);
    const db = getDb();
    const scope = String(req.query.scopeOwner || '');
    const accounts = db.accounts.filter(account => ownerMatches(recordOwners(account, db), scope));
    assertCardDestinations(profile, rows, accounts, true);
    require('./owner').assertAccounts(db, rows, req.query.importOwner);
    res.json({ rows: rows.map(({ original, error, line }) => ({
      line,
      date: original.date,
      description: original.merchant,
      amount: Number.isFinite(original.amount) ? original.amount : null,
      error,
    })) });
  });
  route('post', '/api/import-inspect', (req, res) => {
    const info = require('./wealthsimple-csv').inspect(req.body.csvText);
    const bank = require('./bank-csv').inspectBankCsv(req.body.csvText, {
        hasHeader: req.body.hasHeader !== false,
      }),
      preset = (getDb().importFormats || []).find(
        (p) => p.userId === req.user.id && p.signature === bank.signature,
      );
    res.json({
      bank,
      preset: preset
        ? {
            columns: preset.columns,
            dateFormat: preset.dateFormat,
            amountSign: preset.amountSign,
          }
        : null,
      kind: info.kind,
      sources: info.sources.map((source) => ({
        ...source,
        suggestedAccountId:
          info.kind === 'investment'
            ? require('./wealthsimple-csv').suggestInvestmentAccount(
                readDb(req).accounts,
                source,
              )?.id || null
            : null,
      })),
      suggestedAccountId: (info.kind
        ? require('./wealthsimple-csv').suggestAccount(
          readDb(req).accounts,
          info.kind,
          info.sources,
        )
        : require('./bank-csv').suggestBankAccount(readDb(req).accounts, bank.profile))?.id || null,
      accounts: readDb(req).accounts.map((a) => ({
        id: a.id,
        name: a.name,
        type: a.type,
        person: a.person || '',
        owners: a.owners || [],
        institution: a.institution || '',
        sourceIdentifiers: a.sourceIdentifiers || [],
      })),
    });
  });
  route('post', '/api/transaction-imports/:id/match-existing', (req, res) => {
    const stage = stageFor(req);
    const matching = require('./reconcile'),
      decisions = req.body.bulk
        ? matching.bulkDecisions(stage, req.body.bulk)
        : req.body.decisions;
    matching.choose(getDb(), stage, decisions, readDb(req).transactions);
    require('./merchant-normalization').proposeKnown(
      stage,
      getDb(),
    );
    saveDb();
    res.json({ stage, decided: decisions.length });
  });
  route('get', '/api/transaction-imports/:id/matches', (req, res) =>
    res.json({
      rows: require('./reconcile').comparisons(
        stageFor(req),
        readDb(req).transactions,
      ),
    }),
  );
  route('get', '/api/transaction-imports/:id', (req, res) => {
    const stage = stageFor(req);
    if (
      require('./merchant-normalization').proposeKnown(
        stage,
        getDb(),
      )
    )
      saveDb();
    res.json({ stage });
  });
  require('./cleanup-routes')(route, { getDb, saveDb, stageFor });
  route('put', '/api/transaction-imports/:id/rows/:rowId', (req, res) => {
    const s = stageFor(req);
    if (s.status !== 'staged') throw Error('Import already committed.');
    const r = s.rows.find((x) => x.id === req.params.rowId);
    if (!r) throw Error('Row not found.');
    if (r.pulseId && (r.pulseBlocked || r.error))
      throw Error(
        'This Pulse-ID row cannot be edited into a new transaction. Exclude it or correct the source file.',
      );
    if (req.body.fields) {
      require('./row-correction').correct(r, req.body.fields, req.user.id);
      if (s.format === 'screenshot') s.imageVerified = false;
    } else if (req.body.proposalId) {
      require('./proposal-decisions').decide(s, req.body.decision, {
        rowId: r.id,
        proposalId: req.body.proposalId,
        actor: req.user.id,
      });
    } else if (typeof req.body.include === 'boolean') {
      if (r.existingReviewRequired)
        throw Error('Use the existing transaction matching choices.');
      if (r.captureReviewRequired && r.captureDecision !== 'separate')
        throw Error('Review the captured-expense match first.');
      r.include = req.body.include;
    } else throw Error('Choose a row action.');
    saveDb();
    res.json({ stage: s });
  });
  route(
    'post',
    '/api/transaction-imports/:id/rows/:rowId/match-capture',
    (req, res) => {
      const stage = stageFor(req);
      if (stage.status !== 'staged') throw Error('Import already committed.');
      capture.choose(
        getDb(),
        stage,
        req.params.rowId,
        req.body.transactionId,
        req.body.keepSeparate,
        readDb(req).transactions,
      );
      saveDb();
      res.json({ stage });
    },
  );
  require('./commit-route')(route, {
    getDb,
    readDb,
    saveDb,
    stageFor,
    id,
    ensureAccount,
    isTransferTx,
  });
};
