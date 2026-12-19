'use strict';

const { existsSync } = require('node:fs');
const { join } = require('node:path');
const { ownerMatches } = require('../../../../lib/owner-scope');
const compiled = join(__dirname, '../../../dist/modules/reporting/tax-documents.cjs');
const { taxYear, documentId, prepareDocument, createTaxDocumentStore } = existsSync(compiled)
  ? require(compiled)
  : require('./tax-documents.cts');
const scope = req => person => !req.query.scopeOwner || ownerMatches(person, String(req.query.scopeOwner));

module.exports = function installTaxDocuments(app, { requireAuth, getDb, id, dataDir }) {
  const documents = createTaxDocumentStore(dataDir);
  const route = '/api/tax-documents';
  app.get(route, requireAuth, (req, res) => {
    const year = taxYear(req.query.year);
    if (!year) return res.status(400).json({ error: 'Choose a tax year.' });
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
  app.get(route + '/:year/:id', requireAuth, (req, res) => {
    const year = taxYear(req.params.year);
    const { id } = req.params;
    if (!year || !documentId(id)) return res.sendStatus(404);
    const document = documents.find(year, id, scope(req));
    if (!document) return res.sendStatus(404);
    res.set('Cache-Control', 'private, no-store');
    res.download(document.path, document.filename);
  });
};
