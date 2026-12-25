"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { Store } = require("../backend/src/database/storage");

const documentFolders = [
  "attachments",
  "imports",
  "payroll-documents",
  "investment-documents",
  "tax-documents",
];

async function backup() {
  const directory = process.env.HF_DATA_DIR || path.join(__dirname, "../data");
  if (Object.hasOwn(process.env, "PULSE_VERIFY_TOKEN")) {
    require("../backend/src/database/verification-storage").assertFixtureProfiles(
      directory,
      JSON.parse(process.env.PULSE_VERIFY_PROFILES ?? "null"),
    );
  }
  const store = new Store(directory);
  try {
    const folder = path.join(directory, "backups");
    fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const target = path.join(folder, `pulse-${timestamp}.sqlite`);
    await store.backup(target);
    for (const name of documentFolders) {
      const source = path.join(directory, name);
      if (fs.existsSync(source))
        fs.cpSync(source, `${target}.${name}`, { recursive: true });
    }
    console.log("SQLite backup saved:", target);
  } finally {
    store.close();
  }
}

backup().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
