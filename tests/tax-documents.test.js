const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  createVerificationDirectory,
  removeVerificationDirectory,
} = require("../backend/src/database/verification-storage");
const source = require("../backend/src/modules/reporting/tax-documents.cts");
const compiled = require("../backend/dist/modules/reporting/tax-documents.cjs");

const id = "8d8b1910-cf43-4f0d-a80c-79a678b9c910";
const pdf = Buffer.from("%PDF-1.4\n% Synthetic test\n%%EOF\n");
const input = {
  year: "2026",
  person: "Demo Owner",
  type: "Tax return",
  filename: "../synthetic.pdf",
  outcome: "refund",
  amount: "87.50",
  data: pdf.toString("base64"),
};
const people = ["Demo Owner", "Demo Sender"];
const owner = (value) => value === people[0];

for (const [label, domain] of [
  ["source", source],
  ["compiled", compiled],
]) {
  test(`${label} tax documents preserve existing scoped metadata, exact PDF bytes and cleanup on metadata collision`, () => {
    const directory = createVerificationDirectory(`tax-documents-${label}`);
    try {
      const store = domain.createTaxDocumentStore(directory);
      assert.throws(
        () =>
          domain.prepareDocument(
            { ...input, person: people[1] },
            people,
            owner,
            id,
          ),
        /Choose a tax year, person and document type/,
      );
      assert.throws(
        () =>
          domain.prepareDocument(
            { ...input, data: "bm90IGEgcGRm" },
            people,
            owner,
            id,
          ),
        /Choose a PDF/,
      );
      assert.throws(
        () =>
          domain.prepareDocument({ ...input, amount: -1 }, people, owner, id),
        /Enter a positive refund/,
      );
      assert.deepEqual(store.list("2026", owner), []);
      const prepared = domain.prepareDocument(input, people, owner, id);
      const saved = store.save(prepared);
      assert.equal(saved.filename, "synthetic.pdf");
      assert.equal(saved.amount, 87.5);
      assert.deepEqual(store.list("2026", owner), [saved]);
      assert.deepEqual(
        store.list("2026", (value) => !owner(value)),
        [],
      );
      assert.equal(
        store.find("2026", id, (value) => !owner(value)),
        undefined,
      );
      const document = store.find("2026", id, owner);
      assert.deepEqual(fs.readFileSync(document.path), pdf);
      const metadata = path.join(
        directory,
        "tax-documents",
        "2026",
        `${id}.json`,
      );
      const original = fs.readFileSync(metadata);
      // This stand-in represents a metadata collision during an otherwise new PDF write.
      fs.rmSync(document.path);
      assert.throws(() => store.save(prepared), { code: "EEXIST" });
      assert.equal(fs.existsSync(document.path), false);
      assert.deepEqual(fs.readFileSync(metadata), original);
    } finally {
      removeVerificationDirectory(directory);
    }
  });
}

test("protected replacements are versioned and an unpublished file cannot hide the current PDF", () => {
  const directory = createVerificationDirectory("tax-document-replacement");
  try {
    const store = compiled.createTaxDocumentStore(directory);
    const saved = store.save(
      compiled.prepareDocument(input, people, owner, id),
    );
    const oldPath = store.find("2026", id, owner).path;
    const incomplete = path.join(
      path.dirname(oldPath),
      `${id}.52ce2f4f-163d-456b-85ba-9124894a3f79.pdf`,
    );
    fs.writeFileSync(incomplete, "Unpublished synthetic bytes", {
      mode: 0o600,
    });
    assert.deepEqual(store.list("2026", owner), [saved]);
    assert.deepEqual(fs.readFileSync(store.find("2026", id, owner).path), pdf);
    const metadata = {
      revision: 0,
      type: "Notice of assessment",
      amount: 50,
      outcome: "refund",
    };
    assert.equal(store.change("2026", id, () => false, metadata).status, 404);
    assert.throws(
      () => store.change("2026", id, owner, { ...metadata, data: "YQ==" }),
      /Choose a PDF/,
    );
    assert.deepEqual(fs.readFileSync(oldPath), pdf);
    const replacement = Buffer.from(
      "%PDF-1.4\n% Synthetic replacement\n%%EOF\n",
    );
    const changed = store.change("2026", id, owner, {
      ...metadata,
      filename: "..\\protected-replacement.pdf",
      data: replacement.toString("base64"),
    });
    assert.equal(changed.status, 200);
    assert.equal(changed.item.id, id);
    assert.equal(changed.item.filename, "protected-replacement.pdf");
    assert.equal(changed.item.addedAt, saved.addedAt);
    assert.equal(changed.item.amount, 50);
    assert.equal(changed.item.revision, 1);
    assert.equal(Object.hasOwn(changed.item, "blob"), false);
    assert.equal(fs.existsSync(oldPath), false);
    const current = store.find("2026", id, owner).path;
    assert.deepEqual(fs.readFileSync(current), replacement);
    assert.equal(store.remove("2026", id, owner, "0"), 409);
    assert.equal(store.remove("2026", id, owner, "1"), 200);
    assert.equal(store.remove("2026", id, owner, "1"), 404);
    assert.equal(fs.existsSync(current), false);
    assert.deepEqual(store.list("2026", owner), []);
  } finally {
    removeVerificationDirectory(directory);
  }
});
