"use strict";

const { existsSync, unlinkSync } = require("node:fs");
const { join } = require("node:path");
const verification = require("../backend/src/database/verification-storage");
const directory = verification.configuredVerificationDirectory();
verification.assertFixtureProfiles(directory, ["avery-demo", "morgan-demo"]);
const { Store } = require("../backend/src/database/storage");
const save = Store.prototype.save;
const marker = join(directory, "interrupt-allocation");
const documentMarker = join(directory, "interrupt-document");
Store.prototype.save = function (db, ...args) {
  if (this.directory === directory && existsSync(documentMarker) &&
      db.billDocuments?.some(row => row.status === "approved" && row.fields.provider === "Demo Interrupted")) {
    unlinkSync(documentMarker);
    throw Error("Synthetic interruption before the document commit.");
  }
  if (this.directory === directory && existsSync(marker) &&
      db.transactions.some(row => row.splits?.some(part => part.settlement?.billId === "demo-rent"))) {
    unlinkSync(marker);
    throw Error("Synthetic interruption before the settlement commit.");
  }
  return save.call(this, db, ...args);
};
