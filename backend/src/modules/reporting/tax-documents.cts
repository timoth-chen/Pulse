const {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  linkSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} = require("node:fs") as typeof import("node:fs");
const { randomUUID } = require("node:crypto") as typeof import("node:crypto");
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
  revision?: number;
  blob?: string;
};
type Input = Partial<
  Record<
    | "year"
    | "person"
    | "type"
    | "filename"
    | "data"
    | "outcome"
    | "amount"
    | "revision",
    unknown
  >
>;

function taxYear(value: unknown) {
  const year = String(value);
  return /^20\d{2}$/.test(year) ? year : undefined;
}
const documentId = (value: string) =>
  /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);

function fields({ type, outcome, amount }: Input) {
  if (typeof type !== "string" || !documentTypes.includes(type))
    throw new Error("Choose a document type.");
  const value = Number(amount);
  if (
    outcome &&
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
  return {
    type,
    outcome: outcome && typeof outcome === "string" ? outcome : undefined,
    amount: outcome
      ? outcome === "even"
        ? 0
        : Math.round(value * 100) / 100
      : undefined,
  };
}

function pdf({ data, filename }: Input) {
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
  return {
    bytes,
    filename: basename(
      String(filename || "Document.pdf").replaceAll("\\", "/"),
    ).slice(0, 200),
  };
}

function prepareDocument(
  input: Input,
  people: string[],
  inScope: (person: string) => boolean,
  id: string,
) {
  const { person, type } = input;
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
  const { bytes, filename } = pdf(input);
  const record: TaxDocument = {
    id,
    year,
    person,
    filename,
    ...fields(input),
    addedAt: new Date().toISOString(),
  };
  if (record.outcome === undefined) {
    delete record.outcome;
    delete record.amount;
  }
  return { record, bytes };
}

const metadata = (path: string) =>
  JSON.parse(readFileSync(path, "utf8")) as TaxDocument;

function publicRecord(record: TaxDocument) {
  const { blob: _blob, ...item } = record;
  return item;
}

function createTaxDocumentStore(dataDir: string) {
  const directory = join(dataDir, "tax-documents");
  const recordPath = (year: string, id: string) =>
    join(directory, year, `${id}.json`);
  const filePath = ({ year, id, blob }: TaxDocument) =>
    join(
      directory,
      year,
      blob && documentId(blob) ? `${id}.${blob}.pdf` : `${id}.pdf`,
    );

  function read(
    year: string,
    id: string,
    inScope: (person: string) => boolean,
  ) {
    if (!taxYear(year) || !documentId(id)) return;
    const path = recordPath(year, id);
    if (!existsSync(path)) return;
    const record = metadata(path);
    if (record.id === id && record.year === year && inScope(record.person))
      return record;
  }

  function writePrivate(path: string, data: string | Buffer) {
    const fd = openSync(path, "wx", 0o600);
    try {
      writeFileSync(fd, data);
      fsyncSync(fd);
    } catch (error) {
      discardInactive(path);
      throw error;
    } finally {
      closeSync(fd);
    }
  }
  function discardInactive(path: string) {
    try {
      rmSync(path, { force: true });
    } catch {
      // The active manifest is already committed. Private cleanup can be retried offline.
    }
  }

  function publish(
    record: TaxDocument,
    bytes: Buffer | undefined,
    previous?: TaxDocument,
  ) {
    const path = recordPath(record.year, record.id);
    const temporary = `${path}.${randomUUID()}.tmp`;
    const document = filePath(record);
    let wroteBytes = false;
    try {
      if (bytes) {
        writePrivate(document, bytes);
        wroteBytes = true;
      }
      writePrivate(temporary, JSON.stringify(record));
      if (previous) renameSync(temporary, path);
      else linkSync(temporary, path);
    } catch (error) {
      if (wroteBytes) discardInactive(document);
      throw error;
    } finally {
      discardInactive(temporary);
    }
    if (bytes && previous) discardInactive(filePath(previous));
    return publicRecord(record);
  }

  return {
    list(year: string, inScope: (person: string) => boolean) {
      if (!taxYear(year)) return [];
      const folder = join(directory, year);
      if (!existsSync(folder)) return [];
      return readdirSync(folder)
        .filter(
          (name) => name.endsWith(".json") && documentId(name.slice(0, -5)),
        )
        .map((name) => read(year, name.slice(0, -5), inScope))
        .filter((item): item is TaxDocument => item !== undefined)
        .sort((a, b) => b.addedAt.localeCompare(a.addedAt))
        .map(publicRecord);
    },
    save({ record, bytes }: ReturnType<typeof prepareDocument>) {
      mkdirSync(join(directory, record.year), { recursive: true, mode: 0o700 });
      return publish(record, bytes);
    },
    find(year: string, id: string, inScope: (person: string) => boolean) {
      const record = read(year, id, inScope);
      if (record) return { filename: record.filename, path: filePath(record) };
    },
    change(
      year: string,
      id: string,
      inScope: (person: string) => boolean,
      input: Input,
    ) {
      const previous = read(year, id, inScope);
      if (!previous) return { status: 404 } as const;
      if (input.revision !== (previous.revision ?? 0))
        return { status: 409 } as const;
      const replacement = input.data !== undefined ? pdf(input) : undefined;
      const record = {
        ...previous,
        ...fields(input),
        revision: (previous.revision ?? 0) + 1,
        ...(replacement && {
          blob: randomUUID(),
          filename: replacement.filename,
        }),
      };
      return {
        status: 200,
        item: publish(record, replacement?.bytes, previous),
      } as const;
    },
    remove(
      year: string,
      id: string,
      inScope: (person: string) => boolean,
      revision: unknown,
    ) {
      const previous = read(year, id, inScope);
      if (!previous) return 404;
      if (revision !== String(previous.revision ?? 0)) return 409;
      rmSync(recordPath(year, id));
      discardInactive(filePath(previous));
      return 200;
    },
  };
}

module.exports = {
  taxYear,
  documentId,
  prepareDocument,
  createTaxDocumentStore,
};
