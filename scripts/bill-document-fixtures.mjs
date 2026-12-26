import dates from "../backend/src/modules/forecast/dates.js";
import storage from "../backend/src/database/storage.js";
import { seedConsolidated } from "./consolidated-fixtures.mjs";
import { syntheticPdf } from "./mandatory-completion-fixtures.mjs";

export function billFixtures(today) {
  const due = dates.addDays(today, 3);
  const start = dates.addDays(today, -30);
  const close = dates.addDays(today, -1);
  const statement = (provider, body, date = due) => syntheticPdf([
    "Provider: " + provider, "Billing account: DEMO-201",
    "Billing period: " + start + " to " + close,
    "Statement date: " + today, "Due date: " + date, "Currency: CAD", ...body,
  ]);
  return {
    utility: statement("Demo Energy", ["Amount due: CAD 100.00"]),
    recurring: statement("Demo Power", ["Total due: CAD 78.25"]),
    card: statement("Demo Card", ["Credit card statement", "Statement balance: CAD 300.00", "Minimum payment: CAD 25.00"]),
    overlap: statement("Demo Power", ["Amount due: CAD 85.00"]),
    ambiguous: statement("Demo Water", ["Amount due: CAD 55.00", "Amount due: CAD 80.00"]),
    attach: statement("Demo Attachment", ["Amount due: CAD 12.00"]),
    interrupted: statement("Demo Interrupted", ["Amount due: CAD 35.00"]),
  };
}

export function seedBillDocuments(directory, today, options) {
  const seed = seedConsolidated(directory, today, options);
  const store = new storage.Store(directory);
  try {
    const db = store.load();
    db.accounts.push({
      id: "document-card", name: "Demo Card", type: "credit", person: seed.avery,
      balance: 360, balanceAsOf: today, currency: "CAD", payFromAccountId: seed.cash.id,
    });
    db.bills.push({
      id: "document-power", name: "Demo Power", category: "Utilities", amount: 65,
      frequency: "monthly", kind: "variable", status: "active", person: seed.avery,
      nextDueDate: seed.due, scheduleAnchorDate: seed.due, payFromAccountId: seed.cash.id,
    });
    store.save(db);
    return seed;
  } finally {
    store.close();
  }
}
