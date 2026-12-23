'use strict';

const { syncOwnerProfiles } = require('./profiles');
const migrateCardSchedules = require('../modules/bills/funds-bills-migration');
const migrateChexyTiming = require('../modules/bills/chexy-timing-migration');

function runStartupMigrations(db, id, save, requireExisting) {
  const steps = [
    ['owner profiles', syncOwnerProfiles],
    ['scheduled card bills', migrateCardSchedules],
    ['Chexy charge dates', migrateChexyTiming],
  ];
  if (requireExisting) {
    const candidate = structuredClone(db);
    const pending = [];
    for (const [label, migrate] of steps) if (migrate(candidate, id)) pending.push(label);
    if (pending.length) throw new Error(`Startup requires approval for pending record updates (${pending.join(', ')}).`);
    return;
  }
  for (const [, migrate] of steps) if (migrate(db, id)) save();
}

module.exports = { runStartupMigrations };
