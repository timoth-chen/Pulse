import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import storage from "../backend/src/database/storage.js";
import dates from "../backend/src/modules/forecast/dates.js";
import tax from "../backend/src/modules/reporting/tax-documents.cts";
import { seedAcceptance } from "./dashboard-acceptance-fixtures.mjs";

export const taxId = "b2bb0439-a2b7-4ed7-b02f-06c00666b941";
export function pdf(text) {
  if (!/^[a-z -]+$/i.test(text)) throw Error("Use a synthetic PDF label.");
  return syntheticPdf(["Synthetic Pulse review - " + text]);
}

export function syntheticPdf(lines) {
  if (!lines.every(line => /^[A-Za-z0-9 :.,\-$]+$/.test(line))) throw Error("Use synthetic PDF text.");
  const stream = "BT /F1 14 Tf 72 700 Td 24 TL\n" + lines.map(line => "(" + line + ") Tj T*\n").join("") + "ET\n";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>
stream
${stream}endstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = body.length;
    body += `${index + 1} 0 obj
${object}
endobj
`;
    return String(offset).padStart(10, "0");
  });
  const xref = body.length;
  body += `xref
0 ${objects.length + 1}
0000000000 65535 f\r\n`;
  body += offsets.map(offset => `${offset} 00000 n\r\n`).join("");
  body += `trailer
<< /Size ${objects.length + 1} /Root 1 0 R >>
startxref
${xref}
%%EOF
`;
  return Buffer.from(body);
}
export const providerXml = readFileSync(new URL("./mandatory-completion-flex.xml", import.meta.url), "utf8");

export function seedCompletion(directory, today) {
  const { avery, morgan } = seedAcceptance(directory, today, false);
  const due = dates.addDays(today, 3);
  const store = new storage.Store(directory);
  try {
    const db = store.load();
    db.accounts.push(
      { id: "completion-flex", type: "investment", brokerAccountId: "U000DEMO", name: "Synthetic IBKR Review", person: avery, institution: "IBKR", currency: "CAD", balance: 20, balanceAsOf: "2026-12-01" },
      { id: "completion-cash", type: "checking", name: "Synthetic Bill Cash", person: avery, currency: "CAD", balance: 1000, balanceAsOf: today },
    );
    db.bills.push({
      id: "completion-bill", name: "Synthetic bill to correct", person: avery, status: "active",
      category: "Utilities", amount: 125, frequency: "monthly", payFromAccountId: "completion-cash",
      scheduleAnchorDate: due, nextDueDate: dates.addDays(due, 40),
    });
    db.billPayments.push({
      id: "completion-payment", billId: "completion-bill", name: "Synthetic bill to correct",
      date: today, dueDate: due, amount: 125, person: avery, accountId: "completion-cash",
    });
    db.reportViews.push({
      id: "completion-report", userId: "avery-demo", name: "Synthetic quarterly report",
      revision: 1, config: { period: "quarterly", grouping: "merchant" },
    });
    store.save(db);
  } finally {
    store.close();
  }
  const year = today.slice(0, 4);
  tax.createTaxDocumentStore(directory).save(tax.prepareDocument({
    year, person: avery, type: "T4", filename: "synthetic-tax-review.pdf", data: pdf("original").toString("base64"),
  }, [avery, morgan], person => person === avery, taxId));
  writeFileSync(join(directory, "ibkr-flex.json"), JSON.stringify([{
    accountId: "completion-flex", userId: "avery-demo", queryId: "77", token: "1000000000", enabled: false,
  }]), { flag: "wx", mode: 0o600 });
  return { avery, morgan, due, year };
}
