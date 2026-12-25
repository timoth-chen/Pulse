"use strict";

const { existsSync, readFileSync } = require("node:fs");
const { join } = require("node:path");
const { ownerMatches } = require("../../app/owner-scope");
const compiled = join(__dirname, "../../../dist/modules/reporting/tax-documents.cjs");
const { taxYear, prepareDocument, createTaxDocumentStore } = existsSync(compiled)
  ? require(compiled)
  : require("./tax-documents.cts");
const scope = req => person => !req.query.scopeOwner || ownerMatches(person, String(req.query.scopeOwner));

module.exports = function installTaxDocuments(app, { requireAuth, getDb, id, dataDir }) {
  const documents = createTaxDocumentStore(dataDir);
  const route = "/api/tax-documents";
  const detail = route + "/:year/:id";
  const respond = (res, status, body) => {
    if (status === 404) return res.sendStatus(404);
    if (status === 409) return res.status(409).json({ error: "This document changed. Reopen it and try again." });
    res.json(body);
  };
  app.get(route, requireAuth, (req, res) => {
    const year = taxYear(req.query.year);
    if (!year) return res.status(400).json({ error: "Choose a tax year." });
    res.json({ items: documents.list(year, scope(req)) });
  });
  app.post(route, requireAuth, (req, res) => {
    let document;
    try {
      document = prepareDocument(req.body, getDb().users.map(user => user.name), scope(req), id());
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }
    res.json({ item: documents.save(document) });
  });
  app.get(detail, requireAuth, (req, res) => {
    const document = documents.find(req.params.year, req.params.id, scope(req));
    if (!document) return res.sendStatus(404);
    res.set("Cache-Control", "private, no-store");
    res.attachment(document.filename).type("application/pdf")
      .set("X-Content-Type-Options", "nosniff").send(readFileSync(document.path));
  });
  app.put(detail, requireAuth, (req, res) => {
    const { year, id } = req.params;
    let result;
    try {
      result = documents.change(year, id, scope(req), req.body ?? {});
    } catch (error) {
      return error.code ? res.status(500).json({ error: "Could not save the tax document. Try again." })
        : res.status(400).json({ error: error.message });
    }
    respond(res, result.status, { item: result.item });
  });
  app.delete(detail, requireAuth, (req, res) => {
    const { year, id } = req.params;
    respond(res, documents.remove(year, id, scope(req), req.query.revision), { ok: true });
  });
};
