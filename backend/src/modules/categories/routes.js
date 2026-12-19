'use strict';

const { categoryCatalog } = require('../../../../lib/categories');
const { saveCategory, categoryUsage, saveParentIdentity, moveParentGroup, deleteCategory } = require('./settings');

module.exports = (app, { requireAuth, getDb, saveDb, id }) => {
  app.get('/api/categories', requireAuth, (_req, res) => {
    res.json({ categories: categoryCatalog(getDb()) });
  });

  app.get('/api/categories/usage', requireAuth, (req, res) => {
    res.json(categoryUsage(getDb(), String(req.query.name || '')));
  });

  const write = change => (req, res) => {
    try {
      const result = change(getDb(), req.body);
      saveDb();
      res.json(result);
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  };

  app.put('/api/categories', requireAuth, write((db, body) => ({
    categories: saveCategory(db, body, id),
  })));
  app.put('/api/category-groups/color', requireAuth, write((db, body) => ({
    categories: saveParentIdentity(db, body.group, body, id),
  })));
  app.post('/api/category-groups/move', requireAuth, write((db, body) => {
    if (body.confirm !== true) throw Error('Confirm the parent category change.');
    return { categories: moveParentGroup(db, body.from, body.to, id) };
  }));
  app.post('/api/categories/delete', requireAuth, write((db, body) => {
    if (body.confirm !== true) throw Error('Confirm deletion first.');
    return deleteCategory(db, body.name, body.replacement, id);
  }));
};
