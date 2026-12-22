"use strict";

const { importBalances, listBalanceImports, stageBalances } = require("./balance-import");
const { assertAccounts } = require("./owner");

const scopeRows = (mapping) => mapping.map(({ name, include }) => ({
  transaction: { account: name },
  excluded: include === false,
}));

module.exports = function installBalanceRoutes(app, { requireAuth, getDb, save, restore }) {
  app.get("/api/balance-imports", requireAuth, (req, res) => {
    const owner = String(req.query.scopeOwner || "");
    res.json({ items: listBalanceImports(getDb(), owner) });
  });

  app.post("/api/balance-imports", requireAuth, (req, res) => {
    const db = getDb();
    try {
      const { account, owner, csvText, filename } = req.body;
      const importing = req.query.importOwner;
      if (account && !db.accounts.some((row) => row.name === account) && !db.loans.some((row) => row.name === account))
        throw Error("Choose an existing account for missing account names.");
      if (owner && !db.users.some((row) => row.name === owner))
        throw Error("Choose an existing owner.");
      const item = stageBalances(db, String(csvText || ""), filename, {
        account: String(account || ""),
        owner: String(owner || ""),
      });
      assertAccounts(db, scopeRows(item.mapping), importing);
      const staged = db.balanceImports.find(({ id }) => id === item.id);
      if (staged) staged.importOwner = importing || null;
      save();
      res.json({ item });
    } catch (error) {
      restore();
      res.status(400).json({ error: error.message });
    }
  });

  app.post("/api/balance-imports/:id/commit", requireAuth, (req, res) => {
    const db = getDb();
    try {
      const staged = db.balanceImports.find(({ id }) => id === req.params.id);
      assertAccounts(db, scopeRows(req.body.mapping || staged?.mapping || []), staged?.importOwner);
      const result = importBalances(db, req.params.id, req.body);
      save();
      res.json({ result });
    } catch (error) {
      restore();
      res.status(400).json({ error: error.message });
    }
  });
};
