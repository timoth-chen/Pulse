"use strict";

const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { extract } = require("../payroll/payroll-extract");
const { attachmentType } = require("../transactions/attachment-routes");
const { ownerMatches, recordOwners } = require("../../app/owner-scope");
const { isOccurrence, splitPayments } = require("./settlements");
const { extractFields, reviewedFields } = require("./document-fields");
const { categoryCatalog } = require("../categories/categories");

const normalize = value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const conflict = message => Object.assign(Error(message), { status: 409 });
const digest = bytes => createHash("sha256").update(bytes).digest("hex");

function belongs(db, account, person) {
  return account && !account.archived && (!account.currency || account.currency === "CAD") &&
    ownerMatches(recordOwners(account, db), person);
}

function updateCard(db, view, person, fields, input) {
  const card = view.accounts.find(row => row.id === input.accountId);
  if (card?.type !== "credit" || !belongs(db, card, person)) throw Error("Choose a CAD credit card in this owner view.");
  const funding = view.accounts.find(row => row.id === card.payFromAccountId);
  if (!belongs(db, funding, person) || funding.type !== "checking")
    throw Error("Choose the card’s funding account in Accounts before applying this statement.");
  const close = fields.periodEnd || fields.statementDate;
  if (card.statementCloseDate > close || card.statementBalanceAsOf > close)
    throw conflict("A newer statement is recorded. Keep the older document as an attachment.");
  if (card.statementCloseDate === close && card.statementBalanceAsOf &&
      card.statementBalance !== undefined && card.statementBalance !== null &&
      (card.statementBalance !== fields.statementBalance || card.paymentDueDate !== fields.dueDate))
    throw conflict("This statement conflicts with an existing balance. Review the card in Accounts.");
  const original = db.accounts.find(row => row.id === card.id);
  Object.assign(original, {
    statementCloseDate: close, statementIssueDate: fields.statementDate,
    paymentDueDate: fields.dueDate, statementBalance: fields.statementBalance,
    statementBalanceAsOf: close,
    minimumPayment: fields.minimum,
  });
  return { accountId: card.id };
}

function updateUtility(db, view, person, fields, input, today, id) {
  const { provider, dueDate, amount, statementDate } = fields;
  const account = view.accounts.find(row => row.id === input.accountId);
  if (!belongs(db, account, person) || !["checking", "credit", "cash", "savings"].includes(account.type))
    throw Error("Choose an active payment account in this owner view.");
  const eligible = view.bills.filter(row => row.person === person && row.direction !== "incoming" &&
    !row.settlementCounterparty && !row.linkedLoanId && row.paymentMethod !== "chexy" &&
    !row.processingFeePercent && row.payFromAccountId === account.id && isOccurrence(row, dueDate));
  const matches = row => normalize(row.matchMerchant || row.name) === normalize(provider);
  if (input.action === "create") {
    const existing = view.bills.some(row => row.person === person && row.direction !== "incoming" &&
      !["cancelled", "paused"].includes(row.status) && (!row.endDate || row.endDate >= dueDate) &&
      matches(row));
    if (existing) throw conflict("A bill already exists for this provider. Select its occurrence or attach the document.");
    if (!["monthly", "one-time"].includes(input.frequency))
      throw Error("Choose a one-time or monthly bill.");
    if (!categoryCatalog(db).some(row => row.type === "expense" && row.name === input.category))
      throw Error("Choose an expense category for this bill.");
    const bill = {
      id: id(), person, name: provider, matchMerchant: provider, amount, category: input.category,
      frequency: input.frequency, kind: input.frequency === "monthly" ? "variable" : "fixed",
      nextDueDate: dueDate, scheduleAnchorDate: dueDate, status: "active", direction: "outgoing",
      payFromAccountId: account.id, statementDate, occurrenceAmounts: { [dueDate]: amount },
      amountReviewedStatementDate: statementDate,
    };
    db.bills.push(bill);
    return { billId: bill.id, accountId: account.id };
  }
  const selected = eligible.find(row => row.id === input.billId);
  if (!selected || (!matches(selected) && eligible.some(matches)))
    throw Error("Choose an existing bill with the same owner, account and due date.");
  const bill = db.bills.find(row => row.id === selected.id);
  const hasEvidence = [...db.billPayments, ...splitPayments(db, today)].some(row =>
    row.billId === bill.id && row.dueDate === dueDate);
  if (hasEvidence || bill.settlementOccurrences?.[dueDate] || bill.paymentCorrections?.some(row => row.dueDate === dueDate))
    throw conflict("This occurrence has payment history. Attach the statement without changing the amount.");
  bill.occurrenceAmounts = { ...bill.occurrenceAmounts, [dueDate]: amount };
  return { billId: bill.id, accountId: account.id };
}

function decide(db, view, document, input, today, id) {
  if (document.status !== "review" || input.revision !== document.revision)
    throw conflict("This document was already reviewed. Reload the list.");
  if (!["attach", "reject", "create", "update", "card"].includes(input.action))
    throw Error("Choose a review action.");
  if (input.action !== "reject" && input.confirmed !== true) throw Error("Confirm the review before continuing.");
  if (input.action === "reject") return { status: "rejected" };
  if (input.action === "attach") {
    const linked = input.billId && view.bills.find(row => row.id === input.billId && row.person === document.person);
    if (input.billId && !linked) throw Error("Choose a bill in this owner view.");
    return { status: "attached", ...(linked && { billId: linked.id }) };
  }
  const fields = reviewedFields(input.fields, today);
  if (document.fields.currency === "USD" || (document.fields.kind === "card" && fields.kind !== "card") ||
      (fields.kind === "card") !== (input.action === "card"))
    throw Error("Check the document type and currency. Only CAD obligations are supported.");
  const prior = (db.billDocuments || []).filter(row => row.status === "approved" && row.person === document.person);
  const overlapping = prior.some(row => {
    const previous = row.reviewed;
    if (fields.kind !== previous.kind || (fields.kind === "card" && row.accountId !== input.accountId)) return false;
    if (fields.kind === "utility" && row.billId !== input.billId && normalize(previous.provider) !== normalize(fields.provider)) return false;
    return previous.dueDate === fields.dueDate ||
      (previous.periodStart && fields.periodStart && fields.periodStart <= previous.periodEnd && fields.periodEnd >= previous.periodStart);
  });
  if (overlapping) throw conflict("This statement overlaps an approved obligation. Keep it as an attachment.");
  const result = fields.kind === "card"
    ? updateCard(db, view, document.person, fields, input)
    : updateUtility(db, view, document.person, fields, input, today, id);
  return { status: "approved", reviewed: fields, ...result };
}

module.exports = function install(app, { requireAuth, currentUser, readDb, getDb, saveDb, directory, id, todayStr }) {
  const folder = path.join(directory, "imports", "bill-documents");
  const scope = req => String(req.query.scopeOwner || "");
  const visible = req => (getDb().billDocuments || []).filter(row =>
    row.userId === req.user.id && (!scope(req) || ownerMatches(row.person, scope(req))));
  const owner = (req, person) => getDb().users.some(row => row.name === person) &&
    (!scope(req) || ownerMatches(person, scope(req)));
  const route = (method, suffix, handler) => app[method]("/api/bill-documents" + suffix, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try { await handler(req, res); }
    catch (error) {
      res.status(error.status || 400).json({
        error: error.code ? "The document could not be processed. Check the local storage." : error.message,
      });
    }
  });
  const find = req => {
    const row = visible(req).find(item => item.id === req.params.id);
    if (!row) throw Object.assign(Error("Document unavailable in this view."), { status: 404 });
    return row;
  };
  const original = document => {
    const bytes = fs.readFileSync(path.join(folder, document.id));
    if (digest(bytes) !== document.hash) throw Error("The original document failed its integrity check.");
    return bytes;
  };
  route("get", "", (req, res) => res.json({ items: visible(req).map(({ hash, ...item }) => item) }));
  route("get", "/:id/source", (req, res) => {
    const row = find(req);
    const bytes = original(row);
    res.setHeader("Content-Type", row.mime);
    res.setHeader("Content-Disposition", "attachment; filename*=UTF-8''" + encodeURIComponent(row.name));
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(bytes);
  });
  route("post", "", async (req, res) => {
    const { name, data, person } = req.body || {};
    if (!owner(req, person)) throw Error("Choose an owner in this reporting view.");
    if (typeof data !== "string" || data.length > 7000000 || typeof name !== "string" || !name.trim())
      throw Error("Select a PDF, PNG or JPEG up to 5 MB.");
    const bytes = Buffer.from(data, "base64");
    const mime = attachmentType(bytes);
    if (!["application/pdf", "image/png", "image/jpeg"].includes(mime) ||
        bytes.length > 5 * 1024 * 1024 || bytes.toString("base64") !== data ||
        (mime === "application/pdf" && !bytes.subarray(-1024).includes("%%EOF")))
      throw Error("Select a complete PDF, PNG or JPEG up to 5 MB.");
    const attachment = req.body.attachTo;
    if (attachment && !readDb(req).bills.some(bill => bill.id === attachment && bill.person === person))
      throw Error("Choose a bill for this owner before attaching a source.");
    const hash = digest(bytes);
    const duplicate = () => (getDb().billDocuments || []).some(row => row.hash === hash && row.status !== "rejected");
    if (duplicate()) throw conflict("This document has already been uploaded. Review the existing document.");
    fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
    const documentId = id();
    const file = path.join(folder, documentId);
    const fd = fs.openSync(file, "wx", 0o600);
    let saved = false;
    try {
      try {
        fs.writeFileSync(fd, bytes);
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
      // Supporting contracts and receipts need no OCR or statement approval.
      const result = attachment ? null : await extract(file, mime).catch(() => {
        throw Error("The document could not be read locally. Choose a clearer PDF or image.");
      });
      if (!attachment && (!result.text?.trim() || result.pages > 20)) throw Error("Choose a readable document of up to 20 pages.");
      if (duplicate()) throw conflict("This document has already been uploaded.");
      if (currentUser(req)?.id !== req.user.id || !owner(req, person))
        throw Object.assign(Error("The selected profile changed. Start the review again."), { status: 401 });
      const document = {
        id: documentId, userId: req.user.id, person, hash, mime, size: bytes.length,
        name: path.basename(name.replaceAll("\\", "/")).slice(0, 200), createdAt: new Date().toISOString(),
        revision: 1,
        ...(attachment ? { status: "attached", billId: attachment, engine: "Original", fields: {}, warnings: [] }
          : { status: "review", engine: result.engine, ...extractFields(result.text) }),
      };
      (getDb().billDocuments ||= []).push(document);
      saveDb();
      saved = true;
      const { hash: omitted, ...item } = document;
      res.json({ item });
    } finally {
      if (!saved) fs.rmSync(file, { force: true });
    }
  });
  route("post", "/:id/decision", (req, res) => {
    const row = find(req);
    original(row);
    const db = getDb();
    const view = readDb(req);
    const result = decide(db, view, row, req.body || {}, todayStr(), id);
    Object.assign(row, result, { revision: row.revision + 1, reviewedAt: new Date().toISOString() });
    try { saveDb(); }
    catch {
      res.status(500).json({ error: "The review could not be saved. Reopen the document and try again." });
      return;
    }
    res.json({ status: row.status, billId: row.billId, accountId: row.accountId });
  });
};
module.exports.decide = decide;
