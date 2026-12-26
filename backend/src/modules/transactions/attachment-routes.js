'use strict';

const fs = require('node:fs');
const path = require('node:path');

function attachmentType(bytes) {
  if (bytes.subarray(0, 5).toString() === '%PDF-') return 'application/pdf';
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if (bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  return '';
}

module.exports = (app, { requireAuth, getDb, readDb, saveDb, id, directory }) => {
  const folder = path.join(directory, 'attachments');
  const allowed = (req, transactionId) =>
    readDb(req).transactions.some(transaction => transaction.id === transactionId && !transaction.scopePartial);
  app.get('/api/transactions/:id/attachments', requireAuth, (req, res) => {
    if (!allowed(req, req.params.id)) return res.status(404).json({ error: 'Transaction not found in this view.' });
    res.json({ attachments: getDb().transactionAttachments.filter(row => row.transactionId === req.params.id) });
  });
  app.post('/api/transactions/:id/attachments', requireAuth, (req, res) => {
    try {
      if (!allowed(req, req.params.id)) return res.status(404).json({ error: 'Choose a full transaction.' });
      const { data, name } = req.body || {};
      if (typeof data !== 'string' || data.length > 7100000 || typeof name !== 'string')
        throw Error('Choose an image or PDF up to 5 MB.');
      const bytes = Buffer.from(data, 'base64');
      if (!bytes.length || bytes.length > 5 * 1024 * 1024) throw Error('Choose a file up to 5 MB.');
      const mime = attachmentType(bytes);
      if (!mime) throw Error('Supported files are JPEG, PNG, WebP and PDF.');
      const record = { id: id(), transactionId: req.params.id, name: path.basename(name).slice(0, 200),
        mime, size: bytes.length, createdAt: new Date().toISOString() };
      const destination = path.join(folder, record.id);
      fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
      fs.writeFileSync(destination, bytes, { flag: 'wx', mode: 0o600 });
      const db = getDb();
      db.transactionAttachments.push(record);
      try {
        saveDb();
      } catch (error) {
        db.transactionAttachments = db.transactionAttachments.filter(row => row.id !== record.id);
        fs.rmSync(destination, { force: true });
        throw error;
      }
      res.json({ attachment: record });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });
  app.get('/api/attachments/:id', requireAuth, (req, res) => {
    const row = getDb().transactionAttachments.find(record => record.id === req.params.id);
    if (!row || !allowed(req, row.transactionId)) return res.status(404).json({ error: 'File not found in this view.' });
    res.setHeader('Content-Type', row.mime);
    res.setHeader('Content-Disposition', "attachment; filename*=UTF-8''" + encodeURIComponent(row.name));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(path.resolve(folder, row.id));
  });
};


module.exports.attachmentType = attachmentType;
module.exports.attachmentCounts = records => {
  const counts = new Map();
  for (const {transactionId} of records || []) {
    counts.set(transactionId, (counts.get(transactionId) || 0) + 1);
  }
  return counts;
};
