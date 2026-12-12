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
  bank: (file: File) => Promise<void>;
  balances: (payload: {
    csvText: string;
    filename: string;
    account: string;
    owner: string;
  }) => Promise<void>;
  payroll: (payload: {
    name: string;
    data: string;
    owner: string;
  }) => Promise<void>;
  accountId: (name: string) => Promise<string | undefined>;
  investments: (payload: {
    accountId: string;
    name: string;
    data: string;
    owner: string;
  }) => Promise<void>;
  attachment: (file: File, transactionId: string) => Promise<void>;
};

function base64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result =
        typeof reader.result === "string"
          ? reader.result.split(",", 2)[1]
          : undefined;
      if (result === undefined)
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

export async function routeSelectedUpload(
  { file, kind, account, owner, receiptTransactionId }: UploadSelection,
  actions: UploadActions,
) {
  if (!file) throw new Error("Choose a file first.");
  const maximum = kind === "receipt" || kind === "screenshot" ? 5 : 8;
  if (file.size > maximum * 1024 * 1024)
    throw new Error(`Choose a file up to ${maximum} MB.`);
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
      const data = await base64(file);
      actions.checkCurrent();
      return actions.payroll({ name: file.name, data, owner });
    }
    case "investments": {
      const accountId = await actions.accountId(account);
      if (!accountId) throw new Error("Choose an investment account.");
      const data = await base64(file);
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
