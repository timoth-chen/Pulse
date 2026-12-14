'use strict';

const { transferCandidates, linkTransfer, createClaim, recordOutsideExpense, adjustClaim,
  allocateRepayment, rebuildRepayment } = require('./money-movements');
const { claimPayments, claimRemaining, indexClaimPayments } = require('../backend/src/modules/transactions/settlements');
const { ownerMatches } = require('./owner-scope');
const { offsetObligation, proposeOffset, decideOffset, hasPendingOffset } = require('./claim-offsets');

module.exports = (app, { requireAuth, getDb, readDb, saveDb, id }) => {
  const route = (method, url, fn) => app[method](url, requireAuth, (req, res) => {
    try { fn(req, res); } catch (error) { res.status(400).json({ error: error.message }); }
  });
  const completeIds = view => new Set(view.transactions.filter(row => !row.scopePartial).map(row => row.id));
  const log = (req, transactionId, kind, after) => getDb().transactionEvents.push({
    id: id(), transactionId, kind, actor: req.user.name, at: new Date().toISOString(), after,
  });
  const visibleClaim = (req, claimId) => readDb(req).reimbursements.find(claim => claim.id === claimId);
  route('get', '/api/transactions/:id/transfer-candidates', (req, res) => {
    const view = readDb(req);
    const transaction = view.transactions.find(row => row.id === req.params.id && !row.scopePartial);
    if (!transaction) throw Error('Choose the full transaction to manage money movements.');
    const visible = completeIds(view);
    res.json({ candidates: transferCandidates(getDb(), transaction).filter(candidate => visible.has(candidate.id)) });
  });
  route('post', '/api/transfer-links', (req, res) => {
    const visible = completeIds(readDb(req));
    if (!visible.has(req.body.fromTransactionId) || !visible.has(req.body.toTransactionId))
      throw Error('Choose both complete transactions in this owner view.');
    const link = linkTransfer(getDb(), req.body.fromTransactionId, req.body.toTransactionId, req.user.name);
    log(req, link.fromTransactionId, 'transfer-link', link);
    log(req, link.toTransactionId, 'transfer-link', link);
    saveDb();
    res.json({ link });
  });
  route('delete', '/api/transfer-links/:id', (req, res) => {
    const db = getDb();
    const link = db.transferLinks.find(row => row.id === req.params.id);
    const visible = completeIds(readDb(req));
    if (!link || !visible.has(link.fromTransactionId) || !visible.has(link.toTransactionId))
      throw Error('Choose Everyone to manage both transactions.');
    const rows = link.prior.map(prior => [prior, db.transactions.find(row => row.id === prior.id)]).filter(([, row]) => row);
    if (rows.some(([, row]) => row.repaymentOriginal)) throw Error('Unlink the reimbursement before unlinking this transfer.');
    for (const [prior, transaction] of rows) {
      transaction.category = prior.category;
      if (prior.manualTransfer === null) delete transaction.manualTransfer;
      else transaction.manualTransfer = prior.manualTransfer;
      delete transaction.transferLinkId;
      log(req, transaction.id, 'unlink-transfer', {});
    }
    db.transferLinks = db.transferLinks.filter(row => row.id !== link.id);
    saveDb();
    res.json({ ok: true });
  });
  route('get', '/api/reimbursements', (req, res) => {
    const db = getDb();
    const view = readDb(req);
    const visible = completeIds(view);
    const allocations = indexClaimPayments(db);
    const upcomingTransfers = new Map((db.scheduledTransfers || [])
      .filter(item => item.obligationId && item.date && !item.cancelledOn)
      .map(item => [item.obligationId, item.date]));
    const claims = view.reimbursements.map(claim => {
      const { transactionId, originalSplits: _original, createdSplits: _created, ...detail } = claim;
      const source = db.transactions.find(row => row.id === transactionId);
      return { ...detail, ...(visible.has(transactionId) && { transactionId }),
        category: claim.category || source?.category || '', tags: claim.tags || source?.tags || '',
        transferDate: upcomingTransfers.get('claim:' + claim.id),
        originalAmount: claim.originalAmount ?? (source && Math.abs(source.amount)),
        outstanding: claimRemaining(db, claim, undefined, undefined, allocations),
        allocations: (allocations.get(claim.id) || []).map(({ transactionId, ...allocation }) =>
          visible.has(transactionId) ? { ...allocation, transactionId } : allocation) };
    });
    const { sharedOccurrences } = require('../backend/src/modules/bills/settlements');
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date());
    const scheduled = sharedOccurrences(db, today, String(req.query.scopeOwner || ''), visible);
    res.json({ claims: [...claims, ...scheduled.map(item => ({
      ...item, transferDate: upcomingTransfers.get('bill:' + item.billId + ':' + item.date),
    }))] });
  });
  route('post', '/api/reimbursements', (req, res) => {
    const db = getDb();
    if (!completeIds(readDb(req)).has(req.body.transactionId)) throw Error('Choose a complete transaction in this owner view.');
    const claim = createClaim(db, req.body, req.user.name);
    log(req, claim.transactionId, 'shared-purchase', { claimId: claim.id, creditor: claim.creditor, debtor: claim.debtor, amount: claim.amount });
    saveDb();
    res.json({ claim });
  });
  route('post', '/api/reimbursements/outside-expense', (req, res) => {
    const { creditor, debtor } = req.body;
    if (req.user.name !== creditor || !ownerMatches([creditor, debtor], req.query.scopeOwner))
      throw Error('Record outside expenses you paid in a relevant owner view.');
    const claim = recordOutsideExpense(getDb(), req.body, req.user.name);
    saveDb();
    res.json({ claim });
  });
  route('post', '/api/reimbursements/:id/adjustments', (req, res) => {
    const claim = visibleClaim(req, req.params.id);
    if (!claim) throw Error('Choose a visible obligation.');
    const adjustment = adjustClaim(getDb(), claim, req.body, req.user.name);
    saveDb();
    res.json({ adjustment });
  });
  route('post', '/api/reimbursements/:id/offsets', (req, res) => {
    const view = readDb(req);
    const owner = String(req.query.scopeOwner || '');
    const claim = offsetObligation(getDb(), view, req.params.id, owner);
    const other = offsetObligation(getDb(), view, req.body.otherClaimId, owner);
    const offset = proposeOffset(getDb(), claim, other, req.body, req.user.name);
    saveDb();
    res.json({ offset });
  });
  route('post', '/api/reimbursements/:id/offsets/:offsetId', (req, res) => {
    const view = readDb(req);
    const owner = String(req.query.scopeOwner || '');
    const claim = offsetObligation(getDb(), view, req.params.id, owner);
    const offset = claim?.offsets?.find(row => row.id === req.params.offsetId);
    const other = offsetObligation(getDb(), view, offset?.otherClaimId, owner);
    decideOffset(getDb(), claim, other, offset, req.body.decision, req.user.name);
    saveDb();
    res.json({ offset });
  });
  route('post', '/api/reimbursements/:id/settle', (req, res) => {
    const view = readDb(req);
    if (!view.reimbursements.some(claim => claim.id === req.params.id) || !completeIds(view).has(req.body.transactionId))
      throw Error('Choose a visible obligation and a complete transaction.');
    const allocation = allocateRepayment(getDb(), { ...req.body, claimId: req.params.id }, req.user.name);
    log(req, allocation.transactionId, 'repayment-linked', allocation);
    saveDb();
    res.json({ allocation });
  });
  route('delete', '/api/reimbursements/:id/settlements/:allocationId', (req, res) => {
    const db = getDb();
    const allocation = db.repaymentAllocations.find(row => row.id === req.params.allocationId && row.claimId === req.params.id);
    const view = readDb(req);
    if (!allocation || !view.reimbursements.some(claim => claim.id === allocation.claimId) || !completeIds(view).has(allocation.transactionId))
      throw Error('Repayment link not found in this owner view.');
    db.repaymentAllocations = db.repaymentAllocations.filter(row => row.id !== allocation.id);
    const transaction = db.transactions.find(row => row.id === allocation.transactionId);
    if (transaction) rebuildRepayment(db, transaction);
    saveDb();
    res.json({ ok: true });
  });
  route('delete', '/api/reimbursements/:id', (req, res) => {
    const db = getDb();
    const view = readDb(req);
    const claim = view.reimbursements.find(row => row.id === req.params.id);
    if (!claim || (claim.transactionId ? !completeIds(view).has(claim.transactionId) : claim.creditor !== req.user.name))
      throw Error('Shared purchase not found.');
    const pending = hasPendingOffset(db, id => id === claim.id);
    if (db.repaymentAllocations.some(row => row.claimId === claim.id) || claimPayments(db, claim.id).length || claim.adjustments?.length || pending)
      throw Error('Resolve payment links and retain obligations with recorded adjustments.');
    const transaction = db.transactions.find(row => row.id === claim.transactionId);
    if (transaction && JSON.stringify(transaction.splits) !== JSON.stringify(claim.createdSplits))
      throw Error('This split was edited after creating the shared purchase. Review its allocation first.');
    if (transaction) transaction.splits = claim.originalSplits;
    db.reimbursements = db.reimbursements.filter(row => row.id !== claim.id);
    saveDb();
    res.json({ ok: true });
  });
};
