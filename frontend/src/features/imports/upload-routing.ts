type UploadKind =
  | "transactions"
  | "balances"
  | "payroll"
  | "investments"
  | "screenshot"
  | "receipt";
type UploadSelection = {
  file?: File;
  kind: UploadKind;
  account: string;
  owner: string;
  receiptTransactionId: string;
};
type UploadActions = {
  checkCurrent: () => void;
  bank: (file: File) => Promise<boolean>;
  balances: (payload: {
    csvText: string;
    filename: string;
    account: string;
    owner: string;
  }) => Promise<boolean>;
  payroll: (payload: {
    name: string;
    data: string;
    owner: string;
  }) => Promise<boolean>;
  accountId: (name: string) => Promise<string | undefined>;
  investments: (payload: {
    accountId: string;
    name: string;
    data: string;
    owner: string;
  }) => Promise<boolean>;
  attachment: (file: File, transactionId: string) => Promise<boolean>;
};

function checkFileSize(file: File, kind: UploadKind) {
  const maximum = kind === "receipt" || kind === "screenshot" ? 5 : 8;
  if (file.size > maximum * 1024 * 1024)
    throw new Error(`Choose a file up to ${maximum} MB.`);
}

export async function inspectSelectedUpload<
  Inspection extends { kind: string; sources?: unknown[] },
>(
  file: File,
  kind: UploadKind,
  {
    current,
    readHeader,
    inspect,
  }: {
    current: () => boolean;
    readHeader: () => boolean;
    inspect: (text: string, hasHeader: boolean) => Promise<Inspection>;
  },
) {
  checkFileSize(file, kind);
  if (
    !/\.csv$/i.test(file.name) ||
    !["transactions", "investments"].includes(kind)
  )
    return { investmentSources: 0 };
  const text = await file.text();
  if (!current()) return undefined;
  const hasHeader = readHeader();
  const info = await inspect(text, hasHeader);
  if (!current()) return undefined;
  return {
    inspection: { text, info, hasHeader },
    investmentSources:
      info.kind === "investment" ? (info.sources?.length ?? 0) : 0,
  };
}

export function requireUploadAccount(target: string, names: string[]) {
  if (!target) return;
  const normalize = (value: string) => value.trim().toLowerCase();
  const other = [...new Set(names.filter(Boolean))].filter(
    (name) => normalize(name) !== normalize(target),
  );
  if (other.length) {
    throw new Error(
      `This file contains other accounts (${other.slice(0, 3).join(", ")}). Use main Imports for a multi-account file. No financial records were saved.`,
    );
  }
}

export function readUploadDataURL(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== "string")
        reject(new Error("Could not read the selected file."));
      else resolve(result);
    };
    reader.onerror = () =>
      reject(new Error("Could not read the selected file."));
    reader.onabort = () =>
      reject(new Error("Reading the selected file was canceled."));
    reader.readAsDataURL(file);
  });
}

export async function readUploadBase64(file: File) {
  const data = (await readUploadDataURL(file)).split(",", 2)[1];
  if (data === undefined) throw new Error("Could not read the selected file.");
  return data;
}

export async function routeSelectedUpload(
  { file, kind, account, owner, receiptTransactionId }: UploadSelection,
  actions: UploadActions,
) {
  if (!file) throw new Error("Choose a file first.");
  checkFileSize(file, kind);
  if (
    (kind === "transactions" || kind === "balances") &&
    !file.name.toLowerCase().endsWith(".csv") &&
    !/csv/i.test(file.type)
  ) {
    throw new Error("This import type needs a CSV file.");
  }
  actions.checkCurrent();
  switch (kind) {
    case "transactions":
      return actions.bank(file);
    case "balances": {
      const csvText = await file.text();
      actions.checkCurrent();
      return actions.balances({ csvText, filename: file.name, account, owner });
    }
    case "payroll": {
      if (!owner) throw new Error("Choose the owner of this pay stub.");
      const data = await readUploadBase64(file);
      actions.checkCurrent();
      return actions.payroll({ name: file.name, data, owner });
    }
    case "investments": {
      const accountId = await actions.accountId(account);
      if (!accountId) throw new Error("Choose an investment account.");
      const data = await readUploadBase64(file);
      actions.checkCurrent();
      return actions.investments({ accountId, name: file.name, data, owner });
    }
    case "receipt":
      if (!receiptTransactionId)
        throw new Error("Choose the existing transaction for this receipt.");
      return actions.attachment(file, receiptTransactionId);
    case "screenshot":
      throw new Error(
        "Use the screenshot extraction controls to review this file.",
      );
  }
}

type OwnerChoice = { value: string; label: string };
type ImportAccount = { name: string };
type ImportDestination = {
  person: HTMLSelectElement;
  account: HTMLSelectElement;
  owner: HTMLSelectElement;
  readPeople: () => Promise<OwnerChoice[]>;
  readAccounts: () => Promise<ImportAccount[]>;
  defaultPerson: () => string;
  resetDraft: () => void;
  applyAccounts: (accounts: ImportAccount[]) => void;
  announce: (message: string) => void;
  changed: () => void;
  scopeVersion: () => number;
};

export function connectImportDestination({
  person,
  account,
  owner,
  readPeople,
  readAccounts,
  defaultPerson,
  resetDraft,
  applyAccounts,
  announce,
  changed,
  scopeVersion,
}: ImportDestination) {
  let revision = 0;
  async function refresh() {
    const version = ++revision;
    const scope = scopeVersion();
    const selectedPerson = person.value;
    const accounts = await readAccounts();
    if (
      version !== revision ||
      scope !== scopeVersion() ||
      person.value !== selectedPerson
    )
      return false;
    const previous = account.value;
    account.replaceChildren(
      new Option("Use accounts in file", ""),
      ...accounts.map(({ name }) => new Option(name, name)),
    );
    if (accounts.some(({ name }) => name === previous))
      account.value = previous;
    applyAccounts(accounts);
    owner.value = selectedPerson === "__everyone__" ? "" : selectedPerson;
    return true;
  }
  person.onchange = async () => {
    person.disabled = true;
    try {
      resetDraft();
      account.value = "";
      if (!(await refresh())) return;
      const label =
        person.value === "__everyone__"
          ? "everyone"
          : person.value || "the selected person";
      announce(`Showing accounts for ${label}.`);
      changed();
    } catch (error) {
      announce(
        error instanceof Error ? error.message : "Could not load accounts.",
      );
    } finally {
      person.disabled = false;
    }
  };
  return async (useDefault = false) => {
    const scope = scopeVersion();
    const before = useDefault ? "" : person.value;
    const people = (await readPeople()).filter(
      ({ value }) => value && !value.startsWith("__"),
    );
    if (scope !== scopeVersion()) return;
    person.replaceChildren(
      new Option("Choose a person", ""),
      ...people.map(({ label, value }) => new Option(label, value)),
      new Option("Everyone · mixed-owner file", "__everyone__"),
    );
    owner.replaceChildren(
      new Option("Use source / account owner", ""),
      ...people.map(({ label, value }) => new Option(label, value)),
    );
    person.value = before || defaultPerson();
    if (!person.value && people.length === 1) person.value = people[0].value;
    await refresh();
  };
}
