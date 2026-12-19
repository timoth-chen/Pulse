const {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} = require("node:fs") as typeof import("node:fs");
const { basename, join } = require("node:path") as typeof import("node:path");

const documentTypes = [
  "Tax return",
  "Notice of assessment",
  "T4",
  "T4A",
  "T5",
  "T3",
  "T5008",
  "RRSP contribution receipt",
  "Tax slip",
  "Receipt",
  "Other",
];
const outcomes = ["refund", "owing", "even"];

type TaxDocument = {
  id: string;
  year: string;
  person: string;
  type: string;
  filename: string;
  outcome?: string;
  amount?: number;
  addedAt: string;
};
type Input = Partial<
  Record<
    "year" | "person" | "type" | "filename" | "data" | "outcome" | "amount",
    unknown
  >
>;

function taxYear(value: unknown) {
  const year = String(value);
  return /^20\d{2}$/.test(year) ? year : undefined;
}
const documentId = (value: string) => /^[a-f0-9-]{36}$/i.test(value);

function prepareDocument(
  input: Input,
  people: string[],
  inScope: (person: string) => boolean,
  id: string,
) {
  const { person, type, filename, data, outcome, amount } = input;
  const year = taxYear(input.year);
  if (
    !year ||
    typeof person !== "string" ||
    !people.includes(person) ||
    !inScope(person) ||
    typeof type !== "string" ||
    !documentTypes.includes(type)
  ) {
    throw new Error("Choose a tax year, person and document type.");
  }
  const hasAmount = Boolean(outcome);
  const value = Number(amount);
  if (
    hasAmount &&
    (!["Tax return", "Notice of assessment"].includes(type) ||
      typeof outcome !== "string" ||
      !outcomes.includes(outcome) ||
      (outcome !== "even" &&
        (!Number.isFinite(value) || value <= 0 || value > 1e9)))
  ) {
    throw new Error(
      "Enter a positive refund or balance owing, or choose neither.",
    );
  }
  if (typeof data !== "string" || data.length > 14_000_000) {
    throw new Error("Choose a PDF up to 10 MB.");
  }
  const bytes = Buffer.from(data, "base64");
  if (
    bytes.length > 10 * 1024 * 1024 ||
    bytes.subarray(0, 5).toString() !== "%PDF-"
  ) {
    throw new Error("Choose a PDF up to 10 MB.");
  }
  const record: TaxDocument = {
    id,
    year,
    person,
    type,
    filename: basename(String(filename || "Document.pdf")).slice(0, 200),
    ...(hasAmount && typeof outcome === "string"
      ? {
          outcome,
          amount: outcome === "even" ? 0 : Math.round(value * 100) / 100,
        }
      : {}),
    addedAt: new Date().toISOString(),
  };
  return { record, bytes };
}

const metadata = (path: string) =>
  JSON.parse(readFileSync(path, "utf8")) as TaxDocument;

function createTaxDocumentStore(dataDir: string) {
  const directory = join(dataDir, "tax-documents");
  return {
    list(year: string, inScope: (person: string) => boolean) {
      const folder = join(directory, year);
      if (!existsSync(folder)) return [];
      return readdirSync(folder)
        .filter((name) => /^[a-f0-9-]{36}\.json$/i.test(name))
        .map((name) => metadata(join(folder, name)))
        .filter((item) => inScope(item.person))
        .sort((a, b) => b.addedAt.localeCompare(a.addedAt));
    },
    save({ record, bytes }: ReturnType<typeof prepareDocument>) {
      const folder = join(directory, record.year);
      mkdirSync(folder, { recursive: true, mode: 0o700 });
      const document = join(folder, `${record.id}.pdf`);
      writeFileSync(document, bytes, { flag: "wx", mode: 0o600 });
      try {
        writeFileSync(
          join(folder, `${record.id}.json`),
          JSON.stringify(record),
          { flag: "wx", mode: 0o600 },
        );
      } catch (error) {
        rmSync(document, { force: true });
        throw error;
      }
      return record;
    },
    find(year: string, id: string, inScope: (person: string) => boolean) {
      const folder = join(directory, year);
      const path = join(folder, `${id}.json`);
      if (!existsSync(path)) return undefined;
      const record = metadata(path);
      if (!inScope(record.person)) return undefined;
      return { filename: record.filename, path: join(folder, `${id}.pdf`) };
    },
  };
}

module.exports = {
  taxYear,
  documentId,
  prepareDocument,
  createTaxDocumentStore,
};
