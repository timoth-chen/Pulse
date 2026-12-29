"use strict";

const { createHash } = require("node:crypto");
const { canonicalCategory } = require("../categories/settings.js");
const { validate: validateSplits, revision: splitRevision } = require("./split-validation");
const settlements = require("./settlements");
const { flowKind } = require("../categories/categories");

function validTransaction(tx, res) {
  const date = tx.date;
  if (
    typeof tx.merchant !== "string" ||
    !tx.merchant.trim() ||
    typeof date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(Date.parse(date)) ||
    new Date(date).toISOString().slice(0, 10) !== date ||
    tx.amount === null ||
    tx.amount === "" ||
    !Number.isFinite(Number(tx.amount))
  ) {
    res
      .status(400)
      .json({ error: "Enter a valid date, merchant, and amount." });
    return false;
  }
  if (
    tx.displayName !== undefined &&
    (typeof tx.displayName !== "string" ||
      !tx.displayName.trim() ||
      tx.displayName.length > 200)
  ) {
    res
      .status(400)
      .json({ error: "Enter a display name up to 200 characters." });
    return false;
  }
  if (
    tx.mcc !== undefined &&
    tx.mcc !== "" &&
    !/^\d{4}$/.test(String(tx.mcc))
  ) {
    res.status(400).json({ error: "MCC must be four digits, or blank." });
    return false;
  }
  for (const key of ["category", "account", "person", "notes", "tags"])
    if (tx[key] !== undefined && typeof tx[key] !== "string") {
      res.status(400).json({ error: "Transaction fields must be text." });
      return false;
    }
  return true;
}

module.exports = function registerTransactionWriteRoutes(
  app,
  {
    requireAuth,
    getDb,
    readDb,
    saveDb,
    id,
    nowIso,
    resolvedPerson,
    isTransferTx,
    round,
  },
) {
  function editableTransaction(req, res, db) {
    const visible = readDb(req).transactions.find(
      (t) => t.id === req.params.id,
    );
    if (!visible) {
      res.status(404).json({ error: "Not found" });
      return null;
    }
    if (visible.scopePartial) {
      res
        .status(400)
        .json({ error: "Choose Everyone to edit the full transaction." });
      return null;
    }
    return db.transactions.find((t) => t.id === visible.id);
  }
  const linkedTransaction = (db, tx) =>
    tx.transferLinkId ||
    tx.repaymentOriginal ||
    db.reimbursements.some((c) => c.transactionId === tx.id);

  app.post("/api/transactions/bulk-edit", requireAuth, (req, res) => {
    const { ids, changes } = req.body || {};
    if (!Array.isArray(ids) || !ids.length || ids.length > 2000 ||
        !changes || typeof changes !== "object" || Array.isArray(changes) || !Object.keys(changes).length)
      return res.status(400).json({ error: "Choose transactions and changes." });
    const fields = Object.entries(changes);
    if (fields.some(([field, value]) =>
      field==="addTags" ? !Array.isArray(value)||!value.length||value.length>100||
        value.some(tag=>typeof tag!=="string"||!tag.trim()||tag.length>100||/[,;]/.test(tag))||changes.tags!==undefined :
      ["reviewed","hidden"].includes(field) ? typeof value !== "boolean" :
      !["category","person","tags"].includes(field) || typeof value !== "string" || value.length > 1000,
    )) return res.status(400).json({ error: "Unsupported bulk change." });

    const db = getDb();
    const editable = new Set(readDb(req).transactions.filter((row) => !row.scopePartial).map((row) => row.id));
    const selected = new Set(ids);
    const rows = db.transactions.filter((row) => selected.has(row.id));
    if (rows.length !== selected.size || rows.some((row) =>
      !editable.has(row.id) || row.splits?.length || linkedTransaction(db, row),
    )) return res.status(400).json({ error: "Choose full, unsplit transactions in this owner view." });

    const {addTags,...common}=changes;
    if (common.category) common.category = canonicalCategory(db, common.category);
    const updates=rows.map(row=>{
      if(!addTags)return common;
      const tags=require('./query').tagCatalog([row,{tags:addTags.join(', ')}]).join(', ');
      return {...common,tags};
    });
    if(updates.some(update=>update.tags?.length>1000))
      return res.status(400).json({error:"These tags exceed 1,000 characters on a selected transaction."});
    for (const [index,row] of rows.entries()) {
      const applied=updates[index];
      const before = Object.fromEntries(Object.keys(applied).map(field => [field, row[field] ?? null]));
      Object.assign(row, applied);
      if (applied.reviewed === false) row.reviewRequired = true;
      if (applied.category !== undefined) row.isTransfer = isTransferTx(row);
      db.transactionEvents.push({ id:id(), transactionId:row.id, at:nowIso(), actor:req.user.name,
        kind:"bulk-edit", before, after:applied });
    }
    saveDb();
    res.json({ updated: rows.length });
  });

  app.post("/api/transactions/review", requireAuth, (req, res) => {
    const db = getDb();
    const ids = req.body.ids;
    if (
      !Array.isArray(ids) ||
      !ids.length ||
      ids.length > 2000 ||
      typeof req.body.reviewed !== "boolean"
    )
      return res
        .status(400)
        .json({ error: "Select transactions and a review state." });
    const visible = readDb(req).transactions;
    if (ids.some((id) => !visible.some((t) => t.id === id && !t.scopePartial)))
      return res
        .status(400)
        .json({
          error:
            "Choose Everyone to review a transaction shared across owners.",
        });
    const selected = new Set(ids);
    for (const tx of db.transactions)
      if (selected.has(tx.id)) {
        db.transactionEvents.push({
          id: id(),
          transactionId: tx.id,
          kind: "review",
          at: nowIso(),
          actor: req.user.name,
          before: { reviewed: tx.reviewed ?? false },
          after: { reviewed: req.body.reviewed },
        });
        tx.reviewed = req.body.reviewed;
        if (!req.body.reviewed) tx.reviewRequired = true;
      }
    saveDb();
    res.json({ updated: selected.size });
  });
  app.post("/api/transactions", requireAuth, (req, res) => {
    const db = getDb();
    const { date, merchant, category, amount, account, notes, person } =
      req.body || {};
    if (!validTransaction(req.body || {}, res)) return;
    const selectedAccount = readDb(req).accounts.find(
      (a) => a.name === account && !a.archived,
    );
    if (!selectedAccount)
      return res
        .status(400)
        .json({ error: "Choose the account this transaction belongs to." });
    const tx = {
      id: id(),
      date,
      merchant,
      category: category || "Uncategorized",
      account,
      accountId: selectedAccount.id,
      person: person || "",
      originalName: merchant,
      displayName: merchant,
      notes: notes || "",
      tags: "",
      amount: parseFloat(amount),
      source: "manual",
      addedBy: req.user.name,
      createdAt: nowIso(),
    };
    tx.isTransfer = isTransferTx(tx);
    tx.dedupeKey = createHash("sha256")
      .update(
        [tx.date, tx.merchant, tx.amount, tx.account, tx.category, tx.id].join(
          "|",
        ),
      )
      .digest("hex");
    db.transactions.push(tx);
    saveDb();
    res.json({ transaction: { ...tx, personResolved: resolvedPerson(tx) } });
  });
  function updateTransaction(req, res) {
    const db = getDb();
    const tx = editableTransaction(req, res, db);
    if (!tx) return;
    if (
      req.body.originalName !== undefined &&
      req.body.originalName !==
        (tx.originalName || tx.originalStatement || tx.merchant)
    )
      return res
        .status(400)
        .json({
          error:
            "Original bank names stay unchanged. Edit the display name instead.",
        });
    if (req.body.displayName !== undefined)
      req.body.merchant = req.body.displayName;
    if (req.body.category)
      req.body.category = canonicalCategory(db, req.body.category);
    if (!validTransaction({ ...tx, ...req.body }, res)) return;
    if (
      req.body.reviewAssignee &&
      !db.users.some((u) => u.name === req.body.reviewAssignee)
    )
      return res.status(400).json({ error: "Choose an existing reviewer." });
    if (req.body.goalId && !db.buckets.some((g) => g.id === req.body.goalId))
      return res.status(400).json({ error: "Goal not found." });
    const linked = linkedTransaction(db, tx);
    if (
      linked &&
      [
        "amount",
        "date",
        "account",
        "category",
        "person",
        "manualTransfer",
      ].some(
        (k) =>
          req.body[k] !== undefined &&
          req.body[k] !== tx[k] &&
          !(k === "amount" && Number(req.body[k]) === tx.amount),
      )
    )
      return res
        .status(400)
        .json({
          error:
            "Unlink this money movement/shared purchase before changing its amount, date, account or allocation.",
        });
    let savedSplits;
    if (req.body.splits !== undefined) {
      if (linked)
        return res.status(400).json({ error: "Unlink the existing money movement before editing its split." });
      if (req.body.splitRevision !== undefined && req.body.splitRevision !== splitRevision(tx))
        return res.status(409).json({ error: "These allocations changed. Reopen the transaction before saving." });
      try {
        const owners = new Set([...db.users.map(user => user.name), "Joint", "Household / Joint",
          ...(tx.splits || []).map(part => part.person)]);
        savedSplits = validateSplits(
          { ...tx, amount: req.body.amount ?? tx.amount },
          req.body.splits,
          (name) => canonicalCategory(db, name),
          { id, owners },
        );
        if (savedSplits.some(part => part.settlement) || tx.splits?.some(part => part.settlement)) {
          if (["amount", "date", "account", "person", "hidden", "manualTransfer"].some(key =>
            req.body[key] !== undefined && req.body[key] !== tx[key] &&
            !(key === "amount" && Number(req.body.amount) === tx.amount)))
            throw Error("Keep the original bank amount, date, account and owner when editing settlement allocations.");
          settlements.validateLinks(db, readDb(req), tx, savedSplits);
        }
      } catch (e) {
        return res.status(400).json({ error: e.message });
      }
    } else if (tx.splits?.some(part => part.settlement) &&
        ["amount", "date", "account", "person", "hidden", "manualTransfer"].some(key =>
          req.body[key] !== undefined && req.body[key] !== tx[key])) {
      return res.status(400).json({ error: "Remove the settlement allocations before changing the original bank entry." });
    }
    const destination =
      req.body.account !== undefined && req.body.account !== tx.account
        ? readDb(req).accounts.find((a) => a.name === req.body.account && !a.archived)
        : null;
    if (
      req.body.account !== undefined &&
      req.body.account !== tx.account &&
      !destination
    )
      return res
        .status(400)
        .json({ error: "Choose an active transaction account." });
    if (req.body.purchaseDetails !== undefined) {
      const p = req.body.purchaseDetails;
      if (
        !p ||
        !["receipt", "retail"].includes(p.kind) ||
        typeof p.reference !== "string" ||
        typeof p.items !== "string" ||
        p.items.length > 20000 ||
        p.reference.length > 500
      )
        return res.status(400).json({ error: "Enter valid purchase details." });
    }
    if (
      savedSplits === undefined &&
      req.body.amount !== undefined &&
      tx.splits?.length &&
      Math.round(Number(req.body.amount) * 100) !== Math.round(tx.amount * 100)
    )
      return res
        .status(400)
        .json({
          error: "Remove or update the split before changing the total amount.",
        });
    const next = { ...tx, ...req.body, splits: savedSplits ?? tx.splits };
    if (req.body.creditKind !== undefined &&
        (!["", "insurance", "merchant-refund"].includes(req.body.creditKind) ||
          next.splits?.length || Number(next.amount) <= 0 || linked ||
          flowKind(next, db.categories) !== "expense" ||
          db.bills.some(bill => bill.budgetRepayments?.some(row => row.transactionId === tx.id)))) {
      return res.status(400).json({ error: "Choose a credit type for a positive, unallocated expense." });
    }
    const before = structuredClone(tx);
    tx.originalName ||= tx.originalStatement || tx.merchant;
    if (req.body.merchant !== undefined) tx.displayName = req.body.merchant;
    for (const f of [
      "date",
      "merchant",
      "category",
      "account",
      "person",
      "notes",
      "tags",
      "mcc",
      "reviewAssignee",
      "goalId",
      "displayName",
    ])
      if (req.body[f] !== undefined) tx[f] = req.body[f];

    if (destination) tx.accountId = destination.id;
    if (req.body.amount !== undefined) tx.amount = Number(req.body.amount);
    if (savedSplits !== undefined) tx.splits = savedSplits;
    if (req.body.creditKind) tx.creditKind = req.body.creditKind;
    if (req.body.creditKind === "" || tx.splits?.length || tx.amount <= 0 ||
        flowKind(tx, db.categories) !== "expense") delete tx.creditKind;
    if (req.body.purchaseDetails !== undefined)
      tx.purchaseDetails = req.body.purchaseDetails;
    if (req.body.hidden !== undefined) tx.hidden = req.body.hidden === true;
    if (req.body.reviewRequired !== undefined)
      tx.reviewRequired = req.body.reviewRequired === true;
    if (req.body.reviewed !== undefined) {
      tx.reviewed = req.body.reviewed === true;
      tx.reviewedAt = nowIso();
      tx.reviewedBy = req.user.name;
    }
    if (req.body.manualTransfer !== undefined)
      tx.manualTransfer = req.body.manualTransfer === true;
    tx.isTransfer = isTransferTx(tx);
    db.transactionEvents.push({
      id: id(),
      transactionId: tx.id,
      at: nowIso(),
      actor: req.user.name,
      kind: "edit",
      before,
      after: { ...tx },
    });
    saveDb();
    res.json({ transaction: { ...tx, personResolved: resolvedPerson(tx) } });
  }
  app.put("/api/transactions/:id", requireAuth, updateTransaction);
  app.put("/api/transactions/:id/posting-status", requireAuth, (req, res) => {
    const db = getDb();
    const transaction = editableTransaction(req, res, db);
    if (!transaction) return;
    const { pending, expectedPending } = req.body;
    if (typeof pending !== "boolean" || typeof expectedPending !== "boolean")
      return res.status(400).json({ error: "Choose Pending or Posted." });
    const previous = Boolean(transaction.pending);
    if (previous !== expectedPending)
      return res.status(409).json({ error: "Posting status changed. Refresh this transaction." });
    if (pending && transaction.transferLinkId)
      return res.status(409).json({ error: "Unlink the bank counterpart before marking this transaction pending." });
    const at = nowIso();
    if (pending !== previous) {
      const before = { pending: previous, override: transaction.postingStatusOverride || null };
      require("./posting-status").override(transaction, pending, req.user.name, at);
      db.transactionEvents.push({ id: id(), transactionId: transaction.id, at,
        actor: req.user.name, kind: "posting-status", before,
        after: { pending, override: transaction.postingStatusOverride || null } });
      saveDb();
    }
    res.json({ transaction });
  });
  app.get("/api/transactions/:id/settlement-options", requireAuth, (req, res) => {
    const db = getDb();
    const transaction = editableTransaction(req, res, db);
    if (!transaction) return;
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(new Date());
    res.json({ revision: splitRevision(transaction), ...settlements.options(db, readDb(req), transaction, today) });
  });
  app.get("/api/transactions/:id/chexy-split-preview", requireAuth, (req, res) => {
    const db = getDb();
    const tx = editableTransaction(req, res, db);
    if (!tx) return;
    const { feeSplit, alreadySeparated } = require("./splits");
    if (tx.pending || linkedTransaction(db, tx) ||
        alreadySeparated(tx, db.transactions) ||
        !/chexy/i.test([tx.merchant, tx.displayName, tx.originalName, tx.originalStatement].join(" "))) {
      return res.status(400).json({ error: "Choose an eligible Chexy transaction." });
    }
    try {
      const feePercent = Number(req.query.rate);
      if (!Number.isFinite(feePercent) || feePercent <= 0 || feePercent > 100)
        throw new Error("Enter a processing fee percentage between 0 and 100.");
      const baseCategory = canonicalCategory(db, String(req.query.category || ""));
      const amount = Number(req.query.amount);
      const confirmed = { ...tx, amount, person: tx.person || resolvedPerson(tx) };
      const splits = feeSplit(confirmed, { baseCategory, multiplier: 1 + feePercent / 100 });
      res.json({ splits: validateSplits(confirmed, splits, category => canonicalCategory(db, category)) });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });
  app.put("/api/transactions/:id/splits", requireAuth, (req, res) => {
    req.body = { splits: req.body?.splits ?? [], splitRevision: req.body?.splitRevision };
    return updateTransaction(req, res);
  });
  app.delete("/api/transactions/:id", requireAuth, (req, res) => {
    const db = getDb();
    const tx = editableTransaction(req, res, db);
    if (!tx) return;
    if (linkedTransaction(db, tx))
      return res
        .status(400)
        .json({
          error: "Unlink this shared payment or transfer before deleting it.",
        });
    db.transactions = db.transactions.filter((t) => t.id !== tx.id);
    saveDb();
    res.json({ ok: true });
  });
};
