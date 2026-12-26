"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { Store } = require("../backend/src/database/storage");
const {
  createTaxDocumentStore,
  prepareDocument,
} = require("../backend/src/modules/reporting/tax-documents.cts");
const {
  assertFixtureProfiles,
  createVerificationDirectory,
  removeVerificationDirectory,
  verificationEnvironment,
} = require("../backend/src/database/verification-storage");

const source = createVerificationDirectory("backup-source");
const restored = createVerificationDirectory("backup-restored");
try {
  const documents = {
    attachments: { "receipt.txt": "Synthetic transaction receipt" },
    imports: { "source.txt": "Synthetic import source" },
    "payroll-documents": { "pay.txt": "Synthetic pay statement" },
    "loan-documents": { "loan.txt": "Synthetic loan evidence" },
    "investment-documents": {
      "statement.txt": "Synthetic investment statement",
    },
  };
  const store = new Store(source);
  let expected;
  try {
    const records = store.load();
    records.users.push({
      id: "profile",
      name: "Backup Demo",
      personalLayout: { dashboard: { hidden: ["outlook"] } },
    });
    records.accounts.push({
      id: "account",
      name: "Synthetic account",
      type: "checking",
      balance: 100.75,
    });
    records.categories.push({ id: "category", name: "Synthetic category" });
    records.transactions.push({
      id: "transaction",
      date: "2026-12-09",
      accountId: "account",
      category: "Synthetic category",
      amount: -19.44,
      tags: "SyntheticTag",
      originalStatement: "Synthetic source statement",
    });
    records.transactionAttachments.push({
      id: "attachment",
      transactionId: "transaction",
      filename: "receipt.txt",
    });
    records.transactionImports.push({
      id: "import",
      filename: "source.csv",
      rows: [
        {
          id: "source-row",
          transactionId: "transaction",
          original: { merchant: "Synthetic source statement" },
        },
      ],
    });
    records.importFormats.push({
      id: "format",
      columns: { date: "Date", amount: "Amount" },
    });
    records.payrollImports.push({ id: "pay", filename: "pay.txt" });
    records.investmentImports.push({
      id: "statement",
      filename: "statement.txt",
    });
    store.save(records);
    expected = store.load();
  } finally {
    store.close();
  }

  for (const [folder, files] of Object.entries(documents)) {
    const directory = path.join(source, folder, "fixture");
    fs.mkdirSync(directory, { recursive: true });
    for (const [name, text] of Object.entries(files)) {
      fs.writeFileSync(path.join(directory, name), text);
    }
  }
  const taxId = "8d8b1910-cf43-4f0d-a80c-79a678b9c910";
  const taxOwner = "Backup Demo";
  const taxScope = (name) => name === taxOwner;
  let taxBytes = Buffer.from("%PDF-1.4\n% Synthetic backup fixture\n%%EOF\n");
  const taxStore = createTaxDocumentStore(source);
  taxStore.save(
    prepareDocument(
      {
        year: "2026",
        person: taxOwner,
        type: "Tax return",
        filename: "synthetic-tax.pdf",
        outcome: "refund",
        amount: "87.50",
        data: taxBytes.toString("base64"),
      },
      [taxOwner],
      taxScope,
      taxId,
    ),
  );
  taxBytes = Buffer.from(
    "%PDF-1.4\n% Synthetic replaced tax document\n%%EOF\n",
  );
  const taxReplacement = taxStore.change("2026", taxId, taxScope, {
    revision: 0,
    type: "Notice of assessment",
    outcome: "refund",
    amount: 91.23,
    filename: "synthetic-tax-replacement.pdf",
    data: taxBytes.toString("base64"),
  });
  assert.equal(taxReplacement.status, 200);
  const taxRecord = taxReplacement.item;
  const flexSettings = Buffer.from(
    JSON.stringify([
      {
        accountId: "account",
        userId: "profile",
        queryId: "7",
        token: "synthetic-backup-fixture",
        enabled: false,
      },
    ]),
  );
  fs.writeFileSync(path.join(source, "ibkr-flex.json"), flexSettings, {
    mode: 0o600,
  });
  execFileSync(process.execPath, [path.join(__dirname, "backup-db.js")], {
    env: {
      ...verificationEnvironment(source),
      PULSE_VERIFY_PROFILES: '["profile"]',
    },
    stdio: "pipe",
  });
  const backups = path.join(source, "backups");
  const [snapshot] = fs
    .readdirSync(backups)
    .filter((name) => name.endsWith(".sqlite"));
  assert.ok(snapshot);
  const database = path.join(restored, "pulse.sqlite");
  fs.copyFileSync(path.join(backups, snapshot), database);
  const savedFlexSettings = path.join(backups, `${snapshot}.ibkr-flex.json`);
  assert.equal(fs.statSync(savedFlexSettings).mode & 0o777, 0o600);
  const recoveredFlexSettings = path.join(restored, "ibkr-flex.json");
  fs.copyFileSync(savedFlexSettings, recoveredFlexSettings);
  assert.ok(fs.readFileSync(recoveredFlexSettings).equals(flexSettings));
  for (const [folder, files] of Object.entries(documents)) {
    fs.cpSync(
      path.join(backups, `${snapshot}.${folder}`),
      path.join(restored, folder),
      { recursive: true },
    );
    for (const [name, text] of Object.entries(files)) {
      assert.equal(
        fs.readFileSync(path.join(restored, folder, "fixture", name), "utf8"),
        text,
      );
    }
  }
  fs.cpSync(
    path.join(backups, `${snapshot}.tax-documents`),
    path.join(restored, "tax-documents"),
    { recursive: true },
  );
  const recoveredTaxes = createTaxDocumentStore(restored);
  assert.deepEqual(recoveredTaxes.list("2026", taxScope), [taxRecord]);
  assert.deepEqual(
    recoveredTaxes.list("2026", () => false),
    [],
  );
  assert.deepEqual(
    fs.readFileSync(recoveredTaxes.find("2026", taxId, taxScope).path),
    taxBytes,
  );

  assertFixtureProfiles(restored, ["profile"]);
  const connection = new DatabaseSync(database, { readOnly: true });
  try {
    assert.equal(
      connection.prepare("PRAGMA integrity_check").get().integrity_check,
      "ok",
    );
  } finally {
    connection.close();
  }
  const recovered = new Store(restored);
  try {
    assert.deepEqual(recovered.load(), expected);
  } finally {
    recovered.close();
  }
  console.log(
    "Synthetic backup restored. SQLite integrity, configuration, private Flex settings, import provenance, attachments, import sources, payroll and investment documents, and scoped tax PDF bytes and metadata matched.",
  );
} finally {
  removeVerificationDirectory(restored);
  removeVerificationDirectory(source);
}
